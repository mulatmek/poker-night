"""Format private messages from the same snapshot the settlement screen uses."""

from typing import Any


def money(amount: int) -> str:
    whole, fraction = divmod(abs(amount), 100)
    decimal = f".{fraction:02d}".rstrip("0") if fraction else ""
    return f"{'-' if amount < 0 else ''}{whole:,}{decimal} ₪"


def balance_line(balance: int, label: str = "יתרה סופית") -> str:
    if balance > 0:
        return f"{label}: {money(balance)} לקבלה"
    if balance < 0:
        return f"{label}: {money(-balance)} לתשלום"
    return f"{label}: מאוזנת"


def transfer_lines(
    transfers: list[dict], selected: set[str], names: dict[str, str], custodian: str | None = None
) -> list[str]:
    outgoing, incoming = [], []
    for transfer in transfers:
        source, recipient, amount = transfer["source"], transfer["recipient"], transfer["amount"]
        if transfer.get("via_bit"):
            if recipient in selected:
                incoming.append(
                    f"• מגיעים לך {money(amount)} מ{names[source]}, שהועברו לקבוצת bit. "
                    f"לקבלת הכסף יש לפנות ל{custodian}, האחראי על הקופה."
                )
            continue
        if source in selected and recipient not in selected:
            outgoing.append(f"• ל{names[recipient]}: {money(amount)}")
        if recipient in selected and source not in selected:
            sender = names[source] if source is not None else "קופת המזומן"
            incoming.append(f"• מ{sender}: {money(amount)}")
    if not outgoing and not incoming:
        return ["אין צורך לבצע או לקבל העברות."]
    return (["העברות לביצוע:", *outgoing] if outgoing else []) + (
        ["העברות צפויות:", *incoming] if incoming else []
    )


def financial_message(game: dict[str, Any], player_id: str, kind: str, include_linked: bool) -> str:
    player = next(entry for entry in game["players"] if entry["id"] == player_id)
    if kind == "exit":
        return exit_message(game, player)
    identity = player["contact_identity_id"]
    entries = (
        [entry for entry in game["players"] if entry["contact_identity_id"] == identity]
        if kind == "final" and include_linked and identity
        else [player]
    )
    lines = [f"♠️ היי {player['name']},", f"משחק: {game['name']}"]
    if len(entries) > 1:
        lines.append("רשומות מקושרות: " + ", ".join(entry["display_name"] for entry in entries))
    lines.extend(
        [
            f"מספר רכישות: {sum(len(entry['purchases']) for entry in entries)}",
            f"סך הרכישות: {money(sum(entry['purchased'] for entry in entries))}",
            f"שולם במזומן: {money(sum(entry['cash'] for entry in entries))}",
            f"רכישות להתחשבנות בסיום: {money(sum(entry['deferred'] for entry in entries))}",
        ]
    )
    bit_paid = sum(entry.get("bit_paid", 0) for entry in entries)
    if bit_paid:
        lines.append(f"רכישות ששולמו לקבוצת bit: {money(bit_paid)}")
    if kind == "final":
        final = sum(entry["final"] for entry in entries)
        profit = sum(entry["profit"] for entry in entries)
        received = sum(entry.get("bit_received", 0) for entry in entries)
        balance = sum(entry["balance"] for entry in entries) + received
        lines.extend(
            [
                f"שווי ז׳יטונים בסיום: {money(final)}",
                f"{'הפסד במשחק' if profit < 0 else 'רווח במשחק'}: {money(abs(profit))}",
                balance_line(balance),
            ]
        )
        if received:
            lines.append(f"שולם לקבוצת bit ואושר: {money(received)}")
    if kind == "final":
        names = {entry["id"]: entry["display_name"] for entry in game["players"]}
        lines.extend(
            transfer_lines(
                game["transfers"],
                {entry["id"] for entry in entries},
                names,
                game.get("bit_custodian"),
            )
        )
    elif game["status"] != "COMPLETED":
        lines.append("ההתחשבנות הסופית תתבצע בסיום המשחק.")
    if kind == "account":
        state = {"ACTIVE": "פעיל", "EXPIRED": "פג תוקף", "COMPLETED": "הסתיים"}
        lines.append(f"מצב המשחק: {state[game['status']]}")
    return "\n".join(lines)


def exit_message(game: dict[str, Any], player: dict[str, Any]) -> str:
    received = player.get("bit_received", 0)
    paid = [
        f"{money(amount)} {label}"
        for amount, label in (
            (player["cash"], "במזומן"),
            (player.get("bit_paid", 0) + received, "ב־bit"),
        )
        if amount
    ]
    final_value = player.get("final_chip_value")
    profit = player["profit"] if final_value is None else final_value - player["purchased"]
    balance = player["balance"] if final_value is None else final_value - player["deferred"]
    outcome = (
        "ללא רווח או הפסד"
        if not profit
        else (f"{'רווח' if profit > 0 else 'הפסד'} במשחק: {money(abs(profit))}")
    )
    lines = [
        f"היי {player['name']}, הנה סיכום היציאה שלך מ־{game['name']}.",
        "",
        f"רכישות: {len(player['purchases'])} · סך הכול {money(player['purchased'])}",
        f"שולם: {' · '.join(paid) if paid else 'טרם שולם'}",
        outcome,
        balance_line(balance + received, "יתרה להתחשבנות"),
        "",
    ]
    if game["status"] == "COMPLETED":
        names = {entry["id"]: entry["display_name"] for entry in game["players"]}
        lines.extend(
            transfer_lines(game["transfers"], {player["id"]}, names, game.get("bit_custodian"))
        )
    else:
        lines.append("פירוט ההעברות והשמות יופיע בסיכום המשחק.")
    return "\n".join(lines)
