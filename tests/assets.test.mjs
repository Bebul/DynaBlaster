import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { decodeAtlas, unpackImage } from '../assets.mjs';

const digest = data => createHash('sha256').update(data).digest('hex');
const read = path => readFile(new URL('../original-DOS/' + path, import.meta.url));

test('DOS tile and sprite tables are read from the verified unpacked image', async () => {
  assert.equal(digest(unpackImage(await read('DYNA.EXE'))), 'c490ac052c11e40c5c1a9d7d5ec4f32eec12a7d513ccb80f2d57cbad725af6de');
});

test('battle, campaign and overworld atlases match the pixels emitted by the DOS decoder', async () => {
  for (const [file, height, hash] of [
    ['02', 200, '098e6de66e94ef28'], ['05', 101, 'ab748a68ba2af4eb'],
    ['15', 200, '67396c121d45f2a1'], ['19', 200, 'c3aadcdcc137d47d'],
    ['01', 200, '5ae5bb523b5a3dee'], ['04', 200, '33ae5e4fc4f47c22'],
    ['06', 200, '3c6766c00428a8a6'], ['07', 200, '319388c9d0ff705e'],
    ['08', 200, '6501d1f16ecbd609'], ['18', 200, 'ce59c8a69bac569c']
  ]) {
    const atlas = decodeAtlas(await read('GFX/' + file + '.IMG'));
    assert.equal(atlas.height, height);
    assert.equal(digest(atlas.pixels).slice(0, 16), hash);
  }
});
