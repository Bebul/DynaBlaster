import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {advanceCampaign, createCampaign, stepCampaign} from '../campaign.mjs';
import {updateWorldThreeBoss} from '../campaign-enemies.mjs';
import {worldTiles} from '../world-renderer.mjs';

const read = p => readFileSync(new URL(p, import.meta.url));
const refs = JSON.parse(read('./reference/world3-dos.json'));
const image = unpackImage(read('../original-DOS/DYNA.EXE'));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const mapHash = map => hash(Buffer.from(map.join(''), 'latin1'));
const living = state => state.enemies.filter(e => e.status === 'alive').map(e => [e.type, e.x, e.y]);
const snapshot = s => [s.tick, s.players[0].x, s.players[0].y, mapHash(s.map), living(s)];

for (const [i, record] of refs.stages.entries()) {
  test(`world 3–${i + 1} matches the DOS map, drawn tiles, groups and first 64 steps`, () => {
    const state = createCampaign(assets, {world: 3, stage: i + 1});
    assert.deepEqual([state.width, state.height], record.size);
    assert.deepEqual(state.groups, record.groups);
    assert.equal(mapHash(state.initialMap), record.initial);
    const tile = worldTiles(assets, 3);
    const drawn = [];
    for (let row = 0; row < state.height; row++) {
      for (let col = -1; col <= state.width; col++) drawn.push(tile(state, col, row));
    }
    assert.equal(hash(Buffer.from(drawn)), record.terrain, 'CS:0DB1 terrain blits');
    for (const expected of record.steps) {
      while (state.tick < expected[0]) {
        const tick = state.tick + 1;
        const direction = tick <= 9 ? 8 : tick <= 16 ? 4 : 0;
        stepCampaign(state, direction | (tick === 6 ? 16 : 0));
      }
      assert.deepEqual(snapshot(state), expected, `tick ${expected[0]}`);
    }
  });
}

test('third-world water follows the DOS blitter during rest, movement, a blocked turn, immunity and death', () => {
  const game = createCampaign(assets, {world: 3, stage: 1});
  const p = game.players[0];
  for (const [tick, mask, x, y, expected] of refs.water) {
    if (tick === 49) p.abilities = 8;
    if (tick === 57) Object.assign(p, {abilities: 0, status: 'dying', deathAge: 0});
    stepCampaign(game, mask);
    assert.deepEqual([p.x, p.y], [x, y]);
    const s = game.waterSprite;
    assert.deepEqual(s && [s.x, s.y, s.offset, s.segment, s.width, s.height], expected, 'water tick ' + tick);
  }
});

test('winning 2–8 enters 3–1 with the DOS equipment, lives, score and continuing RNG', () => {
  const first = JSON.parse(read('./reference/world1-continuous.json'));
  const second = JSON.parse(read('./reference/world2-continuous.json'));
  const state = createCampaign(assets, {seed: first.seed});
  for (const record of [...first.stages, ...second.stages]) {
    for (const [mask, count] of record.runs) {
      for (let tick = 0; tick < count; tick++) stepCampaign(state, mask);
    }
    advanceCampaign(state);
  }
  assert.deepEqual([state.world, state.stage], [3, 1]);
  const {capacity, range, speed, abilities} = state.players[0];
  assert.deepEqual([capacity, range, speed, abilities], refs.transition.equipment);
  assert.equal(state.lives, refs.transition.lives);
  assert.equal(state.score, refs.transition.score);
  assert.equal(mapHash(state.initialMap), refs.transition.initial);
  assert.deepEqual(snapshot(state), refs.transition.state);
});

test('two DOS worms move, take hits, flash, kill on contact and expire independently', () => {
  const state = createCampaign(assets, {world: 3, stage: 8});
  const player = state.players[0];
  for (const expected of refs.boss) {
    while (state.tick < expected.tick) {
      const tick = ++state.tick;
      Object.assign(player, {x: 480, y: 208, status: 'alive'});
      if ([1, 52, 53].includes(tick)) {
        const head = state.boss.worms[Number(tick === 53)].segments[0];
        Object.assign(player, {x: head.x + 8, y: head.y + 8});
      }
      state.danger.clear();
      if (tick <= 51 || (91 <= tick && tick <= 141)) {
        const worm = state.boss.worms[Number(tick >= 91)];
        for (const part of worm.segments.filter(p => p.status !== 'out')) {
          const cell = (part.x >> 4) + ((part.y - 16) >> 4) * state.width;
          for (const d of [0,-1,1,-state.width,state.width]) state.danger.add(cell + d);
        }
      }
      if (tick === 190) { state.enemies.length = 0; state.bombs[0] = {}; }
      if (tick === 200) state.bombs[0] = null;
      updateWorldThreeBoss(state);
    }
    const parts = state.boss.segments.map(p => p.status === 'out' ? null :
      [p.x, p.y, p.hp & 0xffff, Number(p.status === 'dying')]);
    const draws = state.bossSprites.map(s => [s.x, s.y, s.offset, s.segment, s.width, s.height, Number(s.flash)]);
    assert.deepEqual({tick: state.tick, parts, draws, contact: player.status === 'dying',
      score: state.score, door: state.map.indexOf('u')}, expected, `boss tick ${state.tick}`);
  }
});
