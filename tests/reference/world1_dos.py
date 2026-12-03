"""Rebuild world1-dos.json with Python 3, Unicorn 2 and Node, from the repo root.

Run: python tests/reference/world1_dos.py
Verify the single-stage and continuous keyboard replays: python tests/reference/world1_dos.py --verify-keyboard
Only graphics, sound and menu calls are stubbed. All random values, map edits,
motion, bomb updates, enemy AI and boss transitions below run as original x86.
"""
import argparse
import hashlib
import json
import struct
import subprocess
from pathlib import Path

from unicorn import Uc, UC_ARCH_X86, UC_MODE_16, UC_HOOK_CODE
from unicorn.x86_const import (UC_X86_REG_CS, UC_X86_REG_DS, UC_X86_REG_ES,
                               UC_X86_REG_SS, UC_X86_REG_SP, UC_X86_REG_IP,
                               UC_X86_REG_DI, UC_X86_REG_AX)

ROOT = Path(__file__).resolve().parents[2]
IMAGE = subprocess.check_output(["node", "--input-type=module", "-e", """
import { readFileSync } from 'node:fs';
import { unpackImage } from './assets.mjs';
process.stdout.write(unpackImage(readFileSync('original-DOS/DYNA.EXE')));
"""], cwd=ROOT)
assert hashlib.sha256(IMAGE).hexdigest() == "c490ac052c11e40c5c1a9d7d5ec4f32eec12a7d513ccb80f2d57cbad725af6de"
DS = 0x9650
PLAYER = 0x3c5e
ENEMY = 0x4d50
BOSS = 0x72a4


class World:
    def __init__(self, stage, seed=0, world=1):
        self.cpu = Uc(UC_ARCH_X86, UC_MODE_16)
        self.cpu.mem_map(0, 0x100000)
        self.cpu.mem_write(0, IMAGE)
        for reg, value in [(UC_X86_REG_CS, 0), (UC_X86_REG_DS, DS // 16),
                           (UC_X86_REG_ES, DS // 16), (UC_X86_REG_SS, 0x8000)]:
            self.cpu.reg_write(reg, value)
        # Background, sprite and text drawing, DAC I/O, music and SFX.
        for address in [0x402a, 0x86a, 0x89b, 0x8b2, 0x9e6, 0x4c7, 0x6dd1,
                        0x6d40, 0x583c, 0xc04, 0x6cbb, 0x118b, 0x1204,
                        0x58f8, 0x2285, 0x503]:
            self.cpu.mem_write(address, b'\xc3')
        self.write(0x4f88, world)
        self.write(0x4f8a, stage)
        self.write(0x4f78, self.read(self.read(0x4fbc + 2 * world) + 2 + 2 * stage))
        self.write(0x37cc, seed)
        self.write(PLAYER + 0xc, 1)
        self.write(PLAYER + 0x12, 1)
        self.write(0x3a54, 0x240)
        self.write(0x4f8c, 2)
        self.write(0x4f8e, 3)
        self.start_stage()

    def start_stage(self):
        self.call(0x53e1, 0x5483)
        self.width = self.read(0x26f4)
        self.height = self.read(0x26f6)
        self.initial = self.map_hash()
        self.terrain = self.terrain_hash()
        self.call(0x57ec)
        self.call(0x548f, 0x54a4)  # includes the pre-game player and enemy update
        self.call(0x550f, 0x5532)
        self.tick = 0

    def advance(self):
        assert self.read(0x4f7c) == 2 and (self.read(0x4f88), self.read(0x4f8a)) != (8, 8)
        # CS:5657 dispatches the result, CS:56C1 advances the stage, and
        # CS:53AF saves equipment and selects the record. Skip the stage card.
        self.call(0x564e, 0x53de)
        self.start_stage()

    def read(self, addr):
        return int.from_bytes(self.cpu.mem_read(DS + addr, 2), "little")

    def write(self, addr, value):
        self.cpu.mem_write(DS + addr, struct.pack("<H", value & 0xffff))

    def call(self, start, end=0xfffe):
        self.cpu.reg_write(UC_X86_REG_SP, 0xf00)
        self.cpu.mem_write(0x80f00, struct.pack("<H", 0xfffe))
        self.cpu.emu_start(start, end, count=2000000)
        assert self.cpu.reg_read(UC_X86_REG_IP) == end, hex(start)

    def map_hash(self):
        grid = self.cpu.mem_read(DS + 0x726, self.width * self.height)
        return hashlib.sha256(grid).hexdigest()

    def terrain_hash(self):
        # Record each CS:0DB1 tile blit, including the two final corner overlays.
        tiles = {}
        def capture(cpu, address, size, data):
            tiles[cpu.reg_read(UC_X86_REG_DI)] = cpu.reg_read(UC_X86_REG_AX)
        handle = self.cpu.hook_add(UC_HOOK_CODE, capture, begin=0x0db1, end=0x0db1)
        self.cpu.mem_write(0x0db1, b'\xc3')
        self.call(0x30bb)
        self.cpu.hook_del(handle)
        stride = 0x400 if self.height == 29 else 0x800
        start = 0x600 if self.height == 29 else 0xc00
        offsets = [0, *range(2, 2 + 4 * self.width, 4), 2 + 4 * self.width]
        visible = bytes(tiles[start + y * stride + dx] for y in range(self.height) for dx in offsets)
        return hashlib.sha256(visible).hexdigest()

    def enemies(self):
        slots = range(ENEMY, ENEMY + 15 * 0x24, 0x24)
        return [[self.read(p + 0xc), self.read(p), self.read(p+2)]
                for p in slots if self.read(p) != 0xffff and self.read(p+0xc) < 0x8000]

    def worms(self):
        return [[self.read(p), self.read(p+2), self.read(p+0x14)]
                for p in range(BOSS, BOSS+6*0x26, 0x26) if self.read(p) != 0xffff]

    def step(self, mask):
        self.tick += 1
        self.write(0x1c, self.tick)
        self.write(PLAYER + 0x1a, mask)
        self.call(0x5540, 0x559d)
        if self.read(0x4f7c) == 0:
            self.call(0x55a7, 0x55da)

    def clear_enemies(self):
        for slot in range(ENEMY, ENEMY + 15 * 0x24, 0x24):
            self.write(slot, 0xffff)
        self.write(0x4200, 0)

    def snapshot(self):
        return [self.tick, self.read(PLAYER), self.read(PLAYER+2),
                self.map_hash(), self.enemies()]


def collect():
    stages = []
    for stage in range(1, 9):
        world = World(stage)
        record = {"initial": world.initial, "terrain": world.terrain, "steps": [world.snapshot()]}
        if stage == 8:
            record["worm"] = [world.worms()]
        for tick in range(1, 65):
            mask = 8 if tick <= 9 else 4 if tick <= 16 else 0
            world.step(mask | (16 if tick == 6 else 0))
            if tick in (1, 9, 16, 54, 64):
                record["steps"].append(world.snapshot())
                if stage == 8:
                    record["worm"].append(world.worms())
        stages.append(record)
    death = World(1)
    history = []
    previous = None
    for tick in range(1, 150):
        death.step(16 if tick == 1 else 0)
        phase = "out" if death.read(PLAYER) == 0xffff else (
            "dying" if death.read(PLAYER+8) >= 0x8000 else "alive")
        status = [phase, death.read(0x4f7c)]
        if status != previous:
            history.append([tick, *status])
        previous = status
        if status[1] == 1:
            break
    # Controlled door case: uncovered door, player one pixel from its centre;
    # living monsters lock it. Remove them and cross the centre again.
    door = World(1)
    door.cpu.mem_write(DS+0x726+16, b'u')
    door.write(PLAYER, 31)
    door.step(8)
    assert door.read(PLAYER+10) != 0xffff
    door.clear_enemies()
    door.write(PLAYER, 31)
    door.write(PLAYER+2, 48)
    door.step(8)
    assert door.read(PLAYER+10) == 0xffff
    while door.read(0x4f7c) == 0 and door.tick < 100:
        door.step(0)
    assert door.read(0x4f7c) == 2
    # Isolate the original boss hitbox. The flame list covers each segment's
    # current cell and its neighbours so that the two-pixel move cannot escape.
    boss = World(8)
    boss.clear_enemies()
    trace = []
    for tick in range(1, 160):
        boss.write(0x1c, tick)
        hazards = set()
        if tick <= 51:
            for x, y, hp in boss.worms():
                cell = (x >> 4) + (((y - 16) >> 4) << 8)
                hazards.update(cell + d for d in (0, -1, 1, -256, 256))
        end = 0x3e54
        for cell in sorted(hazards):
            boss.write(end, cell)
            end += 2
        boss.write(0x3a52, end)
        boss.call(0x5e9b)
        opened = boss.cpu.mem_read(DS+0x6b77, 1)[0] != 0
        if tick in (1, 50, 51, 52, 70) or opened:
            trace.append({"tick": tick, "segments": boss.worms(), "score": boss.read(0x3a50),
                          "door": bytes(boss.cpu.mem_read(DS+0x726, 195)).find(b'u')})
        if opened:
            break
    assert opened
    return {"stages": stages, "death": history, "doorCompleteTick": door.tick, "bossHits": trace}


def verify_stage(world, record, boss_parts=None):
    assert world.read(0x4f8a) == record["stage"]
    if "startEquipment" in record:
        actual = [world.read(p) for p in (PLAYER + 0xc, PLAYER + 0x12, 0x3a54, PLAYER + 0x16)]
        assert actual == record["startEquipment"], (record["stage"], actual)
    frame_hash = hashlib.sha256()
    camera_hash = hashlib.sha256()
    boss_hash = hashlib.sha256()
    entered = None
    for mask, count in record["runs"]:
        for _ in range(count):
            world.step(mask)
            enemies = world.enemies()
            frame_hash.update(struct.pack("<4H", world.read(PLAYER), world.read(PLAYER + 2),
                                          world.read(0x3a50), len(enemies)))
            grid = bytes(world.cpu.mem_read(DS + 0x726, world.width * world.height))
            frame_hash.update(grid)
            for enemy in enemies:
                frame_hash.update(struct.pack("<3H", *enemy))
            if "cameraHash" in record:
                camera_hash.update(struct.pack("<H", world.read(0x203e) - 128))
            if "bossHash" in record:
                parts = (boss_parts or world.worms)()
                boss_hash.update(struct.pack("<H", len(parts)))
                for part in parts:
                    boss_hash.update(struct.pack("<3H", *part))
            if entered is None and world.read(PLAYER + 10) == 0xffff:
                entered = world.tick
    assert world.read(0x4f7c) == 2, record["stage"]
    result = (entered, world.tick, world.read(0x3a50), grid.index(b'u'), frame_hash.hexdigest())
    expected = tuple(record[key] for key in ["entered", "cleared", "score", "door", "frameHash"])
    assert result == expected, (record["stage"], result, expected)
    for key, digest in [("cameraHash", camera_hash), ("bossHash", boss_hash)]:
        if key in record:
            assert digest.hexdigest() == record[key], (record["stage"], key)
    print(f"{world.read(0x4f88)}-{record['stage']} matched {world.tick} frames")


def verify_keyboard():
    reference = Path(__file__).with_name("world1-keyboard.json")
    for record in json.loads(reference.read_text(encoding="utf-8")):
        verify_stage(World(record["stage"], record["seed"]), record)
    continuous = Path(__file__).with_name("world1-continuous.json")
    route = json.loads(continuous.read_text(encoding="utf-8"))
    assert [s["stage"] for s in route["stages"]] == list(range(1, 9))
    world = World(1, route["seed"])
    print("Continuous first-world campaign")
    for record in route["stages"]:
        if record["stage"] > 1:
            world.advance()
        verify_stage(world, record)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-keyboard", action="store_true")
    if parser.parse_args().verify_keyboard:
        verify_keyboard()
    else:
        output = Path(__file__).with_name("world1-dos.json")
        output.write_text(json.dumps(collect(), separators=(",", ":")) + "\n", encoding="utf-8")
