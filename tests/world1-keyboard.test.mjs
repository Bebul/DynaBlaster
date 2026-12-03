import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unpackImage } from '../assets.mjs';
import { createCampaign, stepCampaign } from '../campaign.mjs';

const read = path => readFileSync(new URL(path, import.meta.url));
const records = JSON.parse(read('./reference/world1-keyboard.json'));
const image = unpackImage(read('../original-DOS/DYNA.EXE'));
const ds = new DataView(image.buffer, image.byteOffset + 0x9650);
const assets = {byte: p => ds.getUint8(p), word: p => ds.getUint16(p, true)};

function hashWords(hash, values) {
  const buffer = Buffer.alloc(values.length * 2);
  values.forEach((value, i) => buffer.writeUInt16LE(value, 2 * i));
  hash.update(buffer);
}

for (const replay of records) {
  test(`keyboard playthrough of 1–${replay.stage} matches DOS through the exit`, () => {
    const state = createCampaign(assets, replay);
    const hash = createHash('sha256');
    const scroll = createHash('sha256');
    let entered;
    for (const [mask, count] of replay.runs) {
      for (let i = 0; i < count; i++) {
        stepCampaign(state, mask);
        hashWords(scroll, [state.cameraY]);
        const player = state.players[0];
        if (player.status === 'exiting') entered ??= state.tick;
        const alive = state.enemies.filter(e => e.status === 'alive');
        hashWords(hash, [player.status === 'out' ? 0xffff : player.x, player.y, state.score, alive.length]);
        hash.update(state.map.join(''), 'latin1');
        for (const enemy of alive) hashWords(hash, [enemy.type, enemy.x, enemy.y]);
      }
    }
    assert.equal(state.status, 'stageClear');
    assert.equal(entered, replay.entered);
    assert.equal(state.tick, replay.cleared);
    assert.equal(state.map.indexOf('u'), replay.door);
    assert.equal(state.score, replay.score);
    assert.equal(hash.digest('hex'), replay.frameHash);
    if (replay.cameraHash) assert.equal(scroll.digest('hex'), replay.cameraHash);
  });
}
