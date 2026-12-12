import assert from 'node:assert/strict';
import test from 'node:test';
import {cellOf, createBattle, stepBattle} from '../engine.mjs';
import {Host, Guest, VERSION, GRACE, TICK, checksum, delayFor} from '../room.mjs';

test('DOS and standard arenas preserve starts, population, contents and timer', () => {
  for (const [playerCount, arenaSize, width, dots, upgrades, skulls, enemies] of [
    [2, 'standard', 15, 56, 6, 4, [0,0,1,1]],
    [3, 'small', 15, 42, 6, 4, [0,1,1]],
    [4, 'small', 15, 34, 8, 6, [0,0]],
    [3, 'standard', 17, 76, 8, 5, [0,1,1]],
    [4, 'standard', 17, 76, 8, 5, [0,0]],
  ]) {
    for (const seed of [0, 3, 43, 108, 255]) for (const variant of [0, 1]) {
      const state = createBattle({seed, variant, playerCount, arenaSize});
      const {map, height} = state;
      assert.deepEqual([state.width, height, map.length], [width, width - 2, width * (width - 2)]);
      assert.deepEqual(['.', 'B', 'C', 'D'].map(tile => map.filter(t => t === tile).length),
        [dots, upgrades, upgrades, variant * skulls]);
      assert.equal(state.secondsRemaining, 120 + 30 * playerCount);
      assert.deepEqual(state.enemies.map(e => e.type), enemies);
      const corners = [[1,1], [width - 2, height - 2], [width - 2,1], [1,height - 2]];
      for (const [slot, [x, y]] of corners.entries()) {
        const cell = y * width + x;
        if (slot < playerCount) assert.equal(cellOf(state.players[slot].x, state.players[slot].y, width), cell);
        assert.equal(map[cell], '.');
        for (const delta of [1,-1,width,-width]) {
          assert.equal(map[cell + delta], delta * (Math.abs(delta) === 1 ? x - 2 : y - 2) > 0 ? '*' : '.');
        }
      }
    }
  }
});

test('far corner on a wide map supports pickups, skull transfer and blast collisions', () => {
  const s = createBattle({playerCount: 4, variant: 1});
  s.enemies.length = 0;
  const [a, b] = s.players;
  const cell = cellOf(b.x, b.y, s.width);
  s.map[cell] = 'a';
  stepBattle(s);
  assert.equal(b.capacity, 2);
  a.x = b.x;
  a.y = b.y;
  s.map[cell] = 'c';
  stepBattle(s);
  assert.equal(a.illness, b.illness);
  assert.equal(b.illnessTicks, 180);
  for (const p of [a, b]) p.illness = -1;
  stepBattle(s, [0, 16]);
  assert.equal(s.bombs[0].cell, cell);
  for (let i = 0; i < 54; i++) stepBattle(s);
  assert.equal(b.status, 'dying');
  assert.ok(s.danger.has(cell - s.width));
});

// Simulated reliable ordered connections with independent clocks on each
// side. Copy payloads at send time, as a data channel does.
function room(count = 2, ping = 30) {
  const net = {now: 0, queue: [], guests: [], masks: [16,0,0,0], filter: () => true};
  function send(id, outbound, payload) {
    const m = structuredClone(payload);
    if (!net.filter(id, outbound, m)) return;
    net.queue.push({at: net.now + ping / 2, id, outbound, m});
  }
  const host = net.host = new Host((id, msg) => send(id, true, msg));
  for (let id = 1; id < count; id++) {
    net.guests[id] = new Guest(msg => send(id, false, msg));
    assert.equal(host.join(), id);
    host.players[id].ping = ping;
  }
  net.advance = ms => {
    const end = net.now + ms;
    while (net.now < end) {
      net.now += 5;
      while (net.queue[0]?.at <= net.now) {
        const {id, outbound, m} = net.queue.shift();
        if (outbound) net.guests[id].receive(m);
        else host.receive(id, m, net.now);
      }
      host.pump(net.now, net.masks[0]);
      net.guests.forEach((g, id) => g.pump(net.now, net.masks[id]));
    }
  };
  net.until = (predicate, timeout = 15000) => {
    const deadline = net.now + timeout;
    while (!predicate() && net.now < deadline) net.advance(5);
    assert.ok(predicate(), 'timeout: ' + host.phase + ' tick ' + host.sim?.state.tick);
  };
  net.ready = (winsToMatch = 3) => {
    host.configure({...host.options, winsToMatch});
    net.advance(ping);
    host.receive(0, {v: VERSION, epoch: host.epoch, type: 'ready', value: true}, net.now);
    net.guests.forEach(g => g.emit('ready', {value: true}));
    net.advance(ping);
    assert.equal(host.canStart, true);
    host.start(0, net.now);
  };
  return net;
}

for (const ping of [30, 80, 150, 250]) test('ordered lockstep and duplicates at RTT ' + ping + ' ms', () => {
  const net = room(4, ping);
  const {host, guests} = net;
  assert.equal(typeof host.join(), 'string');
  net.masks.fill(16);
  net.ready();
  assert.equal(host.delay, delayFor(ping));
  assert.equal(typeof host.join(), 'string');
  net.until(() => host.phase === 'playing');
  const start = net.now;
  net.until(() => host.sim.state.tick >= 1);
  const first = host.sim.log[0];
  const duplicate = {type:'input', v:VERSION, epoch:host.epoch, tick:1, mask:0, stream:host.stream};
  host.receive(2, duplicate, net.now);
  host.receive(2, {...duplicate, tick:2, v:VERSION + 1}, net.now);
  assert.deepEqual(first, [16,16,16,16]);
  net.until(() => host.phase === 'roundOver');
  assert.ok(Math.abs(net.now - start - host.sim.state.tick * TICK) < 800);
  net.advance(ping);
  assert.deepEqual(host.confirmed, [55,55,55,55]);
  assert.deepEqual(host.players.map(p => p.score), [0,0,0,0]);
  for (const g of guests.slice(1)) {
    assert.equal(g.phase, 'roundOver');
    assert.equal(checksum(g.sim.state), checksum(host.sim.state));
    assert.deepEqual(g.sim.log, host.sim.log);
  }
});

test('published score waits for exact death tick and result, match rematch resets scores', () => {
  const net = room(), {host} = net;
  net.masks = [0,16];
  let held;
  net.filter = (id, out, m) => {
    if (!out && m.type === 'report' && m.tick === 55) {
      held = m;
      return false;
    }
    return true;
  };
  net.ready(2);
  net.until(() => host.phase === 'checking');
  net.advance(100);
  assert.equal(held.death, 55);
  assert.equal(host.phase, 'checking');
  assert.equal(host.players[0].score, 0);
  host.receive(1, held, net.now);
  host.receive(1, held, net.now);
  assert.equal(host.phase, 'roundOver');
  assert.equal(host.players[0].score, 1);
  net.filter = () => true;
  host.start(0, net.now);
  net.until(() => host.phase === 'matchOver');
  assert.equal(host.players[0].score, 2);
  host.start(9, net.now);
  assert.equal(host.round, 1);
  assert.deepEqual(host.players.map(p => p.score), [0,0]);
});

test('waits for missing input, ignores duplicates and pauses with an empty input queue', () => {
  const net = room(), {host, guests} = net;
  let held;
  net.filter = (id, out, m) => {
    if (!out && m.type === 'input' && m.tick === 2) {
      held = m;
      return false;
    }
    return true;
  };
  net.ready();
  net.until(() => held);
  net.advance(350);
  assert.equal(host.sim.state.tick, 1);
  host.receive(1, {...held, epoch:0}, net.now);
  host.receive(1, {...held, mask:127}, net.now);
  net.advance(50);
  assert.equal(host.sim.state.tick, 1);
  host.receive(1, held, net.now);
  host.receive(1, {...held, mask:16}, net.now);
  net.advance(100);
  assert.deepEqual(host.sim.log[1], [16,0]);
  guests[1].emit('pause', {value:true});
  net.advance(100);
  const tick = host.sim.state.tick;
  assert.equal(guests[1].phase, 'paused');
  net.advance(200);
  assert.equal(host.sim.state.tick, tick);
  assert.equal(host.input.size, 0);
  guests[1].emit('pause', {value:false});
  net.advance(300);
  assert.ok(host.sim.state.tick > tick);
});

test('corrupt RNG is repaired by replay, persistent disagreement voids the round', () => {
  const net = room(), {host, guests} = net;
  net.ready();
  net.until(() => guests[1].sim?.state.tick === 17);
  guests[1].sim.state.random(3);
  net.until(() => host.attempts === 1);
  net.advance(150);
  assert.equal(host.phase, 'countdown');
  assert.equal(host.sim.state.tick, 18);
  assert.equal(checksum(guests[1].sim.state), checksum(host.sim.state));
  net.until(() => guests[1].sim.state.tick === 35);
  guests[1].sim.state.random(3);
  net.until(() => host.phase === 'retry');
  assert.equal(host.sim, null);
  assert.deepEqual(host.players.map(p => p.score), [0,0]);
});

test('disconnect resumes by identity, expiry preserves earned scores and shrinks map', () => {
  const net = room(3), {host} = net;
  net.ready();
  net.until(() => host.sim.state.tick === 30);
  const hash = checksum(host.sim.state);
  host.disconnect(1, net.now);
  net.advance(1000);
  assert.equal(host.phase, 'offline');
  assert.equal(host.reconnect(1, net.now), true);
  net.advance(100);
  assert.equal(checksum(host.sim.state), hash);
  assert.equal(host.phase, 'countdown');
  host.players[2].score = 1;
  host.disconnect(1, net.now);
  net.advance(GRACE + 10);
  assert.equal(host.phase, 'retry');
  assert.equal(host.reconnect(1, net.now), false);
  host.start(4, net.now);
  net.advance(200);
  assert.equal(host.sim.state.width, 15);
  assert.deepEqual(host.sim.state.scores, [0,1]);
  assert.equal(net.guests[2].slot, 1);
  host.remove(2);
  assert.equal(host.phase, 'lobby');
  assert.equal(host.canStart, false);
});

test('a departure preserves lobby readiness and scorecard colours until the next round', () => {
  const net = room(4), {host, guests} = net;
  net.masks = [16,16,16,0];
  net.ready();
  net.until(() => host.phase === 'roundOver');
  assert.equal(host.sim.state.winner, 3);
  host.remove(1);
  net.advance(100);
  for (const s of [host, guests[2], guests[3]]) {
    assert.deepEqual(s.players.map(p => s.resultIds.indexOf(p.id)), [0,2,3]);
    assert.equal(s.players[2].score, 1);
  }
  host.start(11, net.now);
  net.advance(100);
  assert.deepEqual(guests[3].resultIds, [0,2,3]);
  assert.equal(guests[3].slot, 2);
  const lobby = room().host;
  lobby.receive(0, {v:VERSION, epoch:lobby.epoch, type:'ready', value:true}, 0);
  lobby.remove(1);
  assert.equal(lobby.players[0].ready, true);
  assert.equal(lobby.canStart, false);
});
