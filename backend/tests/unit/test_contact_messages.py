from dataclasses import asdict

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.domain.contacts import normalize_group_link, normalize_phone
from app.domain.finance import PlayerFunds
from app.domain.messages import balance_line, financial_message, money, transfer_lines
from app.domain.settlement import settle


@pytest.mark.parametrize(
    "raw", ["050-1234567", "0501234567", "+972501234567", "972501234567", "00972501234567"]
)
def test_normalization(raw):
    assert normalize_phone(raw) == "+972501234567"


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("+1 (202) 555-0103", "+12025550103"),
        ("+44 7911 123456", "+447911123456"),
        (None, None),
        ("  ", None),
    ],
)
def test_optional_and_international(raw, expected):
    assert normalize_phone(raw) == expected


@pytest.mark.parametrize(
    "raw", ["050-text", "123", "+0000000000", "++972501234567", "+1 202 555 0103 ext 7"]
)
def test_invalid_numbers(raw):
    with pytest.raises(ValueError, match="מספר טלפון"):
        normalize_phone(raw)


@given(st.integers(1, 9999999))
def test_normalization_is_idempotent(suffix):
    formatted = normalize_phone(f"050-{suffix:07d}")
    assert normalize_phone(formatted) == formatted


@pytest.mark.parametrize(
    "raw",
    [
        "http://chat.whatsapp.com/abcdefghijklmnop",
        "https://chat.whatsapp.com.evil.invalid/abcdefghijklmnop",
        "https://chat.whatsapp.com@other.invalid/abcdefghijklmnop",
        "https://chat.whatsapp.com/../../abcdefghijklmnop",
        "https://chat.whatsapp.com:443/abcdefghijklmnop",
        "https://[",
    ],
)
def test_group_rejects_other_hosts_and_paths(raw):
    with pytest.raises(ValueError, match="קישור הזמנה"):
        normalize_group_link(raw)


def test_group_link_is_canonical():
    assert normalize_group_link(None) is None
    assert normalize_group_link("https://chat.whatsapp.com/abcdefghijklmnop/?mode=abc") == (
        "https://chat.whatsapp.com/abcdefghijklmnop"
    )


def row(funds: PlayerFunds, identity: str | None = None) -> dict:
    return {
        "id": funds.id,
        "name": funds.id,
        "display_name": funds.id,
        "contact_identity_id": identity,
        "purchases": [{}] if funds.purchased else [],
        "purchased": funds.purchased,
        "cash": funds.cash,
        "deferred": funds.deferred,
        "profit": funds.profit,
        "balance": funds.balance,
        "final": funds.final,
    }


def test_provisional_messages_and_zero_settlement_report_profit():
    player = row(PlayerFunds("דני", 3031, 4000, 4000))
    game = {"name": "פוקר", "status": "ACTIVE", "players": [player], "transfers": []}
    purchases = financial_message(game, "דני", "purchases", False)
    assert "רכישות להתחשבנות בסיום: 40 ₪" in purchases
    assert "ההתחשבנות הסופית תתבצע בסיום המשחק." in purchases
    assert "מצב המשחק: פעיל" in financial_message(game, "דני", "account", False)
    exit = financial_message(game, "דני", "exit", False)
    assert "רכישות: 1 · סך הכול 70.31 ₪" in exit
    assert "שולם: 30.31 ₪ במזומן" in exit
    assert "יתרה להתחשבנות: מאוזנת" in exit

    game["status"] = "COMPLETED"
    result = financial_message(game, "דני", "final", False)
    assert "הפסד במשחק: 30.31 ₪" in result
    assert "אין צורך לבצע או לקבל העברות." in result
    assert money(-123450) == "-1,234.5 ₪"
    assert "לתשלום" in balance_line(-3031)


@given(st.integers(1, 100_000), st.integers(1, 100_000))
def test_linked_final_message_preserves_canonical_external_transfers(cash, deferred):
    first = PlayerFunds("דני", cash, 0, 0)
    second = PlayerFunds("דני (2)", 0, deferred, cash + deferred * 2)
    opponent = PlayerFunds("אור", 0, deferred, 0)
    all_players = [first, second, opponent]
    transfers = [asdict(transfer) for transfer in settle(all_players)]
    game = {
        "name": "פוקר",
        "status": "COMPLETED",
        "players": [row(first, "linked"), row(second, "linked"), row(opponent)],
        "transfers": transfers,
    }
    aggregate = financial_message(game, first.id, "final", True)
    assert "מספר רכישות: 2" in aggregate
    assert f"סך הרכישות: {money(cash + deferred)}" in aggregate
    assert f"שולם במזומן: {money(cash)}" in aggregate
    assert f"יתרה סופית: {money(cash + deferred)} לקבלה" in aggregate
    assert f"מקופת המזומן: {money(cash)}" in aggregate
    assert f"מ{opponent.id}: {money(deferred)}" in aggregate
    assert "העברות לביצוע:" in financial_message(game, opponent.id, "final", False)
    assert game["transfers"] == transfers


def test_transfers_between_linked_entries_are_only_hidden_in_personal_message():
    transfers = [{"source": "1", "recipient": "2", "amount": 100}]
    assert transfer_lines(transfers, {"1", "2"}, {"1": "אור", "2": "אור (2)"}) == [
        "אין צורך לבצע או לקבל העברות."
    ]
    assert transfer_lines(transfers, {"1"}, {"1": "אור", "2": "אור (2)"})[-1] == "• לאור (2): 1 ₪"


def test_bit_receipt_changes_the_payers_balance_and_the_recipients_instructions():
    payer = row(PlayerFunds("ברוך", 0, 5000, 0, bit=5000))
    payer.update(bit_paid=5000, bit_received=1501)
    winner = row(PlayerFunds("אור", 0, 5000, 15000))
    game = {
        "name": "פוקר",
        "status": "COMPLETED",
        "players": [payer, winner],
        "bit_custodian": "יעל",
        "transfers": [
            {"source": "ברוך", "recipient": "אור", "amount": 6501, "via_bit": True},
            {"source": "ברוך", "recipient": "אור", "amount": 3499},
        ],
    }
    payer_message = financial_message(game, "ברוך", "final", False)
    assert "יתרה סופית: 34.99 ₪ לתשלום" in payer_message
    assert "רכישות ששולמו לקבוצת bit: 50 ₪" in payer_message
    assert "שולם לקבוצת bit ואושר: 15.01 ₪" in payer_message
    winner_message = financial_message(game, "אור", "final", False)
    assert "65.01 ₪ מברוך" in winner_message and "לפנות ליעל" in winner_message
    assert "65.01 ₪ מברוך" in financial_message(game, "אור", "exit", False)
