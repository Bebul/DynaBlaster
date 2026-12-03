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
  for (const [world, stage, capacity, range, speed, shift, flips, text] of [
    [1, 1, 1, 1, 0x240, 1, 6, 'uwnwiqkt'], [1, 5, 3, 4, 0x300, 1, 0, 'uuywhpna'],
    [1, 8, 2, 7, 0x3c0, 0, 3, 'mchawvcz'], [1, 2, 1, 2, 0x240, 1, 7, 'ubfliqvv'],
    [2, 1, 1, 1, 0x240, 0, 6, 'mwvwqbhy'], [2, 5, 3, 4, 0x300, 0, 4, 'mxkwpoha'],
    [2, 8, 2, 7, 0x3c0, 1, 4, 'uxnkwivh'],
    [3, 1, 1, 1, 0x240, 0, 6, 'mwvwjthy'], [3, 2, 3, 4, 0x300, 0, 4, 'mxfwveka'],
    [3, 8, 2, 7, 0x3c0, 1, 4, 'uxkkhssh'],
  ]) {
    assert.equal(encodePassword(data, stage, {capacity, range, speed}, shift, flips, world), text);
    assert.deepEqual(decodePassword(data, text.toUpperCase()), {world, stage, equipment:{capacity, range, speed:Math.max(speed, 0x300)}});
  }
  assert.equal(decodePassword(data, 'aaaaaaaa'), null);
  assert.equal(decodePassword(data, 'mwvwqqly'), null); // original password for world 4
});
