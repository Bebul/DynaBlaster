"""Print RGBA hashes for the 257 horizontal views of each wide stage."""
import hashlib
import json

from unicorn import UC_HOOK_CODE
from unicorn.x86_const import (UC_X86_REG_AX, UC_X86_REG_CX, UC_X86_REG_DI,
                               UC_X86_REG_DS, UC_X86_REG_ES)

from world1_dos import DS, ROOT, World


class TileLayer(World):
    def terrain_hash(self):
        # Capture the DOS draw list before the game replaces decorative borders
        # with collision walls. Final corner tiles overwrite the side strips.
        self.blits = []
        def capture(cpu, address, size, data):
            self.blits.append((cpu.reg_read(UC_X86_REG_DI), cpu.reg_read(UC_X86_REG_AX)))
        handle = self.cpu.hook_add(UC_HOOK_CODE, capture, begin=0x0db1, end=0x0db1)
        self.cpu.mem_write(0x0db1, b'\xc3')
        self.call(0x30bb)
        self.cpu.hook_del(handle)

    def viewports(self):
        # Execute the shipped decoder at CS:051C to get 07.IMG's pixel indices.
        atlas = (ROOT / 'original-DOS/GFX/07.IMG').read_bytes()
        self.cpu.mem_write(0x24030, atlas)
        for reg, value in [(UC_X86_REG_DS, DS // 16), (UC_X86_REG_ES, 0x5000),
                           (UC_X86_REG_DI, 0), (UC_X86_REG_CX, 200)]:
            self.cpu.reg_write(reg, value)
        self.call(0x51c)
        pixels = self.cpu.mem_read(0x50000, 64000)
        frame = bytearray(512 * 208)
        for di, tile in self.blits:
            descriptor = 0xee2 + tile * 8
            src = self.read(descriptor)
            assert self.read(descriptor + 2) == 0x1463
            width, height = 4 * self.read(descriptor + 4), self.read(descriptor + 6)
            x, y = 4 * (di % 128), di // 128 - 24
            for row in range(height):
                dst = 512 * (y + row) + x
                addr = src + row * 320
                frame[dst:dst+width] = pixels[addr:addr+width]
        colors = [bytes(round((c >> 2) * 255 / 63) for c in atlas[p:p+3]) + b'\xff'
                  for p in range(48, 816, 3)]
        rgba = b''.join(colors[p] for p in frame)
        hashes = []
        for x in range(257):
            view = hashlib.sha256()
            for row in range(208):
                offset = 4 * (512 * row + x)
                view.update(rgba[offset:offset+1024])
            hashes.append(view.hexdigest())
        return hashes


if __name__ == '__main__':
    print(json.dumps({stage: TileLayer(stage, world=2).viewports() for stage in (5, 6, 8)}))
