"""Replay the original DOS campaign and verify the transition into world four."""
import argparse
import json
from pathlib import Path

from unicorn.x86_const import UC_X86_REG_EFLAGS

from world1_dos import PLAYER, World
from world3_dos import verify_continuous


class TimedWorld(World):
    def __init__(self, stage, seed=0, world=1):
        super().__init__(stage, seed, world)
        self.cpu.mem_write(0x13b7, b"\xeb\x2e")  # Skip the interrupt's speaker I/O.

    def step(self, mask):
        flags = self.cpu.reg_read(UC_X86_REG_EFLAGS)
        self.call(0x1355, 0x13ef)  # Stop before chaining to the next INT 1Ch handler.
        self.cpu.reg_write(UC_X86_REG_EFLAGS, flags)
        super().step(mask)


def progress(game):
    # Score, spare lives, continues, bomb capacity and range, walking speed,
    # and the accumulated movement fractions for the two axes.
    return tuple(game.read(addr) for addr in (
        0x3a50, 0x4f8c, 0x4f8e, PLAYER + 0xc, PLAYER + 0x12, 0x3a54,
        PLAYER + 4, PLAYER + 6,
    ))


def enter_world_four():
    game = verify_continuous(TimedWorld)
    before = progress(game)
    assert (game.read(0x4f88), game.read(0x4f8a), game.read(0x4f7c)) == (3, 8, 2)
    assert (game.read(PLAYER + 0x16), game.read(0x37cc)) == (10, 85)

    game.advance()
    assert (game.read(0x4f88), game.read(0x4f8a), game.read(0x4f7c)) == (4, 1, 0)
    assert progress(game) == before
    assert (game.read(PLAYER + 0x16), game.read(0x37cc)) == (0, 31)
    assert (game.width, game.height, game.read(PLAYER), game.read(PLAYER + 2)) == (15, 29, 32, 48)
    score, lives, continues, capacity, blast_range, speed, _, _ = before
    print(f"4-1: {score * 100:,} points, {lives} spare lives, {continues} continues, "
          f"capacity {capacity}, range {blast_range}, speed {speed:#05x}, "
          f"{game.width}x{game.height} cells")
    return game


def verify_inputs(game, route):
    if route["seed"] != 2:
        raise ValueError("This route must continue the seed-2 campaign")
    records = route["stages"]
    stages = [record["stage"] for record in records]
    if not records or len(records) > 8 or stages != list(range(1, len(records) + 1)):
        raise ValueError("Expected consecutive stage records starting at 4-1")

    for record in records:
        stage = record["stage"]
        if stage != 1:
            game.advance()
        assert (game.read(0x4f88), game.read(0x4f8a)) == (4, stage)
        for mask, count in record["runs"]:
            # Bit 5 is a press of End. Other bits may be held across ticks.
            if not (0 <= mask <= 0x3f and count > 0) or (mask & 0x20 and count != 1):
                raise ValueError(f"Invalid keyboard run in 4-{stage}")
            for _ in range(count):
                assert game.read(0x4f7c) == 0, (stage, game.tick)
                game.step(mask)
        assert (game.read(0x4f7c), game.tick) == (2, record["cleared"]), (stage, game.tick)
        score = game.read(0x3a50)
        assert score == record["score"], (stage, score)
        print(f"4-{stage}: cleared after {game.tick} frames, {score * 100:,} points")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--route", type=Path, help="replay consecutive keyboard wins starting at 4-1")
    args = parser.parse_args()
    route = json.loads(args.route.read_text(encoding="utf-8")) if args.route else None
    game = enter_world_four()
    if route is not None:
        verify_inputs(game, route)
