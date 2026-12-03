import { randomSource } from './engine.mjs';

// CS:5462 copies the whole 440-byte template before CS:32BD draws positions.
// The random moduli include the right/bottom endpoints, even on shorter maps.
export function campaignLayout(assets, stage, random) {
  if (!Number.isInteger(stage) || stage < 1 || stage > 8) throw new RangeError('Neznámá etapa světa 1.');
  const {word, byte} = assets;
  const world = word(0x4fbe);
  const record = word(world + 2 + stage * 2);
  const shape = word(record);
  const width = 15, height = shape === 2 ? 29 : 13;
  const template = word(0x4fb6 + shape * 2);
  const buffer = Array.from({length: 440}, (_, i) => String.fromCharCode(byte(template + i)));
  function replaceBrick(symbol) {
    let index;
    do { index = random(height + 1) * width + random(width + 1); }
    while (buffer[index] !== 'E');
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
    stage, width, height, shape, initialMap, groups, hiddenBonusCell,
    map: initialMap.map(symbol => borders.has(symbol) ? '*' : symbol),
    bricksRemaining: word(0x34b6 + shape * 2) - openings,
  };
}
