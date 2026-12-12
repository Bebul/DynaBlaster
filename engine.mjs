const WIDTH = 15, HEIGHT = 13;
const DOS_ARENAS = {2: [44, 6, 4], 3: [30, 6, 4], 4: [22, 8, 6]};
const ENEMIES = {2: [0, 0, 1, 1], 3: [0, 1, 1], 4: [0, 0]};

function corners(width, height) {
  return [[1, 1], [width - 2, height - 2], [width - 2, 1], [1, height - 2]];
}

const DIRECTIONS = [
  {name: "up", dx: 0, dy: -1, mask: 1, sprite: 9},
  {name: "right", dx: 1, dy: 0, mask: 8, sprite: 3},
  {name: "down", dx: 0, dy: 1, mask: 2, sprite: 0},
  {name: "left", dx: -1, dy: 0, mask: 4, sprite: 6},
];
const WALK_FRAMES = [0, 1, 0, 2];
const RNG_BYTES = [
  "06f0567603eb28e634999d82beee46a1ea544bc844f30653bc41a43bc82bca31",
  "7f4c2d66be0b38b345a4a90ada5a3350646e1c091189df886fbaca829542a128",
  "3bb6383edc431bcadb21294b9a6d339ba303a1e6c1180d61279ce59e87aa0bbc",
  "3b9a77b75f68d3abf48e1dcdfe8b4853a5a1dab956978efce283f3b89de80a5d",
  "80a5eaca468e5f1991a88559055b71896b15c71bcf3964bca14ef539d7c19cbc",
  "08c591b1910abe13b36b61f9b1bfad8ef56b68e52c758d416519ebca353bc3cb",
  "d4256ce44072f2db5815b1f501dffef344f2bd2f6dfe0b6d2c41d554b6997d",
  "bbe4347b1c539af9f2812275d7f51d628a5635c65391cadc5ff762b3005c62ccfc399f",
].join("");

export function randomSource(seed) {
  const table = Uint8Array.from(RNG_BYTES.match(/../g), byte => parseInt(byte, 16));
  let index = seed & 255;
  const random = limit => {
    const word = table[index] | table[index + 1] << 8;
    const next = table[index + 1] | table[index + 2] << 8;
    const mixed = word ^ next;
    table[index] = mixed;
    table[index + 1] = mixed >> 8;
    index = (index + word + 1) & 127;
    return word % limit;
  };
  random.stateKey = () => String.fromCharCode(index, ...table);
  return random;
}

// Original DOS coordinate draws can repeat the entire mutable RNG state
// without hitting an eligible cell. Only that proof of a cycle permits a
// row-major fallback. Equal coordinates alone can occur in a productive run.
export function pickRandomCell(random, drawCell, accepts, cellCount) {
  let cell = drawCell();
  if (accepts(cell)) return cell;
  let first = 0;
  while (first < cellCount && !accepts(first)) first++;
  if (first === cellCount) return null;
  const seen = new Set();
  do {
    const key = random.stateKey?.();
    if (key !== undefined) {
      if (seen.has(key)) return first;
      seen.add(key);
    }
    cell = drawCell();
  } while (!accepts(cell));
  return cell;
}

function arena(random, variant, width, height, [open, upgrades, skulls]) {
  const starts = corners(width, height);
  const map = Array.from({length: width * height}, (_, index) => {
    const x = index % width, y = Math.floor(index / width);
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || (!(x & 1) && !(y & 1))) return "*";
    if (starts.some(([sx, sy]) => Math.abs(x - sx) + Math.abs(y - sy) <= 1)) return ".";
    return "A";
  });
  for (const [symbol, count] of [[".", open], ["B", upgrades], ["C", upgrades], ["D", variant ? skulls : 0]]) {
    for (let i = 0; i < count; i++) {
      const index = pickRandomCell(random, () => random(height + 1) * width + random(width + 1),
        cell => map[cell] === "A", map.length);
      map[index] = symbol;
    }
  }
  return map;
}

function makePlayer(id, wins, [col, row]) {
  return {
    id, x: col * 16 + 16, y: row * 16 + 32, status: "alive", direction: "down",
    frame: id * 20, walkPhase: 0, walkClock: 0, wins,
    capacity: 1, placed: 0, range: 2, illness: -1, illnessTicks: 0,
  };
}

export function makeState(map, scores, winsToMatch, random, variant, width = WIDTH, height = HEIGHT) {
  const starts = corners(width, height);
  return {
    map, width, height, scores: [...scores], winsToMatch, random, variant,
    players: scores.map((wins, id) => makePlayer(id, wins, starts[id])),
    bombs: Array(8).fill(null), enemies: [], blocks: [], burningItems: [], tiles: [],
    danger: new Set(), events: [], status: "playing", winner: null, tick: 0, endTicks: 0,
    secondsRemaining: 120 + 30 * scores.length,
  };
}

export function createBattle({seed = 0, variant = 0, winsToMatch = 3, playerCount = 2,
  scores = Array(playerCount).fill(0), arenaSize = "standard"} = {}) {
  const count = scores.length;
  if (!DOS_ARENAS[count]) throw new RangeError("Battle requires 2 to 4 players");
  const large = count > 2 && arenaSize === "standard";
  const width = large ? 17 : WIDTH, height = large ? 15 : HEIGHT;
  const random = randomSource(seed);
  const map = arena(random, variant, width, height, large ? [64, 8, 5] : DOS_ARENAS[count]);
  const state = makeState(map, scores, winsToMatch, random, variant, width, height);
  for (const type of ENEMIES[count]) spawnEnemy(state, type);
  // CS:025C updates the enemies on the initialization frame.
  updateEnemies(state);
  return state;
}

export function createDemo(bytes) {
  if (bytes.length < 448 || (bytes.length - 440) % 4 || bytes.at(-4) !== 255) {
    throw new Error("Nesprávný formát souboru DEMO.DAT.");
  }
  const state = makeState(Array.from(bytes.subarray(0, 195), n => String.fromCharCode(n)),
    [0, 0, 0, 0], 1, randomSource(0), 0);
  state.demoInputs = bytes.subarray(440);
  return state;
}

export function cellOf(x, y, width = WIDTH) {
  return ((y - 24) >> 4) * width + ((x - 8) >> 4);
}

function canWalk(tile, abilities) {
  return tile === "." || tile === "-" || (tile >= "a" && tile <= "u") ||
    (tile === "+" && (abilities & 2)) || (tile >= "A" && tile <= "V" && (abilities & 1));
}

const ENEMY_WALK = [46552, 46408];
const ENEMY_DEATH = [
  [46600, 46616, 46488, 46504, 46520, 46536],
  [46456, 46472, 46488, 46504, 46520, 46536],
];

function spawnEnemy(state, type) {
  const {width, height, random, map} = state;
  const starts = corners(width, height);
  const cell = pickRandomCell(random, () => random(height) * width + random(width), index => {
    if (map[index] !== ".") return false;
    const col = index % width, row = Math.floor(index / width);
    return !starts.some(([x, y]) =>
      (x === col && Math.abs(y - row) <= 2) || (y === row && Math.abs(x - col) <= 2));
  }, map.length);
  if (cell === null) return;
  const col = cell % width, row = Math.floor(cell / width);
  state.enemies.push({
    type, x: col * 16 + 8, y: row * 16 + 24, heading: 0, status: "alive",
    walkClock: 0, phase: 0,
    sprite: {offset: ENEMY_WALK[type], segment: 0x4110, width: 16, height: 18},
  });
}

function enemyCanEnter(state, enemy, heading) {
  const {dx, dy} = DIRECTIONS[heading];
  const tile = state.map[cellOf(enemy.x + 8, enemy.y + 8, state.width) + dx + state.width * dy];
  if (tile === "*" || tile === "+") return false;
  return enemy.type === 0 || tile < "A" || tile > "U";
}

function chooseHeading(state, enemy) {
  const options = [0, 1, 2, 3].filter(dir => enemyCanEnter(state, enemy, dir));
  // CS:50CA lists each direction twice. The modulus affects future RNG state
  // only via the returned direction, but preserves the original choice.
  return options.length ? options[state.random(options.length * 2) >> 1] : -1;
}

function moveEnemy(state, enemy) {
  if (enemy.heading < 0) {
    if (++enemy.heading === 0) enemy.heading = chooseHeading(state, enemy);
    return;
  }
  if (state.map[cellOf(enemy.x + 8, enemy.y + 8, state.width)] === "+") {
    if (enemy.heading & 1) enemy.heading = (enemy.x & 15) < 8 ? 3 : 1;
    else enemy.heading = (enemy.y & 15) < 8 ? 0 : 2;
  }
  const position = enemy.heading & 1 ? enemy.x - 8 : enemy.y - 24;
  if ((position & 15) === 0) {
    if (state.random(100) <= 20) {
      enemy.heading = chooseHeading(state, enemy);
    } else if (!enemyCanEnter(state, enemy, enemy.heading)) {
      state.random(4); // CS:5044 consumes a draw even though CS:4E38 rerolls.
      enemy.heading = chooseHeading(state, enemy);
    }
    if (enemy.heading < 0) {
      enemy.heading = chooseHeading(state, enemy);
      return;
    }
  }
  const {dx, dy} = DIRECTIONS[enemy.heading];
  enemy.x += dx;
  enemy.y += dy;
}

function updateEnemies(state) {
  for (const enemy of state.enemies) {
    if (enemy.status === "out") continue;
    if (enemy.status === "dying") {
      // DOS initializes this timer to 80. The first frame holds for ten
      // steps and subsequent frames hold for five (CS:4C62).
      enemy.deathClock += 4;
      if (enemy.deathClock >= 120) {
        enemy.deathClock = 100;
        enemy.phase++;
      }
      if (enemy.phase === ENEMY_DEATH[enemy.type].length) enemy.status = "out";
      else enemy.sprite.offset = ENEMY_DEATH[enemy.type][enemy.phase];
      continue;
    }
    moveEnemy(state, enemy);
    enemy.walkClock += 4;
    if (enemy.walkClock >= 20) {
      enemy.walkClock = 0;
      enemy.phase = (enemy.phase + 1) & 3;
    }
    enemy.sprite.offset = ENEMY_WALK[enemy.type] + 16 * [0, 1, 2, 1][enemy.phase];
    if (state.danger.has(cellOf(enemy.x + 8, enemy.y + 8, state.width))) {
      enemy.status = "dying";
      enemy.deathClock = 80;
      enemy.phase = 0;
    }
  }
}

// CS:483C–49A7. The perpendicular correction is also applied when the
// forward neighbour is open. At a blocked corner only the correction moves.
function movePixel({map, width}, player, direction) {
  const {dx, dy} = direction;
  const offsetX = ((player.x - 8) & 15) - 8;
  const offsetY = ((player.y - 24) & 15) - 8;
  const along = dx ? offsetX : offsetY;
  const across = dx ? offsetY : offsetX;
  const side = Math.sign(across);
  const next = cellOf(player.x, player.y, width) + dx + width * dy;
  if (along !== 0 || canWalk(map[next], player.abilities)) {
    player.x += dx || -side;
    player.y += dy || -side;
  } else if (side && canWalk(map[next + side * (dx ? width : 1)], player.abilities)) {
    player.x += dx ? 0 : side;
    player.y += dy ? 0 : side;
  }
}

export function walk(state, player, mask, onPixel) {
  const direction = [0, 2, 3, 1].map(i => DIRECTIONS[i]).find(dir => dir.mask & mask);
  if (direction) {
    let speed = player.illness === 0 ? 1 : player.illness === 1 ? 12 : 3;
    if (player.speed !== undefined) {
      const axis = direction.dx ? 'remainderX' : 'remainderY';
      const fixed = player.speed + player[axis];
      speed = fixed >> 8;
      player[axis] = fixed & 255;
    }
    let moved = 0;
    for (let i = 0; i < speed; i++) {
      movePixel(state, player, direction);
      moved++;
      if (onPixel?.()) break;
    }
    // Both the single-pixel routine and its caller advance this clock.
    for (let i = 0; i <= moved; i++) {
      if (++player.walkClock === 10) {
        player.walkClock = 0;
        player.walkPhase = (player.walkPhase + 1) & 3;
      }
    }
    player.direction = direction.name;
  } else {
    player.walkPhase = 0;
    player.walkClock = 0;
  }
  const facing = DIRECTIONS.find(dir => dir.name === player.direction);
  player.frame = player.id * 20 + facing.sprite + WALK_FRAMES[player.walkPhase];
}

const REVEALED = {A: ".", B: "a", C: "b", D: "c"};
const BLOCK_FRAMES = {
  A: [3, 4, 5, 6, 7, 8, 0, 0],
  B: [12, 12, 12], C: [13, 13, 13], D: [14, 14, 14],
};
const DEATH_FRAMES = [12, 13, 12, 13, 12, 13, 14, 15, 16, 17, 18, 19];
const BLAST_CENTER = [0, 3, 2, 1, 0, 0, 1, 1, 2, 4, -52, -52];
const BLAST_ARM = [0, 3, 2, 1, 0, 0, 1, 1, 2, 3];
const BLAST_TIPS = [28, 32, 36, 40]; // up, right, down, left

function overlay(state, cell, tileId) {
  state.tiles.push({col: cell % state.width, row: Math.floor(cell / state.width), tileId});
}

export function placeBomb(state, player) {
  const cell = cellOf(player.x, player.y, state.width);
  if (state.map[cell] !== "." || player.placed >= player.capacity) return;
  const slot = state.bombs.indexOf(null);
  if (slot < 0) return;
  state.map[cell] = "+";
  player.placed++;
  state.bombs[slot] = {
    col: cell % state.width, row: Math.floor(cell / state.width), cell, owner: player.id,
    phase: 0, clock: 0, timer: player.abilities & 4 ? 0x7fff : 210, arms: [],
    order: state.tick,
  };
  state.events.push("place");
}

function traceArm(state, origin, delta, range) {
  for (let distance = 1; distance <= range; distance++) {
    const cell = origin + distance * delta;
    const symbol = state.map[cell];
    if (symbol === ".") continue;
    if (symbol === "+") {
      const neighbour = state.bombs.find(bomb => bomb && bomb.cell === cell);
      if (neighbour) neighbour.timer = 4;
    } else if (Object.hasOwn(state.blockFrames ?? BLOCK_FRAMES, symbol)) {
      state.onHitBrick?.(cell, symbol);
      if (state.blocks.length < 8) {
        state.blocks.push({cell, symbol, age: 0});
        state.map[cell] = "V";
      }
    } else if (symbol === "u") {
      state.onHitExit?.(cell);
    } else if (symbol >= 'a' && symbol <= 't' && state.burningItems.length < 3) {
      state.burningItems.push({cell, age: 0});
    }
    return distance - 1;
  }
  // The sign marks a full-length arm, which gets a distinct tip graphic.
  return -range;
}

function ignite(state, bomb) {
  const owner = state.players[bomb.owner];
  owner.placed--;
  bomb.phase = -1;
  bomb.timer = 32767;
  state.map[bomb.cell] = "-";
  // A bomb can affect another slot in the same update. Preserve DOS ordering.
  for (const dir of [1, 2, 3, 0]) {
    const {dx, dy} = DIRECTIONS[dir];
    bomb.arms[dir] = traceArm(state, bomb.cell, dx + state.width * dy, owner.range);
  }
  state.events.push("blast");
}

function fireFrame(state, bomb) {
  const frame = -bomb.phase;
  overlay(state, bomb.cell, 52 + BLAST_CENTER[frame]);
  state.danger.add(bomb.cell);
  for (const [direction, length] of bomb.arms.entries()) {
    const {dx, dy} = DIRECTIONS[direction];
    const delta = dx + state.width * dy;
    for (let i = 1; i <= Math.abs(length); i++) {
      const cell = bomb.cell + i * delta;
      state.danger.add(cell);
      let tileId = 0;
      if (frame < 10) {
        const base = length < 0 && i === -length ? BLAST_TIPS[direction] : dx ? 48 : 44;
        tileId = base + BLAST_ARM[frame];
      }
      overlay(state, cell, tileId);
    }
  }
}

export function updateBombs(state, remote = false) {
  let oldest;
  for (let slot = 0; slot < state.bombs.length; slot++) {
    const bomb = state.bombs[slot];
    if (!bomb) continue;
    if (remote && bomb.order < (oldest?.order ?? 0x7fff)) oldest = bomb;
    bomb.timer -= 4;
    if (bomb.timer < 0) {
      ignite(state, bomb);
    } else if (bomb.phase >= 0) {
      bomb.clock += 4;
      if (bomb.clock >= 15) {
        bomb.clock = 0;
        bomb.phase = (bomb.phase + 1) & 3;
      }
      overlay(state, bomb.cell, (state.mode === 'campaign' ? 0x8d : 9) + WALK_FRAMES[bomb.phase]);
    } else if (--bomb.phase < -11) {
      state.bombs[slot] = null;
      state.map[bomb.cell] = ".";
    } else {
      fireFrame(state, bomb);
    }
  }
  if (oldest) {
    oldest.timer = -1;
    oldest.order = 0x7fff;
  }
}

export function updateBlocks(state) {
  state.blocks = state.blocks.filter(block => {
    const frames = (state.blockFrames ?? BLOCK_FRAMES)[block.symbol];
    const frame = Math.floor(++block.age / 2);
    if (frame < frames.length) {
      overlay(state, block.cell, frames[frame]);
      return true;
    }
    state.map[block.cell] = (state.revealed ?? REVEALED)[block.symbol];
    return false;
  });
  state.burningItems = state.burningItems.filter(item => {
    if (++item.age < 14) return true;
    // CS:449C restores the floor even if a player already collected the item
    // and planted a bomb here. The bomb slot keeps its own fuse.
    state.map[item.cell] = ".";
    return false;
  });
}

function updatePlayer(state, player, mask) {
  if (player.status !== "alive") return;
  if (player.illnessTicks && --player.illnessTicks === 0) player.illness = -1;
  if (player.illness === 2) mask &= 15;
  if (player.illness === 3 && (state.tick & 1)) mask ^= 16;
  if (mask & 16) placeBomb(state, player);
  walk(state, player, mask);
  const cell = cellOf(player.x, player.y, state.width);
  switch (state.map[cell]) {
    case "a": player.capacity++; break;
    case "b": player.range++; break;
    case "c":
      player.illness = state.random(4);
      player.illnessTicks = 180;
      break;
    default: return;
  }
  state.map[cell] = ".";
  state.events.push("pickup");
}

function spreadIllness(state) {
  if (!state.variant) return;
  for (const carrier of state.players) {
    if (!carrier.illnessTicks || carrier.status === "out") continue;
    const cell = cellOf(carrier.x, carrier.y, state.width);
    for (const other of state.players) {
      if (other.status !== "out" && other.illness === -1 && cellOf(other.x, other.y, state.width) === cell) {
        other.illness = carrier.illness;
        other.illnessTicks = 180;
      }
    }
  }
}

export function updateDeaths(state, contact) {
  for (const player of state.players) {
    if (player.status === "dying") {
      const phase = Math.floor(++player.deathAge / 3);
      if (phase === DEATH_FRAMES.length) player.status = "out";
      else player.frame = 20 * player.id + DEATH_FRAMES[phase];
    }
  }
  for (const player of state.players) {
    if (player.status !== "alive") continue;
    const cell = cellOf(player.x, player.y, state.width);
    if ((!(player.abilities & 8) && state.danger.has(cell)) || (contact ? contact(state, player) :
      state.enemies.some(enemy => enemy.status === "alive" && cellOf(enemy.x + 8, enemy.y + 8, state.width) === cell))) {
      player.status = "dying";
      player.deathAge = 0;
      state.events.push("death");
    }
  }
}

function finishRound(state, winner) {
  state.winner = winner;
  state.status = "roundOver";
  if (winner !== null) {
    state.players[winner].wins = ++state.scores[winner];
    if (state.scores[winner] >= state.winsToMatch) state.status = "matchOver";
  }
}

function checkResult(state) {
  const active = state.players.filter(player => player.status !== "out");
  if (active.length <= 1 && active.every(player => player.status === "alive")) {
    for (const player of state.players) player.illness = 2;
    if (state.bombs.every(bomb => !bomb) && ++state.endTicks >= 18) {
      finishRound(state, active[0]?.id ?? null);
      return;
    }
  }
  if (state.tick % 18 === 0 && --state.secondsRemaining < 0) {
    state.secondsRemaining = 0;
    finishRound(state, null);
  }
}

export function stepBattle(state, masks = []) {
  if (state.status !== "playing") return state;
  if (state.demoInputs) {
    const offset = Math.min(state.tick * 4, state.demoInputs.length - 8);
    masks = state.demoInputs.subarray(offset, offset + 4);
  }
  state.tick++;
  state.tiles.length = 0;
  state.events.length = 0;
  state.danger.clear();
  updateBombs(state);
  updateBlocks(state);
  updateEnemies(state);
  for (const player of state.players) updatePlayer(state, player, masks[player.id] ?? 0);
  spreadIllness(state);
  updateDeaths(state);
  checkResult(state);
  return state;
}
