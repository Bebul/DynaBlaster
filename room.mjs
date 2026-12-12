import {createBattle, stepBattle} from './engine.mjs';

export const VERSION = 1;
export const TICK = 1000 * 65536 / 1193182;
export const GRACE = 15000;
export const defaults = {variant: 0, winsToMatch: 3, arenaSize: 'standard'};
export const delayFor = ping => ping == null ? 2 : Math.max(1, Math.min(4, Math.ceil((ping + 16) / TICK)));
// At 250 ms RTT up to two already-simulated host frames are still in flight
// when the guest prepares input. Bound the wire window separately.
const inputWindow = delay => delay === 4 ? 6 : delay;
const validMask = n => Number.isInteger(n) && n >= 0 && n <= 31;
const validOptions = o => o && [0, 1].includes(o.variant) && ['small', 'standard'].includes(o.arenaSize)
  && [1, 2, 3, 4, 5].includes(o.winsToMatch);

export function checksum(state) {
  const data = JSON.stringify({...state, random: state.random.stateKey(), danger: [...state.danger]});
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  return hash >>> 0;
}

// A replay also reconstructs each death tick. A reconnecting player can
// therefore confirm a hit even if the original acknowledgement was lost.
class Simulation {
  constructor(options, log = []) {
    this.options = options;
    this.state = createBattle(options);
    this.deaths = options.scores.map(() => null);
    this.log = [];
    for (const masks of log) this.step(masks);
  }

  step(masks) {
    stepBattle(this.state, masks);
    this.log.push(masks);
    for (const p of this.state.players) {
      if (p.status !== 'alive') this.deaths[p.id] ??= this.state.tick;
    }
  }

  needsReport() {
    return this.state.tick % 18 === 0 || this.deaths.includes(this.state.tick) || this.state.status !== 'playing';
  }

  report() {
    const {tick, status, winner} = this.state;
    return {tick, status, winner, hash: checksum(this.state)};
  }
}

function member(id) {
  return {id, ready: false, score: 0, ping: id === 0 ? 0 : null, offline: false};
}

// IDs belong to connections. Slot numbers are only assigned for one round
// and may change between rounds when a player leaves.
export class Host {
  constructor(send) {
    this.send = send;
    this.players = [member(0)];
    this.options = {...defaults};
    this.phase = 'lobby';
    this.epoch = this.round = this.nextId = this.stream = 0;
    this.deadlines = new Map();
    this.note = '';
  }

  emit(id, type, fields) {
    this.send(id, {v: VERSION, epoch: this.epoch, type, ...fields});
  }

  all(type, fields) {
    for (const p of this.players.slice(1)) if (!p.offline) this.emit(p.id, type, fields);
  }

  publish() {
    this.all('room', {players: this.players, options: this.options, phase: this.phase, stream: this.stream,
      note: this.note, round: this.round, countdown: this.countdown});
  }

  join() {
    if (this.phase !== 'lobby') return 'Zápas už začal.';
    if (this.players.length >= 4) return 'Místnost je plná.';
    const id = ++this.nextId;
    this.players.push(member(id));
    this.emit(id, 'welcome', {id});
    this.publish();
    return id;
  }

  configure(o) {
    if (this.phase !== 'lobby' || !validOptions(o)) return;
    this.epoch++;
    this.options = {...o};
    for (const p of this.players) p.ready = false;
    this.publish();
  }

  get canStart() {
    return this.players.length >= 2 && this.players.every(p => p.ready && !p.offline);
  }

  start(seed, now) {
    if (!this.canStart || !['lobby', 'roundOver', 'matchOver', 'retry'].includes(this.phase)) return;
    if (this.phase === 'matchOver') {
      this.round = 0;
      for (const p of this.players) p.score = 0;
    }
    if (this.phase !== 'retry') this.round++;
    const pings = this.players.slice(1).map(p => p.ping);
    this.delay = delayFor(pings.includes(null) ? null : Math.max(...pings));
    this.resultIds = this.players.map(p => p.id);
    this.sim = new Simulation({...this.options, seed, scores: this.players.map(p => p.score)});
    this.attempts = 0;
    this.paused = false;
    this.sync(now, true);
  }

  sync(now, initial = false) {
    if (!initial) this.sim = new Simulation(this.sim.options, this.sim.log);
    this.epoch++;
    this.phase = 'sync';
    this.note = initial ? 'Příprava kola' : 'Obnovuji společný stav';
    this.pending = new Map();
    this.input = new Map();
    this.confirmed = [this.sim.deaths[0]];
    this.nextInput = this.sim.state.tick + 1;
    this.expect(now);
    this.all('sync', {options: this.sim.options, log: this.sim.log, delay: this.delay,
      ids: this.players.map(p => p.id)});
    this.publish();
  }

  expect(now) {
    this.pending.set(this.sim.state.tick, {report: this.sim.report(), deaths: this.sim.deaths.slice(),
      waiting: new Set(this.players.slice(1).map(p => p.id)), since: now});
  }

  mismatch(now) {
    if (++this.attempts <= 1) this.sync(now);
    else this.cancel('Stav hry se neshoduje. Opakujte kolo bez bodu.');
  }

  cancel(note) {
    this.epoch++;
    this.sim = null;
    this.phase = 'retry';
    this.note = note;
    this.publish();
  }

  report(id, m, now) {
    const check = this.pending.get(m.tick);
    if (!check?.waiting.has(id)) return;
    const slot = this.players.findIndex(p => p.id === id);
    if (Object.keys(check.report).some(k => check.report[k] !== m[k]) || m.death !== check.deaths[slot]) {
      this.mismatch(now);
      return;
    }
    if (m.death !== null) this.confirmed[slot] = m.death;
    check.waiting.delete(id);
    if (!check.waiting.size) this.pending.delete(m.tick);
    if (this.pending.size) return;
    const {state, deaths} = this.sim;
    if (state.status !== 'playing') {
      if (!deaths.every((tick, i) => tick === null || this.confirmed[i] === tick)) return;
      this.players.forEach((p, i) => { p.score = state.scores[i]; });
      this.phase = state.status;
      this.note = '';
      this.publish();
    } else if (this.phase === 'sync') {
      this.phase = this.paused ? 'paused' : 'countdown';
      this.countdown = 3;
      this.until = now + 3000;
      this.note = '';
      this.publish();
    }
  }

  receive(id, m, now) {
    const p = this.players.find(p => p.id === id);
    if (!p || p.offline || m?.v !== VERSION || m.epoch !== this.epoch) return;
    if (m.type === 'ready' && this.phase === 'lobby') {
      p.ready = m.value === true;
      this.publish();
    } else if (m.type === 'pause' && ['playing', 'paused'].includes(this.phase)) {
      if (typeof m.value !== 'boolean' || this.paused === m.value) return;
      this.paused = m.value === true;
      if (this.paused) {
        this.stream++;
        this.input.clear();
        this.nextInput = this.sim.state.tick + 1;
      }
      this.phase = this.paused ? 'paused' : 'playing';
      this.nextTick = now + TICK;
      this.publish();
    } else if (m.type === 'report' && ['sync', 'playing', 'paused', 'checking'].includes(this.phase)) {
      this.report(id, m, now);
    } else if (m.type === 'mismatch' && ['playing', 'paused', 'checking', 'sync'].includes(this.phase)) {
      this.mismatch(now);
    } else if (m.type === 'input' && m.stream === this.stream && this.phase === 'playing') {
      this.queue(id, m.tick, m.mask);
    }
  }

  queue(id, tick, mask) {
    const current = this.sim.state.tick;
    if (!Number.isInteger(tick) || tick <= current || tick > current + inputWindow(this.delay) || !validMask(mask)) return;
    if (!this.input.has(tick)) this.input.set(tick, new Map());
    const inputs = this.input.get(tick);
    if (!inputs.has(id)) inputs.set(id, mask);
  }

  pump(now, mask) {
    for (const [id, end] of this.deadlines) if (now >= end) this.remove(id);
    if (this.phase === 'countdown') {
      const remaining = Math.max(0, Math.ceil((this.until - now) / 1000));
      if (remaining === this.countdown) return;
      this.countdown = remaining;
      if (!remaining) {
        this.phase = 'playing';
        this.nextTick = now + TICK;
      }
      this.publish();
    }
    if (!['playing', 'sync', 'checking', 'paused'].includes(this.phase)) return;
    for (const check of this.pending.values()) {
      if (now - check.since > 5000) return this.mismatch(now);
    }
    if (this.phase !== 'playing') return;
    const tick = this.sim.state.tick + 1;
    while (this.nextInput < tick + this.delay) this.queue(0, this.nextInput++, mask);
    if (now < this.nextTick) return;
    const inputs = this.input.get(tick);
    if (inputs?.size !== this.players.length) {
      if (now - this.nextTick > 5000) this.mismatch(now);
      return;
    }
    this.input.delete(tick);
    this.nextTick = Math.max(now, this.nextTick + TICK);
    const masks = this.players.map(p => inputs.get(p.id));
    this.sim.step(masks);
    if (this.sim.needsReport()) {
      this.confirmed[0] = this.sim.deaths[0];
      this.expect(now);
    }
    if (this.sim.state.status !== 'playing') this.phase = 'checking';
    this.all('frame', {tick, masks});
    if (this.phase === 'checking') this.publish();
    return this.sim.state.events;
  }

  disconnect(id, now) {
    const p = this.players.find(p => p.id === id);
    if (!id || !p || p.offline) return;
    p.offline = true;
    this.deadlines.set(id, now + GRACE);
    if (!['lobby', 'roundOver', 'matchOver', 'retry'].includes(this.phase)) this.phase = 'offline';
    this.publish();
  }

  reconnect(id, now) {
    const p = this.players.find(p => p.id === id);
    if (!p?.offline || now >= this.deadlines.get(id)) return false;
    this.deadlines.delete(id);
    p.offline = false;
    this.emit(id, 'welcome', {id});
    if (this.phase === 'offline' && !this.deadlines.size) this.sync(now);
    else {
      if (this.sim && ['roundOver', 'matchOver'].includes(this.phase)) {
        this.emit(id, 'sync', {options: this.sim.options, log: this.sim.log, delay: this.delay, ids: this.resultIds});
      }
      this.publish();
    }
    return true;
  }

  remove(id) {
    if (!id || !this.players.some(p => p.id === id)) return;
    this.players = this.players.filter(p => p.id !== id);
    this.deadlines.delete(id);
    if (this.players.length < 2 && this.phase !== 'lobby') {
      this.phase = 'lobby';
      this.round = 0;
      this.players[0] = member(0);
      this.sim = null;
      this.epoch++;
      this.note = 'Čekáme na dalšího hráče.';
    } else if (!['lobby', 'roundOver', 'matchOver', 'retry'].includes(this.phase)) {
      return this.cancel('Hráč odešel. Kolo se opakuje bez bodu.');
    }
    this.publish();
  }
}

export class Guest {
  constructor(send) {
    this.send = send;
    this.phase = 'connecting';
    this.players = [];
    this.epoch = 0;
  }

  emit(type, fields) {
    this.send({v: VERSION, epoch: this.epoch, type, ...fields});
  }

  report() {
    this.emit('report', {...this.sim.report(), death: this.sim.deaths[this.slot]});
  }

  receive(m) {
    if (m?.v !== VERSION || !Number.isInteger(m.epoch) || m.epoch < this.epoch) return;
    if (m.type === 'welcome') this.id = m.id;
    if (m.type === 'room') {
      if (this.stream !== m.stream && this.sim) {
        this.nextInput = this.sim.state.tick + 1;
        this.nextSample = null;
      }
      this.stream = m.stream;
      this.epoch = m.epoch;
      this.players = m.players;
      this.options = m.options;
      this.phase = m.phase;
      this.note = m.note;
      this.round = m.round;
      this.countdown = m.countdown;
      if (['lobby', 'retry'].includes(this.phase)) this.sim = null;
    } else if (m.type === 'sync') {
      if (this.sim && m.epoch === this.syncEpoch && this.phase !== 'offline') return;
      if (!validOptions(m.options) || !Array.isArray(m.ids) || !m.ids.includes(this.id) ||
          m.ids.length < 2 || m.ids.length > 4 || !Array.isArray(m.options.scores) ||
          m.options.scores.length !== m.ids.length || !m.options.scores.every(value =>
            Number.isInteger(value) && value >= 0 && value < m.options.winsToMatch) ||
          !Number.isInteger(m.options.seed) || m.options.seed < 0 || m.options.seed > 255 ||
          !Array.isArray(m.log) || m.log.length > 4400 || ![1,2,3,4].includes(m.delay) ||
          !m.log.every(row => Array.isArray(row) && row.length === m.ids.length && row.every(validMask))) return;
      this.phase = 'sync';
      this.epoch = this.syncEpoch = m.epoch;
      this.resultIds = [...m.ids];
      this.slot = m.ids.indexOf(this.id);
      this.sim = new Simulation(m.options, m.log);
      this.delay = m.delay;
      this.nextInput = this.sim.state.tick + 1;
      this.nextSample = null;
      this.report();
    } else if (m.type === 'frame' && this.sim && m.epoch === this.epoch && this.phase === 'playing') {
      if (m.tick <= this.sim.state.tick) return;
      if (m.tick !== this.sim.state.tick + 1 || !Array.isArray(m.masks) ||
          m.masks.length !== this.sim.state.players.length || !m.masks.every(validMask)) {
        this.emit('mismatch');
        return;
      }
      this.sim.step(m.masks);
      if (this.sim.needsReport()) this.report();
      return this.sim.state.events;
    }
  }

  pump(now, mask) {
    if (this.phase !== 'playing' || !this.sim) return;
    // At 250 ms RTT even four steps cannot cover a complete return trip.
    // Sample on the local clock while the host's ordered frames are in flight.
    this.nextSample ??= now - (this.delay - 1) * TICK;
    while (this.nextInput <= this.sim.state.tick + inputWindow(this.delay) &&
           (this.nextInput <= this.sim.state.tick + this.delay || now >= this.nextSample)) {
      this.emit('input', {tick: this.nextInput++, mask, stream: this.stream});
      this.nextSample += TICK;
    }
    this.nextSample = Math.max(this.nextSample, now);
  }
}
