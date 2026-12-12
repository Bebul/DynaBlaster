import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeAtlas, unpackImage} from '../assets.mjs';
import {createRenderer} from '../renderer.mjs';
import {createBattle} from '../engine.mjs';

const read = path => readFileSync(new URL('../original-DOS/' + path, import.meta.url));
const ds = new DataView(unpackImage(read('DYNA.EXE')).buffer, 0x9650);
const word = offset => ds.getUint16(offset, true);
const assets = {
  byte: offset => ds.getUint8(offset), word,
  terrain: decodeAtlas(read('GFX/05.IMG')),
  battleUi: decodeAtlas(read('GFX/15.IMG')),
  actors: decodeAtlas(read('GFX/02.IMG')),
};

test('Battle Canvas sizes and original DOS result descriptors for all player slots', t => {
  const calls = [];
  const ctx = {
    createImageData: (w,h) => ({data: new Uint8ClampedArray(w*h*4)}),
    putImageData() {}, fillRect() {}, save() {}, restore() {}, translate() {},
    drawImage(source, sx, sy, w, h, x, y) { calls.push([sy * 320 + sx, w, h, x, y]); },
  };
  const canvas = () => ({getContext: () => ctx});
  globalThis.document = {createElement: canvas};
  t.after(() => { delete globalThis.document; });
  const screen = canvas();
  const renderer = createRenderer(screen, assets);
  const tile = (id, x, y) => calls.some(([pos,,,tx,ty]) =>
    pos === word(0xee2 + id * 8) - 8 && tx === x && ty === y);
  for (const playerCount of [2,3,4]) {
    const state = createBattle({playerCount});
    renderer.render(state);
    assert.deepEqual([screen.width, screen.height], playerCount === 2 ? [256,232] : [288,264]);
    calls.length = 0;
    state.status = 'roundOver';
    renderer.results(state, 0);
    assert.ok(tile(0x51, 64, 35));
    assert.deepEqual([screen.width, screen.height], [256,232]);
    for (let id = 0; id < playerCount; id++) {
      calls.length = 0;
      state.status = 'matchOver';
      state.winner = id;
      state.scores = state.scores.map((_, slot) => slot === id ? 3 : 1);
      renderer.results(state, 0);
      assert.ok(!tile(0x39, 160, 62 + id * 32));
      renderer.results(state, 38);
      assert.ok(tile(0x39, 160, 62 + id * 32));
      calls.length = 0;
      renderer.results(state, 78);
      assert.ok(tile(0x58 + id, 72, 150));
      let x = 180 - 8 * playerCount;
      for (let other = 0; other < playerCount; other++) {
        if (other !== id) {
          assert.ok(tile(0x5c + other, x, 150));
          x += 20;
        }
      }
      const first = calls.slice();
      calls.length = 0;
      renderer.results(state, 79);
      assert.notDeepEqual(calls, first);
      renderer.results(state, 109);
      assert.ok(calls.some(([,w,h,x,y]) => w === 8 && h === 7 && x === 92 && y === 195));
    }
  }
});
