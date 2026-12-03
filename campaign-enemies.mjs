import {pickRandomCell} from './engine.mjs';

// Coordinates here are DOS sprite origins. Collision uses the tile under the
// centre, whereas the chasing routine compares the unadjusted sprite origin.
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const column = x => (x - 8) >> 4;
const row = y => (y - 24) >> 4;
const cellAt = (state, x, y) => row(y) * state.width + column(x);
const enemyCell = (state, enemy) => cellAt(state, enemy.x + 8, enemy.y + 8);

export function randomCampaignFloor(state) {
  const {word} = state.assets, {random, width, height} = state;
  return pickRandomCell(random, () => random(height) * width + random(width), cell => {
    if (state.map[cell] !== '.') return false;
    let address = 0x4204;
    const packed = (cell % width) | (Math.floor(cell / width) << 8);
    while (word(address) !== 0xffff && word(address) !== packed) address += 2;
    return word(address) === 0xffff;
  }, width * height);
}

function frame(assets, pointer, offset = 0) {
  return {offset: assets.word(pointer) + offset, segment: assets.word(pointer + 2), width: 16, height: 18};
}

function spawn(state, type, cell, heading) {
  if (cell === null) return;
  let slot = state.enemies.findIndex(e => e.status === 'out');
  if (slot < 0) slot = state.enemies.length;
  if (slot >= 15) return;
  const {word} = state.assets;
  const descriptor = 0x42d4 + 16 * type;
  const start = word(descriptor);
  const enemy = {
    type, x: (cell % state.width) * 16 + 8, y: Math.floor(cell / state.width) * 16 + 24,
    status: 'alive', heading, flags: word(descriptor + 6), turnChance: word(descriptor + 10),
    cooldown: 0, period: word(descriptor + 4), clock: 0, start, pointer: start,
    deathAnimation: word(descriptor + 2), reward: word(descriptor + 8), sprite: frame(state.assets, start),
  };
  state.enemies[slot] = enemy;
  return enemy;
}

export function spawnCampaignEnemy(state, type, cell = randomCampaignFloor(state)) {
  // CS:4A38. Enemies emerging from the doorway or a timeout wait before moving.
  spawn(state, type, cell, -25);
}

function neighbor(state, mob, direction) {
  return state.map[enemyCell(state, mob) + DX[direction] + DY[direction] * state.width];
}

function blocked(mob, token, blocksBomb) {
  return token === '*' || (token === '+' && blocksBomb) || (!(mob.flags & 1) && token >= 'A' && token <= 'U');
}

function checkDirection(state, mob) {
  if (mob.heading >= 0 && !blocked(mob, neighbor(state, mob, mob.heading), !(mob.flags & 0x80))) return true;
  // CS:5044 returns a random direction even if the caller ignores the value.
  state.random(4);
  return false;
}

function chooseDirection(state, mob) {
  const choices = [];
  for (let d = 0; d < 4; d++) {
    if (!blocked(mob, neighbor(state, mob, d), true)) choices.push(d, d);
  }
  if (!(mob.flags & 2)) choices.push(-8);
  if (!choices.length) return -1;
  return choices.length === 1 ? choices[0] : choices[state.random(choices.length)];
}

function chase(state, mob) {
  const player = state.players[0];
  const dx = column(player.x) - column(mob.x), dy = row(player.y) - row(mob.y);
  const horizontal = dx > 0 ? 1 : 3, vertical = dy > 0 ? 2 : 0;
  const choices = dx === 0 ? [vertical] : dy === 0 ? [horizontal] :
    Math.abs(dx) > Math.abs(dy) ? [horizontal, vertical] : [vertical, horizontal];
  for (const d of choices) {
    mob.heading = d;
    if (checkDirection(state, mob)) return true;
  }
  mob.cooldown = 4;
  return false;
}

function avoidBomb(state, mob) {
  const stride = DX[mob.heading] + state.width * DY[mob.heading];
  let cell = cellAt(state, mob.x, mob.y) + stride;
  while (state.map[cell] === '.') cell += stride;
  if (state.map[cell] === '+' || state.map[cell] === '-') mob.heading = (mob.heading + 1) & 3;
}

function stepEnemy(state, mob) {
  if (mob.heading >= 0) {
    if (!(mob.flags & 0x80) && state.map[enemyCell(state, mob)] === '+') {
      mob.heading = mob.heading & 1 ? ((mob.x & 15) < 8 ? 3 : 1) : ((mob.y & 15) < 8 ? 0 : 2);
    }
    const along = mob.heading & 1 ? mob.x - 8 : mob.y - 24;
    if ((along & 15) === 0) {
      if (mob.flags & 0x40) avoidBomb(state, mob);
      let chasing = false;
      if (mob.flags & 0x10) {
        if (mob.cooldown) mob.cooldown--;
        else chasing = chase(state, mob);
      }
      const roll = chasing ? 100 : state.random(100);
      if (!chasing && mob.turnChance && roll <= mob.turnChance) mob.heading = chooseDirection(state, mob);
      else if (!checkDirection(state, mob)) mob.heading = chooseDirection(state, mob);
    }
  }
  if (mob.heading >= 0) {
    mob.x += DX[mob.heading];
    mob.y += DY[mob.heading];
  } else if (++mob.heading === 0) mob.heading = chooseDirection(state, mob);
}

function animateLiving(state, mob) {
  if ((mob.clock += 4) >= mob.period) {
    mob.clock = 0;
    mob.pointer += 16;
    if (state.assets.word(mob.pointer) === 0xffff) mob.pointer = mob.start;
  }
  mob.sprite = frame(state.assets, mob.pointer + 4 * Math.max(0, mob.heading));
}

function animateDying(state, mob) {
  const {word} = state.assets;
  if ((mob.clock += 4) >= 120) {
    mob.clock = 100;
    mob.pointer += 4;
    if (word(mob.pointer) === 0xffff) {
      if (mob.reward >= 0) {
        const table = 0x422e + mob.reward * 4;
        state.score += word(table);
        mob.pointer = word(table + 2);
        mob.reward = -1;
        mob.clock = 0;
      } else mob.pointer = 0;
      if (!mob.pointer) { mob.status = 'out'; return; }
    }
  }
  mob.sprite = frame(state.assets, mob.pointer);
}

export function initCampaignEnemies(state, groups) {
  state.enemies = [];
  for (const [count, type] of groups) {
    for (let i = 0; i < count; i++) spawn(state, type, randomCampaignFloor(state), 0);
  }
  state.bossSprites = [];
  state.boss = null;
  if (state.stage === 8) {
    if (state.world === 2) state.boss = createEggLayer(state);
    else if (state.world === 3) {
      // CS:5B32 starts independent chains at columns 7 and 1 of row 7.
      const worms = [createWorm(120), createWorm(24)];
      state.boss = {status: 'alive', exitCell: null, worms, segments: worms.flatMap(w => w.segments)};
    } else state.boss = createWorm(120);
  }
  updateCampaignEnemies(state); // The level preparation itself calls CS:4B73.
}

export function updateCampaignEnemies(state) {
  let combo = 0;
  for (const mob of state.enemies) {
    if (mob.status === 'out') continue;
    if (mob.status === 'dying') { animateDying(state, mob); continue; }
    const steps = mob.flags & 4 ? (mob.flags & 8 ? 3 : 2) : 1;
    for (let i = 0; i < steps; i++) stepEnemy(state, mob);
    animateLiving(state, mob);
    if (state.danger.has(enemyCell(state, mob))) {
      mob.status = 'dying';
      mob.pointer = mob.deathAnimation;
      mob.clock = 80;
      if (mob.reward) mob.reward += combo;
      combo = Math.min(6, combo + 1);
      state.hasKilledEnemy = true;
    }
  }
  if (state.boss) {
    if (state.world === 2) updateWorldTwoBoss(state);
    else if (state.world === 3) updateWorldThreeBoss(state);
    else updateWorldOneBoss(state);
  }
}

export function campaignEnemyContact(state, player) {
  const cell = cellAt(state, player.x, player.y);
  return state.enemies.some(mob => mob.status === 'alive' && enemyCell(state, mob) === cell);
}

// CS:5B08, 5D59. Initially all six pieces occupy one tile. Each turn
// propagates the previous segment's heading once the head crosses a tile.
function createWorm(x) {
  const starts = [0x6b7a, 0x6bbe, 0x6bbe, 0x6bbe, 0x6bbe, 0x6c02];
  const clocks = [0, 0, 16, 4, 8, 16];
  return {
    status: 'alive', exitCell: null,
    segments: starts.map((start, i) => ({
      x, y: 136, hp: 50, status: 'alive', start, pointer: start,
      clock: clocks[i], heading: -1, flags: 0x8282, cooldown: 0,
    })),
  };
}

function moveWorm(state, segments) {
  const head = segments[0];
  const along = head.heading & 1 ? head.x - 8 : head.y - 24;
  if ((along & 15) === 0) {
    const previous = head.heading;
    if (!chase(state, head) && !checkDirection(state, head)) head.heading = chooseDirection(state, head);
    if (head.heading >= 0) {
      for (let i = segments.length - 1; i > 1; i--) segments[i].heading = segments[i - 1].heading;
      segments[1].heading = previous;
    }
  }
  for (const segment of segments) {
    if (segment.heading < 0) break;
    segment.x += DX[segment.heading];
    segment.y += DY[segment.heading];
  }
}

function hitWorm(state, boss) {
  let hit = false;
  for (const part of boss.segments) {
    if (!state.danger.has(enemyCell(state, part))) continue;
    hit = true;
    if (--part.hp >= 0) continue;
    boss.status = 'dying';
    boss.segments.forEach((s, i) => {
      s.status = 'dying';
      s.pointer = i === 0 ? 0x6c46 : 0x6c70;
      s.clock = 50 + 10 * i;
    });
    state.score += 200;
    break;
  }
  return hit;
}

function drawWorm(state, boss, hit) {
  const {word} = state.assets;
  for (let i = boss.segments.length - 1; i >= 0; i--) {
    const part = boss.segments[i];
    if (part.status === 'out') continue;
    let pointer = part.pointer, offset = 0;
    if (boss.status === 'alive') {
      if ((part.clock += 4) >= 20) {
        part.clock = 0;
        part.pointer += 16;
        if (word(part.pointer) === 0xffff) part.pointer = part.start;
      }
      pointer = part.pointer + 4 * Math.max(0, part.heading);
      if (part.hp <= 33) offset += 0x2d00;
      if (part.hp <= 16) offset += 0x2d00;
    } else if ((part.clock += 4) >= 108) {
      part.clock = 100;
      part.pointer += 4;
      if (word(part.pointer) === 0xffff) {
        part.status = 'out';
        continue;
      }
      pointer = part.pointer;
    }
    state.bossSprites.push({
      ...frame(state.assets, pointer, offset), x: part.x, y: part.y - 2,
      flash: boss.status === 'alive' && hit && !!(state.tick & 1),
    });
  }
  if (boss.segments.every(part => part.status === 'out')) boss.status = 'out';
}

export function updateWorldOneBoss(state) {
  updateWorms(state, [state.boss]);
  checkBossExitAndContact(state, state.boss);
}

function updateWorms(state, worms) {
  // CS:5F39 moves both heads before testing either chain for flames. Each
  // chain has its own damage flash, hit points, score and death animation.
  for (const worm of worms) {
    if (worm.status !== 'alive') continue;
    moveWorm(state, worm.segments);
    moveWorm(state, worm.segments);
  }
  state.bossSprites = [];
  for (const worm of worms) {
    const hit = worm.status === 'alive' && hitWorm(state, worm);
    drawWorm(state, worm, hit);
  }
}

export function updateWorldThreeBoss(state) {
  const boss = state.boss;
  updateWorms(state, boss.worms);
  if (boss.worms.every(w => w.status === 'out')) boss.status = 'out';
  else if (boss.worms.every(w => w.status !== 'alive')) boss.status = 'dying';
  checkBossExitAndContact(state, boss);
}

function checkBossExitAndContact(state, boss) {
  if (boss.status === 'out' && boss.exitCell === null &&
      state.enemies.every(mob => mob.status !== 'alive') && state.bombs.every(b => !b)) {
    boss.exitCell = randomCampaignFloor(state);
    if (boss.exitCell !== null) state.map[boss.exitCell] = 'u';
  }
  // CS:680F runs before the player's movement, unlike contact with ordinary mobs.
  const player = state.players[0];
  if (player.status === 'alive' && boss.status === 'alive' &&
      boss.segments.some(part => part.status === 'alive' && enemyCell(state, part) === cellAt(state, player.x, player.y))) {
    player.status = 'dying';
    player.deathAge = 0;
    state.events.push('death');
  }
}

// CS:5D04 creates one boss in slot nine. Its animation advances through
// four frames regardless of heading. The second world uses the 07.IMG set.
function createEggLayer(state) {
  const cell = randomCampaignFloor(state);
  if (cell === null) throw new RangeError('Na mapě chybí místo pro bosse.');
  return {
    status: 'alive', exitCell: null, segments: [{
      x: (cell % state.width) * 16 + 8, y: Math.floor(cell / state.width) * 16 + 24,
      status: 'alive', hp: 30, flags: 0x83, heading: 0, clock: 0, pointer: 0x6c92,
    }],
  };
}

function moveEggLayer(state, part) {
  const along = part.heading & 1 ? part.x - 8 : part.y - 24;
  if ((along & 15) === 0) {
    const population = state.enemies.filter(e => e.status === 'alive').length;
    if (population >= 8 && state.random(100) >= 20) part.heading = chooseDirection(state, part);
    else if (!checkDirection(state, part)) part.heading = chooseDirection(state, part);
    if (population < 8) {
      // CS:6794 writes the new slot after the ordinary sprite pass. The egg
      // plays its hatching frames once, then loops from the walking frames.
      const egg = spawn(state, 12, cellAt(state, part.x, part.y), -72);
      if (egg) {
        egg.start += 0xc0;
        egg.sprite = null;
      }
    }
  }
  if (part.heading >= 0) {
    part.x += DX[part.heading];
    part.y += DY[part.heading];
  }
}

export function updateWorldTwoBoss(state) {
  const boss = state.boss, part = boss.segments[0], {word} = state.assets;
  let flash = false, offset = 0;
  state.bossSprites = [];
  if (part.status === 'alive') {
    moveEggLayer(state, part);
    if (state.danger.has(enemyCell(state, part))) {
      flash = !!(state.tick & 1);
      if (--part.hp < 0) {
        part.status = boss.status = 'dying';
        part.clock = 50;
        part.pointer = 0x6ca4;
        state.score += 200;
        flash = false;
      }
    }
  }
  if (part.status === 'alive') {
    if ((part.clock += 4) >= 14) {
      part.clock = 0;
      part.pointer += 4;
      if (word(part.pointer) === 0xffff) part.pointer = 0x6c92;
    }
    if (part.hp <= 16) offset += 0x40;
    if (part.hp <= 8) offset += 0x40;
  } else if (part.status === 'dying' && (part.clock += 4) >= 110) {
    part.clock = 100;
    part.pointer += 4;
    if (word(part.pointer) === 0xffff) part.status = boss.status = 'out';
  }
  if (part.status !== 'out') state.bossSprites.push({
    ...frame(state.assets, part.pointer, offset), x: part.x, y: part.y - 2, flash,
  });
  checkBossExitAndContact(state, boss);
}
