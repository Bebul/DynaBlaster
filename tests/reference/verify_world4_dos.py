"""Replay the original DOS campaign and verify the transition into world four."""
from world1_dos import PLAYER
from world3_dos import verify_continuous


def progress(game):
    # Score, spare lives, continues, bomb capacity and range, walking speed,
    # and the accumulated movement fractions for the two axes.
    return tuple(game.read(addr) for addr in (
        0x3a50, 0x4f8c, 0x4f8e, PLAYER + 0xc, PLAYER + 0x12, 0x3a54,
        PLAYER + 4, PLAYER + 6,
    ))


def enter_world_four():
    game = verify_continuous()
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


if __name__ == "__main__":
    enter_world_four()
