"""Reconstruct selected boss overlays from the DOS draw calls of a winning replay."""
import base64
import json
import zlib
from pathlib import Path

from unicorn import UC_HOOK_CODE
from unicorn.x86_const import (UC_X86_REG_BX, UC_X86_REG_CX, UC_X86_REG_DI,
                               UC_X86_REG_DS, UC_X86_REG_DX, UC_X86_REG_ES, UC_X86_REG_SI)

from world1_dos import DS, ROOT, World


def collect():
    routes = json.loads(Path(__file__).with_name('world3-keyboard.json').read_text())
    route = next(r for r in routes if r['stage'] == 8)
    game = World(8, seed=route['seed'], world=3)
    # CS:6888 draws each worm from tail to head. Read the actual DOS descriptor
    # and pixel origin at each call, before the hardware-specific blitter runs.
    sprites = {base + part * 0x26 + 0x16: worm for worm, base in
               enumerate([0x72a4, 0x7388]) for part in range(6)}
    draws = []
    def capture(cpu, address, size, data):
        desc = cpu.reg_read(UC_X86_REG_SI)
        if desc not in sprites:
            return
        assert game.read(desc + 2) == 0x1463
        tint = cpu.reg_read(UC_X86_REG_BX) & 255 if address == 0x09fd else None
        draws.append((sprites[desc], game.read(desc), cpu.reg_read(UC_X86_REG_DX),
                      cpu.reg_read(UC_X86_REG_CX), game.read(desc + 4) * 4,
                      game.read(desc + 6), tint))
    for address in [0x08b2, 0x09fd]:
        game.cpu.mem_write(address, b'\xc3')
        game.cpu.hook_add(UC_HOOK_CODE, capture, begin=address, end=address)
    game.cpu.ctl_flush_tb()
    samples, seen = [], set()
    for mask, count in route['runs']:
        for _ in range(count):
            draws.clear()
            game.step(mask)
            appearance = tuple((sum(d[0] == w for d in draws),
                                any(d[0] == w and d[-1] is not None for d in draws))
                               for w in (0, 1))
            if appearance not in seen or game.tick % 32 == 1 or game.tick == route['cleared']:
                samples.append((game.tick, game.read(0x203e) - 128, draws[:]))
                seen.add(appearance)
    assert game.tick == route['cleared'] and game.read(0x4f7c) == 2
    assert len(samples[0][2]) == 12 and not samples[-1][2]
    assert all(any(state[w][1] for state in seen) for w in (0, 1))

    atlas = (ROOT / 'original-DOS/GFX/08.IMG').read_bytes()
    game.cpu.mem_write(0x24030, atlas)
    for reg, value in [(UC_X86_REG_DS, DS // 16), (UC_X86_REG_ES, 0x5000),
                       (UC_X86_REG_DI, 0), (UC_X86_REG_CX, 200)]:
        game.cpu.reg_write(reg, value)
    game.call(0x51c)
    pixels = game.cpu.mem_read(0x50000, 64000)
    colors = [bytes(round((c >> 2) * 255 / 63) for c in atlas[p:p+3]) + b'\xff'
              for p in range(48, 816, 3)]
    overlays = {}
    for tick, camera, commands in samples:
        rgba = bytearray(256 * 232 * 4)
        for _, offset, x, y, width, height, tint in commands:
            for row in range(height):
                for col in range(width):
                    screen_x, screen_y = x + col - camera, y + row
                    if not (0 <= screen_x < 256 and 24 <= screen_y < 232):
                        continue
                    index = pixels[offset + row * 320 + col]
                    if index != 3:
                        pos = 4 * (screen_y * 256 + screen_x)
                        rgba[pos:pos+4] = colors[index if tint is None else tint]
        overlays[tick] = base64.b64encode(zlib.compress(rgba)).decode('ascii')
    return overlays


if __name__ == '__main__':
    print(json.dumps(collect()))
