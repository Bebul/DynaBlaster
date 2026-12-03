import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {advanceCampaign, createCampaign, stepCampaign} from '../campaign.mjs';
import {updateWorldTwoBoss} from '../campaign-enemies.mjs';
import {worldTiles} from '../world-renderer.mjs';

const read = p => readFileSync(new URL(p, import.meta.url));
const refs = JSON.parse(read('./reference/world2-dos.json'));
const firstWorld = JSON.parse(read('./reference/world1-continuous.json'));
const image = unpackImage(read('../original-DOS/DYNA.EXE'));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const mapHash = map => hash(Buffer.from(map.join(''), 'latin1'));
const living = state => state.enemies.filter(e => e.status === 'alive').map(e => [e.type, e.x, e.y]);
const snapshot = s => [s.tick, s.players[0].x, s.players[0].y, mapHash(s.map), living(s)];

function stepInput(state, tick) {
  const direction = tick <= 9 ? 8 : tick <= 16 ? 4 : 0;
  stepCampaign(state, direction | (tick === 6 ? 16 : 0));
}

for (const [i, record] of refs.stages.entries()) {
  test(`world 2–${i + 1} matches DOS terrain, groups, player and enemy movement`, () => {
    const state = createCampaign(assets, {world: 2, stage: i + 1});
    assert.deepEqual([state.width, state.height], record.size);
    assert.deepEqual(state.groups, record.groups);
    assert.equal(mapHash(state.initialMap), record.initial);
    const tile = worldTiles(assets, 2);
    const drawn = [];
    for (let row = 0; row < state.height; row++) {
      for (let col = -1; col <= state.width; col++) drawn.push(tile(state, col, row));
    }
    assert.equal(hash(Buffer.from(drawn)), record.terrain, 'CS:0DB1 terrain blits');
    for (const expected of record.steps) {
      while (state.tick < expected[0]) stepInput(state, state.tick + 1);
      assert.deepEqual(snapshot(state), expected, `tick ${expected[0]}`);
    }
  });
}

test('DOS first-world success dispatcher retains RNG, equipment and score on arrival in 2–1', () => {
  const state = createCampaign(assets, {seed: firstWorld.seed});
  for (const record of firstWorld.stages) {
    for (const [mask, count] of record.runs) {
      for (let i = 0; i < count; i++) stepCampaign(state, mask);
    }
    advanceCampaign(state);
  }
  const {capacity, range, speed, abilities} = state.players[0];
  assert.deepEqual([state.world, state.stage], [2, 1]);
  assert.deepEqual([capacity, range, speed, abilities], refs.transition.equipment);
  assert.equal(state.score, refs.transition.score);
  assert.equal(mapHash(state.initialMap), refs.transition.initial);
  assert.deepEqual(snapshot(state), refs.transition.state);
});

test('horizontal camera matches DOS CRTC addresses and fine panning including both endpoints', () => {
  const state = createCampaign(assets, {world: 2, stage: 5});
  state.enemies.length = 0;
  for (const [playerX, expected, start, fine] of refs.camera.samples) {
    state.players[0].x = playerX;
    stepCampaign(state);
    const pixel = (start - 0x2000) * 4 + fine / (refs.camera.selector === 1 ? 1 : 2);
    assert.equal(expected, pixel);
    assert.equal(state.cameraX, pixel, `player X ${playerX}`);
    assert.equal(state.cameraY, 0);
  }
});

function bossSample(state) {
  const part = state.boss.segments[0];
  return {tick: state.tick, part: part.status === 'out' ? null : [part.x, part.y, part.hp & 0xffff],
    enemies: living(state), score: state.score, door: state.map.indexOf('u')};
}

test('world two boss lays the original enemy groups during an uninterrupted keyboard run', () => {
  const state = createCampaign(assets, {world: 2, stage: 8});
  for (const expected of refs.laying) {
    while (state.tick < expected.tick) stepInput(state, state.tick + 1);
    assert.deepEqual(bossSample(state), expected);
  }
});

test('world two boss health, score and delayed exit match the original frame for frame at each checkpoint', () => {
  const state = createCampaign(assets, {world: 2, stage: 8});
  state.enemies.length = 0;
  for (const expected of refs.bossHits) {
    while (state.tick < expected.tick) {
      state.tick++;
      state.danger.clear();
      if (state.tick === 80) state.enemies.length = 0;
      if (state.tick <= 31) {
        const {x,y} = state.boss.segments[0];
        const cell = (x >> 4) + ((y - 16) >> 4) * state.width;
        for (const d of [0,-1,1,-state.width,state.width]) state.danger.add(cell + d);
      }
      updateWorldTwoBoss(state);
    }
    assert.deepEqual(bossSample(state), expected);
  }
});
