"""Verify stage 4-8 in the original executable with Python 3, Unicorn 2 and Node.

Run from the repo root: python tests/reference/world4_boss_dos.py
"""

import json
from pathlib import Path

from verify_world4_dos import TimedWorld
from world1_dos import BOSS, DS, PLAYER, World

BOSS_SLOTS = range(BOSS, BOSS + 12 * 0x26, 0x26)
FIRST_BOMB = 0x3CDE
FLAME_LIST = 0x3E54
EMPTY = 0xFFFF


def objects(game):
    return [(slot, game.read(slot), game.read(slot + 2), game.read(slot + 0x14))
            for slot in BOSS_SLOTS if game.read(slot) != EMPTY]


def door_index(game):
    return bytes(game.cpu.mem_read(DS + 0x726, game.width * game.height)).find(b'u')


def verify_input():
    game = World(8, seed=0, world=4)
    assert (game.width, game.height) == (31, 13)
    assert [(x, y, hp) for _, x, y, hp in objects(game)] == [
        (408, 135, 15), (184, 119, 15), (199, 104, 15), (376, 135, 15), (359, 136, 40)
    ]
    assert [kind for kind, _, _ in game.enemies()] == [5, 5]
    expected = {
        1: (34, 48, 0, (358, 136, 40)),
        14: (63, 48, 3, (345, 136, 40)),
        15: (64, 50, 3, (344, 136, 40)),
        29: (64, 81, 3, (330, 136, 40)),
        53: (64, 81, 1, (350, 136, 40)),
        54: (64, 81, EMPTY, (351, 136, 40)),
    }
    # Plant a bomb at spawn, move right, then turn down and wait for the blast.
    masks = [8 | 16] + [8] * 13 + [2] * 15 + [0] * 25
    for mask in masks:
        game.step(mask)
        if game.tick in expected:
            actual = (game.read(PLAYER), game.read(PLAYER + 2), game.read(FIRST_BOMB + 2),
                      objects(game)[-1][1:])
            assert actual == expected[game.tick], (game.tick, actual)
        assert game.read(PLAYER + 8) < 0x8000
        assert game.read(0x4F7C) == 0
    print('4-8: input, bomb detonation and boss movement verified over 54 DOS steps')


def verify_live_contact():
    for index in (0, 9):
        game = World(8, seed=0, world=4)
        game.clear_enemies()
        slot = BOSS_SLOTS[index]
        game.write(PLAYER, game.read(slot) + 8)
        game.write(PLAYER + 2, game.read(slot + 2) + 8)
        game.step(0)
        assert game.read(PLAYER + 8) == EMPTY, index


def set_flames(game):
    # Supply the collision list directly to isolate the original boss routine.
    cells = set()
    for _, x, y, hp in objects(game):
        if hp != EMPTY:
            column, row = (x + 8) >> 4, (y - 8) >> 4
            # Cover neighbouring cells in case the object moves across a boundary.
            cells.update(column + dx + 256 * (row + dy)
                         for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    for index, cell in enumerate(sorted(cells)):
        game.write(FLAME_LIST + 2 * index, cell)
    game.write(0x3A52, FLAME_LIST + 2 * len(cells))


def verify_hits_and_exit():
    game = World(8, seed=0, world=4)
    expected = {
        15: ([0, 0, 0, 0, 25], 0),
        16: ([EMPTY, 0, 0, 0, 24], 10),
        19: ([EMPTY, EMPTY, EMPTY, EMPTY, 21], 40),
        40: ([EMPTY, EMPTY, EMPTY, EMPTY, 0], 40),
        41: ([EMPTY] * 5, 340),
        51: ([EMPTY], 340),
        72: ([EMPTY], 340),
        73: ([], 340),
    }
    for tick in range(1, 74):
        game.write(0x1C, tick)
        set_flames(game)
        # The same contact that kills against a live object is safe during its death.
        dying_slot = {17: BOSS_SLOTS[0], 42: BOSS_SLOTS[9]}.get(tick)
        if dying_slot is not None:
            game.write(PLAYER, game.read(dying_slot) + 8)
            game.write(PLAYER + 2, game.read(dying_slot + 2) + 8)
        if tick == 72:
            # A dying boss keeps the exit closed even when the ordinary enemy
            # count is zero. Restore the count to test that gate on the next step.
            regular_enemies = game.read(0x4200)
            game.write(0x4200, 0)
        game.call(0x5E9B)
        assert game.read(PLAYER + 8) == 0, tick
        assert door_index(game) == -1, tick
        if tick == 72:
            game.write(0x4200, regular_enemies)
        if dying_slot is not None:
            game.write(PLAYER, 32)
            game.write(PLAYER + 2, 48)
        if tick in expected:
            actual = ([hp for _, _, _, hp in objects(game)], game.read(0x3A50))
            assert actual == expected[tick], (tick, actual)

    assert len(game.enemies()) == 2 and game.read(FIRST_BOMB) == EMPTY
    game.clear_enemies()
    game.write(FIRST_BOMB, 1)
    game.write(0x1C, 74)
    game.call(0x5E9B)
    assert door_index(game) == -1
    game.write(FIRST_BOMB, EMPTY)
    game.write(0x1C, 75)
    game.call(0x5E9B)
    door = door_index(game)
    assert door == 239, door

    # Resume the normal game step and use the original entry and transition.
    row, column = divmod(door, game.width)
    game.write(PLAYER, 16 * column + 14)
    game.write(PLAYER + 2, 16 * row + 32)
    game.tick = 75
    game.step(8)
    assert game.read(PLAYER + 10) == EMPTY and game.read(0x4F7C) == 0
    for _ in range(86):
        game.step(0)
        assert game.read(0x4F7C) == 0, game.tick
    game.step(0)
    assert game.read(0x4F7C) == 2, game.tick
    game.advance()
    assert (game.read(0x4F88), game.read(0x4F8A)) == (5, 1)
    print('4-8: boss damage, contact, exit locks and transition to 5-1 verified in DOS')


def verify_keyboard():
    fixture = Path(__file__).with_name('world4-boss-keyboard.json')
    record = json.loads(fixture.read_text(encoding='utf-8'))
    game = TimedWorld(8, seed=record['seed'], world=4)
    milestones = []
    previous = None
    for mask, count in record['runs']:
        for _ in range(count):
            game.step(mask)
            # Fixture rows track the tick, the two living counts, the door
            # index, whether entry has begun, the stage result and the score.
            state = (len(game.enemies()), sum(hp != EMPTY for _, _, _, hp in objects(game)),
                     door_index(game), game.read(PLAYER + 10) == EMPTY, game.read(0x4F7C))
            if state != previous:
                milestones.append([game.tick, *state, game.read(0x3A50)])
                previous = state
    assert milestones == record['milestones'], milestones
    assert game.read(0x4F7C) == 2 and game.tick == milestones[-1][0]
    minutes, seconds = game.read(0x37CE), game.read(0x37D0)
    assert (minutes, seconds) == (1, 51)
    print(f'4-8: keyboard-only DOS replay completed in {game.tick} steps '
          f'with {minutes}:{seconds:02d} left')


if __name__ == '__main__':
    verify_input()
    verify_live_contact()
    verify_hits_and_exit()
    verify_keyboard()
