import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {unpackImage} from '../assets.mjs';
import {randomSource} from '../engine.mjs';
import {campaignLayout} from '../campaign.mjs';

const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
const view = new DataView(image.buffer, 0x9650);
const assets = {byte: p => view.getUint8(p), word: p => view.getUint16(p, true)};

test('opening stage and first scrolling stage reproduce DOS seed-zero maps before and after border conversion', () => {
  for (const [stage, height, digest] of [
    [1, 13, '9d7b2712a8798c9669768693fceb980a883faeb6ae377664eef659a79755632f'],
    [5, 29, '75c17a43b829248c134fff9ea497b0e4309066e6cdd6c94299ce07c9874a3791'],
  ]) {
    const level = campaignLayout(assets, stage, randomSource(0));
    assert.equal(level.height, height);
    assert.equal(createHash('sha256').update(Buffer.from(level.initialMap.join(''), 'latin1')).digest('hex'), digest);
    assert(level.map.slice(0, 15).every(c => c === '*'));
    assert.equal(level.map.filter(c => c === 'U').length, 1);
  }
});

test('boss stage starts with two type-5 guards and has no buried exit or bonus', () => {
  const level = campaignLayout(assets, 8, randomSource(0));
  assert.deepEqual(level.groups, [[2, 5]]);
  assert.equal(level.hiddenBonusCell, null);
  assert.equal(level.bricksRemaining, 0);
  assert.equal(level.map.includes('U'), false);
});
