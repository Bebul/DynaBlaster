// Battle uses a 15 × 13 byte map, addressed from the upper left of the arena.
const WIDTH = 15;
const HEIGHT = 13;
const STARTS = [[1, 1], [13, 11], [13, 1], [1, 11]];
const DIRECTIONS = [
  {name: "up", dx: 0, dy: -1, mask: 1, sprite: 9},
  {name: "right", dx: 1, dy: 0, mask: 8, sprite: 3},
  {name: "down", dx: 0, dy: 1, mask: 2, sprite: 0},
  {name: "left", dx: -1, dy: 0, mask: 4, sprite: 6},
];
const WALK_FRAMES = [0, 1, 0, 2];
const RNG_BYTES = "06f0567603eb28e634999d82beee46a1ea544bc844f30653bc41a43bc82bca317f4c2d66be0b38b345a4a90ada5a3350646e1c091189df886fbaca829542a1283bb6383edc431bcadb21294b9a6d339ba303a1e6c1180d61279ce59e87aa0bbc3b9a77b75f68d3abf48e1dcdfe8b4853a5a1dab956978efce283f3b89de80a5d80a5";

function randomSource(seed) {
  const table = Uint8Array.from(RNG_BYTES.match(/../g), byte => parseInt(byte, 16));
  let index = seed & 127;
  return limit => {
    const word = table[index] | table[index + 1] << 8;
    const next = table[index + 1] | table[index + 2] << 8;
    const mixed = word ^ next;
    table[index] = mixed;
    table[index + 1] = mixed >> 8;
    index = (index + word + 1) & 127;
    return word % limit;
  };
}

function arena(random, variant) {
  const map = Array.from({length: WIDTH * HEIGHT}, (_, index) => {
    const x = index % WIDTH, y = Math.floor(index / WIDTH);
    if (x === 0 || y === 0 || x === 14 || y === 12 || (!(x & 1) && !(y & 1))) return "*";
    if (STARTS.some(([sx, sy]) => Math.abs(x - sx) + Math.abs(y - sy) <= 1)) return ".";
    return "A";
  });
  for (const [symbol, count] of [[".", 44], ["B", 6], ["C", 6], ["D", variant ? 4 : 0]]) {
    for (let i = 0; i < count; i++) {
      let index;
      do {
        const row = random(HEIGHT + 1);
        index = row * WIDTH + random(WIDTH + 1);
      } while (map[index] !== "A");
      map[index] = symbol;
    }
  }
  return map;
}

function makePlayer(id, wins) {
  const [col, row] = STARTS[id];
  return {
    id, x: col * 16 + 16, y: row * 16 + 32, status: "alive", direction: "down",
    frame: id * 20, walkPhase: 0, walkClock: 0, wins,
    capacity: 1, placed: 0, range: 2, illness: -1, illnessTicks: 0,
  };
}

function makeState(map, scores, winsToMatch, random, variant) {
  return {
    map, scores: [...scores], winsToMatch, random, variant,
    players: scores.map((wins, id) => makePlayer(id, wins)),
    bombs: Array(8).fill(null), enemies: [], blocks: [], burningItems: [], tiles: [],
    danger: new Set(), events: [], status: "playing", winner: null, tick: 0, endTicks: 0,
    secondsRemaining: scores.length === 4 ? 240 : 180,
  };
}

export function createBattle({seed = 0, variant = 0, winsToMatch = 3, scores = [0, 0]} = {}) {
  const random = randomSource(seed);
  return makeState(arena(random, variant), scores, winsToMatch, random, variant);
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

function cellOf(x, y) {
  return ((y - 24) >> 4) * WIDTH + ((x - 8) >> 4);
}

function canWalk(tile) {
  return tile === "." || tile === "-" || (tile >= "a" && tile <= "u");
}

// CS:483C–49A7. The perpendicular correction is also applied when the
// forward neighbour is open. At a blocked corner only the correction moves.
function movePixel(map, player, direction) {
  const {dx, dy} = direction;
  const offsetX = ((player.x - 8) & 15) - 8;
  const offsetY = ((player.y - 24) & 15) - 8;
  const along = dx ? offsetX : offsetY;
  const across = dx ? offsetY : offsetX;
  const side = Math.sign(across);
  const next = cellOf(player.x, player.y) + dx + WIDTH * dy;
  if (along !== 0 || canWalk(map[next])) {
    player.x += dx || -side;
    player.y += dy || -side;
  } else if (side && canWalk(map[next + side * (dx ? WIDTH : 1)])) {
    player.x += dx ? 0 : side;
    player.y += dy ? 0 : side;
  }
}

function walk(state, player, mask) {
  const direction = [0, 2, 3, 1].map(i => DIRECTIONS[i]).find(dir => dir.mask & mask);
  if (direction) {
    const speed = player.illness === 0 ? 1 : player.illness === 1 ? 12 : 3;
    for (let i = 0; i < speed; i++) movePixel(state.map, player, direction);
    // Both the single-pixel routine and its caller advance this clock.
    for (let i = 0; i <= speed; i++) {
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
  state.tiles.push({col: cell % WIDTH, row: Math.floor(cell / WIDTH), tileId});
}

function placeBomb(state, player) {
  const cell = cellOf(player.x, player.y);
  if (state.map[cell] !== "." || player.placed >= player.capacity) return;
  const slot = state.bombs.indexOf(null);
  if (slot < 0) return;
  state.map[cell] = "+";
  player.placed++;
  state.bombs[slot] = {
    col: cell % WIDTH, row: Math.floor(cell / WIDTH), cell, owner: player.id,
    phase: 0, clock: 0, timer: 210, arms: [],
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
    } else if (Object.hasOwn(REVEALED, symbol) && state.blocks.length < 8) {
      state.blocks.push({cell, symbol, age: 0});
      state.map[cell] = "V";
    } else if (["a", "b", "c"].includes(symbol) && state.burningItems.length < 3) {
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
    bomb.arms[dir] = traceArm(state, bomb.cell, dx + WIDTH * dy, owner.range);
  }
  state.events.push("blast");
}

function fireFrame(state, bomb) {
  const frame = -bomb.phase;
  overlay(state, bomb.cell, 52 + BLAST_CENTER[frame]);
  state.danger.add(bomb.cell);
  for (const [direction, length] of bomb.arms.entries()) {
    const {dx, dy} = DIRECTIONS[direction];
    const delta = dx + WIDTH * dy;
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

function updateBombs(state) {
  for (let slot = 0; slot < state.bombs.length; slot++) {
    const bomb = state.bombs[slot];
    if (!bomb) continue;
    bomb.timer -= 4;
    if (bomb.timer < 0) {
      ignite(state, bomb);
    } else if (bomb.phase >= 0) {
      bomb.clock += 4;
      if (bomb.clock >= 15) {
        bomb.clock = 0;
        bomb.phase = (bomb.phase + 1) & 3;
      }
      overlay(state, bomb.cell, 9 + WALK_FRAMES[bomb.phase]);
    } else if (--bomb.phase < -11) {
      state.bombs[slot] = null;
      state.map[bomb.cell] = ".";
    } else {
      fireFrame(state, bomb);
    }
  }
}

function updateBlocks(state) {
  state.blocks = state.blocks.filter(block => {
    const frames = BLOCK_FRAMES[block.symbol];
    const frame = Math.floor(++block.age / 2);
    if (frame < frames.length) {
      overlay(state, block.cell, frames[frame]);
      return true;
    }
    state.map[block.cell] = REVEALED[block.symbol];
    return false;
  });
  state.burningItems = state.burningItems.filter(item => {
    if (++item.age < 14) return true;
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
  const cell = cellOf(player.x, player.y);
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
    const cell = cellOf(carrier.x, carrier.y);
    for (const other of state.players) {
      if (other.status !== "out" && other.illness === -1 && cellOf(other.x, other.y) === cell) {
        other.illness = carrier.illness;
        other.illnessTicks = 180;
      }
    }
  }
}

function updateDeaths(state) {
  for (const player of state.players) {
    if (player.status === "dying") {
      const phase = Math.floor(++player.deathAge / 3);
      if (phase === DEATH_FRAMES.length) player.status = "out";
      else player.frame = 20 * player.id + DEATH_FRAMES[phase];
    }
  }
  for (const player of state.players) {
    if (player.status !== "alive") continue;
    const cell = cellOf(player.x, player.y);
    if (state.danger.has(cell) || state.enemies.some(enemy =>
      enemy.status === "alive" && cellOf(enemy.x + 8, enemy.y + 8) === cell)) {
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
  for (const player of state.players) updatePlayer(state, player, masks[player.id] ?? 0);
  spreadIllness(state);
  updateDeaths(state);
  checkResult(state);
  return state;
}
