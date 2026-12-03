// DS:20A3 contains the bit masks, DS:20B9 their byte selectors. Pairs of
// letters encode low nibble first, with a different alphabet for each pair.
const fields = [4, 4, 4, 4, 1, 5];

export function encodePassword(assets, stage, equipment, shift = 0, flips = 0, world = 1) {
  const bytes = [0, 0, 0, 0];
  const values = [world, stage, equipment.capacity, equipment.range, Number(equipment.speed === 0x3c0)];
  let position = 0, ones = 0;
  for (const [field, length] of fields.entries()) {
    const value = values[field] ?? ones;
    for (let bit = length - 1; bit >= 0; bit--, position++) {
      if (!(value & (1 << bit))) continue;
      bytes[assets.byte(0x20b9 + position)] |= assets.byte(0x20a3 + position);
      ones++;
    }
  }
  const payload = ((bytes[1] | bytes[2] << 8 | bytes[3] << 16) << shift) | 0;
  bytes[0] = 0x10 | (flips << 5) | shift;
  for (let i = 1; i < 4; i++) bytes[i] = ((payload >>> (8 * (i - 1))) & 255) ^ (flips & (1 << (i - 1)) ? 255 : 0);
  return bytes.map((b, i) => String.fromCharCode(
    assets.byte(0x20cf + 16 * i + (b & 15)), assets.byte(0x20cf + 16 * i + (b >>> 4))
  )).join('');
}

export function decodePassword(assets, input) {
  const text = input.trim().toLowerCase();
  if (!/^[a-z]{8}$/.test(text)) return null;
  const bytes = [];
  for (let i = 0; i < 4; i++) {
    let alphabet = '';
    for (let j = 0; j < 16; j++) alphabet += String.fromCharCode(assets.byte(0x20cf + 16 * i + j));
    const low = alphabet.indexOf(text[2 * i]), high = alphabet.indexOf(text[2 * i + 1]);
    if (low < 0 || high < 0) return null;
    bytes.push(low | (high << 4));
  }
  const header = bytes[0];
  if ((header & 0x18) !== 0x10) return null;
  for (let i = 1; i < 4; i++) if (header & (1 << (4 + i))) bytes[i] ^= 255;
  const payload = (bytes[1] | bytes[2] << 8 | bytes[3] << 16) >>> (header & 7);
  for (let i = 1; i < 4; i++) bytes[i] = (payload >>> (8 * (i - 1))) & 255;
  let position = 0;
  function read(length) {
    let value = 0;
    for (let i = 0; i < length; i++, position++) {
      const selected = bytes[assets.byte(0x20b9 + position)] & assets.byte(0x20a3 + position);
      value = (value << 1) | Number(Boolean(selected));
    }
    return value;
  }
  const world = read(4), stage = read(4), capacity = read(4), range = read(4);
  const speed = read(1) ? 0x3c0 : 0x300;
  // The DOS reader at CS:0F07 checks only the first of the five count bits.
  if (read(1) || world < 1 || world > 2 || stage < 1 || stage > 8) return null;
  return {world, stage, equipment: {capacity, range, speed}};
}
