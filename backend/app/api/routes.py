import os
from datetime import timedelta
from secrets import compare_digest
from typing import Annotated, Any

from anyio.from_thread import run
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db import db_session, now
from app.domain.finance import valid_purchase
from app.models import AdminHandoff, AuditLog, Game, GameSession, Player, Purchase, RequestRecord
from app.realtime import publish

from .schemas import (
    Chips,
    ClaimHandoff,
    CreateGame,
    Credentials,
    Draft,
    Duration,
    PlayerInput,
    PurchaseInput,
    Rename,
    Role,
    StartHandoff,
)
from .security import digest, hash_secret, lookup_session, new_session, rate_limit, verify_secret
from .state import MISSING, game_row, game_state, player_data, purchase_data

router = APIRouter(prefix="/api/v1")
DB = Annotated[Session, Depends(db_session)]
Bearer = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]
Version = Annotated[int, Header(alias="If-Match", ge=1)]
Key = Annotated[str, Header(alias="Idempotency-Key", pattern=r"^[A-Za-z0-9_-]{16,64}$")]
INVALID = "החיבור למשחק פג או שקוד הכניסה שגוי."
CHANGED = "המשחק עודכן ממכשיר אחר. בדקו את הנתונים ונסו שוב."
HANDOFF_REQUIRED = "כדי להוציא את המנהל מהמשחק, יש להעביר את הניהול לשחקן פעיל אחר."


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def authorized(
    db: Session,
    game_id: str,
    bearer: HTTPAuthorizationCredentials | None,
    *,
    write: bool = False,
) -> tuple[Game, str]:
    if len(game_id) != 24:
        raise HTTPException(404, MISSING)
    # Serialize authorization with role changes during an administrator handoff.
    game = game_row(db, game_id, write=write)
    session = lookup_session(db, game_id, bearer.credentials) if bearer else None
    if session is None:
        raise HTTPException(401, INVALID)
    if write and session.role != "admin":
        raise HTTPException(403, "פעולה זו זמינה למנהלים בלבד.")
    return game, session.role


def mutation(
    game: Game,
    version: int,
    *,
    expired: bool = False,
    completed: bool = False,
) -> None:
    if version != game.version:
        raise HTTPException(409, CHANGED)
    status = game.status
    if (status == "EXPIRED" and not expired) or (status == "COMPLETED" and not completed):
        raise HTTPException(409, "המשחק סגור לשינויים.")


def request_record(db: Session, game: Game, key: str, payload: str) -> bool:
    fingerprint = digest(payload)
    record = db.get(RequestRecord, (game.id, key))
    if record:
        if record.fingerprint != fingerprint:
            raise HTTPException(409, "מזהה הבקשה כבר שימש לפעולה אחרת.")
        return True
    db.add(RequestRecord(game_id=game.id, key=key, fingerprint=fingerprint))
    return False


def audit(
    db: Session,
    game: Game,
    action: str,
    entity_type: str,
    entity_id: str,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLog(
            game_id=game.id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            previous_value=before,
            new_value=after,
        )
    )


def changed(db: Session, game: Game, event: str) -> dict[str, Any]:
    game.version += 1
    db.flush()
    snapshot = game_state(db, game, "admin")
    db.commit()
    run(publish, game.id, event, game.version)
    return snapshot


def get_player(db: Session, game: Game, player_id: str) -> Player:
    player = db.scalar(select(Player).where(Player.id == player_id, Player.game_id == game.id))
    if player is None:
        raise HTTPException(404, MISSING)
    return player


def get_purchase(db: Session, game: Game, purchase_id: str) -> Purchase:
    purchase = db.scalar(
        select(Purchase).where(
            Purchase.id == purchase_id,
            Purchase.game_id == game.id,
        )
    )
    if purchase is None:
        raise HTTPException(404, MISSING)
    return purchase


def display_name(db: Session, game: Game, name: str, player_id: str = "") -> str:
    used = set(
        db.scalars(
            select(Player.display_name).where(
                Player.game_id == game.id,
                Player.id != player_id,
            )
        )
    )
    candidate = name
    number = 2
    while candidate in used:
        candidate = f"{name} ({number})"
        number += 1
    return candidate


def check_purchase(game: Game, amount: int) -> None:
    if not valid_purchase(amount, game.buy_in):
        raise HTTPException(422, "סכום הרכישה חייב להיות כפולה של מחיר הכניסה.")


def without_draft_player(game: Game, player_id: str) -> None:
    game.draft = {key: value for key, value in game.draft.items() if key != player_id}


def create_player(db: Session, game: Game, data: PlayerInput) -> Player:
    check_purchase(game, data.amount)
    player = Player(game_id=game.id, name=data.name, display_name=display_name(db, game, data.name))
    db.add(player)
    db.flush()
    purchase = Purchase(
        game_id=game.id, player_id=player.id, amount=data.amount, method=data.method
    )
    db.add(purchase)
    db.flush()
    audit(db, game, "player_added", "player", player.id, after=player_data(player))
    audit(db, game, "purchase_added", "purchase", purchase.id, after=purchase_data(purchase))
    return player


def record_exit(db: Session, game: Game, player: Player, value: int) -> None:
    before = player_data(player)
    event = "player_updated" if player.exited_at else "player_exited"
    player.exited_at = player.exited_at or now()
    player.final_chip_value = value
    without_draft_player(game, player.id)
    audit(db, game, event, "player", player.id, before, player_data(player))


@router.get("/health")
def health(db: DB) -> dict[str, str]:
    db.execute(select(1))
    response = {"status": "ok"}
    if revision := os.environ.get("RENDER_GIT_COMMIT"):
        response["revision"] = revision
    return response


@router.post("/games", status_code=201)
def create_game(data: CreateGame, request: Request, db: DB) -> dict[str, str]:
    rate_limit(db, f"create:{client_ip(request)}", 12)
    game = Game(
        name=data.name,
        buy_in=data.buy_in,
        code_hash=hash_secret(data.access_code),
        password_hash=hash_secret(data.admin_password),
        expires_at=now() + timedelta(hours=data.hours),
    )
    db.add(game)
    db.flush()
    audit(db, game, "game_created", "game", game.id, after={"name": game.name})
    if data.admin_player:
        player = create_player(
            db, game, PlayerInput(amount=game.buy_in, **data.admin_player.model_dump())
        )
        game.admin_player_id = player.id
    response = new_session(db, game, "admin")
    db.commit()
    return response


@router.post("/games/{game_id}/auth/{role}")
def authenticate(
    game_id: str,
    role: Role,
    data: Credentials,
    db: DB,
    request: Request,
) -> dict[str, str]:
    ip = client_ip(request)
    rate_limit(db, f"auth-ip:{ip}", 60)
    game = db.get(Game, game_id) if len(game_id) == 24 else None
    if game is None:
        raise HTTPException(401, INVALID)
    stored = game.password_hash if role == "admin" else game.code_hash
    secret = data.secret if role == "admin" else data.secret.strip()
    db.rollback()  # Release the pooled connection while Argon2 runs.
    rate_limit(db, f"auth-game:{game_id}:{role}:{ip}", 8)
    rate_limit(db, f"auth-role:{game_id}:{role}", 16 if role == "admin" else 120)
    if not verify_secret(stored, secret):
        raise HTTPException(401, INVALID)
    game = game_row(db, game_id)
    if role == "admin" and game.password_hash != stored:
        raise HTTPException(401, INVALID)
    response = new_session(db, game, role)
    db.commit()
    return response


@router.post("/games/{game_id}/admin-handoff")
def start_handoff(game_id: str, data: StartHandoff, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    if game.admin_player_id is None or data.recipient_id == game.admin_player_id:
        raise HTTPException(422, HANDOFF_REQUIRED)
    recipient = get_player(db, game, data.recipient_id)
    if recipient.exited_at:
        raise HTTPException(422, HANDOFF_REQUIRED)
    handoff = db.get(AdminHandoff, game_id)
    if handoff is None:
        handoff = AdminHandoff(game_id=game_id)
        db.add(handoff)
    handoff.recipient_id = recipient.id
    handoff.code_hash = digest(data.code)
    handoff.final_chip_value = data.final_chip_value
    handoff.expires_at = now() + timedelta(minutes=15)
    audit(db, game, "admin_handoff_started", "game", game.id, after={"recipient_id": recipient.id})
    return changed(db, game, "admin_handoff_started")


@router.delete("/games/{game_id}/admin-handoff")
def cancel_handoff(game_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version, expired=True)
    handoff = db.get(AdminHandoff, game_id)
    if handoff:
        db.delete(handoff)
        audit(db, game, "admin_handoff_cancelled", "game", game.id)
        return changed(db, game, "admin_handoff_cancelled")
    return game_state(db, game, "admin")


@router.post("/games/{game_id}/admin-handoff/claim")
def claim_handoff(game_id: str, data: ClaimHandoff, request: Request, db: DB):
    rate_limit(db, f"handoff:{client_ip(request)}", 30)
    game = game_row(db, game_id, write=True)
    handoff = db.get(AdminHandoff, game.id)
    if (
        handoff is None
        or handoff.expires_at <= now()
        or game.status != "ACTIVE"
        or not compare_digest(handoff.code_hash, digest(data.code))
    ):
        raise HTTPException(401, "קוד העברת הניהול שגוי או שפג תוקפו.")
    recipient = get_player(db, game, handoff.recipient_id)
    departing = get_player(db, game, game.admin_player_id or "")
    if recipient.exited_at or departing.exited_at:
        raise HTTPException(409, "הרכב השחקנים השתנה. בקשו קוד חדש מהמנהל.")
    if verify_secret(game.password_hash, data.admin_password):
        raise HTTPException(422, "יש לבחור סיסמת מנהל חדשה ושונה מהקודמת.")
    game.password_hash = hash_secret(data.admin_password)
    record_exit(db, game, departing, handoff.final_chip_value)
    game.admin_player_id = recipient.id
    db.delete(handoff)
    db.execute(
        update(GameSession)
        .where(GameSession.game_id == game.id, GameSession.role == "admin")
        .values(role="viewer")
    )
    response = new_session(db, game, "admin")
    audit(
        db,
        game,
        "admin_handoff_claimed",
        "game",
        game.id,
        {"admin_player_id": departing.id},
        {"admin_player_id": recipient.id},
    )
    game.version += 1
    db.commit()
    run(publish, game.id, "admin_handoff_claimed", game.version)
    return response


@router.get("/games/{game_id}")
@router.get("/games/{game_id}/settlement")
def read_game(game_id: str, db: DB, bearer: Bearer) -> dict[str, Any]:
    game, role = authorized(db, game_id, bearer)
    return game_state(db, game, role)


@router.patch("/games/{game_id}/duration")
def extend(game_id: str, data: Duration, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version, expired=True)
    previous = game.expires_at.isoformat()
    game.expires_at = max(game.expires_at, now()) + timedelta(hours=data.hours)
    audit(
        db,
        game,
        "game_extended",
        "game",
        game.id,
        {"expires_at": previous},
        {"expires_at": game.expires_at.isoformat()},
    )
    return changed(db, game, "game_extended")


@router.delete("/games/{game_id}", status_code=204)
def delete_game(game_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version, expired=True, completed=True)
    db.delete(game)
    db.commit()
    run(publish, game_id, "game_deleted", version + 1)
    return Response(status_code=204)


@router.post("/games/{game_id}/players", status_code=201)
def add_player(game_id: str, data: PlayerInput, db: DB, bearer: Bearer, version: Version, key: Key):
    game, _ = authorized(db, game_id, bearer, write=True)
    if request_record(db, game, key, f"player:{data.model_dump_json()}"):
        return game_state(db, game, "admin")
    mutation(game, version)
    create_player(db, game, data)
    return changed(db, game, "player_added")


@router.patch("/games/{game_id}/players/{player_id}")
def rename(game_id: str, player_id: str, data: Rename, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    player = get_player(db, game, player_id)
    before = player_data(player)
    if player.name != data.name:
        player.name = data.name
        player.display_name = display_name(db, game, data.name, player.id)
    audit(db, game, "player_updated", "player", player.id, before, player_data(player))
    return changed(db, game, "player_updated")


@router.delete("/games/{game_id}/players/{player_id}")
def remove_player(game_id: str, player_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    player = get_player(db, game, player_id)
    if player.id == game.admin_player_id:
        raise HTTPException(409, HANDOFF_REQUIRED)
    purchases = db.scalars(
        select(Purchase).where(
            Purchase.game_id == game.id,
            Purchase.player_id == player.id,
        )
    )
    for purchase in purchases:
        audit(db, game, "purchase_removed", "purchase", purchase.id, purchase_data(purchase))
    audit(db, game, "player_removed", "player", player.id, player_data(player))
    without_draft_player(game, player.id)
    db.delete(player)
    return changed(db, game, "player_removed")


@router.post("/games/{game_id}/players/{player_id}/purchases", status_code=201)
def add_purchase(
    game_id: str,
    player_id: str,
    data: PurchaseInput,
    db: DB,
    bearer: Bearer,
    version: Version,
    key: Key,
):
    game, _ = authorized(db, game_id, bearer, write=True)
    if request_record(db, game, key, f"purchase:{player_id}:{data.model_dump_json()}"):
        return game_state(db, game, "admin")
    mutation(game, version)
    player = get_player(db, game, player_id)
    if player.exited_at:
        raise HTTPException(409, "השחקן כבר יצא מהמשחק.")
    if player.id == game.admin_player_id:
        handoff = db.get(AdminHandoff, game.id)
        if handoff and handoff.expires_at > now():
            raise HTTPException(409, "בטלו את העברת הניהול לפני רכישה נוספת למנהל.")
    check_purchase(game, data.amount)
    purchase = Purchase(
        game_id=game.id, player_id=player.id, amount=data.amount, method=data.method
    )
    db.add(purchase)
    db.flush()
    audit(db, game, "purchase_added", "purchase", purchase.id, after=purchase_data(purchase))
    return changed(db, game, "purchase_added")


@router.patch("/games/{game_id}/purchases/{purchase_id}")
def edit_purchase(
    game_id: str,
    purchase_id: str,
    data: PurchaseInput,
    db: DB,
    bearer: Bearer,
    version: Version,
):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    purchase = get_purchase(db, game, purchase_id)
    check_purchase(game, data.amount)
    before = purchase_data(purchase)
    purchase.amount, purchase.method, purchase.updated_at = data.amount, data.method, now()
    audit(db, game, "purchase_corrected", "purchase", purchase.id, before, purchase_data(purchase))
    return changed(db, game, "purchase_corrected")


@router.delete("/games/{game_id}/purchases/{purchase_id}")
def remove_purchase(game_id: str, purchase_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    purchase = get_purchase(db, game, purchase_id)
    audit(db, game, "purchase_removed", "purchase", purchase.id, purchase_data(purchase))
    db.delete(purchase)
    return changed(db, game, "purchase_removed")


@router.post("/games/{game_id}/players/{player_id}/exit")
@router.patch("/games/{game_id}/players/{player_id}/exit")
def exit_player(
    game_id: str,
    player_id: str,
    data: Chips,
    request: Request,
    db: DB,
    bearer: Bearer,
    version: Version,
):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    player = get_player(db, game, player_id)
    correction = request.method == "PATCH"
    if correction != bool(player.exited_at):
        raise HTTPException(409, "מצב השחקן השתנה.")
    if player.id == game.admin_player_id:
        raise HTTPException(409, HANDOFF_REQUIRED)
    handoff = db.get(AdminHandoff, game.id)
    if handoff and handoff.recipient_id == player.id:
        db.delete(handoff)
    record_exit(db, game, player, data.final_chip_value)
    event = "player_updated" if correction else "player_exited"
    return changed(db, game, event)


@router.post("/games/{game_id}/players/{player_id}/undo-exit")
def undo_exit(game_id: str, player_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version)
    player = get_player(db, game, player_id)
    if not player.exited_at:
        raise HTTPException(409, "השחקן עדיין פעיל.")
    before = player_data(player)
    player.exited_at = None
    player.final_chip_value = None
    audit(db, game, "player_exit_reverted", "player", player.id, before, player_data(player))
    return changed(db, game, "player_exit_reverted")


@router.put("/games/{game_id}/settlement/draft")
def save_draft(game_id: str, data: Draft, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version, expired=True)
    eligible = set(
        db.scalars(
            select(Player.id).where(
                Player.game_id == game.id,
                Player.exited_at.is_(None),
            )
        )
    )
    if data.values.keys() - eligible:
        raise HTTPException(422, "ערכי הסיום חייבים להיות של שחקנים פעילים במשחק.")
    if game.draft == data.values:
        return game_state(db, game, "admin")
    game.draft = data.values
    return changed(db, game, "settlement_draft_saved")


@router.post("/games/{game_id}/complete")
def complete(game_id: str, db: DB, bearer: Bearer, version: Version):
    game, _ = authorized(db, game_id, bearer, write=True)
    mutation(game, version, expired=True)
    snapshot = game_state(db, game, "admin")
    if snapshot["missing"]:
        raise HTTPException(422, "יש למלא את שווי הצ׳יפים לכל השחקנים.")
    if not snapshot["balanced"]:
        raise HTTPException(422, "קיים פער בקופה. יש לתקן אותו לפני סיום המשחק.")
    for player in db.scalars(select(Player).where(Player.game_id == game.id)):
        if player.exited_at is None:
            player.final_chip_value = game.draft[player.id]
    game.completed_at = now()
    game.draft = {}
    handoff = db.get(AdminHandoff, game.id)
    if handoff:
        db.delete(handoff)
    audit(db, game, "game_completed", "game", game.id, after=snapshot["totals"])
    return changed(db, game, "game_completed")
