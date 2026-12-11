from collections import deque
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from .finance import PlayerFunds, totals


@dataclass(frozen=True)
class Transfer:
    # None represents the shared cash pool.
    source: str | None
    recipient: str
    amount: int
    via_bit: bool = False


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
    debtors = sorted(
        ((player.id, -player.balance) for player in players if player.balance < 0),
        key=lambda entry: (-entry[1], entry[0]),
    )
    sources: list[tuple[str | None, int, bool]] = [(None, summary.cash, False)]
    sources.extend(
        (player.id, player.bit, True)
        for player in sorted(players, key=lambda p: p.id)
        if player.bit
    )
    sources.extend((source, debt, False) for source, debt in debtors)

    transfers = []
    for source, debt, via_bit in sources:
        while debt:
            recipient, credit = receivers.popleft()
            amount = min(debt, credit)
            transfers.append(Transfer(source, recipient, amount, via_bit))
            debt -= amount
            if credit > amount:
                receivers.appendleft((recipient, credit - amount))
    return transfers


def route_bit(transfers: Sequence[Transfer], receipts: Mapping[str, int]) -> list[dict]:
    """Apply receipts once, in the canonical settlement order, preserving both parties."""
    remaining = dict(receipts)
    routed: dict[tuple[str | None, str, bool], int] = {}

    def allocate(source: str | None, recipient: str, via_bit: bool, amount: int) -> None:
        key = (source, recipient, via_bit)
        routed[key] = routed.get(key, 0) + amount

    for transfer in transfers:
        source, recipient, amount = transfer.source, transfer.recipient, transfer.amount
        if transfer.via_bit:
            allocate(source, recipient, True, amount)
            continue
        received = min(amount, remaining.get(source, 0)) if source is not None else 0
        if received and source is not None:
            remaining[source] -= received
            allocate(source, recipient, True, received)
        if amount > received:
            allocate(source, recipient, False, amount - received)
    if any(remaining.values()):
        raise ValueError("Confirmed bit receipts exceed settlement debts")
    return [
        dict(
            source=source,
            recipient=recipient,
            amount=amount,
            **({"via_bit": True} if via_bit else {}),
        )
        for (source, recipient, via_bit), amount in routed.items()
    ]
