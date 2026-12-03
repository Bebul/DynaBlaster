import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unpackImage } from '../assets.mjs';
import { createCampaign } from '../campaign.mjs';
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

function hashWords(hash, words) {
  const bytes = Buffer.alloc(2 * words.length);
  words.forEach((v, i) => bytes.writeUInt16LE(v & 0xffff, i * 2));
  hash.update(bytes);
}

for (const [i, expected] of original.entries()) {
  test(`world 1 stage ${i+1} follows DOS enemy paths and sprite pointers for 256 updates`, () => {
    const state = createCampaign(assets, {stage: i + 1});
    const hash = createHash('sha256');
    for (let tick = 0; tick <= 256; tick++) {
      state.tick = tick;
      if (tick) updateCampaignEnemies(state);
      for (const {x, y, heading, pointer, sprite} of state.enemies) {
        hashWords(hash, [x, y, heading, pointer, sprite.offset, sprite.segment]);
      }
      if (state.boss) state.boss.segments.forEach(({x, y, heading}, j) => {
        const sprite = state.bossSprites.at(-j - 1);
        hashWords(hash, [x, y, heading, sprite.offset, sprite.segment]);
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
