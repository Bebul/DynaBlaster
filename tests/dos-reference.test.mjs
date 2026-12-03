import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createDemo, stepBattle } from '../engine.mjs';

// Independent reference from emulating CS:44BF…03B2 as described in AGENTS.md.
// Each block hashes 128 consecutive post-tick snapshots (last block: 8).
// Snapshot layout: DS:0726 map; 4 player centres and statuses; 8 bomb slots.
const reference = [
  '9efa98bf46666171ecdc6fac1d6a9757dbe7319c79d926f3775052ea32d29cd2',
  '6372ce6b9b903bde45822e3469ca4fd41afc46f7ea872df11a646c19331f198c',
  '39f65ff6b569a33c28ffd8a744e6b6d27dda1ceb36b6eb7582627d9769502a4c',
  '0d7fa163be84416fa53685c7e731e16a6e8a2d9554fb6504d13a62666c7dc9db',
  '53e6afee05e1dd756c95e0a4d8e6d627e4d14fc861613e7dc3a4e8e0b9021901',
  'c3c95c552e1097be0d1cd908c7c5467dbc6c17f1b2595edd7f9fa9441f8952b9',
  '2ef0ea3379890385c963b105478bc06e403c64681b80b9af67fc93d80c67f9d4',
  '908fb761c95c355c4fedc084747d9834dbe7761ad0d51e95f740ab49adec8edc',
  '60a01a206744655922c3ccd65c13a8e42a63ffbf4eb46e26a5d9777315a03b1f',
  'f992695a8872bccbeb0684327e168073adce97021b87562b0633945457ce65e2',
  '84322b8db9ec711143558a2eb5aead399130947bb24ef96306f7e9ec9cfa770e',
];

function snapshot(state) {
  const data = [...Buffer.from(state.map.join(''), 'ascii')];
  const word = value => data.push(value & 255, (value >> 8) & 255);
  for (const p of state.players) {
    word(p.status === 'out' ? -1 : p.x);
    word(p.status === 'out' ? -1 : p.y);
    data.push({alive: 0, dying: 1, out: 2}[p.status]);
  }
  for (const bomb of state.bombs) {
    word(bomb ? bomb.row * 256 + bomb.col : -1);
    word(bomb?.timer ?? -1);
    word(bomb?.phase ?? -1);
  }
  return Buffer.from(data);
}

test('all 1288 DEMO.DAT ticks match DOS map, player and bomb state', () => {
  const state = createDemo(readFileSync(new URL('../original-DOS/DEMO.DAT', import.meta.url)));
  for (const expected of reference) {
    const hash = createHash('sha256');
    const start = state.tick + 1;
    const end = Math.min(start + 127, 1288);
    for (let tick = start; tick <= end; tick++) {
      stepBattle(state);
      assert.equal(state.tick, tick);
      hash.update(snapshot(state));
    }
    assert.equal(hash.digest('hex'), expected, 'DOS frames ' + start + '–' + end);
  }
  assert.equal(state.winner, 2);
});
