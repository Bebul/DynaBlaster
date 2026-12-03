import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unpackImage } from '../assets.mjs';
import { createCampaign, stepCampaign } from '../campaign.mjs';
import { updateCampaignEnemies } from '../campaign-enemies.mjs';

const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};

// Original CS:4B73, seed 0, player at the start, no bombs. Include the
// preparatory update and 256 further calls. Hash the little-endian DOS words
// for each active record: position, heading, animation pointer and sprite.
const original = [
  'd394e2312ad94e78ee864c092725e51d6063f715182d0e6edf9872598709053b',
  '97becab72374402aff9b179a66d0c139234245b35d428b46c830a3e557d5992c',
  '9aff40a356cb3821ce9d245dc89eb7284e8c9b91c59d5d66bfd95ccbdc1fe013',
  'c1b04053fbf72ca03bddf85aae7ee241d0c267c28b3865601847c6660a8371bc',
  '74da4011e58ad43e2e3ad2b0a19cda117b5a29205f488449a56603c381be3aac',
  'c35f3e5beab51153582f23a303879c985a02706b1c4561602f335241d7dae841',
  '9475ab90aac3ad65ad4d281218b8fdd6867636248d56bf4796d486f905c1fb25',
  '94b169d0c36b1a8149c4bf59baeb0641ff97a80fa3521fc76ce644d362e89699',
];

const secondWorld = [
  'd9d421087d32f963c1e58e088fca42024e45c9a999089bad6d5ace465da7b4e2',
  '44c5b5a9f181593ee270e54271a58d1fb03aef94cccd65dadeaab53bc491e6e9',
  'da1f43f37e07b2081067c025a974180bf90dc41b8b420e44df6914e738b16725',
  '74de585e290bd6e69f8e8ab57feb658762613368dc8d638c6d787100a887985d',
  '3c4ef3afa4bc0103f1a49581bbff376d1866a8b47da3d8be06fc97a574dcb4d0',
  '2c7a128c8ce8bc413b43df06447465a51578a4c0365ae6f1ecd56aaa835f4964',
  '21c92b7e0d9941e6c99cd9a46f92ee56b7a8fa7022d5025f208da2988b01343c',
  'daaa724b492c88c4b8ac9d59b03a973e522ce68839bf8971d75f9ed28e52077b',
];

const thirdWorld = [
  'c3830bb95a55428589150ae3f1886ec9057673777eb232de5a1c78efc0e3cb7f',
  '52dd011f4384316457f00231c662c611cad8356942135986d03d60b9e3ea78be',
  '856a41f540718b7105a2a33e3574efd93f9c1160689a0161f0dd3f7fe7c578aa',
  '07a1c6d0bed1854c5f136fce2b7af3437bc1ee49bff1f3f70f804162e237e4f1',
  '7a265b52fe5f8223dbf33f0d027f75d4ba9c16ffc2d727984167e3d674513bf8',
  '4c64a1a7ea077cc93fe3b47f75a2dda34e4e49be6f56ed4d002ec06f21edeaad',
  'cd0789bf293d79362feb0222a013ab2287e7e35b5d68b5a2238fced2ee63aeba',
  'fa3908636d1bf0cb4608b20b95d4bfba485af57664703f57ba03bda675b83acd',
];

function hashWords(hash, words) {
  const bytes = Buffer.alloc(2 * words.length);
  words.forEach((v, i) => bytes.writeUInt16LE(v & 0xffff, i * 2));
  hash.update(bytes);
}

const stages = [original, secondWorld, thirdWorld].flatMap((hashes, index) =>
  hashes.map((expected, i) => ({world: index + 1, stage: i + 1, expected})));

for (const {world, stage, expected} of stages) {
  test(`stage ${world}–${stage} follows DOS enemy paths and sprite pointers for 256 updates`, () => {
    const state = createCampaign(assets, {world, stage});
    const hash = createHash('sha256');
    for (let tick = 0; tick <= 256; tick++) {
      state.tick = tick;
      if (tick) updateCampaignEnemies(state);
      for (const {x, y, heading, pointer, sprite} of state.enemies) {
        hashWords(hash, [x, y, heading, pointer, sprite?.offset ?? 0xffff, sprite?.segment ?? 0xffff]);
      }
      if (state.boss) state.boss.segments.forEach(({x, y, heading, pointer}, j) => {
        // Each worm is drawn from its tail to its head, the first worm before the second.
        const sprite = world === 3 ? state.bossSprites[j < 6 ? 5 - j : 17 - j] : state.bossSprites.at(-j - 1);
        const words = [x, y, heading];
        if (world === 2) words.push(pointer);
        hashWords(hash, [...words, sprite.offset, sprite.segment]);
      });
    }
    assert.equal(hash.digest('hex'), expected);
  });
}

test('three simultaneous kills animate and award the original score combo', () => {
  const state = createCampaign(assets);
  state.danger = new Set(state.enemies.map(({x,y}) => ((y-16) >> 4) * state.width + (x >> 4)));
  for (let tick = 1; tick <= 80; tick++) {
    updateCampaignEnemies(state);
    if (tick === 1) assert.deepEqual(state.enemies.map(e => e.status), Array(3).fill('dying'));
    if (tick === 30) assert.equal(state.score, 0);
    if (tick === 40) {
      assert.equal(state.score, 7);
      assert.deepEqual(state.enemies.map(e => e.sprite.offset), [51976, 51992, 52008]);
    }
  }
  assert.deepEqual(state.enemies.map(e => e.status), Array(3).fill('out'));
});

test('a keyboard replay clears stage 1–8 with the starting equipment', () => {
  const state = createCampaign(assets, {stage: 8, seed: 7});
  // Hold Fire and circle the outer corridor, then release Fire and enter the
  // door. The second value is the number of 18 Hz steps holding each mask.
  const down = 2, right = 8, up = 1, left = 4, fire = 16;
  const inputs = [
    [down | fire, 72], [right | fire, 86], [up | fire, 72], [left | fire, 86],
    [down | fire, 72], [right | fire, 86], [up | fire, 63], [up, 9],
    [left, 54], [down, 54], [left, 15], [right, 88],
  ];
  const milestones = [];
  let previous;
  for (const [mask, count] of inputs) {
    for (let i = 0; i < count; i++) {
      stepCampaign(state, mask);
      const progress = [
        state.enemies.filter(e => e.status === 'alive').length, state.boss.status,
        state.boss.exitCell, state.players[0].status, state.score, state.status,
      ];
      if (JSON.stringify(progress) !== previous) milestones.push([state.tick, ...progress]);
      previous = JSON.stringify(progress);
    }
  }
  // These transitions come from the original x86 campaign loop with exactly
  // these masks and seed. The last blast still delays the door after tick 569.
  assert.deepEqual(milestones, [
    [1,   2, 'alive', null, 'alive', 0, 'playing'],
    [55,  1, 'alive', null, 'alive', 0, 'playing'],
    [95,  1, 'alive', null, 'alive', 10, 'playing'],
    [373, 0, 'alive', null, 'alive', 10, 'playing'],
    [413, 0, 'alive', null, 'alive', 20, 'playing'],
    [537, 0, 'dying', null, 'alive', 220, 'playing'],
    [569, 0, 'out', null, 'alive', 220, 'playing'],
    [595, 0, 'out', 138, 'alive', 220, 'playing'],
    [669, 0, 'out', 138, 'exiting', 220, 'playing'],
    [757, 0, 'out', 138, 'out', 220, 'worldClear'],
  ]);
});
