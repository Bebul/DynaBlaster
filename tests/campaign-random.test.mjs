import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {campaignLayout, createCampaign, stepCampaign} from '../campaign.mjs';
import {randomCampaignFloor, spawnCampaignEnemy} from '../campaign-enemies.mjs';
import {pickRandomCell, randomSource} from '../engine.mjs';

const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};

function cyclingRandom() {
  const random = randomSource(0);
  for (let i = 0; i < 39524; i++) random(65535);
  return random;
}

test('CS:39AC reaches the same table and index after four draws, and a wide stage can still open', () => {
  const random = cyclingRandom();
  const key = random.stateKey();
  assert.deepEqual(Array.from({length: 4}, () => random(65535)), [127, 32895, 255, 33023]);
  assert.equal(random.stateKey(), key);
  // Both coordinate pairs draw x=31 modulo 32. Neither points to an E.
  const map = campaignLayout(assets, 5, random, 3).map;
  assert.equal(map.indexOf('M'), 293);
  assert.equal(map.indexOf('U'), 294);
  assert.equal(map.filter(c => c === 'E').length, 58);
  assert([127, 32895, 255, 33023].includes(random(65535)));
});

test('2530 coordinate pairs with repeated outputs still resolve to the original DOS cell', () => {
  const random = randomSource(0), original = randomSource(0);
  const draw = r => r(14) * 31 + r(32);
  const accepts = cell => cell === 187 || cell === 219;
  let cell, attempts = 0;
  do { cell = draw(original); attempts++; } while (!accepts(cell));
  assert.deepEqual([cell, attempts], [219, 2530]);
  assert.equal(pickRandomCell(random, () => draw(random), accepts, 403), 219);
  assert.equal(random.stateKey(), original.stateKey());
});

test('an occupied arena defers the boss exit and skips optional spawns until a legal floor is available', () => {
  const game = createCampaign(assets, {world: 2, stage: 8});
  game.random = cyclingRandom();
  game.map.fill('*');
  game.map[32] = '.'; // CS:52F6 forbids the player's start at (1,1).
  game.enemies.length = 0;
  game.boss.status = game.boss.segments[0].status = 'out';
  assert.equal(randomCampaignFloor(game), null);
  spawnCampaignEnemy(game, 8);
  assert.equal(game.enemies.length, 0);
  game.bricksRemaining = 1;
  game.onHitBrick(40, 'U');
  stepCampaign(game);
  assert.equal(game.boss.exitCell, null);
  assert.equal(Object.hasOwn(game.map, 'null'), false);
  game.map[36] = game.map[37] = '.';
  stepCampaign(game);
  assert.equal(game.boss.exitCell, 36);
  assert.equal(game.map[36], 'u');
});
