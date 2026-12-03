import { createPainter } from './renderer.mjs';

// CS:30BB, 312E and 317E. The decorated border survives the conversion to
// solid collision cells; different tiles cap its two bottom corners.
export function worldTiles(assets, world = 1) {
  const {word, byte} = assets;
  const table = 0x271c + 4 * world;
  const letters = word(table), ids = word(table + 2);
  const tiles = new Map();
  for (let i = 0; byte(letters + i) !== 255; i++) {
    tiles.set(String.fromCharCode(byte(letters + i)), word(ids + i * 2));
  }
  for (const [letter, id] of Object.entries({f:145,g:146,h:147,i:148,j:149,k:150,l:151,m:152,o:154,p:155,s:158,u:160})) {
    tiles.set(letter, id);
  }
  return (state, col, row) => {
    if (col < 0) return row === state.height - 1 ? 0x84 : 0x83;
    if (col === state.width) return row === state.height - 1 ? 0x7d : 0x7c;
    const cell = row * state.width + col;
    const symbol = state.map[cell];
    const floor = row !== 1 && (row & 1) && !(col & 1) ? 0x6a : 0x69;
    if (symbol === '.' || symbol === '+' || symbol === '-' || symbol === 'V') return floor;
    return tiles.get(symbol === '*' ? state.initialMap[cell] : symbol) ?? floor;
  };
}

function createStageRenderer(canvas, assets, world, atlas) {
  const {ctx, usePalette, draw, descriptor, tile} = createPainter(canvas, assets, new Map([
    [0x1463, {base:0, atlas}],
    [0x3170, {base:8, atlas:assets.monsters}],
    [0x4110, {base:8, atlas:assets.soloActors}],
  ]));
  const terrain = worldTiles(assets, world);
  const palettes = new Map();
  function colors(state) {
    const cycle = state.tick < 5 ? -1 : (Math.floor(state.tick / 5) - 1) & 1;
    const clear = state.enemies.every(enemy => enemy.status !== 'alive');
    const flash = clear && (state.tick & 4) ? 1 : 0;
    const key = state.tick === 0 ? 'initial' : cycle + '/' + flash;
    if (!palettes.has(key)) {
      const palette = atlas.palette.slice();
      const dac = (index, addr) => {
        for (let c = 0; c < 3; c++) palette[index * 3 + c] = assets.byte(addr + c) << 2;
      };
      if (cycle >= 0) dac(0x20, cycle ? 0x3fa9 : 0x3fa6);
      if (state.tick) dac(0x21, 0x4f9a + flash * 3);
      palettes.set(key, palette);
    }
    usePalette(key, palettes.get(key));
    return clear;
  }
  function sprite(s, x, y) {
    draw(ctx, s.offset, s.segment, s.width, s.height, x, y, s.flash ? 0x69 : true);
  }
  function digits(value, right) {
    let text = String(value);
    for (let i = 0; i < text.length; i++) {
      tile(0xa2 + Number(text[i]), right - 8 * (text.length - 1 - i), 9);
    }
  }
  function stageCard(stage) {
    // CS:23A9. The original card occupies a single 256-pixel VGA page.
    const palette = atlas.palette;
    usePalette('stage-card', palette);
    const rgb = palette.slice(0x61 * 3, 0x61 * 3 + 3).map(v => Math.round((v >> 2) * 255 / 63));
    ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    tile(0xac, 60, 100);
    tile(0xad + world, 140, 100);
    tile(0xad + stage, 156, 100);
  }
  function portrait(canvas) {
    usePalette('initial', atlas.palette);
    descriptor(canvas.getContext('2d'), 0x180c, 0, 0, true);
  }
  function render(state) {
    const clear = colors(state);
    const {width, height, cameraX, cameraY} = state;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 24, 256, 208);
    ctx.clip();
    ctx.translate(-cameraX, -cameraY);
    const top = Math.floor(cameraY / 16);
    for (let row = top; row < Math.min(height, top + 14); row++) {
      const y = 24 + row * 16;
      tile(terrain(state, -1, row), 0, y);
      for (let col = 0; col < width; col++) tile(terrain(state, col, row), 8 + col * 16, y);
      tile(terrain(state, width, row), 8 + width * 16, y);
    }
    for (const {col, row, tileId} of state.tiles) {
      const id = tileId === 0 || tileId === 0x69 ? terrain(state, col, row) : tileId;
      tile(id, 8 + col * 16, 24 + row * 16);
    }
    for (const item of state.burningItems) {
      const addr = 0x3a60 + 4 * Math.floor(item.age / 2);
      draw(ctx, assets.word(addr), assets.word(addr + 2), 28, 27,
        2 + (item.cell % width) * 16, 13 + Math.floor(item.cell / width) * 16, true);
    }
    if (clear && state.hiddenBonusCell != null && (state.tick & 8)) {
      const cell = state.hiddenBonusCell;
      tile(0x85, 8 + (cell % width) * 16, 24 + Math.floor(cell / width) * 16);
    }
    for (const enemy of state.enemies) {
      if (enemy.sprite && enemy.status !== 'out') sprite(enemy.sprite, enemy.x, enemy.y - 2);
    }
    for (const art of state.bossSprites) sprite(art, art.x, art.y);
    const p = state.players[0];
    if (p.status !== 'out' && p.status !== 'exiting') {
      const flash = p.status === 'alive' && (p.abilities & 8) && !(state.tick & 2);
      descriptor(ctx, 0x180c + p.frame * 16, p.x - 11, p.y - 13, flash ? 0xfe : true);
      if (state.waterSprite) sprite(state.waterSprite, state.waterSprite.x, state.waterSprite.y);
    }
    for (const art of state.exitSprites) sprite(art, art.x, art.y);
    ctx.restore();
    draw(ctx, 0xb908, 0x4110, 256, 24, 0, 0, false);
    digits(state.score * 100, 80);
    digits(state.highScore * 100, 240);
    digits(Math.floor(state.secondsRemaining / 60), 104);
    const secs = state.secondsRemaining % 60;
    tile(0xa2 + Math.floor(secs / 10), 120, 9);
    tile(0xa2 + secs % 10, 128, 9);
    digits(state.lives, 152);
  }
  return {render, stageCard, portrait};
}

export function createWorldRenderer(canvas, assets) {
  const stages = new Map([
    [1, createStageRenderer(canvas, assets, 1, assets.world)],
    [2, createStageRenderer(canvas, assets, 2, assets.secondWorld)],
    [3, createStageRenderer(canvas, assets, 3, assets.thirdWorld)],
  ]);
  const map = createPainter(canvas, assets, new Map([[0x1463, {base: 0, atlas: assets.worldMap}]]));
  const mapPalettes = [assets.worldMap.palette];
  for (const address of [0x32be, 0x32c1]) {
    const palette = assets.worldMap.palette.slice();
    for (let c = 0; c < 3; c++) palette[0x20 * 3 + c] = assets.byte(address + c) << 2;
    mapPalettes.push(palette);
  }
  // CS:2285 and 2371. The map uses its own atlas and palette. DI counts
  // groups of four pixels in a 128-byte row, including the hidden half-page.
  function worldCard(world, tick) {
    const blink = tick < 2 ? 0 : 1 + ((Math.floor(tick / 2) - 1) & 1);
    map.usePalette(blink, mapPalettes[blink]);
    map.ctx.fillStyle = '#000';
    map.ctx.fillRect(0, 0, canvas.width, canvas.height);
    map.tile(0xb7, 0, 30);
    map.tile(0xb8, 84, 200);
    map.tile(0xb8 + world, 152, 201);
    const marker = 0x326b + ((tick * 4) & 0x18);
    const position = 0x328b + world * 4;
    map.descriptor(map.ctx, marker, assets.word(position), assets.word(position + 2), true);
  }
  return {
    render: state => stages.get(state.world).render(state),
    stageCard: (stage, world) => stages.get(world).stageCard(stage),
    portrait: target => stages.get(1).portrait(target),
    worldCard,
  };
}
