const profile = new Map([
  ['ArrowUp', [0, 1]], ['ArrowDown', [0, 2]], ['ArrowLeft', [0, 4]],
  ['ArrowRight', [0, 8]], ['Insert', [0, 16]], ['Numpad0', [0, 16]],
  ['KeyQ', [1, 1]], ['KeyA', [1, 2]], ['KeyZ', [1, 4]],
  ['KeyX', [1, 8]], ['Space', [1, 16]],
]);

export function createKeyboard(solo = false) {
  const held = new Set();
  const isRemote = code => solo && (code === 'End' || code === 'Numpad1');
  let detonate = false;
  return {
    handles: code => isRemote(code) || (profile.has(code) && (!solo || profile.get(code)[0] === 0)),
    set(code, down) {
      if (down && isRemote(code) && !held.has(code)) detonate = true;
      if (down) held.add(code);
      else held.delete(code);
    },
    clear() { held.clear(); detonate = false; },
    masks() {
      const masks = [detonate ? 32 : 0, 0];
      detonate = false;
      for (const code of held) {
        const action = profile.get(code);
        if (action) masks[action[0]] |= action[1];
      }
      return masks;
    },
  };
}
