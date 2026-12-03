"""Rebuild world2-dos.json with local Python 3, Unicorn 2 and Node.

Use --verify-keyboard to reproduce the winning keyboard recordings.
"""
import argparse
import json
from pathlib import Path

from unicorn import UC_HOOK_INSN
from unicorn.x86_const import (UC_X86_INS_IN, UC_X86_INS_OUT, UC_X86_REG_AX)

from world1_dos import DS, IMAGE, PLAYER, ROOT, World, verify_stage

BOSS = 0x73fa


def stage_record(game):
    p = game.read(0x4f78)
    groups = []
    for pair in range(p + 8, p + 80, 4):
        count = game.read(pair)
        if not 0 < count < 0x8000:
            break
        groups.append([count, game.read(pair + 2)])
    return {"size": [game.width, game.height], "groups": groups,
            "initial": game.initial, "terrain": game.terrain, "steps": [game.snapshot()]}


def vga_camera():
    game = World(5, world=2)
    # Restore the hardware routines and capture the actual OUT bytes. Use the
    # shipped CFG selector. The CRTC address is relative to page 0x2000.
    for addr in [0x118b, 0x1204]:
        game.cpu.mem_write(addr, IMAGE[addr:addr+1])
    game.cpu.mem_write(DS+0x24, (ROOT / 'original-DOS/DYNA.CFG').read_bytes()[26:27])
    writes = []
    game.cpu.hook_add(UC_HOOK_INSN, lambda cpu, port, size, data: 0, None, 1, 0, UC_X86_INS_IN)
    game.cpu.hook_add(UC_HOOK_INSN, lambda cpu, port, size, value, data: writes.append([port, value]),
                      None, 1, 0, UC_X86_INS_OUT)
    samples = []
    for x in [32, 127, 128, 129, 130, 131, 132, 133, 255, 256, 257, 381, 382, 383, 384, 385, 480]:
        game.write(PLAYER, x)
        game.call(0x111f)
        writes.clear()
        game.cpu.reg_write(UC_X86_REG_AX, 0x2000)
        game.call(0x118b)
        game.call(0x1204)
        assert [p for p, _ in writes] == [0x3d4,0x3d5,0x3d4,0x3d5,0x3c0,0x3c0,0x3c0]
        assert [writes[i][1] for i in [0,2,4,6]] == [12,13,19,32]
        samples.append([x, game.read(0x203e) - 128, (writes[1][1] << 8) | writes[3][1], writes[5][1]])
    return {"selector": game.cpu.mem_read(DS+0x24, 1)[0], "samples": samples}


def transition():
    # Finish the complete first world with its public key replay, then enter
    # CS:5657/56CF in the same machine, preserving RNG, equipment and score.
    route = json.loads(Path(__file__).with_name("world1-continuous.json").read_text())
    game = World(1, route['seed'])
    for record in route['stages']:
        if record['stage'] != 1:
            game.advance()
        for mask, count in record['runs']:
            for _ in range(count):
                game.step(mask)
        assert game.read(0x4f7c) == 2
    game.advance()
    assert [game.read(0x4f88), game.read(0x4f8a)] == [2, 1]
    return {"initial": game.initial, "state": game.snapshot(), "equipment": [
        game.read(addr) for addr in [PLAYER + 0xc, PLAYER + 0x12, 0x3a54, PLAYER + 0x16]],
        "score": game.read(0x3a50)}


def boss_parts(game):
    x = game.read(BOSS)
    return [] if x == 0xffff else [[x, game.read(BOSS + 2), game.read(BOSS + 0x14)]]


def boss_state(game, tick):
    part = next(iter(boss_parts(game)), None)
    floor = bytes(game.cpu.mem_read(DS + 0x726, game.width * game.height))
    return {"tick": tick, "part": part, "enemies": game.enemies(), "score": game.read(0x3a50),
            "door": floor.find(b'u')}


def boss_hits():
    game = World(8, world=2)
    game.clear_enemies()
    records = []
    for tick in range(1, 150):
        game.write(0x1c, tick)
        # The boss lays a type 12 before dying; leave it alive deliberately to
        # test the exit lock. Isolate the exit trigger by releasing it at 80.
        if tick == 80:
            game.clear_enemies()
        end = 0x3e54
        if tick <= 31:
            x, y = game.read(BOSS), game.read(BOSS+2)
            packed = (x >> 4) + (((y - 16) >> 4) << 8)
            for offset in [-256,-1,0,1,256]:
                game.write(end, packed + offset)
                end += 2
        game.write(0x3a52, end)
        game.call(0x5e9b)
        sample = boss_state(game, tick)
        if tick in (1, 10, 30, 31, 32, 45, 70) or sample['door'] != -1:
            records.append(sample)
        if sample['door'] >= 0:
            break
    assert records[-1]['door'] >= 0
    return records


def collect():
    stages = []
    laying = []
    for stage in range(1, 9):
        game = World(stage, world=2)
        record = stage_record(game)
        previous = len(game.enemies())
        for tick in range(1, 257):
            mask = 8 if tick <= 9 else 4 if tick <= 16 else 0
            game.step(mask | (16 if tick == 6 else 0))
            if tick in [1, 9, 16, 54, 64]:
                record['steps'].append(game.snapshot())
            if stage == 8 and len(game.enemies()) > previous:
                laying.append(boss_state(game, tick))
            previous = len(game.enemies())
            if game.read(0x4f7c):
                break
        stages.append(record)
    return {"stages": stages, "camera": vga_camera(), "transition": transition(),
            "laying": laying, "bossHits": boss_hits()}


def verify_keyboard():
    reference = Path(__file__).with_name('world2-keyboard.json')
    records = json.loads(reference.read_text())
    assert [r['stage'] for r in records] == list(range(1, 9))
    for record in records:
        assert record['world'] == 2
        game = World(record['stage'], record['seed'], world=2)
        verify_stage(game, record, lambda: boss_parts(game))
    print("Continuous first and second worlds")
    first, second = [json.loads(Path(__file__).with_name(f'world{n}-continuous.json').read_text())
                     for n in (1, 2)]
    assert first['seed'] == second['seed']
    game = World(1, first['seed'])
    for number, route in enumerate((first, second), 1):
        assert [r['stage'] for r in route['stages']] == list(range(1, 9))
        for record in route['stages']:
            if (number, record['stage']) != (1, 1):
                game.advance()
            assert game.read(0x4f88) == number
            verify_stage(game, record, game.worms if number == 1 else lambda: boss_parts(game))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-keyboard', action='store_true')
    if parser.parse_args().verify_keyboard:
        verify_keyboard()
    else:
        result = collect()
        Path(__file__).with_name("world2-dos.json").write_text(json.dumps(result, separators=(',', ':')) + '\n')
