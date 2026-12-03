import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {unpackImage} from '../assets.mjs';
import {campaignLayout} from '../campaign.mjs';
import {randomSource} from '../engine.mjs';
import {worldTiles} from '../world-renderer.mjs';

test('all eight initial tile layers match the draws issued by DOS CS:30BB', () => {
  const image = unpackImage(readFileSync(new URL('../original-DOS/DYNA.EXE', import.meta.url)));
  const view = new DataView(image.buffer, 0x9650);
  const assets = {byte: p => view.getUint8(p), word: p => view.getUint16(p, true)};
  const lookup = worldTiles(assets);
  // IDs passed in AX to CS:0DB1, laid out by DI. Includes the 8px side borders
  // and the two overridden bottom corners, after CS:3219 with initial RNG index 0.
  const small = '80c9a1289416418d3caf1075de35c69b6d3ffd3df4586533b54b143873dac079';
  const tall = '3dd45a19fe663b50933c8fdf85857394b2fe5eff99102660038b062cd6a59b34';
  const boss = '30526517dd50440f4c44ce02ed3f9aeef3ad1d8cded892a32a81d140c5a2790e';
  for (let stage = 1; stage <= 8; stage++) {
    const level = campaignLayout(assets, stage, randomSource(0));
    const ids = [];
    for (let row = 0; row < level.height; row++) {
      for (let col = -1; col <= level.width; col++) ids.push(lookup(level, col, row));
    }
    const hash = createHash('sha256').update(Buffer.from(ids)).digest('hex');
    assert.equal(hash, stage === 8 ? boss : stage < 5 ? small : tall, 'stage 1–' + stage);
  }
});
