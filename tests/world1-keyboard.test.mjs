import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unpackImage } from '../assets.mjs';
import { advanceCampaign, createCampaign, stepCampaign } from '../campaign.mjs';

const read = path => readFileSync(new URL(path, import.meta.url));
const records = [
  ...JSON.parse(read('./reference/world1-keyboard.json')),
  ...JSON.parse(read('./reference/world2-keyboard.json')),
  ...JSON.parse(read('./reference/world3-keyboard.json')),
];
const continuous = JSON.parse(read('./reference/world1-continuous.json'));
const secondWorld = JSON.parse(read('./reference/world2-continuous.json'));
const threeWorlds = JSON.parse(read('./reference/world3-continuous.json'));
const image = unpackImage(read('../original-DOS/DYNA.EXE'));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};

function hashWords(hash, values) {
  const buffer = Buffer.alloc(values.length * 2);
  values.forEach((value, i) => buffer.writeUInt16LE(value & 0xffff, 2 * i));
  hash.update(buffer);
}

function playThrough(state, replay) {
  const hash = createHash('sha256'), scroll = createHash('sha256'), worm = createHash('sha256');
  let entered;
  for (const [mask, count] of replay.runs) {
    for (let i = 0; i < count; i++) {
      stepCampaign(state, mask);
      hashWords(scroll, [state.shape === 1 ? state.cameraX : state.cameraY]);
      const player = state.players[0];
      if (player.status === 'exiting') entered ??= state.tick;
      const alive = state.enemies.filter(e => e.status === 'alive');
      hashWords(hash, [player.status === 'out' ? 0xffff : player.x, player.y, state.score, alive.length]);
      hash.update(state.map.join(''), 'latin1');
      for (const enemy of alive) hashWords(hash, [enemy.type, enemy.x, enemy.y]);
      if (state.boss) {
        const segments = state.boss.segments.filter(segment => segment.status !== 'out');
        hashWords(worm, [segments.length]);
        for (const segment of segments) hashWords(worm, [segment.x, segment.y, segment.hp]);
      }
    }
  }
  assert.equal(state.status, state.stage === 8 ? 'worldClear' : 'stageClear');
  assert.equal(entered, replay.entered);
  assert.equal(state.tick, replay.cleared);
  assert.equal(state.map.indexOf('u'), replay.door);
  assert.equal(state.score, replay.score);
  assert.equal(hash.digest('hex'), replay.frameHash, `${state.world}–${state.stage} game state`);
  if (replay.cameraHash) assert.equal(scroll.digest('hex'), replay.cameraHash);
  if (replay.bossHash) assert.equal(worm.digest('hex'), replay.bossHash);
}

for (const replay of records) {
  test(`keyboard playthrough of ${replay.world ?? 1}–${replay.stage} matches DOS through the exit`, () => {
    playThrough(createCampaign(assets, replay), replay);
  });
}

const twoWorlds = {seed: continuous.seed, stages: [...continuous.stages, ...secondWorld.stages], finalLives: 2};
for (const route of [twoWorlds, threeWorlds]) {
  test(`one continuous keyboard playthrough matches all ${route.stages.length} DOS stage exits`, () => {
    const state = createCampaign(assets, {seed: route.seed});
    for (const replay of route.stages) {
      if (state.status !== 'playing') advanceCampaign(state);
      assert.equal(state.world, replay.world ?? 1);
      assert.equal(state.stage, replay.stage);
      const {capacity, range, speed, abilities} = state.players[0];
      assert.deepEqual([capacity, range, speed, abilities], replay.startEquipment);
      playThrough(state, replay);
    }
    assert.equal(state.status, 'worldClear');
    assert.equal(state.lives, route.finalLives);
  });
}
