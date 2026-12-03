import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {randomSource} from '../engine.mjs';
import {advanceCampaign, campaignLayout, createCampaign, stepCampaign} from '../campaign.mjs';

const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
const view = new DataView(image.buffer, 0x9650);
const assets = {byte: p => view.getUint8(p), word: p => view.getUint16(p, true)};

test('opening stage and first scrolling stage reproduce DOS seed-zero maps before and after border conversion', () => {
  for (const [stage, height, digest] of [
    [1, 13, '9d7b2712a8798c9669768693fceb980a883faeb6ae377664eef659a79755632f'],
    [5, 29, '75c17a43b829248c134fff9ea497b0e4309066e6cdd6c94299ce07c9874a3791'],
  ]) {
    const level = campaignLayout(assets, stage, randomSource(0));
    assert.equal(level.height, height);
    assert.equal(createHash('sha256').update(Buffer.from(level.initialMap.join(''), 'latin1')).digest('hex'), digest);
    assert(level.map.slice(0, 15).every(c => c === '*'));
    assert.equal(level.map.filter(c => c === 'U').length, 1);
  }
});

test('boss stage starts with two type-5 guards and has no buried exit or bonus', () => {
  const level = campaignLayout(assets, 8, randomSource(0));
  assert.deepEqual(level.groups, [[2, 5]]);
  assert.equal(level.hiddenBonusCell, null);
  assert.equal(level.bricksRemaining, 0);
  assert.equal(level.map.includes('U'), false);
});

test('pickups carry equipment to the next stage and death restores its starting equipment', () => {
  const game = createCampaign(assets, {stage: 3, equipment: {capacity: 2, range: 3, speed: 0x300}});
  const player = game.players[0];
  game.enemies.length = 0;
  for (const tile of 'fgijhklmos') {
    game.map[16] = tile;
    stepCampaign(game);
    assert.equal(game.map[16], '.');
  }
  assert.deepEqual([player.capacity, player.range, player.speed, player.abilities], [3, 4, 0x3c0, 15]);
  assert.deepEqual([game.lives, game.score, game.highScore], [3, 400, 400]);

  game.map[16] = 'u';
  player.x = 31;
  stepCampaign(game, 8);
  assert.equal(player.status, 'exiting');
  for (let i = 0; i < 100; i++) stepCampaign(game);
  assert.equal(game.status, 'stageClear');
  advanceCampaign(game);
  assert.equal(game.stage, 4);
  assert.deepEqual(game.checkpoint, {capacity: 3, range: 4, speed: 0x3c0, abilities: 7});

  game.enemies.length = 0;
  game.map[16] = 'f';
  stepCampaign(game);
  assert.equal(game.players[0].range, 5);
  stepCampaign(game, 16);
  stepCampaign(game, 32);
  for (let i = 0; i < 100; i++) stepCampaign(game);
  assert.deepEqual([game.status, game.lives, game.players[0].range, game.players[0].abilities],
    ['lifeLost', 2, 4, 0]);
  advanceCampaign(game);
  assert.deepEqual([game.status, game.stage, game.score, game.players[0].range], ['playing', 4, 400, 4]);
});

test('all spare lives and continues are consumed separately, with the password equipment available at game over', () => {
  const game = createCampaign(assets, {stage: 2, equipment: {capacity: 2}});
  for (let credit = 3; credit >= 0; credit--) {
    assert.deepEqual([game.lives, game.continues], [2, credit]);
    game.map[16] = 's';
    stepCampaign(game);
    assert.equal(game.score, 300);
    for (let loss = 0; loss < 3; loss++) {
      game.enemies.length = 0;
      stepCampaign(game, 16);
      for (let i = 0; i < 108; i++) stepCampaign(game);
      if (loss < 2) {
        assert.deepEqual([game.status, game.lives], ['lifeLost', 1 - loss]);
        advanceCampaign(game);
      }
    }
    assert.equal(game.status, credit > 0 ? 'continue' : 'gameOver');
    assert.equal(game.checkpoint.capacity, 2);
    advanceCampaign(game);
    if (credit > 0) assert.deepEqual([game.status, game.score, game.highScore], ['playing', 0, 300]);
  }
  assert.equal(game.status, 'gameOver');
});

test('a remote blast burns a concealed exit brick, then hitting the revealed door creates four guards', () => {
  const game = createCampaign(assets, {stage: 2});
  const player = game.players[0];
  game.enemies.length = 0;
  game.map[16] = 'h';
  game.map[17] = 'U';
  stepCampaign(game, 16);
  assert.equal(game.bombs[0].timer, 0x7fff);
  player.x = 96;
  player.y = 112;
  stepCampaign(game, 32);
  assert.equal(game.bombs[0].timer, -1);
  stepCampaign(game);
  assert.equal(game.map[17], 'V');
  for (let i = 0; i < 30; i++) stepCampaign(game);
  assert.equal(game.map[17], 'u');
  player.x = 32;
  player.y = 48;
  stepCampaign(game, 16);
  player.x = 96;
  player.y = 112;
  stepCampaign(game, 32);
  stepCampaign(game);
  assert.equal(game.enemies.length, 4);
  assert.equal(new Set(game.enemies.map(enemy => enemy.type)).size, 1);
  assert([9, 5, 3, 4].includes(game.enemies[0].type));
  assert.equal(game.map[17], 'u');
});

test('the 0:00 penalty replaces ordinary enemies but kills the player in stage eight', () => {
  for (const stage of [1, 8]) {
    const game = createCampaign(assets, {stage});
    game.clockTicks = 18 * 240 - 1;
    game.secondsRemaining = 1;
    for (let i = 0; i < 17; i++) stepCampaign(game);
    assert.equal(game.secondsRemaining, 0);
    assert.equal(game.timeout, false);
    stepCampaign(game);
    assert.equal(game.timeout, true);
    if (stage === 8) assert.equal(game.players[0].status, 'dying');
    else assert.deepEqual(game.enemies.map(e => e.type), Array(8).fill(8));
  }
});

test('retry and stage changes retain the DOS fractional movement on each axis', () => {
  for (const transition of ['stageClear', 'lifeLost', 'continue']) {
    const game = createCampaign(assets);
    stepCampaign(game, 8);
    stepCampaign(game, 2);
    stepCampaign(game, 2);
    stepCampaign(game, 2);
    game.status = transition;
    advanceCampaign(game);
    const p = game.players[0];
    assert.deepEqual([p.x, p.y, p.remainderX, p.remainderY], [32, 48, 64, 192]);
    stepCampaign(game, 2);
    assert.deepEqual([p.x, p.y, p.remainderX, p.remainderY], [32, 51, 64, 0]);
  }
});
