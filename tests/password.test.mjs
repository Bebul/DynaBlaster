import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {unpackImage} from '../assets.mjs';
import {encodePassword, decodePassword} from '../password.mjs';

const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
const data = {byte: index => image[0x9650 + index]};
test('stage passwords generated and accepted by the DOS writer and reader', () => {
  // CS:0FA2 then CS:0E26, with the supplied equipment. Below max speed the
  // password round trip restores 0x300, even for an original speed of 0x240.
  for (const [stage, capacity, range, speed, shift, flips, text] of [
    [1, 1, 1, 0x240, 1, 6, 'uwnwiqkt'], [5, 3, 4, 0x300, 1, 0, 'uuywhpna'],
    [8, 2, 7, 0x3c0, 0, 3, 'mchawvcz'], [2, 1, 2, 0x240, 1, 7, 'ubfliqvv'],
  ]) {
    assert.equal(encodePassword(data, stage, {capacity, range, speed}, shift, flips), text);
    assert.deepEqual(decodePassword(data, text.toUpperCase()), {stage, equipment:{capacity, range, speed:Math.max(speed, 0x300)}});
  }
  assert.equal(decodePassword(data, 'aaaaaaaa'), null);
});
