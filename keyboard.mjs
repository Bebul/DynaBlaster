const profile = new Map([
  ['ArrowUp', [0, 1]], ['ArrowDown', [0, 2]], ['ArrowLeft', [0, 4]],
  ['ArrowRight', [0, 8]], ['Insert', [0, 16]], ['Numpad0', [0, 16]],
  ['KeyQ', [1, 1]], ['KeyA', [1, 2]], ['KeyZ', [1, 4]],
  ['KeyX', [1, 8]], ['Space', [1, 16]],
]);

export function createKeyboard() {
  const held = new Set();
  return {
    handles: code => profile.has(code),
    set(code, down) {
      if (down) held.add(code);
      else held.delete(code);
    },
    clear: () => held.clear(),
    masks() {
      const masks = [0, 0];
      for (const code of held) {
        const action = profile.get(code);
        if (action) masks[action[0]] |= action[1];
      }
      return masks;
    },
  };
}
