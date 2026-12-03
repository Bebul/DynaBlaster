import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {createCampaign, stepCampaign} from '../campaign.mjs';
import {updateWorldOneBoss} from '../campaign-enemies.mjs';
import {worldTiles} from '../world-renderer.mjs';

const read = path => readFileSync(new URL(path, import.meta.url));
const reference = JSON.parse(read('./reference/world1-dos.json'));
const image = unpackImage(read('../original-DOS/DYNA.EXE'));
const data = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => data.getUint8(p), word: p => data.getUint16(p, true)};
const gridHash = map => createHash('sha256').update(map.join(''), 'latin1').digest('hex');
const segments = state => state.boss.segments
  .filter(part => part.status !== 'out').map(p => [p.x, p.y, p.hp & 0xffff]);

for (const [index, fixture] of reference.stages.entries()) {
  const stage = index + 1;
  test(`DOS world 1–${stage} matches the map, player and enemies through tick 64`, () => {
    const state = createCampaign(assets, {stage, seed: 0});
    assert.equal(gridHash(state.initialMap), fixture.initial, 'map before border normalization');
    const terrain = worldTiles(assets);
    const drawn = [];
    for (let row = 0; row < state.height; row++) {
      for (let col = -1; col <= state.width; col++) drawn.push(terrain(state, col, row));
    }
    assert.equal(createHash('sha256').update(Buffer.from(drawn)).digest('hex'),
      fixture.terrain, 'original terrain tile IDs, including both sides and bottom caps');
    for (const [sample, expected] of fixture.steps.entries()) {
      for (let tick = state.tick + 1; tick <= expected[0]; tick++) {
        const direction = tick <= 9 ? 8 : tick <= 16 ? 4 : 0;
        stepCampaign(state, direction | (tick === 6 ? 16 : 0));
      }
      const {x, y} = state.players[0];
      const enemies = state.enemies.filter(e => e.status === 'alive').map(e => [e.type, e.x, e.y]);
      assert.deepEqual([state.tick, x, y, gridHash(state.map), enemies], expected, `tick ${expected[0]}`);
      if (stage === 8) assert.deepEqual(segments(state), fixture.worm[sample], `boss tick ${state.tick}`);
    }
  });
}

test('DOS first-stage bomb death follows the same animation and restart ticks', () => {
  const state = createCampaign(assets);
  const history = [];
  for (let tick = 1; tick < 150; tick++) {
    stepCampaign(state, tick === 1 ? 16 : 0);
    const phase = state.players[0].status;
    const code = state.status === 'lifeLost' ? 1 : 0;
    if (history.at(-1)?.[1] !== phase || history.at(-1)?.[2] !== code) history.push([tick, phase, code]);
    if (code) break;
  }
  assert.deepEqual(history, reference.death);
});

test('DOS door checks living enemies and centre alignment and completes on the same tick', () => {
  const state = createCampaign(assets);
  const player = state.players[0];
  state.map[16] = 'u';
  player.x = 31;
  stepCampaign(state, 8);
  assert.equal(player.status, 'alive');
  state.enemies.length = 0;
  Object.assign(player, {x: 31, y: 48});
  stepCampaign(state, 8);
  assert.equal(player.status, 'exiting');
  while (state.status === 'playing' && state.tick < 100) stepCampaign(state);
  assert.equal(state.status, 'stageClear');
  assert.equal(state.tick, reference.doorCompleteTick);
});

test('DOS boss hitbox, health, score, death animation and exit placement', () => {
  const state = createCampaign(assets, {stage: 8});
  state.enemies.length = 0;
  for (const expected of reference.bossHits) {
    while (state.tick < expected.tick) {
      state.tick++;
      state.danger.clear();
      if (state.tick <= 51) {
        for (const part of state.boss.segments) {
          if (part.status === 'out') continue;
          const cell = (part.x >> 4) + ((part.y - 16) >> 4) * state.width;
          for (const delta of [0, -1, 1, -state.width, state.width]) state.danger.add(cell + delta);
        }
      }
      updateWorldOneBoss(state);
    }
    assert.deepEqual({
      tick: state.tick, segments: segments(state), score: state.score, door: state.map.indexOf('u'),
    }, expected);
  }
});
