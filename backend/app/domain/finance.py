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


def valid_purchase(amount: int, buy_in: int) -> bool:
    return buy_in > 0 and amount > 0 and amount % buy_in == 0
