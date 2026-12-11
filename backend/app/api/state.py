from dataclasses import asdict
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import now
from app.domain.finance import PlayerFunds, totals
from app.domain.settlement import route_bit, settle
from app.models import AdminHandoff, CommunicationEvent, Game, Player, Purchase

MISSING = "המשחק או הרשומה אינם זמינים."


def game_row(db: Session, game_id: str, *, write: bool = False) -> Game:
    game = db.scalar(select(Game).where(Game.id == game_id).with_for_update(read=not write))
    if game is None:
        raise HTTPException(404, MISSING)
    return game


def purchase_data(purchase: Purchase) -> dict[str, Any]:
    return {
        "id": purchase.id,
        "game_id": purchase.game_id,
        "player_id": purchase.player_id,
        "amount": purchase.amount,
        "method": purchase.method,
        "created_at": purchase.created_at.isoformat(),
        "updated_at": purchase.updated_at.isoformat(),
    }


def player_data(player: Player) -> dict[str, Any]:
    return {
        "id": player.id,
        "name": player.name,
        "display_name": player.display_name,
        "status": "EXITED" if player.exited_at else "ACTIVE",
        "joined_at": player.joined_at.isoformat(),
        "exited_at": player.exited_at.isoformat() if player.exited_at else None,
        "final_chip_value": player.final_chip_value,
    }


def game_state(db: Session, game: Game, role: str) -> dict[str, Any]:
    players = db.scalars(
        select(Player)
        .where(Player.game_id == game.id)
        .order_by(
            Player.joined_at,
            Player.id,
        )
    ).all()
    purchases = db.scalars(
        select(Purchase)
        .where(Purchase.game_id == game.id)
        .order_by(
            Purchase.created_at,
            Purchase.id,
        )
    )
    player_purchases: dict[str, list[dict[str, Any]]] = {player.id: [] for player in players}
    for purchase in purchases:
        player_purchases[purchase.player_id].append(purchase_data(purchase))

    admin = role == "admin"
    messages: dict[str, dict[str, str]] = {}
    if admin:
        for event in db.scalars(
            select(CommunicationEvent).where(CommunicationEvent.game_id == game.id)
        ):
            messages.setdefault(event.player_id, {})[event.message_type] = event.status

    rows = []
    money = []
    draft = game.draft if role == "admin" and not game.completed_at else {}
    missing = []
    for player in players:
        entries = player_purchases[player.id]
        cash = sum(p["amount"] for p in entries if p["method"] == "CASH")
        deferred = sum(p["amount"] for p in entries if p["method"] == "SETTLE_LATER")
        bit_paid = sum(p["amount"] for p in entries if p["method"] == "BIT")
        final = (
            player.final_chip_value
            if player.final_chip_value is not None
            else draft.get(
                player.id,
            )
        )
        if final is None:
            missing.append(player.id)
        funds = PlayerFunds(player.id, cash, deferred, final or 0, bit=bit_paid)
        money.append(funds)
        row = {
            **player_data(player),
            "purchases": entries,
            "purchased": funds.purchased,
            "cash": cash,
            "bit_paid": bit_paid,
            "deferred": deferred,
            "buy_ins": funds.purchased // game.buy_in,
            "final": final,
            "profit": funds.profit if final is not None else None,
            "balance": funds.balance if final is not None else None,
        }
        if admin:
            row.update(
                phone_number=player.phone_number,
                contact_identity_id=player.contact_identity_id,
                updated_at=player.updated_at.isoformat(),
                communication=messages.get(player.id, {}),
                bit_received=player.bit_received,
            )
        rows.append(row)
    summary = totals(money)
    balanced = not missing and summary.difference == 0
    handoff = db.get(AdminHandoff, game.id) if role == "admin" and game.status == "ACTIVE" else None
    snapshot = {
        "id": game.id,
        "name": game.name,
        "role": role,
        "status": game.status,
        "buy_in": game.buy_in,
        "admin_player_id": game.admin_player_id,
        "admin_handoff": {"recipient_id": handoff.recipient_id, "expires_at": handoff.expires_at}
        if handoff and handoff.expires_at > now()
        else None,
        "version": game.version,
        "created_at": game.created_at,
        "expires_at": game.expires_at,
        "completed_at": game.completed_at,
        "players": rows,
        "draft": draft,
        "totals": {**asdict(summary), "difference": summary.difference},
        "balanced": balanced,
        "missing": missing,
        "transfers": route_bit(
            settle(money),
            {player.id: player.bit_received for player in players if player.bit_received},
        )
        if balanced and (role == "admin" or game.completed_at)
        else [],
    }
    if admin:
        snapshot.update(
            whatsapp_group_invite_url=game.whatsapp_group_invite_url,
            viewer_code_version=game.viewer_code_version,
            bit_group_url=game.bit_group_url,
            bit_custodian=game.bit_custodian,
        )
    return snapshot
