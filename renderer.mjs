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
    resize(state.width * 16 + 16, state.height * 16 + 24);
    applyPalette(state.players, state.tick < 5 ? -1 : (Math.floor(state.tick / 5) - 1) & 1);
    const pad = (canvas.width - 256) / 2;
    ctx.save();
    ctx.translate(pad, 0);
    tile(17, 0, 0);
    // The atlas has five score slots. Repeat the plain strip between
    // the timer and portraits, retaining the original two-pixel borders.
    if (!state.demoInputs) {
      const end = 86 + state.players.length * 32;
      ctx.drawImage(canvas, pad + 254, 0, 2, 24, 254 + pad, 0, 2, 24);
      ctx.drawImage(canvas, pad + 70, 0, 1, 24, end, 0, 254 + pad - end, 24);
      if (pad) {
        ctx.drawImage(canvas, pad, 0, 2, 24, -pad, 0, 2, 24);
        ctx.drawImage(canvas, pad + 70, 0, 1, 24, 2 - pad, 0, pad, 24);
      }
    }
    const seconds = state.secondsRemaining;
    tile(18 + Math.floor(seconds / 60), 32, 9);
    tile(18 + Math.floor(seconds % 60 / 10), 48, 9);
    tile(18 + seconds % 10, 56, 9);
    state.scores.forEach((value, i) => tile(18 + value, 104 + i * 32, 9));
    ctx.restore();
    for (let row = 0; row < state.height; row++) {
      const y = 24 + row * 16;
      tile(15, 0, y);
      tile(16, canvas.width - 8, y);
      for (let col = 0; col < state.width; col++) tile(ground[state.map[row * state.width + col]] ?? 0, 8 + col * 16, y);
    }
    for (const change of state.tiles) tile(change.tileId, 8 + change.col * 16, 24 + change.row * 16);
    for (const item of state.burningItems) {
      const offset = 0xd708 + 32 * Math.floor(item.age / 2);
      draw(ctx, offset, 0x4110, 28, 27, 16 * (item.cell % state.width) + 2, 16 * Math.floor(item.cell / state.width) + 13, true);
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
    applyPalette([0, 1, 2, 3].map(id => ({id})), -1);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    descriptor(ctx, 0x180c + id * 20 * 16, 0, 0, true);
  }
  function resize(width, height) {
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
  }
  // CS:20D2. Additional rows reuse the bottom edge of the previous row.
  function border(y, rows, joined = false) {
    const bottom = y + (rows + 1) * 8;
    tile(joined ? 0x40 : 0x3a, 12, y);
    tile(0x3e, 12, bottom);
    for (let x = 20; x < 236; x += 8) {
      tile(0x3b, x, y);
      tile(0x3b, x, bottom);
    }
    tile(joined ? 0x41 : 0x3c, 236, y);
    tile(0x3f, 236, bottom);
    for (let row = y + 8; row < bottom; row += 8) {
      tile(0x3d, 12, row);
      tile(0x3d, 236, row);
    }
  }
  function pairs(address, count = 4) {
    for (let i = 0; i < count; i++, address += 4) {
      const di = word(address);
      if (di === 0xffff) break;
      tile(word(address + 2), 4 * (di % 128), di >> 7);
    }
  }
  function lettering(address) {
    const di = word(address);
    for (let i = address + 2, x = 4 * (di % 128); assets.byte(i) !== 255; i++, x += 8) {
      let glyph = 0;
      while (glyph < 43 && assets.byte(0x383a + glyph) !== assets.byte(i)) glyph++;
      draw(ctx, 0xc808 + word(0x3865 + glyph * 2), 0x3170, 8, 7, x, di >> 7);
    }
  }
  function animation(address, width, height, x, y) {
    draw(ctx, word(address), word(address + 2), width, height, x, y, true);
  }
  function results(state, tick) {
    resize(256, 232);
    const {winner, scores, winsToMatch} = state;
    applyPalette(scores.map((_, id) => ({id})), -1);
    const rgb = palettes.get(scores.length + '/0/-1').slice(0x48 * 3, 0x48 * 3 + 3);
    ctx.fillStyle = 'rgb(' + Array.from(rgb, v => Math.round((v >> 2) * 255 / 63)).join(',') + ')';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (winner === null) {
      tile(0x51, 64, 35);
      tile(0x52, 132, 35);
      border(122, 10);
      pairs(word(0x23ce + (scores.length - 2) * 2));
      const frame = tick === 0 ? 1 : tick + 2;
      animation(0x259a + frame % 6 * 4, 64, 36, 96, 100);
    } else if (state.status === 'matchOver' && tick >= 78) {
      // CS:19CE, table of victory banners and two independent animations.
      tick -= 78;
      pairs(0x266e, 3);
      tile(0x58 + winner, 72, 150);
      let x = 180 - scores.length * 8;
      for (let id = 0; id < scores.length; id++) {
        if (id !== winner) {
          tile(0x5c + id, x, 150);
          x += 20;
        }
      }
      border(108, 12);
      const frame = tick === 0 ? 1 : tick + 2;
      animation(0x259a + frame % 6 * 4, 64, 36, 142, 94);
      const address = (winner === 2 ? 0x257e : 0x2562) + (Math.floor(frame / 3) % 4) * 6;
      const dy = word(address + 4);
      animation(address, 8, 21, 71, 150 + dy);
      descriptor(ctx, 0x244e, 54, 79 + dy, true);
      if (tick >= 18) lettering(0x236d);
      if (tick >= 31 && (tick - 31) % 18 < 10) lettering(0x2377);
    } else {
      tile(0x4a + winsToMatch, 72, 15);
      tile(0x50, 88, 15);
      tile(0x68, 180, 15);
      scores.forEach((score, id) => {
        border(52 + id * 32, 3, id > 0);
        pairs(word(0x25b6 + id * 2), 3 + score - Number(id === winner && tick < 38));
      });
      if (tick < 38 || tick >= 53) return;
      const center = 0x23fe + winner * 20 + (scores[winner] - 1) * 4;
      const frame = 0x24e6 + (tick - 38) * 8;
      const dx = word(frame + 4) - 65536, dy = word(frame + 6) - 65536;
      for (let i = 0; i < 4; i++) {
        draw(ctx, word(frame) + i * 16, word(frame + 2), 16, 15,
          word(center) + (i & 1 ? -dx : dx), word(center + 2) + (i & 2 ? -dy : dy), true);
      }
    }
  }
  return {render, portrait, results};
}
