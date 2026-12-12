import { loadAssets } from './assets.mjs';
import { createBattle, createDemo, stepBattle } from './engine.mjs';
import { createKeyboard } from './keyboard.mjs';
import { createRenderer, drawCastle } from './renderer.mjs';
import { createCampaign, advanceCampaign, stepCampaign } from './campaign.mjs';
import { createWorldRenderer } from './world-renderer.mjs';
import { decodePassword, encodePassword } from './password.mjs';

const byId = id => document.getElementById(id);
const canvas = byId('game');
const play = byId('play');
const demo = byId('demo');
const sound = byId('sound');
const target = byId('target');
const variant = byId('variant');
const solo = new URLSearchParams(location.search).get('mode') === 'solo';
const online = new URLSearchParams(location.search).get('mode') === 'online';
const keys = createKeyboard(solo);
const interval = 1000 * 65536 / 1193182; // BIOS INT 1Ch.
const worldNames = ['První svět', 'Druhý svět', 'Třetí svět'];
const cabinet = document.querySelector('.cabinet');
const fullscreen = byId('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement === cabinet) await document.exitFullscreen();
    else await cabinet.requestFullscreen();
  } catch {
    fullscreen.textContent = 'Zkusit celou obrazovku znovu';
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement === cabinet ? 'Ukončit celou obrazovku' : 'Celá obrazovka';
  canvas.focus({preventScroll: true});
});
// Leave Esc to the browser before the game or the online room handles it.
window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && document.fullscreenElement === cabinet) event.stopImmediatePropagation();
}, true);
byId(solo ? 'solo-link' : online ? 'online-link' : 'battle-link').setAttribute('aria-current', 'page');
if (solo) {
  document.title = 'Dyna Blaster · Kampaň';
  byId('subtitle').textContent = 'Kampaň pro jednoho hráče';
  canvas.setAttribute('aria-label', 'Herní plocha kampaně');
  document.querySelectorAll('.battle-only').forEach(el => { el.hidden = true; });
  document.querySelectorAll('.solo-only').forEach(el => { el.hidden = false; });
  document.querySelector('footer span').textContent = 'Znič nepřátele, odkryj východ pod cihlou a vstup do něj. V poslední etapě tě čeká boss.';
  demo.hidden = true;
}

function setup(assets) {
  const renderer = solo ? createWorldRenderer(canvas, assets) : createRenderer(canvas, assets);
  renderer.portrait(byId('portrait1'), 0);
  if (!solo) renderer.portrait(byId('portrait2'), 1);
  drawCastle(byId('castle'), assets.title);
  let state, phase, replay, round, previous = 0, elapsed = 0;
  let audio, enabled = true, voice;

  function activateAudio() {
    if (!enabled) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* The game also runs on browsers without an audio output. */ }
  }
  function silence() {
    if (voice) { try { voice.stop(); } catch {} voice = null; }
  }
  function effect(events) {
    if (!enabled || audio?.state !== 'running') return;
    const address = events.includes('death') ? 0x7068 : events.includes('blast') ? 0x708e :
      events.includes('pickup') ? 0x707e : 0;
    if (!address) return;
    silence();
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = 'square';
    gain.gain.value = 0.045;
    oscillator.connect(gain).connect(audio.destination);
    let time = audio.currentTime;
    for (let cursor = address, divisor; (divisor = assets.word(cursor)); cursor += 2) {
      oscillator.frequency.setValueAtTime(1193182 / divisor, time);
      time += interval / 1000;
    }
    oscillator.start();
    oscillator.stop(time);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    voice = oscillator;
  }

  const newSeed = () => crypto.getRandomValues(new Uint8Array(1))[0];
  if (online) {
    return import('./online.mjs').then(({setupOnline}) =>
      setupOnline({renderer, effect, activateAudio, silence, newSeed, keys}));
  }
  function fresh(scores) {
    const seed = newSeed();
    return createBattle({seed, variant: Number(variant.value), winsToMatch: Number(target.value), scores});
  }
  function setPhase(next) {
    phase = next;
    keys.clear();
    previous = 0;
    elapsed = 0;
    if (phase !== 'playing') silence();
    if (solo) {
      const stage = 'Etapa ' + state.world + '–' + state.stage;
      const boss = state.stage === 8;
      const [status, action] = {
        ready: ['První svět', 'Začít kampaň'],
        worldIntro: [worldNames[state.world - 1], 'Přeskočit mapu'],
        stageIntro: [stage, 'Přeskočit úvod'],
        playing: [boss ? 'Souboj s bossem' : stage, 'Pozastavit'],
        paused: ['Pauza', 'Pokračovat'],
        lifeLost: ['Ztráta života', 'Zkusit etapu znovu'],
        continue: ['Životy vyčerpány', 'Pokračovat (' + state.continues + ')'],
        gameOver: ['Konec hry', 'Nová kampaň'],
        worldClear: [worldNames[state.world - 1] + ' dokončen', 'Nová kampaň'],
      }[phase];
      byId('mode').textContent = 'Kampaň';
      byId('round').textContent = stage;
      byId('status').textContent = status;
      play.textContent = action;
      play.hidden = phase === 'playing' && boss;
      byId('pause-hint').hidden = play.hidden || phase === 'stageIntro' || phase === 'worldIntro';
      play.disabled = false;
      sound.disabled = false;
      byId('password-form').hidden = phase !== 'ready';
      const checkpoint = byId('checkpoint');
      checkpoint.hidden = phase !== 'continue' && phase !== 'gameOver';
      if (!checkpoint.hidden) checkpoint.textContent = 'Heslo pro návrat do etapy: ' +
        encodePassword(assets, state.stage, state.checkpoint, state.random(2), state.random(8), state.world).toUpperCase();
      if (phase === 'worldIntro') renderer.worldCard(state.world, 0);
      else if (phase === 'stageIntro') renderer.stageCard(state.stage, state.world);
      else renderer.render(state);
      return;
    }
    let status, action;
    switch (phase) {
      case 'ready': status = 'Připraveno ke hře'; action = 'Hrát zápas'; break;
      case 'playing': status = replay ? 'Přehrávání dema' : 'Zápas probíhá'; action = 'Pozastavit'; break;
      case 'paused': status = 'Pauza'; action = 'Pokračovat'; break;
      default:
        status = state.winner === null ? 'Remíza' :
          'Hráč ' + (state.winner + 1) + (replay || phase === 'matchOver' ? ' vyhrál zápas' : ' vyhrál kolo');
        action = replay || phase === 'matchOver' ? 'Nový zápas' : 'Další kolo';
    }
    byId('status').textContent = status;
    byId('mode').textContent = replay ? 'Demo · DOS' : 'Battle';
    byId('round').textContent = replay ? '4 hráči' : 'Kolo ' + round;
    play.textContent = action;
    play.disabled = phase === 'matchOver';
    demo.textContent = replay ? 'Zpět do hry' : 'Přehrát demo';
    demo.disabled = !replay && !['ready','matchOver'].includes(phase);
    sound.disabled = false;
    target.disabled = replay || !['ready','matchOver'].includes(phase);
    variant.disabled = target.disabled;
    if (phase === 'roundOver' || phase === 'matchOver') renderer.results(state, 0);
    else renderer.render(state);
  }
  function startSolo(options) {
    const highScore = state?.highScore ?? 0;
    state = createCampaign(assets, {seed: newSeed(), ...options});
    state.highScore = highScore;
  }
  function menu() {
    replay = false;
    round = 1;
    if (solo) {
      startSolo();
      byId('password-feedback').textContent = '';
      byId('password').value = '';
    } else state = fresh([0, 0]);
    setPhase('ready');
  }
  function focusGame() { canvas.focus({preventScroll: true}); }
  function primary() {
    if (phase === 'matchOver' && play.disabled) return;
    activateAudio();
    if (phase === 'playing') {
      if (!solo || state.stage !== 8) setPhase('paused');
    } else if (phase === 'worldIntro') setPhase('stageIntro');
    else if (solo && (phase === 'paused' || phase === 'stageIntro')) setPhase('playing');
    else if (solo) {
      if (phase === 'worldClear' || phase === 'gameOver') menu();
      else if (phase !== 'ready') advanceCampaign(state);
      setPhase('stageIntro');
    }
    else {
      if (phase === 'matchOver' || (replay && phase === 'roundOver')) menu();
      if (phase === 'roundOver') { round++; state = fresh(state.scores.slice()); }
      if (phase === 'ready') state.winsToMatch = Number(target.value);
      setPhase('playing');
    }
    focusGame();
  }
  play.addEventListener('click', primary);
  byId('password-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!solo || phase !== 'ready') return;
    const options = decodePassword(assets, byId('password').value);
    if (!options) {
      byId('password-feedback').textContent = 'Zadej platné osmipísmenné heslo z prvních tří světů.';
      return;
    }
    activateAudio();
    startSolo(options);
    setPhase(state.world > 1 && state.stage === 1 ? 'worldIntro' : 'stageIntro');
    focusGame();
  });
  variant.addEventListener('change', () => { if (phase === 'ready') menu(); });
  canvas.addEventListener('click', () => {
    if (phase !== 'playing') primary();
    else focusGame();
  });
  demo.addEventListener('click', () => {
    activateAudio();
    if (replay) menu();
    else { replay = true; state = createDemo(assets.demo); setPhase('playing'); }
    focusGame();
  });
  sound.addEventListener('click', () => {
    enabled = !enabled;
    if (!enabled) silence(); else activateAudio();
    sound.setAttribute('aria-pressed', String(enabled));
    sound.textContent = enabled ? 'Zvuk zapnut' : 'Zvuk vypnut';
    focusGame();
  });
  function keyboard(event, down) {
    const code = event.code;
    if (!down) {
      keys.set(code, false);
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
    if (event.target.closest?.('button, a') && (code === 'Enter' || code === 'Space')) return;
    if (!event.repeat) {
      if (phase === 'matchOver' && ['Space', 'Insert', 'Numpad0'].includes(code)) {
        event.preventDefault();
        primary();
        return;
      }
      if (phase === 'worldIntro' && keys.handles(code)) { event.preventDefault(); primary(); return; }
      if (code === 'Escape' && phase !== 'ready') { event.preventDefault(); menu(); focusGame(); return; }
      if ((code === 'KeyP' && (phase === 'playing' || phase === 'paused')) ||
          (code === 'Enter' && phase !== 'playing')) { event.preventDefault(); primary(); return; }
    }
    if (!replay && phase === 'playing' && keys.handles(code)) {
      event.preventDefault();
      keys.set(code, true);
    }
  }
  window.addEventListener('keydown', event => keyboard(event, true));
  window.addEventListener('keyup', event => keyboard(event, false));
  function suspend() {
    keys.clear();
    if (phase === 'playing') setPhase('paused');
  }
  window.addEventListener('blur', suspend);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  function frame(now) {
    if (phase === 'stageIntro' || phase === 'worldIntro') {
      const lastTick = Math.floor(elapsed / interval);
      if (previous) elapsed += Math.min(now - previous, 250);
      previous = now;
      const tick = Math.floor(elapsed / interval);
      if (phase === 'stageIntro' && tick >= 18) setPhase('playing');
      else if (phase === 'worldIntro' && tick >= 108) setPhase('stageIntro');
      else if (phase === 'worldIntro' && tick !== lastTick) renderer.worldCard(state.world, tick);
    } else if (phase === 'playing') {
      if (previous) elapsed += Math.min(now - previous, 250);
      previous = now;
      let dirty = false;
      while (elapsed >= interval && phase === 'playing') {
        elapsed -= interval;
        if (solo) stepCampaign(state, keys.masks()[0]);
        else stepBattle(state, keys.masks());
        effect(state.events);
        dirty = true;
        // CS:56C1 proceeds straight to the next stage or the new world's map.
        const nextWorld = solo && state.status === 'worldClear' && state.world < worldNames.length;
        if (state.status === 'stageClear' || nextWorld) {
          advanceCampaign(state);
          setPhase(nextWorld ? 'worldIntro' : 'stageIntro');
        } else if (state.status !== 'playing') setPhase(state.status);
      }
      if (dirty && phase === 'playing') renderer.render(state);
    } else if (!solo && (phase === 'roundOver' || phase === 'matchOver')) {
      const before = Math.floor(elapsed / interval);
      if (previous) elapsed += now - previous;
      previous = now;
      const tick = Math.floor(elapsed / interval);
      if (tick !== before) renderer.results(state, tick);
      if (phase === 'matchOver' && tick >= 90) play.disabled = false;
    }
    requestAnimationFrame(frame);
  }
  menu();
  requestAnimationFrame(frame);
  navigator.keyboard?.getLayoutMap?.().then(layout => {
    byId('key-left').textContent = (layout.get('KeyZ') || 'Z').toUpperCase();
  }).catch(() => {});
}

loadAssets().then(setup).catch(error => {
  byId('status').textContent = 'Grafiku se nepodařilo načíst. Spusťte hru přes npm start a obnovte stránku.';
  console.error(error);
});
