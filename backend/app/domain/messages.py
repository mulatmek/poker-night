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


def transfer_lines(transfers: list[dict], selected: set[str], names: dict[str, str]) -> list[str]:
    outgoing, incoming = [], []
    for transfer in transfers:
        source, recipient, amount = transfer["source"], transfer["recipient"], transfer["amount"]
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
    if kind in {"exit", "final"}:
        final = sum(entry["final"] for entry in entries)
        profit = sum(entry["profit"] for entry in entries)
        balance = sum(entry["balance"] for entry in entries)
        lines.extend(
            [
                f"שווי ז׳יטונים {'בסיום' if kind == 'final' else 'ביציאה'}: {money(final)}",
                f"{'הפסד במשחק' if profit < 0 else 'רווח במשחק'}: {money(abs(profit))}",
                balance_line(balance, "יתרה סופית" if kind == "final" else "יתרה זמנית להתחשבנות"),
            ]
        )
    if kind == "final":
        names = {entry["id"]: entry["display_name"] for entry in game["players"]}
        lines.extend(transfer_lines(game["transfers"], {entry["id"] for entry in entries}, names))
    elif game["status"] != "COMPLETED":
        lines.append("ההתחשבנות הסופית תתבצע בסיום המשחק.")
    if kind == "account":
        state = {"ACTIVE": "פעיל", "EXPIRED": "פג תוקף", "COMPLETED": "הסתיים"}
        lines.append(f"מצב המשחק: {state[game['status']]}")
    return "\n".join(lines)
