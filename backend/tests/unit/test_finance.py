from collections import Counter

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.domain.finance import (
    PlayerFunds,
    balanced_chip_values,
    estimated_chip_value,
    totals,
    valid_purchase,
)
from app.domain.settlement import Transfer, route_bit, settle


def test_reference_settlement():
    players = [
        PlayerFunds("a", 5000, 5000, 20000),
        PlayerFunds("b", 0, 5000, 0),
        PlayerFunds("c", 10000, 5000, 5000),
        PlayerFunds("d", 0, 10000, 15000),
    ]
    assert [p.profit for p in players] == [10000, -5000, -10000, 5000]
    assert [p.balance for p in players] == [15000, -5000, 0, 5000]
    assert totals(players).difference == 0
    assert settle(players) == [Transfer(None, "a", 15000), Transfer("b", "d", 5000)]


def test_chip_ratios_and_rounding_conserve_the_pot():
    assert estimated_chip_value(100, 3000, 200) == 1500
    assert estimated_chip_value(1, 100, 3) == 34
    assert balanced_chip_values({"b": 1, "c": 4, "a": 1}, 100, 3) == {
        "a": 34,
        "b": 33,
        "c": 133,
    }
    with pytest.raises(ValueError):
        balanced_chip_values({"a": 1}, 100, 3)


def test_bit_pool_and_partial_receipt_conserve_each_recipient_credit():
    players = [
        PlayerFunds("baruch", 0, 5000, 0, bit=5000),
        PlayerFunds("yael", 0, 5000, 15000),
    ]
    transfers = settle(players)
    assert totals(players).difference == 0
    assert route_bit(transfers, {"baruch": 1501}) == [
        {"source": "baruch", "recipient": "yael", "amount": 6501, "via_bit": True},
        {"source": "baruch", "recipient": "yael", "amount": 3499},
    ]
    with pytest.raises(ValueError):
        route_bit(transfers, {"baruch": 5001})


@pytest.mark.parametrize(
    "players, expected",
    [
        ([], []),
        ([PlayerFunds("cash", 5001, 0, 5001)], [Transfer(None, "cash", 5001)]),
        ([PlayerFunds("deferred", 0, 4321, 4321)], []),
        (
            [PlayerFunds("exited", 0, 3500, 0), PlayerFunds("returning", 0, 3500, 7000)],
            [Transfer("exited", "returning", 3500)],
        ),
        (
            [PlayerFunds("cash", 60, 0, 10), PlayerFunds("other", 0, 40, 90)],
            [Transfer(None, "other", 50), Transfer(None, "cash", 10)],
        ),
    ],
)
def test_settlement_cases(players, expected):
    assert settle(players) == expected


@pytest.mark.parametrize("final", [0, 399, 401, 2000])
def test_discrepancies_are_rejected(final):
    players = [PlayerFunds("a", 100, 300, final)]
    assert totals(players).difference == final - 400
    with pytest.raises(ValueError):
        settle(players)


@pytest.mark.parametrize(
    "amount,buy_in,valid",
    [
        (0, 50, False),
        (-50, 50, False),
        (50, 0, False),
        (50, 50, True),
        (5001, 5000, False),
        (725, 145, True),
        (20, 43, False),
    ],
)
def test_purchase_multiples(amount, buy_in, valid):
    assert valid_purchase(amount, buy_in) is valid


@st.composite
def balanced_players(draw):
    payment = st.integers(0, 100_000)
    purchases = draw(st.lists(st.tuples(payment, payment), min_size=1, max_size=25))
    purchased = sum(cash + deferred for cash, deferred in purchases)
    cuts = sorted(
        draw(
            st.lists(
                st.integers(0, purchased),
                min_size=len(purchases) - 1,
                max_size=len(purchases) - 1,
            )
        )
    )
    return [
        PlayerFunds(str(i), cash, deferred, right - left)
        for i, ((cash, deferred), left, right) in enumerate(
            zip(purchases, [0, *cuts], [*cuts, purchased], strict=True)
        )
    ]


@given(balanced_players())
def test_financial_conservation(players):
    summary = totals(players)
    transfers = settle(players)
    assert summary.difference == 0
    assert summary.purchased == summary.cash + summary.deferred
    assert sum(player.profit for player in players) == 0
    assert sum(player.balance for player in players) == summary.cash
    assert transfers == settle(list(reversed(players)))

    net = Counter()
    for transfer in transfers:
        assert transfer.amount > 0
        assert transfer.source != transfer.recipient
        net[transfer.source] -= transfer.amount
        net[transfer.recipient] += transfer.amount
    assert net[None] == -summary.cash
    for player in players:
        assert net[player.id] == player.balance
    sources = sum(player.balance < 0 for player in players) + bool(summary.cash)
    creditors = sum(player.balance > 0 for player in players)
    assert len(transfers) <= max(0, sources + creditors - 1)
