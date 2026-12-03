import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createBattle, createDemo, stepBattle} from "../engine.mjs";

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

test("the DOS demo matches positions, bomb slots and last surviving bomber", () => {
  const state = createDemo(demoBytes);
  const checkpoints = new Map([
    [1, [[[32,48],[224,208],[221,48],[35,208]], []]],
    [10, [[[53,48],[208,208],[208,48],[62,208]], [0]]],
    [25, [[[37,48],[220,208],[224,72],[32,208]], [0,1,2,3]]],
    [100, [[[64,57],[203,208],[192,69],[64,193]], [0,4]]],
    [500, [[[49,144],[192,198],[192,74],[64,200]], [0,1,2,3,4,5]]],
    [1000, [[null,null,[96,107],[192,155]], []]],
    [1288, [[null,null,[128,64],null], []]],
  ]);
  for (let tick = 1; tick <= 1288; tick++) {
    stepBattle(state);
    if (checkpoints.has(tick)) {
      const positions = state.players.map(p => p.status === "out" ? null : [p.x, p.y]);
      const slots = state.bombs.flatMap((bomb, slot) => bomb ? [slot] : []);
      assert.deepEqual([positions, slots], checkpoints.get(tick), "tick " + tick);
    }
    if (tick < 1288) assert.equal(state.status, "playing");
  }
  assert.equal(state.winner, 2);
  assert.equal(state.endTicks, 18);
  assert.equal(state.status, "matchOver");
});
