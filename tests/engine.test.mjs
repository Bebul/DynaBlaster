import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createBattle, createDemo} from "../engine.mjs";

const demoBytes = readFileSync(new URL("../original-DOS/DEMO.DAT", import.meta.url));

test("two-player Battle builds the original arena and reserves all corner starts", () => {
  for (const seed of [0, 3, 15, 54, 100, 127]) {
    const state = createBattle({seed});
    const count = tile => state.map.filter(value => value === tile).length;
    assert.deepEqual(["*", ".", "A", "B", "C"].map(count), [82, 56, 45, 6, 6]);
    assert.deepEqual(state.players.map(p => [p.x, p.y]), [[32, 48], [224, 208]]);
    assert.deepEqual(state.map, createBattle({seed}).map);
  }
  assert.equal(createBattle({variant: 1}).map.filter(tile => tile === "D").length, 4);
});

test("DEMO.DAT supplies the original layout and independent masks for four bombers", () => {
  const state = createDemo(demoBytes);
  assert.equal(state.map.length, 195);
  assert.equal(state.map.filter(tile => tile === "A").length, 63);
  assert.deepEqual([...state.demoInputs.subarray(0, 8)], [0, 0, 4, 8, 0, 4, 4, 8]);
  assert.equal(state.demoInputs.length, (1288 + 1) * 4);
  assert.equal(state.players.length, 4);
});
