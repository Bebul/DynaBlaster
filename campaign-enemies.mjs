// Coordinates here are DOS sprite origins. Collision uses the tile under the
// centre, whereas the chasing routine compares the unadjusted sprite origin.
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const column = x => (x - 8) >> 4;
const row = y => (y - 24) >> 4;
const cellAt = (state, x, y) => row(y) * state.width + column(x);
const enemyCell = (state, enemy) => cellAt(state, enemy.x + 8, enemy.y + 8);

export function randomCampaignFloor(state) {
  const {word} = state.assets;
  for (;;) {
    const y = state.random(state.height);
    const x = state.random(state.width);
    const cell = y * state.width + x;
    if (state.map[cell] !== '.') continue;
    let address = 0x4204;
    const packed = x | (y << 8);
    while (word(address) !== 0xffff && word(address) !== packed) address += 2;
    if (word(address) === 0xffff) return cell;
  }
}

function frame(assets, pointer, offset = 0) {
  return {offset: assets.word(pointer) + offset, segment: assets.word(pointer + 2), width: 16, height: 18};
}

function spawn(state, type, cell, heading) {
  let slot = state.enemies.findIndex(e => e.status === 'out');
  if (slot < 0) slot = state.enemies.length;
  if (slot >= 15) return;
  const {word} = state.assets;
  const descriptor = 0x42d4 + 16 * type;
  const start = word(descriptor);
  state.enemies[slot] = {
    type, x: (cell % state.width) * 16 + 8, y: Math.floor(cell / state.width) * 16 + 24,
    status: 'alive', heading, flags: word(descriptor + 6), turnChance: word(descriptor + 10),
    cooldown: 0, period: word(descriptor + 4), clock: 0, start, pointer: start,
    deathAnimation: word(descriptor + 2), reward: word(descriptor + 8), sprite: frame(state.assets, start),
  };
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
  state.boss = state.stage === 8 ? createWorm() : null;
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
  if (state.boss) updateWorldOneBoss(state);
}

export function campaignEnemyContact(state, player) {
  const cell = cellAt(state, player.x, player.y);
  return state.enemies.some(mob => mob.status === 'alive' && enemyCell(state, mob) === cell);
}

// CS:5B08, 5D59. Initially all six pieces occupy (7,7). Each turn
// propagates the previous segment's heading once the head crosses a tile.
function createWorm() {
  const starts = [0x6b7a, 0x6bbe, 0x6bbe, 0x6bbe, 0x6bbe, 0x6c02];
  const clocks = [0, 0, 16, 4, 8, 16];
  return {
    status: 'alive', exitCell: null,
    segments: starts.map((start, i) => ({
      x: 120, y: 136, hp: 50, status: 'alive', start, pointer: start,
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
  const boss = state.boss;
  let hit = false;
  if (boss.status === 'alive') {
    moveWorm(state, boss.segments);
    moveWorm(state, boss.segments);
    hit = hitWorm(state, boss);
  }
  state.bossSprites = [];
  drawWorm(state, boss, hit);
  if (boss.status === 'out' && boss.exitCell === null &&
      state.enemies.every(mob => mob.status !== 'alive') && state.bombs.every(b => !b)) {
    boss.exitCell = randomCampaignFloor(state);
    state.map[boss.exitCell] = 'u';
  }
  // CS:680F runs before the player's movement, unlike contact with ordinary mobs.
  const player = state.players[0];
  if (player.status === 'alive' && boss.status === 'alive' &&
      boss.segments.some(part => enemyCell(state, part) === cellAt(state, player.x, player.y))) {
    player.status = 'dying';
    player.deathAge = 0;
    state.events.push('death');
  }
}
