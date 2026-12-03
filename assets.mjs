// The DOS image loader looks for BODY directly: most shipped atlases have
// their FORM/ILBM identifiers overwritten, but retain the planar ILBM data.
export function decodeAtlas(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(20);
  const height = view.getUint16(22);
  let body = 816;
  while (body + 8 <= bytes.length && view.getUint32(body) !== 0x424f4459) body++;
  if (body + 8 > bytes.length || width !== 320 || !height || bytes[28] !== 8) {
    throw new Error('Neplatný obrazový atlas DOS.');
  }
  const end = body + 8 + view.getUint32(body + 4);
  if (end > bytes.length) throw new Error('Neúplný blok BODY.');
  const planes = new Uint8Array(width * height);
  let source = body + 8;
  let target = 0;
  while (source < end) {
    const tag = bytes[source++];
    const count = tag <= 127 ? tag + 1 : 257 - tag;
    const consumed = tag <= 127 ? count : 1;
    if (source + consumed > end || target + count > planes.length) throw new Error('Neplatný běh v atlasu.');
    if (tag <= 127) planes.set(bytes.subarray(source, source + count), target);
    else planes.fill(bytes[source], target, target + count);
    source += consumed;
    target += count;
  }
  if (target !== planes.length) throw new Error('Neúplná data obrazu.');
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + (x >> 3);
      const mask = 0x80 >> (x & 7);
      let index = 0;
      for (let plane = 0; plane < 8; plane++) {
        if (planes[start + plane * 40] & mask) index |= 1 << plane;
      }
      pixels[y * width + x] = index;
    }
  }
  return { width, height, pixels, palette: bytes.slice(48, 816) };
}

// Decode data only. The relative pointers in the resulting image are used to
// read the original tile, animation and sprite rectangle tables.
export function unpackImage(packed) {
  const image = new Uint8Array(0x14630);
  let pos = 0x20;
  let used = 0;
  function word() {
    if (pos + 2 > packed.length) throw new Error('Neúplný obraz hry.');
    const value = packed[pos] | (packed[pos + 1] << 8);
    pos += 2;
    return value;
  }
  let control = word();
  let remaining = 16;
  function bit() {
    const value = control & 1;
    control >>>= 1;
    if (--remaining === 0) {
      control = word();
      remaining = 16;
    }
    return value;
  }
  while (pos < packed.length) {
    if (bit()) {
      if (used >= image.length) throw new Error('Příliš dlouhý obraz hry.');
      image[used++] = packed[pos++];
      continue;
    }
    let distance, length;
    if (bit()) {
      const pair = word();
      distance = ((pair & 255) | ((pair >> 3) & 0x1f00)) - 8192;
      length = (pair >> 8) & 7;
      if (length) length += 2;
      else {
        length = packed[pos++];
        if (length === 0) break;
        if (length === 1) continue;
        length++;
      }
    } else {
      length = 2 + 2 * bit() + bit();
      distance = packed[pos++] - 256;
    }
    if (used + distance < 0 || used + length > image.length) throw new Error('Neplatný odkaz v obrazu hry.');
    for (let i = 0; i < length; i++, used++) image[used] = image[used + distance];
  }
  if (used !== image.length) throw new Error('Neúplný obraz hry.');
  return image;
}

export async function loadAssets() {
  async function bytes(path) {
    const response = await fetch('./original-DOS/' + path);
    if (!response.ok) throw new Error('Nelze načíst ' + path);
    return new Uint8Array(await response.arrayBuffer());
  }
  const [exe, demo, terrain, actors, battleUi, title, world, soloActors, monsters, secondWorld, thirdWorld, worldMap] = await Promise.all(
    ['DYNA.EXE', 'DEMO.DAT', 'GFX/05.IMG', 'GFX/02.IMG', 'GFX/15.IMG', 'GFX/19.IMG',
     'GFX/06.IMG', 'GFX/01.IMG', 'GFX/04.IMG', 'GFX/07.IMG', 'GFX/08.IMG', 'GFX/18.IMG'].map(bytes)
  );
  const image = unpackImage(exe);
  const view = new DataView(image.buffer, 0x9650);
  return {
    word: offset => view.getUint16(offset, true), byte: offset => view.getUint8(offset), demo,
    terrain: decodeAtlas(terrain), actors: decodeAtlas(actors),
    battleUi: decodeAtlas(battleUi), title: decodeAtlas(title),
    world: decodeAtlas(world), secondWorld: decodeAtlas(secondWorld), thirdWorld: decodeAtlas(thirdWorld),
    worldMap: decodeAtlas(worldMap),
    soloActors: decodeAtlas(soloActors), monsters: decodeAtlas(monsters)
  };
}
