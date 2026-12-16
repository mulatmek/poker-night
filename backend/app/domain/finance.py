"""Pure calculations. All amounts are integer agorot."""

from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True)
class PlayerFunds:
    id: str
    cash: int
    deferred: int
    final: int
    bit: int = 0

    @property
    def purchased(self) -> int:
        return self.cash + self.deferred + self.bit

    @property
    def profit(self) -> int:
        return self.final - self.purchased

    @property
    def balance(self) -> int:
        return self.final - self.deferred


@dataclass(frozen=True)
class Totals:
    purchased: int
    cash: int
    deferred: int
    final: int
    bit: int = 0

    @property
    def difference(self) -> int:
        return self.final - self.purchased


def totals(players: Iterable[PlayerFunds]) -> Totals:
    players = tuple(players)
    return Totals(
        sum(p.purchased for p in players),
        sum(p.cash for p in players),
        sum(p.deferred for p in players),
        sum(p.final for p in players),
        sum(p.bit for p in players),
    )


def purchase_chips(amount: int, buy_in: int, chips_per_buy_in: int) -> int | None:
    count, remainder = divmod(amount * chips_per_buy_in, buy_in)
    return None if remainder else count


def estimated_chip_value(count: int, buy_in: int, chips_per_buy_in: int) -> int:
    """Round up before settlement so an early payment cannot exceed the final debt."""
    return (count * buy_in + chips_per_buy_in - 1) // chips_per_buy_in


def balanced_chip_values(
    counts: dict[str, int], buy_in: int, chips_per_buy_in: int
) -> dict[str, int]:
    """Distribute whole agorot for a balanced chip count, using largest remainders."""
    values = {}
    remainders = []
    for player, count in counts.items():
        values[player], remainder = divmod(count * buy_in, chips_per_buy_in)
        remainders.append((remainder, player))
    spare, fraction = divmod(sum(remainder for remainder, _ in remainders), chips_per_buy_in)
    if fraction:
        raise ValueError("Chip values do not sum to whole agorot")
    for _, player in sorted(remainders, key=lambda entry: (-entry[0], entry[1]))[:spare]:
        values[player] += 1
    return values
