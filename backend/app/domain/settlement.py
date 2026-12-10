from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass

from .finance import PlayerFunds, totals


@dataclass(frozen=True)
class Transfer:
    # None represents the shared cash pool.
    source: str | None
    recipient: str
    amount: int


def settle(players: Sequence[PlayerFunds]) -> list[Transfer]:
    summary = totals(players)
    if summary.difference:
        raise ValueError("Settlement requires balanced chip values")

    receivers = deque(
        sorted(
            ((player.id, player.balance) for player in players if player.balance > 0),
            key=lambda entry: (-entry[1], entry[0]),
        )
    )
    debtors: list[tuple[str | None, int]] = sorted(
        ((player.id, -player.balance) for player in players if player.balance < 0),
        key=lambda entry: (-entry[1], entry[0]),
    )
    if summary.cash:
        debtors.insert(0, (None, summary.cash))

    transfers = []
    for source, debt in debtors:
        while debt:
            recipient, credit = receivers.popleft()
            amount = min(debt, credit)
            transfers.append(Transfer(source, recipient, amount))
            debt -= amount
            if credit > amount:
                receivers.appendleft((recipient, credit - amount))
    return transfers
