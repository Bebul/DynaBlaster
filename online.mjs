import {createBattle} from './engine.mjs';
import {connect, isLanAddress, SHARED_LAN} from './network.mjs';
import {VERSION, TICK} from './room.mjs';

const $ = id => document.getElementById(id);
const finished = phase => ['roundOver', 'matchOver'].includes(phase);
const options = () => ({
  arenaSize: $('arena').value, winsToMatch: Number($('target').value), variant: Number($('variant').value),
});

export function setupOnline({renderer, effect, activateAudio, silence, newSeed, keys}) {
  const canvas = $('game'), play = $('play'), ready = $('ready'), sound = $('sound');
  const lan = $('lan'), address = $('lan-ip');
  const relay = document.body.hasAttribute('data-relay');
  const settings = document.querySelector('.settings');
  const controls = $('controls');
  controls.before(settings);
  document.body.classList.add('online');
  document.title = 'Dyna Blaster · Online';
  $('subtitle').textContent = 'Každý hráč na vlastním počítači';
  $('mode').textContent = 'Battle · Online';
  if (relay) {
    document.title = 'Dyna Blaster · LAN';
    $('mode').textContent = 'Battle · LAN';
    $('online-link').textContent = 'LAN pro 2–4';
    $('subtitle').textContent = 'Hra po domácí síti';
    $('quick-lan').hidden = false;
    $('create-room').classList.remove('primary');
    $('create-room').textContent = 'Založit místnost s kódem';
  }
  canvas.setAttribute('aria-label', 'Online aréna pro dva až čtyři hráče');
  document.querySelectorAll('.player, #demo').forEach(el => { el.hidden = true; });
  document.querySelector('label[for="arena"]').hidden = $('arena').hidden = false;
  $('online-keys').hidden = false;
  controls.querySelector('.meta').lastChild.textContent = ' odejít';
  $('pause-hint').innerHTML = '<kbd>P</kbd> společná pauza <i>·</i> ';
  document.querySelector('footer span').textContent = relay
    ? 'Na všech počítačích otevřete ' + location.host + '. První hráč je hostitel. Až budou všichni připravení, spustí zápas.'
    : 'Hostitel sdílí kód s přáteli. Až budou všichni připravení, spustí zápas. Pro dva hráče má aréna vždy 15 × 13 polí.';
  let connection, panel, lastPhase, lastState, lastTick, resultStart, lastResultTick, loop;
  let muted = false;

  function onDiagnostics(text) {
    $('rtc-stats').textContent = text;
    $('rtc-report').hidden = !text;
  }

  function reset(reason) {
    clearInterval(loop);
    connection = panel = lastPhase = lastState = undefined;
    keys.clear();
    silence();
    $('entry').hidden = false;
    lan.hidden = relay;
    $('lan-apply').hidden = true;
    if (!reason) {
      onDiagnostics('');
      lan.open = false;
      address.value = '';
    }
    document.querySelector('footer').hidden = false;
    $('room').hidden = $('leave').hidden = settings.hidden = play.hidden = sound.hidden = true;
    $('variant').disabled = $('target').disabled = $('arena').disabled = true;
    $('round').textContent = '2–4 hráči';
    $('status').textContent = reason || (relay ? 'Zápas po LAN' : 'Online zápas');
    $('target').value = '3';
    $('variant').value = '0';
    $('arena').value = 'standard';
    renderer.render(createBattle({playerCount: 4, seed: 0}));
  }

  function send(type, value) {
    if (!connection) return;
    const {session: s, hosting} = connection;
    if (hosting) s.receive(0, {v: VERSION, epoch: s.epoch, type, value}, performance.now());
    else s.emit(type, {value});
    canvas.focus({preventScroll: true});
  }

  function roster(s) {
    const rows = s.players.map((p, index) => {
      // Scorecards retain the completed round's slots until the next start.
      const i = finished(s.phase) ? s.resultIds.indexOf(p.id) : index;
      const row = document.createElement('div'), icon = document.createElement('canvas');
      const info = document.createElement('div'), label = document.createElement('strong');
      const detail = document.createElement('small'), score = document.createElement('span');
      icon.width = 20;
      icon.height = 22;
      renderer.portrait(icon, i);
      const mine = p.id === (s.id ?? 0);
      row.classList.toggle('mine', mine);
      label.textContent = 'Hráč ' + (i + 1) + (mine ? ' · ty' : '') + (i === 0 ? ' · hostitel' : '');
      const ping = i === 0 ? '' : ' · ' + (p.ping === null ? 'měřím…' : p.ping + ' ms');
      detail.textContent = p.offline ? 'Odpojen' : (p.ready ? 'Připraven' : 'Čeká') + ping;
      info.append(label, detail);
      score.textContent = p.score + ' / ' + s.options.winsToMatch;
      row.append(icon, info, score);
      return row;
    });
    $('roster').replaceChildren(...rows);
  }

  function showPanel(s, hosting) {
    const {phase, players, sim, note, countdown, round} = s;
    const fingerprint = JSON.stringify([phase, players, s.options, note, countdown, round]);
    if (fingerprint === panel) return;
    panel = fingerprint;
    const lobby = phase === 'lobby';
    document.querySelector('footer').hidden = !lobby;
    const offline = phase === 'offline' || players.some(p => p.offline);
    const mine = players.find(p => p.id === (s.id ?? 0));
    const winner = sim?.state.winner;
    const waiting = players.length < 2 ? 'Čekáme na soupeře' :
      players.every(p => p.ready) ? (hosting ? 'Všichni připraveni' : 'Čekáme na hostitele') : 'Čekáme na připravenost';
    $('status').textContent = offline ? 'Výpadek spojení · čekáme až 15 s' : ({
      lobby: waiting, sync: note, countdown: 'Začínáme za ' + countdown, playing: 'Zápas probíhá',
      paused: 'Společná pauza', checking: 'Potvrzujeme výsledek', retry: note,
      roundOver: winner === null ? 'Remíza' : 'Hráč ' + (winner + 1) + ' vyhrál kolo',
      matchOver: 'Hráč ' + (winner + 1) + ' vyhrál zápas',
    })[phase];
    $('round').textContent = lobby ? players.length + ' / 4 hráčů' : 'Kolo ' + round;
    $('room').hidden = false;
    lan.hidden = true;
    const shared = relay && connection.name === SHARED_LAN;
    $('code-label').textContent = shared ? 'Společná hra bez kódu' : 'Kód místnosti';
    $('code').textContent = shared ? '' : connection.name;
    roster(s);
    ready.hidden = !lobby;
    ready.textContent = mine?.ready ? 'Zrušit připravenost' : 'Jsem připraven';
    ready.setAttribute('aria-pressed', String(mine?.ready ?? false));
    const canPause = ['playing', 'paused'].includes(phase);
    play.hidden = !canPause && !(hosting && (lobby || finished(phase) || phase === 'retry'));
    play.disabled = offline || (!canPause && !s.canStart) ||
      (phase === 'matchOver' && performance.now() - resultStart < 90 * TICK);
    play.textContent = ({
      lobby: 'Spustit zápas', paused: 'Pokračovat', playing: 'Pozastavit',
      roundOver: 'Další kolo', matchOver: 'Odveta', retry: 'Opakovat kolo',
    })[phase] ?? '';
    settings.hidden = !lobby;
    $('variant').value = s.options.variant;
    $('target').value = s.options.winsToMatch;
    $('arena').value = players.length <= 2 ? 'small' : s.options.arenaSize;
    $('variant').disabled = $('target').disabled = !hosting;
    $('arena').disabled = !hosting || players.length <= 2;
    if (lobby || phase === 'retry') {
      const preview = JSON.stringify([players.length, s.options]);
      if (preview !== lastState) {
        renderer.render(createBattle({...s.options, scores: players.length < 2 ? [0, 0] : players.map(p => p.score)}));
        lastState = preview;
      }
    }
  }

  function mask() {
    const [main, second] = keys.masks();
    return main | (second & 16);
  }

  function update() {
    const {session: s, hosting, connected} = connection;
    const now = performance.now();
    const events = s.pump(now, mask());
    if (events && !muted) effect(events);
    if (!connected || s.phase === 'connecting' || !s.options) {
      const progress = connection.progress();
      if ($('status').textContent !== progress) $('status').textContent = progress;
      return;
    }
    if (s.phase !== lastPhase) {
      lastPhase = s.phase;
      if (s.phase !== 'playing') {
        keys.clear();
        silence();
      }
      resultStart = now;
      lastResultTick = undefined;
      if (s.phase === 'playing') canvas.focus({preventScroll: true});
    }
    showPanel(s, hosting);
    const state = s.sim?.state;
    if (!state) return;
    if (finished(s.phase)) {
      const tick = Math.floor((now - resultStart) / TICK);
      if (s.phase === 'matchOver' && hosting && tick >= 90 && s.canStart) play.disabled = false;
      if (tick !== lastResultTick) renderer.results(state, tick);
      lastResultTick = tick;
    } else if (state !== lastState || state.tick !== lastTick) {
      // The simulation may already know the result. The scoreboard only
      // changes once every peer has confirmed it and its own death tick.
      renderer.render({...state, scores: s.sim.options.scores});
      lastState = state;
      lastTick = state.tick;
    }
  }

  async function enter(roomCode, lanAddress, shared = false) {
    activateAudio();
    onDiagnostics('');
    lan.hidden = relay || !roomCode;
    $('entry').hidden = true;
    $('status').textContent = 'Připojuji…';
    try {
      connection = await connect({roomCode, shared, onDiagnostics, onClose(reason, type) {
        if (shared && !roomCode && type === 'unavailable-id') {
          clearInterval(loop);
          connection = undefined;
          $('leave').hidden = true;
          return enter(SHARED_LAN, '', true);
        }
        reset(reason);
      }, onEvents(state) {
        if (!muted) effect(state.events);
        connection.session.pump(performance.now(), mask());
      }});
      if (lanAddress) connection.setLanAddress(lanAddress);
      $('lan-apply').hidden = connection.hosting;
      $('leave').hidden = sound.hidden = sound.disabled = false;
      $('leave').textContent = connection.hosting ? 'Ukončit místnost' : 'Odejít';
      loop = setInterval(update, 10);
    } catch (error) {
      console.error(error);
      reset(relay ? 'Nelze načíst místní hru. Obnovte stránku.' :
        'Online režim nelze načíst. Spusťte npm ci a ověřte podporu WebRTC.');
    }
  }

  $('create-room').onclick = () => enter();
  if (relay) $('quick-play').onclick = () => enter(undefined, '', true);
  function readAddress() {
    const value = address.value.trim();
    address.setCustomValidity(isLanAddress(value) ? '' : 'Zadej soukromou IPv4 adresu, například 192.168.1.10.');
    return address.reportValidity() ? value : null;
  }
  address.oninput = () => address.setCustomValidity('');
  $('lan-form').onsubmit = event => {
    event.preventDefault();
    if (!connection) return $('join').requestSubmit();
    const value = readAddress();
    if (value) connection.setLanAddress(value);
  };
  $('join').onsubmit = event => {
    event.preventDefault();
    const code = $('room-code').value.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) $('status').textContent = 'Zadej platný šestimístný kód.';
    else {
      const value = lan.open && address.value.trim() ? readAddress() : '';
      if (value !== null) enter(code, value);
    }
  };
  $('leave').onclick = () => connection.leave();
  ready.onclick = () => send('ready', ready.getAttribute('aria-pressed') !== 'true');
  settings.onchange = () => {
    if (!connection?.hosting || !connection.connected) return;
    const s = connection.session;
    s.configure({...options(), arenaSize: $('arena').disabled ? s.options.arenaSize : $('arena').value});
  };
  play.onclick = () => {
    const {session: s, hosting} = connection;
    if (s.phase === 'playing' || s.phase === 'paused') send('pause', s.phase === 'playing');
    else if (hosting) s.start(newSeed(), performance.now());
    canvas.focus({preventScroll: true});
  };
  sound.onclick = () => {
    muted = !muted;
    if (muted) silence();
    else activateAudio();
    sound.setAttribute('aria-pressed', String(!muted));
    sound.textContent = muted ? 'Zvuk vypnut' : 'Zvuk zapnut';
    canvas.focus({preventScroll: true});
  };
  window.addEventListener('keydown', e => {
    if (!connection || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select')) return;
    if (!e.repeat && e.code === 'Escape') return connection.leave();
    if (e.target.closest?.('button, a') && ['Space','Enter'].includes(e.code)) return;
    const phase = connection.session.phase;
    if (!e.repeat && e.code === 'KeyP' && ['playing', 'paused'].includes(phase)) play.click();
    if (phase === 'playing' && (e.code.startsWith('Arrow') || ['Insert', 'Space', 'Numpad0'].includes(e.code))) {
      e.preventDefault();
      if (!e.repeat) keys.set(e.code, true);
    }
    if (finished(phase) && !e.repeat && ['Insert', 'Space', 'Enter', 'Numpad0'].includes(e.code) && connection.hosting) {
      e.preventDefault();
      play.click();
    }
  });
  window.addEventListener('keyup', e => keys.set(e.code, false));
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      keys.clear();
      if (connection?.session.phase === 'playing') send('pause', true);
    }
  });
  reset();
}
