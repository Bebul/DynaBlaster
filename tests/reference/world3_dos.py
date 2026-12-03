"""Rebuild world3-dos.json from the original x86 with Python 3, Unicorn 2 and Node."""
import json
from pathlib import Path

from unicorn import UC_HOOK_CODE
from unicorn.x86_const import (UC_X86_REG_CX, UC_X86_REG_DX, UC_X86_REG_SI)

from world1_dos import BOSS, DS, PLAYER, World
from world2_dos import stage_record


def slots(game, group):
    return [BOSS + (group * 6 + i) * 0x26 for i in range(6)]


def visible_parts(game):
    return [[game.read(p), game.read(p+2), game.read(p+0x14)]
            for group in range(2) for p in slots(game, group) if game.read(p) != 0xffff]


def drawing(game):
    # Capture original sprite calls before either a regular or a solid-colour
    # masked blit. DX/CX locate the sprite and DS:SI points to its descriptor.
    calls = []
    def capture(cpu, address, size, data):
        source = cpu.reg_read(UC_X86_REG_SI)
        if source not in {p + 0x16 for group in range(2) for p in slots(game, group)}:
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
    for tick in range(1, 202):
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
    return {"stages": stages, "transition": transition(), "boss": bosses()}


if __name__ == '__main__':
    result = collect()
    Path(__file__).with_name('world3-dos.json').write_text(json.dumps(result, separators=(',', ':')) + '\n')
