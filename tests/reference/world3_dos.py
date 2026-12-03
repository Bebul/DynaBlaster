"""Rebuild world3-dos.json from the original x86 with Python 3, Unicorn 2 and Node.

Use --verify-keyboard for individual stage wins and the continuous 24-stage run.
"""
import argparse
import json
from pathlib import Path

from unicorn import UC_HOOK_CODE
from unicorn.x86_const import (UC_X86_REG_CX, UC_X86_REG_DX, UC_X86_REG_SI)

from world1_dos import BOSS, DS, PLAYER, World, verify_stage
from world2_dos import boss_parts as egg_layer_parts, stage_record


def slots(game, group):
    return [BOSS + (group * 6 + i) * 0x26 for i in range(6)]


def visible_parts(game):
    return [[game.read(p), game.read(p+2), game.read(p+0x14)]
            for group in range(2) for p in slots(game, group) if game.read(p) != 0xffff]


def drawing(game):
    # Capture original sprite calls before either a regular or a solid-colour
    # masked blit. DX/CX locate the sprite and DS:SI points to its descriptor.
    descriptors = {p + 0x16 for group in range(2) for p in slots(game, group)}
    calls = []
    def capture(cpu, address, size, data):
        source = cpu.reg_read(UC_X86_REG_SI)
        if source not in descriptors:
            return
        calls.append([cpu.reg_read(UC_X86_REG_DX), cpu.reg_read(UC_X86_REG_CX),
                      game.read(source), game.read(source+2), 4*game.read(source+4),
                      game.read(source+6), int(address == 0x9fd)])
    for addr in [0x8b2, 0x9fd]:
        game.cpu.mem_write(addr, b'\xc3')
        game.cpu.hook_add(UC_HOOK_CODE, capture, begin=addr, end=addr)
    # Pre-game drawing already translated 08B2 before we attached its hook.
    game.cpu.ctl_flush_tb()
    return calls


def bosses():
    game = World(8, world=3)
    draws = drawing(game)
    records = []
    for tick in range(1, 201):
        game.write(0x1c, tick)
        # Keep the player stationary except when explicitly testing contact
        # with the first living, first dying, and second living body.
        game.write(PLAYER, 480)
        game.write(PLAYER+2, 208)
        game.write(PLAYER+8, 0)
        if tick in (1, 52, 53):
            part = slots(game, int(tick == 53))[0]
            game.write(PLAYER, game.read(part) + 8)
            game.write(PLAYER+2, game.read(part+2) + 8)
        hazards = set()
        if tick <= 51 or 91 <= tick <= 141:
            for part in slots(game, int(tick >= 91)):
                if game.read(part) == 0xffff:
                    continue
                cell = (game.read(part) >> 4) + (((game.read(part+2) - 16) >> 4) << 8)
                hazards.update(cell + d for d in (0,-1,1,-256,256))
        end = 0x3e54
        for cell in sorted(hazards):
            game.write(end, cell)
            end += 2
        game.write(0x3a52, end)
        # The exit must wait separately for the regular enemy group and bombs.
        if tick == 190:
            game.clear_enemies()
            game.write(0x3cde, 1)
        if tick == 200:
            game.write(0x3cde, 0xffff)
        draws.clear()
        game.call(0x5e9b)
        if tick not in [1,17,34,50,51,52,53,70,83,90,91,107,124,140,141,142,160,173,189,190,199,200]:
            continue
        def part_at(p):
            if game.read(p) == 0xffff:
                return None
            return [game.read(p),game.read(p+2),game.read(p+0x14),int(game.read(p+0xc) >= 0x8000)]
        grid = bytes(game.cpu.mem_read(DS + 0x726, game.width * game.height))
        records.append({"tick": tick, "parts": [part_at(p) for g in range(2) for p in slots(game,g)],
                        "draws": list(draws), "contact": game.read(PLAYER+8) == 0xffff,
                        "score": game.read(0x3a50), "door": grid.find(b'u')})
    assert records[-1]['door'] >= 0
    return records


def transition():
    first, second = [json.loads(Path(__file__).with_name(f'world{n}-continuous.json').read_text())
                     for n in (1,2)]
    assert first['seed'] == second['seed']
    game = World(1, first['seed'])
    for record in first['stages'] + second['stages']:
        for mask, count in record['runs']:
            for _ in range(count):
                game.step(mask)
        game.advance()
    assert [game.read(0x4f88), game.read(0x4f8a)] == [3, 1]
    return {"initial": game.initial, "state": game.snapshot(), "equipment": [
        game.read(addr) for addr in [PLAYER + 0xc, PLAYER + 0x12, 0x3a54, PLAYER + 0x16]],
        "score": game.read(0x3a50), "lives": game.read(0x4f8c)}


def water():
    # CS:3E20 sends DS:41E9 to the ordinary masked sprite blitter.
    # Record the rendered origin separately from the player's collision centre.
    game = World(1, world=3)
    calls = []
    def capture(cpu, address, size, data):
        desc = cpu.reg_read(UC_X86_REG_SI)
        if desc == 0x41e9:
            calls.append([cpu.reg_read(UC_X86_REG_DX), cpu.reg_read(UC_X86_REG_CX),
                          game.read(desc), game.read(desc+2), 4*game.read(desc+4), game.read(desc+6)])
    game.cpu.hook_add(UC_HOOK_CODE, capture, begin=0x8b2, end=0x8b2)
    game.cpu.ctl_flush_tb()
    trace = []
    for tick in range(1,62):
        # All four frames of each table. Up at spawn is blocked by the border.
        mask = 1 if 17 <= tick <= 32 else 8 if 33 <= tick <= 48 else 0
        if tick == 49:
            game.write(PLAYER+0x16, 8)
        if tick == 57:
            game.write(PLAYER+0x16, 0)
            game.write(PLAYER+8, 0xffff)
            game.write(PLAYER+10, 0)
        calls.clear()
        game.step(mask)
        assert len(calls) <= 1
        trace.append([tick, mask, game.read(PLAYER), game.read(PLAYER+2), calls[0] if calls else None])
    return trace


def collect():
    stages = []
    for stage in range(1,9):
        game = World(stage, world=3)
        record = stage_record(game)
        for tick in range(1,65):
            mask = 8 if tick <= 9 else 4 if tick <= 16 else 0
            game.step(mask | (16 if tick == 6 else 0))
            if tick in (1,9,16,54,64):
                record['steps'].append(game.snapshot())
        stages.append(record)
    return {"stages": stages, "transition": transition(), "boss": bosses(), "water": water()}


def verify_individual():
    records = json.loads(Path(__file__).with_name('world3-keyboard.json').read_text())
    assert [r['stage'] for r in records] == list(range(1,9))
    for record in records:
        assert record['world'] == 3
        game = World(record['stage'], record['seed'], world=3)
        verify_stage(game, record, lambda: visible_parts(game))


def verify_continuous(world_factory=World):
    print("Continuous first, second and third worlds")
    route = json.loads(Path(__file__).with_name('world3-continuous.json').read_text())
    assert [(r['world'], r['stage']) for r in route['stages']] == [
        (w, s) for w in range(1, 4) for s in range(1, 9)]
    game = world_factory(1, route['seed'])
    bosses_by_world = {1: game.worms, 2: lambda: egg_layer_parts(game), 3: lambda: visible_parts(game)}
    for i, record in enumerate(route['stages']):
        if i:
            game.advance()
        assert game.read(0x4f88) == record['world']
        verify_stage(game, record, bosses_by_world[record['world']])
    assert game.read(0x4f8c) == route['finalLives']
    return game


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-keyboard', action='store_true')
    if parser.parse_args().verify_keyboard:
        verify_individual()
        verify_continuous()
    else:
        result = collect()
        Path(__file__).with_name('world3-dos.json').write_text(json.dumps(result, separators=(',', ':')) + '\n')
