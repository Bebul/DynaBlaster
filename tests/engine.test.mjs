import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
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

test("DOS item burnout clears the map independently of a newly planted bomb", () => {
  const state = createBattle();
  state.enemies.length = 0;
  const [player, opponent] = state.players;
  const cell = 15 + 3;
  state.map.splice(16, 4, ".", ".", "a", ".");
  opponent.x = 32;
  opponent.y = 48;
  stepBattle(state, [0, 16]); // Arm a bomb two squares to the left of the item.
  opponent.x = 224;
  opponent.y = 208;
  player.x = 64;
  state.bombs[0].timer = 0;
  stepBattle(state, [16, 0]); // Reach the exposed item as it starts burning.
  assert.equal(player.capacity, 2);
  assert.equal(state.burningItems.length, 1);
  stepBattle(state, [16, 0]);
  assert.equal(state.map[cell], "+");
  for (let i = 3; i <= 14; i++) stepBattle(state);
  assert.equal(state.map[cell], ".");
  assert.equal(state.bombs[1].timer, 162);
  stepBattle(state, [16, 0]);
  assert.deepEqual(state.bombs.slice(0, 2).map(bomb => [bomb.cell, bomb.timer]),
    [[cell, 210], [cell, 158]]);
});

test("normal two-player Battle matches DOS map generation and enemy AI with seed zero", () => {
  const state = createBattle({seed: 0});
  const hash = createHash("sha256").update(state.map.join("")).digest("hex");
  assert.equal(hash, "151e89b15b9686e721d6cfdf63a093f793f1f3d0a2860ec23bcf0ce68cdd8187");
  const expected = new Map([
    [0, [[24,87],[105,168],[152,55],[184,56]]],
    [16, [[24,71],[121,168],[152,41],[184,56]]],
    [64, [[24,89],[167,168],[152,55],[184,56]]],
    [180, [[24,131],[51,168],[152,67],[184,56]]],
  ]);
  for (let tick = 0; tick <= 180; tick++) {
    if (tick) stepBattle(state);
    if (expected.has(tick)) {
      assert.deepEqual(state.enemies.map(enemy => [enemy.x, enemy.y]), expected.get(tick), "tick " + tick);
    }
  }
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
