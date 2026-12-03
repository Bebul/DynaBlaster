import { cellOf, makeState, pickRandomCell, placeBomb, randomSource, updateBlocks, updateBombs, updateDeaths, walk } from './engine.mjs';
import {
  campaignEnemyContact, initCampaignEnemies, randomCampaignFloor, spawnCampaignEnemy, updateCampaignEnemies,
} from './campaign-enemies.mjs';

const LAST_WORLD = 3;

// CS:5462 copies the whole 440-byte template before CS:32BD draws positions.
// The random moduli include the right/bottom endpoints, even on shorter maps.
export function campaignLayout(assets, stage, random, world = 1) {
  if (!Number.isInteger(world) || world < 1 || world > LAST_WORLD) throw new RangeError('Neznámý svět.');
  if (!Number.isInteger(stage) || stage < 1 || stage > 8) throw new RangeError('Neznámá etapa.');
  const {word, byte} = assets;
  const worldRecord = word(0x4fbc + 2 * world);
  const record = word(worldRecord + 2 + stage * 2);
  const shape = word(record);
  const width = shape === 1 ? 31 : 15, height = shape === 2 ? 29 : 13;
  const template = word(0x4fb6 + shape * 2);
  const buffer = Array.from({length: 440}, (_, i) => String.fromCharCode(byte(template + i)));
  function replaceBrick(symbol) {
    const index = pickRandomCell(random, () => random(height + 1) * width + random(width + 1),
      cell => buffer[cell] === 'E', width * height);
    if (index === null) throw new RangeError('V šabloně etapy chybí požadovaná cihla.');
    buffer[index] = symbol;
    return index;
  }
  const openings = word(record + 2);
  for (let n = 0; n < openings; n++) replaceBrick('.');
  const bonus = word(record + 4), exit = word(record + 6);
  const hiddenBonusCell = bonus === 0xffff ? null : replaceBrick(String.fromCharCode(bonus));
  if (exit !== 0xffff) replaceBrick(String.fromCharCode(exit));
  const groups = [];
  for (let p = record + 8; word(p) > 0 && word(p) < 0x8000; p += 4) {
    groups.push([word(p), word(p + 2)]);
  }
  const borders = new Set();
  for (let p = 0x4fa0; byte(p) !== 0xff; p++) borders.add(String.fromCharCode(byte(p)));
  const initialMap = buffer.slice(0, width * height);
  return {
    world, stage, width, height, shape, initialMap, groups, hiddenBonusCell,
    map: initialMap.map(symbol => borders.has(symbol) ? '*' : symbol),
    bricksRemaining: word(0x34b6 + shape * 2) - openings,
  };
}

function blockRules({word}) {
  const blockFrames = {}, revealed = {};
  for (const symbol of 'EFGHIJKLMU') {
    const record = 0x3a80 + 4 * (symbol.charCodeAt(0) - 65);
    const frames = [];
    for (let p = word(record + 2); word(p) !== 0xffff; p += 2) frames.push(word(p));
    blockFrames[symbol] = frames;
    revealed[symbol] = String.fromCharCode(word(record));
  }
  return {blockFrames, revealed};
}

function startStage(state, stage, equipment, world = state.world) {
  const layout = campaignLayout(state.assets, stage, state.random, world);
  // CS:53F0 restores the spawn position but keeps the low bytes at +04/+06.
  const {remainderX = 0, remainderY = 0} = state.players?.[0] ?? {};
  const common = makeState(layout.map, [0], 1, state.random, 0);
  Object.assign(state, common, layout, {
    mode: 'campaign', secondsRemaining: 240, clockTicks: 0, cameraX: 0, cameraY: 0,
    exitSprites: [], boss: null, hasKilledEnemy: stage === 8, idleTicks: 0xca8,
    checkpoint: {...equipment}, timeout: false, exitReady: false,
  });
  Object.assign(state.players[0], equipment, {remainderX, remainderY});
  initCampaignEnemies(state, layout.groups);
  state.waterSprite = waterAtFeet(state, 0);
  return state;
}

// CS:3DE2 draws the water after the hero and before the ordinary contact
// checks. DS:3A5D records the movement key even when the way ahead is blocked.
function waterAtFeet(state, mask) {
  const p = state.players[0];
  if (state.world !== 3 || p.status !== 'alive' || ((p.abilities & 8) && !(state.tick & 2))) return null;
  const {word} = state.assets;
  const frame = (mask & 15 ? 0x41b9 : 0x41a9) + (state.tick & 12);
  return {
    x: p.x - 8, y: p.y + 1, offset: word(frame), segment: word(frame + 2),
    width: 4 * word(0x41ed), height: word(0x41ef),
  };
}

export function createCampaign(assets, {seed = 0, world = 1, stage = 1, equipment = {}} = {}) {
  const state = {
    assets, random: randomSource(seed), ...blockRules(assets),
    lives: 2, continues: 3, highScore: 0, score: 0,
  };
  // CS:42D8 and 4374. The last two bricks can reveal extra score items.
  state.onHitBrick = (cell, symbol) => {
    if (symbol === 'U' && state.bricksRemaining === 1) placeScoreItem(state, 's');
    if (state.bricksRemaining === 2 && !state.hasKilledEnemy) placeScoreItem(state, 'o');
    state.bricksRemaining--;
    if (cell === state.hiddenBonusCell) state.hiddenBonusCell = null;
  };
  state.onHitExit = cell => {
    if (state.players[0].status === 'exiting') return;
    const type = [9, 5, 3, 4][state.random(4)];
    for (let i = 0; i < 4; i++) spawnCampaignEnemy(state, type, cell);
  };
  const {capacity = 1, range = 1, speed = 0x240} = equipment;
  return startStage(state, stage, {capacity, range, speed, abilities: 0}, world);
}

function placeScoreItem(state, symbol) {
  const cell = randomCampaignFloor(state);
  if (cell !== null) state.map[cell] = symbol;
}

function pickup(state, p) {
  const cell = cellOf(p.x, p.y, state.width);
  const symbol = state.map[cell];
  state.exitReady = symbol === 'u' && state.enemies.every(enemy => enemy.status !== 'alive');
  switch (symbol) {
    case 'f': p.range++; break;
    case 'g': p.capacity++; break;
    case 'h': p.abilities |= 4; break;
    case 'i': p.speed = Math.min(0x3c0, p.speed + 0xc0); break;
    case 'j': p.abilities |= 2; break;
    case 'k': p.abilities |= 1; break;
    case 'l': p.abilities |= 8; break;
    case 'm': state.lives++; break;
    case 'o': case 'p': state.score += 100; break;
    case 's': state.score += 300; break;
    default: return;
  }
  state.map[cell] = '.';
  state.events.push('pickup');
}

// CS:4107 changes from collision-centre to sprite-origin coordinates on entry.
function enterExit(state, p) {
  if (!state.exitReady || (p.x & 15) !== 0 || (p.y & 15) !== 0) return false;
  p.status = 'exiting';
  p.x -= 11;
  p.y -= 13;
  state.exitPointer = 0x40f7;
  state.doorPointer = 0x40ed;
  state.events.push('exit');
  return true;
}

function animateExit(state, p) {
  const {word} = state.assets;
  const pointer = state.exitPointer;
  if (!(state.tick & 1)) state.exitPointer += 4;
  const offset = word(pointer);
  if (offset === 0xffff) {
    p.status = 'out';
    state.status = state.stage === 8 ? 'worldClear' : 'stageClear';
    state.exitSprites = [];
    return;
  }
  const crop = word(pointer + 2);
  if (word(state.doorPointer) === 0xffff) state.doorPointer = 0x40ed;
  state.exitSprites = [
    {offset, segment: 0x4110, width: 20, height: 22 - crop, x: p.x, y: p.y + crop},
    {offset: word(state.doorPointer), segment: 0x4110, width: 32, height: 16, x: p.x - 4, y: p.y + crop - 8},
  ];
  state.doorPointer += 2;
}

function updateCampaignClock(state, player) {
  if (state.timeout || player.status === 'exiting') return;
  state.clockTicks++;
  if (state.clockTicks % 18 === 0 && state.secondsRemaining > 0) state.secondsRemaining--;
  if (state.secondsRemaining === 0 && state.clockTicks % 18 === 17) {
    state.timeout = true;
    if (state.stage === 8) {
      if (player.status === 'alive') {
        player.status = 'dying';
        player.deathAge = 0;
        state.events.push('death');
      }
    } else {
      state.enemies.length = 0;
      for (let i = 0; i < 8; i++) spawnCampaignEnemy(state, 8);
    }
  }
}

export function stepCampaign(state, mask = 0) {
  if (state.status !== 'playing') return state;
  state.tick++;
  state.events.length = 0;
  state.tiles.length = 0;
  state.danger.clear();
  const p = state.players[0];
  updateBombs(state, (p.abilities & 4) && (mask & 32));
  updateBlocks(state);
  if (p.status === 'alive') pickup(state, p);
  updateCampaignEnemies(state);
  if (p.status === 'alive') {
    if (mask & 16) placeBomb(state, p);
    walk(state, p, mask, () => enterExit(state, p));
    if (p.status === 'alive') pickup(state, p);
  }
  if (p.status === 'exiting') animateExit(state, p);
  state.waterSprite = waterAtFeet(state, mask);
  if (state.world === 1 && state.stage === 1) {
    if (p.status !== 'alive' || (mask & 15)) state.idleTicks = 0xca8;
    else if (--state.idleTicks < 0) {
      placeScoreItem(state, 'p');
      state.idleTicks = 0x7fff;
    }
  }
  if (p.status === 'alive') {
    if (state.shape === 1) state.cameraX = Math.max(0, Math.min(256, p.x - 128));
    if (state.shape === 2) state.cameraY = Math.max(0, Math.min(256, p.y - 128));
  }
  state.score = Math.min(64000, state.score);
  state.highScore = Math.max(state.highScore, state.score);
  if (state.status !== 'playing') return state;
  updateDeaths(state, campaignEnemyContact);
  if (p.status === 'out' && ++state.endTicks >= 18) {
    Object.assign(p, state.checkpoint, {abilities: 0});
    if (state.lives > 0) {
      state.lives--;
      state.status = 'lifeLost';
    } else state.status = state.continues > 0 ? 'continue' : 'gameOver';
  }
  updateCampaignClock(state, p);
  return state;
}

export function advanceCampaign(state) {
  const nextWorld = state.status === 'worldClear' && state.world < LAST_WORLD;
  if (state.status === 'stageClear' || nextWorld) {
    const {capacity, range, speed, abilities} = state.players[0];
    // CS:5364 clears the ability word when loading a new world's graphics.
    if (nextWorld) return startStage(state, 1, {capacity, range, speed, abilities: 0}, state.world + 1);
    return startStage(state, state.stage + 1, {capacity, range, speed, abilities: abilities & ~8});
  }
  if (state.status === 'continue') {
    state.continues--;
    state.score = 0;
    state.lives = 2;
  } else if (state.status !== 'lifeLost') return state;
  return startStage(state, state.stage, {...state.checkpoint, abilities: 0});
}
