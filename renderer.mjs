function raster(atlas, palette, masked) {
  const canvas = document.createElement('canvas');
  canvas.width = atlas.width;
  canvas.height = atlas.height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < atlas.pixels.length; i++) {
    const index = atlas.pixels[i];
    const color = typeof masked === 'number' ? masked : index;
    for (let c = 0; c < 3; c++) image.data[4 * i + c] = Math.round((palette[3 * color + c] >> 2) * 255 / 63);
    image.data[4 * i + 3] = masked && index === 3 ? 0 : 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function drawCastle(canvas, atlas) {
  const scene = raster(atlas, atlas.palette, false);
  canvas.getContext('2d').drawImage(scene, 0, 0, 256, 132, 0, 0, 256, 132);
}

export function createPainter(canvas, assets, sources) {
  const ctx = canvas.getContext('2d', {alpha: false});
  ctx.imageSmoothingEnabled = false;
  const word = assets.word;
  let paletteKey;
  function usePalette(key, palette) {
    if (key === paletteKey) return;
    paletteKey = key;
    for (const source of sources.values()) {
      source.variants ??= new Map();
      source.current = palette;
    }
  }
  function draw(target, offset, segment, width, height, x, y, masked) {
    const source = sources.get(segment);
    if (!source || width <= 0 || height <= 0) return;
    const pos = offset - source.base;
    const cacheKey = paletteKey + '/' + masked;
    if (!source.variants.has(cacheKey)) source.variants.set(cacheKey, raster(source.atlas, source.current, masked));
    target.drawImage(source.variants.get(cacheKey), pos % 320, Math.floor(pos / 320),
      width, height, x, y, width, height);
  }
  function descriptor(target, address, x, y, masked = false) {
    draw(target, word(address), word(address + 2), 4 * word(address + 4), word(address + 6), x, y, masked);
  }
  function tile(id, x, y) {
    descriptor(ctx, 0x0ee2 + id * 8, x, y);
  }
  return {ctx, usePalette, draw, descriptor, tile};
}

export function createRenderer(canvas, assets) {
  const {ctx, usePalette, draw, descriptor, tile} = createPainter(canvas, assets, new Map([
    [0x1463, {base: 0, atlas: assets.terrain}],
    [0x3170, {base: 8, atlas: assets.battleUi}],
    [0x4110, {base: 8, atlas: assets.actors}]
  ]));
  const word = assets.word;
  const palettes = new Map();
  function applyPalette(players, cycle) {
    let skulls = 0;
    for (const p of players) {
      if (p.illnessTicks && (p.illnessTicks & 4)) skulls |= 1 << p.id;
    }
    const key = players.length + '/' + skulls + '/' + cycle;
    if (!palettes.has(key)) {
      const palette = assets.terrain.palette.slice();
      const copyDac = (pointer, index, count) => {
        for (let i = 0; i < count * 3; i++) palette[index * 3 + i] = assets.byte(pointer + i) << 2;
      };
      for (const p of players) {
        const table = word(0x3fac + 4 * p.id + (skulls & (1 << p.id) ? 2 : 0));
        copyDac(table + 4, word(table + 2), word(table));
      }
      if (cycle >= 0) copyDac(cycle ? 0x3fa9 : 0x3fa6, 0x20, 1);
      palettes.set(key, palette);
    }
    usePalette(key, palettes.get(key));
  }
  const ground = {'*': 1, A: 2, B: 2, C: 2, D: 2, a: 12, b: 13, c: 14};
  function render(state) {
    applyPalette(state.players, state.tick < 5 ? -1 : (Math.floor(state.tick / 5) - 1) & 1);
    tile(17, 0, 0);
    const seconds = state.secondsRemaining;
    tile(18 + Math.floor(seconds / 60), 32, 9);
    tile(18 + Math.floor(seconds % 60 / 10), 48, 9);
    tile(18 + seconds % 10, 56, 9);
    state.scores.forEach((value, i) => tile(18 + value, 104 + i * 32, 9));
    for (let row = 0; row < 13; row++) {
      const y = 24 + row * 16;
      tile(15, 0, y);
      tile(16, 248, y);
      for (let col = 0; col < 15; col++) tile(ground[state.map[row * 15 + col]] ?? 0, 8 + col * 16, y);
    }
    for (const change of state.tiles) tile(change.tileId, 8 + change.col * 16, 24 + change.row * 16);
    for (const item of state.burningItems) {
      const offset = 0xd708 + 32 * Math.floor(item.age / 2);
      draw(ctx, offset, 0x4110, 28, 27, 16 * (item.cell % 15) + 2, 16 * Math.floor(item.cell / 15) + 13, true);
    }
    for (const enemy of state.enemies) {
      if (enemy.status === 'out') continue;
      if (enemy.sprite) {
        const {offset, segment, width, height} = enemy.sprite;
        draw(ctx, offset, segment, width, height, enemy.x, enemy.y - 2, true);
      }
    }
    for (const player of state.players) {
      if (player.status !== 'out') descriptor(ctx, 0x180c + player.frame * 16, player.x - 11, player.y - 13, true);
    }
  }
  function portrait(canvas, id) {
    applyPalette([{id: 0}, {id: 1}], -1);
    const ctx = canvas.getContext('2d');
    descriptor(ctx, 0x180c + id * 20 * 16, 0, 0, true);
  }
  return {render, portrait};
}
