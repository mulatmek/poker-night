from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect

from app.api.security import hash_secret
from app.db import now
from app.models import (
    AdminHandoff,
    AuditLog,
    CommunicationEvent,
    Game,
    GameSession,
    Player,
    Purchase,
    RequestRecord,
)

ORIGIN = {"Origin": "http://localhost:5173"}
SECRET = "0042"
CODE = "שולחן"


def create(client, **overrides):
    response = client.post(
        "/api/v1/games",
        json={
            "name": "משחק חמישי",
            "access_code": CODE,
            "admin_password": SECRET,
            **overrides,
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert set(data) == {"game_id", "token", "role"}
    return "/api/v1/games/" + data["game_id"], headers(data["token"])


def headers(token, version=None, key=None):
    result = {"Authorization": "Bearer " + token}
    if version is not None:
        result["If-Match"] = str(version)
    if key:
        result["Idempotency-Key"] = key
    return result


def auth(client, path, role):
    result = client.post(
        path + "/auth/" + role, json={"secret": SECRET if role == "admin" else CODE}
    )
    assert result.status_code == 200, result.text
    return result.json()["token"]


def add(client, path, token, version, name="דני", amount=5000, method="SETTLE_LATER", phone=None):
    response = client.post(
        path + "/players",
        headers=headers(token, version, str(uuid4())),
        json={
            "name": name,
            "amount": amount,
            "method": method,
            "phone_number": phone,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def mutate(client, method, path, token, version, body=None):
    return client.request(method, path, headers=headers(token, version), json=body)


def test_partial_purchases_can_be_created_edited_and_settled(client):
    path, admin = create(client, chips_per_buy_in=50, admin_player={"name": "מנהל", "amount": 2500})
    token = admin["Authorization"].split()[1]
    game = add(client, path, token, 1, amount=2500)
    player = next(row for row in game["players"] if row["id"] != game["admin_player_id"])
    purchase_path = f"{path}/players/{player['id']}/purchases"
    key = str(uuid4())
    payload = {"amount": 1500}
    assert (
        client.post(purchase_path, json=payload, headers=headers(token, 2, key)).status_code == 201
    )
    replay = client.post(purchase_path, json=payload, headers=headers(token, 2, key)).json()
    assert replay["chip_total"] == 65
    purchase = f"{path}/purchases/{player['purchases'][0]['id']}"
    assert mutate(client, "PATCH", purchase, token, 2, {"amount": 1000}).status_code == 409
    assert mutate(client, "PATCH", purchase, token, 3, {"amount": 1001}).status_code == 422
    corrected = mutate(client, "PATCH", purchase, token, 3, {"amount": 1000}).json()
    assert corrected["chip_total"] == 50 and corrected["totals"]["purchased"] == 5000
    counts = {player["id"]: 35, game["admin_player_id"]: 15}
    assert mutate(
        client, "PUT", path + "/settlement/draft", token, 4, {"chip_counts": counts}
    ).json()["balanced"]
    final = mutate(client, "POST", path + "/complete", token, 5).json()
    assert final["status"] == "COMPLETED" and final["totals"]["difference"] == 0


def test_owner_dashboard_is_separate_and_only_returns_game_summaries(client, postgres, monkeypatch):
    monkeypatch.delenv("OWNER_USERNAME", raising=False)
    monkeypatch.delenv("OWNER_PASSWORD_HASH", raising=False)
    paths = {status: create(client, name=status) for status in ("ACTIVE", "EXPIRED", "COMPLETED")}
    with postgres.begin() as db:
        db.get(Game, paths["EXPIRED"][0].split("/")[-1]).expires_at = now() - timedelta(hours=1)
        db.get(Game, paths["COMPLETED"][0].split("/")[-1]).completed_at = now()

    dashboard = "https://testserver/api/v1/owner"
    login = {"username": "test-owner", "password": "test-only dashboard password"}
    assert client.post(dashboard + "/session", json=login).status_code == 401
    monkeypatch.setenv("OWNER_USERNAME", login["username"])
    monkeypatch.setenv("OWNER_PASSWORD_HASH", hash_secret(login["password"]))
    path, admin = paths["ACTIVE"]
    assert client.get(dashboard + "/games", headers=admin).status_code == 401
    assert (
        client.post(dashboard + "/session", json={**login, "password": SECRET}).status_code == 401
    )
    result = client.post(dashboard + "/session", json=login)
    assert result.status_code == 204 and not result.content
    cookie = result.headers["set-cookie"]
    assert all(flag in cookie for flag in ("HttpOnly", "Secure", "SameSite=strict"))
    owner_token = client.cookies["poker_owner"]
    overview = client.get(dashboard + "/games")
    assert overview.headers["Cache-Control"] == "no-store"
    assert {row["name"]: row["status"] for row in overview.json()} == {
        status: status for status in paths
    }
    assert set(overview.json()[0]) == {
        "id",
        "name",
        "status",
        "created_at",
        "expires_at",
        "completed_at",
    }
    assert client.get("https://testserver" + path, headers=headers(owner_token)).status_code == 401
    assert client.delete(dashboard + "/session").status_code == 204
    client.cookies.set("poker_owner", owner_token, path="/api/v1/owner")
    assert client.get(dashboard + "/games").status_code == 401


def test_chip_counts_close_to_the_exact_pot_without_overstating_early_bit_debt(client):
    path, admin_headers = create(
        client,
        buy_in=100,
        chips_per_buy_in=3,
        bit_group_url="https://www.bitpay.co.il/app/share-info?i=test-fixture",
        bit_custodian="יעל",
    )
    token = admin_headers["Authorization"].split()[1]
    game = add(client, path, token, 1, name="יוצא", amount=100)
    debtor = game["players"][0]["id"]
    game = add(client, path, token, 2, name="נשאר", amount=100)
    winner = next(player["id"] for player in game["players"] if player["id"] != debtor)
    player_path = f"{path}/players/{debtor}"
    exit_response = mutate(client, "POST", player_path + "/exit", token, 3, {"final_chip_count": 1})
    assert exit_response.is_success, exit_response.text
    row = next(player for player in exit_response.json()["players"] if player["id"] == debtor)
    assert row["final"] == 34 and row["bit_debt"] == 66
    assert (
        mutate(client, "PUT", player_path + "/bit-receipt", token, 4, {"amount": 67}).status_code
        == 422
    )
    assert mutate(client, "PUT", player_path + "/bit-receipt", token, 4, {"amount": 66}).is_success

    draft = path + "/settlement/draft"
    assert mutate(client, "PUT", draft, token, 5, {"values": {winner: 166}}).status_code == 422
    assert mutate(client, "PUT", draft, token, 5, {"chip_counts": {winner: 4}}).is_success
    assert mutate(client, "POST", path + "/complete", token, 6).status_code == 422
    balanced = mutate(client, "PUT", draft, token, 6, {"chip_counts": {winner: 5}}).json()
    assert (balanced["chip_total"], balanced["chip_difference"], balanced["totals"]) == (
        6,
        0,
        {"purchased": 200, "cash": 0, "deferred": 200, "final": 200, "bit": 0, "difference": 0},
    )
    completed = mutate(client, "POST", path + "/complete", token, 7)
    assert completed.is_success, completed.text
    result = completed.json()
    assert result["balanced"] and result["totals"]["final"] == 200
    assert {row["id"]: (row["final_chip_count"], row["final"]) for row in result["players"]} == {
        debtor: (1, 33),
        winner: (5, 167),
    }
    assert {(entry["amount"], entry.get("via_bit", False)) for entry in result["transfers"]} == {
        (66, True),
        (1, False),
    }


def test_bit_collection_only_routes_admin_verified_amount(client):
    link = "https://www.bitpay.co.il/app/share-info?i=test-fixture&j=true"
    path, admin_headers = create(client, bit_group_url=link, bit_custodian="יעל")
    token = admin_headers["Authorization"].split()[1]
    viewer = auth(client, path, "viewer")
    game = add(client, path, token, 1, name="ברוך")
    debtor = game["players"][0]["id"]
    game = add(client, path, token, 2, name="אור")
    winner = next(p["id"] for p in game["players"] if p["id"] != debtor)
    player_path = f"{path}/players/{debtor}"
    receipt_path = player_path + "/bit-receipt"
    assert mutate(client, "PUT", receipt_path, token, 3, {"amount": 1501}).status_code == 409
    assert mutate(
        client, "POST", player_path + "/exit", token, 3, {"final_chip_value": 0}
    ).is_success
    preview = {"player_id": winner, "message_type": "final"}
    assert mutate(
        client, "PUT", path + "/settlement/draft", token, 4, {"values": {winner: 10000}}
    ).is_success
    assert mutate(client, "POST", path + "/complete", token, 5).is_success
    before = client.post(path + "/messages/preview", headers=admin_headers, json=preview).json()[
        "message"
    ]
    assert "מברוך: 50 ₪" in before
    assert "קבוצת bit" not in before
    assert mutate(client, "PUT", receipt_path, viewer, 6, {"amount": 1501}).status_code == 403
    assert mutate(client, "PUT", receipt_path, token, 6, {"amount": 5001}).status_code == 422
    assert mutate(client, "PUT", receipt_path, token, 6, {"amount": 1501}).is_success
    assert mutate(client, "PUT", receipt_path, token, 6, {"amount": 2000}).status_code == 409
    after = client.post(path + "/messages/preview", headers=admin_headers, json=preview).json()[
        "message"
    ]
    assert "מגיעים לך 15.01 ₪ מברוך" in after and "לפנות ליעל" in after
    assert "מברוך: 34.99 ₪" in after and link not in after
    viewer_game = client.get(path, headers=headers(viewer)).json()
    assert "bit_group_url" not in viewer_game and "bit_custodian" not in viewer_game
    assert {item["amount"] for item in viewer_game["transfers"]} == {1501, 3499}


def test_auth_roles_secrets_and_rate_limit(client, postgres):
    path, admin_headers = create(client)
    game_id = path.split("/")[-1]
    admin = auth(client, path, "admin")
    viewer = auth(client, path, "viewer")
    response = client.get(path, headers=admin_headers)
    assert response.json()["buy_in"] == 5000
    assert response.json()["role"] == "admin"
    assert response.headers["Cache-Control"] == "no-store"
    assert {"admin_password", "password_hash", "access_code", "code_hash"}.isdisjoint(
        response.json()
    )
    assert CODE not in response.text
    assert client.get(path, headers=headers(viewer)).json()["role"] == "viewer"
    assert mutate(client, "DELETE", path, viewer, 1).status_code == 403
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers(admin)).status_code == 200
    for _ in range(7):
        assert client.post(path + "/auth/viewer", json={"secret": "wrong"}).status_code == 401
    assert client.post(path + "/auth/viewer", json={"secret": CODE}).status_code == 429
    with postgres() as db:
        game = db.get(Game, game_id)
        assert game.code_hash.startswith("$argon2id$")
        assert game.password_hash.startswith("$argon2id$")
        assert viewer not in db.scalars(select(GameSession.token_hash)).all()
        audit = str(db.scalars(select(AuditLog.new_value)).all())
        assert SECRET not in audit and CODE not in audit and viewer not in audit


def test_isolation_and_corrections(client):
    one, admin_headers = create(client, buy_in=3125)
    two, other_headers = create(client)
    token = admin_headers["Authorization"].split()[1]
    other = other_headers["Authorization"].split()[1]
    game = add(client, one, token, 1, amount=6250, method="CASH")
    player = game["players"][0]
    purchase = player["purchases"][0]
    assert client.get(two, headers=admin_headers).status_code == 401
    assert (
        mutate(
            client, "PATCH", two + "/purchases/" + purchase["id"], other, 1, {"amount": 5000}
        ).status_code
        == 404
    )
    assert (
        mutate(
            client, "PATCH", two + "/players/" + player["id"], other, 1, {"name": "דני"}
        ).status_code
        == 404
    )
    purchase_url = one + "/purchases/" + purchase["id"]
    assert mutate(client, "PATCH", purchase_url, token, 2, {"amount": 0}).status_code == 422
    corrected = mutate(
        client, "PATCH", purchase_url, token, 2, {"amount": 3125, "method": "SETTLE_LATER"}
    ).json()
    assert corrected["totals"]["cash"] == 0
    assert corrected["totals"]["deferred"] == 3125
    assert corrected["players"][0]["purchases"][0]["updated_at"] >= purchase["updated_at"]
    renamed = mutate(
        client, "PATCH", one + "/players/" + player["id"], token, 3, {"name": "יוסי"}
    ).json()
    assert renamed["players"][0]["display_name"] == "יוסי"
    removed = mutate(client, "DELETE", purchase_url, token, 4).json()
    assert removed["totals"]["purchased"] == 0
    assert (
        mutate(client, "DELETE", one + "/players/" + player["id"], token, 5).json()["players"] == []
    )


def test_exits_expiry_draft_completion_and_deletion(client, postgres):
    path, _ = create(client)
    token = auth(client, path, "admin")
    viewer = auth(client, path, "viewer")
    game = add(client, path, token, 1, method="CASH")
    exited = game["players"][0]["id"]
    exit_path = f"{path}/players/{exited}/exit"
    after_exit = mutate(client, "POST", exit_path, token, 2, {"final_chip_value": 0}).json()
    assert after_exit["players"][0]["profit"] == -5000
    assert (
        client.post(
            f"{path}/players/{exited}/purchases",
            headers=headers(token, 3, str(uuid4())),
            json={"amount": 5000},
        ).status_code
        == 409
    )
    restored = mutate(client, "POST", exit_path.removesuffix("exit") + "undo-exit", token, 3).json()
    assert restored["players"][0]["status"] == "ACTIVE"
    assert restored["players"][0]["final"] is None
    assert (
        mutate(client, "POST", exit_path, token, 4, {"final_chip_value": 1000}).status_code == 200
    )
    assert mutate(client, "PATCH", exit_path, token, 5, {"final_chip_value": 0}).status_code == 200
    game = add(client, path, token, 6)
    returning = game["players"][1]
    assert returning["display_name"] == "דני (2)" and returning["id"] != exited
    with postgres.begin() as db:
        db.get(Game, path.split("/")[-1]).expires_at = now() - timedelta(minutes=1)
    assert client.get(path, headers=headers(viewer)).json()["status"] == "EXPIRED"
    assert (
        mutate(
            client, "PATCH", path + "/players/" + returning["id"], token, 7, {"name": "דני"}
        ).status_code
        == 409
    )
    assert (
        mutate(client, "PATCH", path + "/duration", token, 7, {"hours": 2}).json()["status"]
        == "ACTIVE"
    )
    with postgres.begin() as db:
        db.get(Game, path.split("/")[-1]).expires_at = now() - timedelta(minutes=1)
    draft = path + "/settlement/draft"
    assert mutate(client, "PUT", draft, token, 8, {"values": {exited: 0}}).status_code == 422
    assert mutate(client, "POST", path + "/complete", token, 8).status_code == 422
    assert (
        mutate(client, "PUT", draft, token, 8, {"values": {returning["id"]: 5000}}).json()[
            "totals"
        ]["difference"]
        == -5000
    )
    assert mutate(client, "POST", path + "/complete", token, 9).status_code == 422
    assert client.get(path, headers=headers(viewer)).json()["draft"] == {}
    assert client.get(path, headers=headers(token)).json()["draft"] == {returning["id"]: 5000}
    assert mutate(client, "PUT", draft, token, 9, {"values": {returning["id"]: 10000}}).json()[
        "balanced"
    ]
    complete = mutate(client, "POST", path + "/complete", token, 10).json()
    assert complete["status"] == "COMPLETED"
    assert complete["transfers"] == [{"source": None, "recipient": returning["id"], "amount": 5000}]
    assert mutate(client, "PATCH", path + "/duration", token, 11, {"hours": 2}).status_code == 409
    assert client.get(path, headers=headers(viewer)).json()["transfers"] == complete["transfers"]
    assert mutate(client, "DELETE", path, token, 11).status_code == 204
    assert client.get(path, headers=headers(viewer)).status_code == 404
    with postgres() as db:
        for table in (Game, Player, Purchase, GameSession, AuditLog, RequestRecord):
            assert db.scalar(select(table)) is None


def test_concurrency_and_idempotency(client):
    path, _ = create(client)
    admin = auth(client, path, "admin")
    second = auth(client, path, "admin")
    game = add(client, path, admin, 1)
    purchase_path = path + "/players/" + game["players"][0]["id"] + "/purchases"
    key = str(uuid4())

    def purchase(token, amount=5000, request_key=key, version=2):
        return client.post(
            purchase_path, headers=headers(token, version, request_key), json={"amount": amount}
        )

    with ThreadPoolExecutor(max_workers=2) as threads:
        results = list(threads.map(purchase, [admin, second]))
    assert [result.status_code for result in results] == [201, 201]
    assert all(result.json()["totals"]["purchased"] == 10000 for result in results)
    assert purchase(admin, 10000).status_code == 409

    def fresh(token):
        return purchase(token, request_key=str(uuid4()), version=3)

    with ThreadPoolExecutor(max_workers=2) as threads:
        results = list(threads.map(fresh, [admin, second]))
    assert sorted(result.status_code for result in results) == [201, 409]
    final = client.get(path, headers=headers(second)).json()
    assert final["version"] == 4
    assert final["totals"]["purchased"] == 15000
    pid = final["players"][0]["purchases"][1]["id"]
    assert mutate(client, "DELETE", path + "/purchases/" + pid, admin, 4).status_code == 200
    assert purchase(admin).json()["totals"]["purchased"] == 10000


def test_websocket_entry_update_delete_and_cors(client):
    path, _ = create(client)
    other, _ = create(client)
    admin = auth(client, path, "admin")
    viewer = auth(client, path, "viewer")
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(path + "/ws", headers={"Origin": "https://other.invalid"}),
    ):
        pass
    with client.websocket_connect(other + "/ws", headers=ORIGIN) as socket:
        socket.send_text(viewer)
        with pytest.raises(WebSocketDisconnect) as exc:
            socket.receive_json()
        assert exc.value.code == 4401
    with client.websocket_connect(path + "/ws", headers=ORIGIN) as socket:
        socket.send_text(viewer)
        assert socket.receive_json() == {"event": "ready"}
        game = add(client, path, admin, 1)
        assert socket.receive_json() == {"event": "player_added", "version": 2}
        assert client.get(path, headers=headers(viewer)).json()["version"] == game["version"]
        assert mutate(client, "DELETE", path, admin, 2).status_code == 204
        assert socket.receive_json() == {"event": "game_deleted", "version": 3}
    assert (
        client.options(
            path,
            headers={
                **ORIGIN,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        ).headers["access-control-allow-origin"]
        == ORIGIN["Origin"]
    )


@pytest.mark.parametrize("pin", ["123", "12345", "12a4", "１２３４", 1234])
def test_admin_pin_must_have_four_ascii_digits(client, pin):
    response = client.post(
        "/api/v1/games",
        json={"name": "בדיקה", "access_code": CODE, "admin_password": pin},
    )
    assert response.status_code == 422


def test_existing_admin_password_still_works(client, postgres):
    from app.api.security import hash_secret

    path, _ = create(client)
    legacy_password = "סיסמה ישנה"
    with postgres.begin() as db:
        db.get(Game, path.split("/")[-1]).password_hash = hash_secret(legacy_password)
    response = client.post(path + "/auth/admin", json={"secret": legacy_password})
    assert response.status_code == 200
    assert response.json()["role"] == "admin"


def test_seated_administrator_hands_off_and_exits_once(client):
    path, owner = create(client, admin_player={"name": "נועה", "method": "CASH"}, buy_in=3400)
    creator = owner["Authorization"].split()[1]
    second_admin = auth(client, path, "admin")
    viewer = auth(client, path, "viewer")
    other, _ = create(client)
    original = client.get(path, headers=owner).json()
    departing = original["players"][0]["id"]
    assert original["admin_player_id"] == departing
    assert original["totals"]["cash"] == 3400
    assert len(original["players"][0]["purchases"]) == 1
    exit_url = f"{path}/players/{departing}/exit"
    assert (
        mutate(client, "POST", exit_url, creator, 1, {"final_chip_value": 1700}).status_code == 409
    )

    game = add(client, path, creator, 1, name="מאיה", amount=3400)
    recipient = game["players"][1]["id"]
    invite = {"recipient_id": recipient, "final_chip_value": 1700, "code": str(uuid4())}
    handoff_path = path + "/admin-handoff"
    assert mutate(client, "POST", handoff_path, viewer, 2, invite).status_code == 403
    started = mutate(client, "POST", handoff_path, creator, 2, invite)
    assert started.status_code == 200, started.text
    pending = started.json()
    assert pending["admin_handoff"]["recipient_id"] == recipient
    assert invite["code"] not in started.text
    assert pending["players"][0]["status"] == "ACTIVE"
    viewer_snapshot = client.get(path, headers=headers(viewer)).json()
    assert viewer_snapshot["admin_handoff"] is None

    def claim(url, pin):
        return client.post(
            url + "/admin-handoff/claim",
            json={
                "code": invite["code"],
                "admin_password": pin,
            },
        )

    assert claim(other, "0937").status_code == 401
    assert claim(path, SECRET).status_code == 422
    with ThreadPoolExecutor(max_workers=2) as threads:
        attempts = list(threads.map(lambda _: claim(path, "0937"), range(2)))
    assert sorted(attempt.status_code for attempt in attempts) == [200, 401]
    successor = next(attempt.json()["token"] for attempt in attempts if attempt.status_code == 200)
    after = client.get(path, headers=headers(successor)).json()
    assert after["admin_player_id"] == recipient
    assert after["admin_handoff"] is None
    assert after["players"][0]["status"] == "EXITED"
    assert after["players"][0]["final"] == 1700
    assert after["totals"]["cash"] == 3400
    assert after["totals"]["purchased"] == 6800
    for token in (creator, second_admin):
        assert client.get(path, headers=headers(token)).json()["role"] == "viewer"
        assert mutate(client, "DELETE", path, token, 4).status_code == 403
    assert client.post(path + "/auth/admin", json={"secret": SECRET}).status_code == 401
    assert client.post(path + "/auth/admin", json={"secret": "0937"}).status_code == 200
    assert mutate(client, "DELETE", path, successor, 4).status_code == 204


def test_handoff_expires_and_can_be_cancelled(client, postgres):
    path, owner = create(client, admin_player={"name": "נועה"})
    token = owner["Authorization"].split()[1]
    handoff_path = path + "/admin-handoff"
    game = client.get(path, headers=owner).json()
    invite = {"recipient_id": game["admin_player_id"], "final_chip_value": 0, "code": str(uuid4())}
    assert mutate(client, "POST", handoff_path, token, 1, invite).status_code == 422

    game = add(client, path, token, 1)
    invite["recipient_id"] = game["players"][1]["id"]
    assert mutate(client, "POST", handoff_path, token, 2, invite).status_code == 200
    assert mutate(client, "DELETE", handoff_path, token, 3).status_code == 200
    claim = {"code": invite["code"], "admin_password": "0937"}
    assert client.post(handoff_path + "/claim", json=claim).status_code == 401

    assert mutate(client, "POST", handoff_path, token, 4, invite).status_code == 200
    with postgres.begin() as db:
        db.get(AdminHandoff, path.split("/")[-1]).expires_at = now() - timedelta(seconds=1)
    assert client.post(handoff_path + "/claim", json=claim).status_code == 401
    after = client.get(path, headers=owner).json()
    assert after["role"] == "admin"
    assert after["players"][0]["status"] == "ACTIVE"
    assert after["admin_handoff"] is None


def test_contacts_are_game_scoped_private_and_idempotent(client, postgres):
    path, owner = create(client)
    token = owner["Authorization"].split()[1]
    viewer = auth(client, path, "viewer")
    key = str(uuid4())
    details = {"name": "נועה", "amount": 5000, "phone_number": "050-1234567"}
    invalid = client.post(
        path + "/players",
        headers=headers(token, 1, key),
        json={**details, "phone_number": "bad"},
    )
    assert invalid.status_code == 422 and "מספר טלפון" in invalid.json()["detail"]
    first = client.post(path + "/players", headers=headers(token, 1, key), json=details).json()
    replay = client.post(path + "/players", headers=headers(token, 1, key), json=details).json()
    player_id = first["created_player_id"]
    assert replay["created_player_id"] == player_id
    assert replay["totals"]["purchased"] == 5000
    player = first["players"][0]
    assert player["phone_number"] == "+972501234567"
    assert player["updated_at"] and player["joined_at"]
    contact = f"{path}/players/{player_id}/contact"
    assert mutate(client, "PATCH", contact, viewer, 2, {"phone_number": None}).status_code == 403

    other, other_admin = create(client)
    other_token = other_admin["Authorization"].split()[1]
    assert (
        mutate(
            client,
            "PATCH",
            f"{other}/players/{player_id}/contact",
            other_token,
            1,
            {"phone_number": None},
        ).status_code
        == 404
    )
    updated = mutate(client, "PATCH", contact, token, 2, {"phone_number": "+1 202 555 0103"}).json()
    assert updated["players"][0]["phone_number"] == "+12025550103"
    cleared = mutate(client, "PATCH", contact, token, 3, {"phone_number": ""}).json()
    assert cleared["players"][0]["phone_number"] is None

    group = path + "/whatsapp-group"
    assert (
        mutate(client, "PATCH", group, token, 4, {"url": "https://example.invalid"}).status_code
        == 422
    )
    invite = "https://chat.whatsapp.com/abcdefghijklmnop"
    assert (
        mutate(client, "PATCH", group, token, 4, {"url": invite}).json()[
            "whatsapp_group_invite_url"
        ]
        == invite
    )
    status_path = path + "/communication-events"
    data = {"player_id": player_id, "message_type": "invitation", "status": "OPENED"}
    assert mutate(client, "POST", status_path, viewer, 5, data).status_code == 403
    opened = mutate(client, "POST", status_path, token, 5, data).json()
    assert opened["players"][0]["communication"] == {"invitation": "OPENED"}
    marked = mutate(client, "POST", status_path, token, 6, {**data, "status": "SENT"}).json()
    assert marked["players"][0]["communication"] == {"invitation": "SENT"}
    assert mutate(client, "POST", status_path, token, 7, data).json()["version"] == 7

    public = client.get(path, headers=headers(viewer))
    assert "whatsapp_group_invite_url" not in public.json()
    assert "viewer_code_version" not in public.json()
    assert (
        not {"phone_number", "contact_identity_id", "communication"}
        & public.json()["players"][0].keys()
    )
    assert (
        client.post(
            path + "/messages/preview",
            headers=headers(viewer),
            json={"player_id": player_id, "message_type": "purchases"},
        ).status_code
        == 403
    )
    with postgres() as db:
        audit = str(db.scalars(select(AuditLog.new_value)).all())
        assert "+972501234567" not in audit and invite not in audit
    assert mutate(client, "DELETE", path, token, 7).status_code == 204
    with postgres() as db:
        assert db.get(CommunicationEvent, (path.split("/")[-1], player_id, "invitation")) is None
        assert db.get(Player, player_id) is None


def test_viewer_code_reset_revokes_sessions_and_verification_is_admin_only(client):
    path, owner = create(client)
    token = owner["Authorization"].split()[1]
    viewer = auth(client, path, "viewer")
    endpoint = path + "/viewer-code"
    assert (
        client.post(
            endpoint + "/verify", headers=headers(viewer), json={"secret": CODE}
        ).status_code
        == 403
    )
    assert (
        client.post(endpoint + "/verify", headers=owner, json={"secret": "wrong"}).status_code
        == 422
    )
    assert client.post(endpoint + "/verify", headers=owner, json={"secret": CODE}).json() == {
        "version": 1
    }
    assert (
        mutate(
            client, "PATCH", endpoint, token, 1, {"access_code": "חדש1234", "confirmed": False}
        ).status_code
        == 422
    )
    with client.websocket_connect(path + "/ws", headers=ORIGIN) as socket:
        socket.send_text(viewer)
        assert socket.receive_json()["event"] == "ready"
        reset = mutate(
            client, "PATCH", endpoint, token, 1, {"access_code": "חדש1234", "confirmed": True}
        )
        assert reset.status_code == 200
        assert reset.json()["viewer_code_version"] == 2
        assert "חדש1234" not in reset.text
        assert socket.receive_json()["event"] == "viewer_code_reset"
        with pytest.raises(WebSocketDisconnect):
            socket.receive_json()
    assert client.get(path, headers=headers(viewer)).status_code == 401
    assert client.get(path, headers=owner).status_code == 200
    assert client.post(path + "/auth/viewer", json={"secret": CODE}).status_code == 401
    assert client.post(path + "/auth/viewer", json={"secret": "חדש1234"}).status_code == 200


def test_private_final_preview_uses_final_data_and_explicitly_linked_entries(client, postgres):
    path, owner = create(client)
    token = owner["Authorization"].split()[1]
    game = add(client, path, token, 1, name="נועה", method="CASH", phone="050-1234567")
    first = game["players"][0]["id"]
    game = add(client, path, token, 2, name="נועה", phone="+972501234567")
    returning = game["players"][1]["id"]
    assert game["players"][0]["phone_number"] == game["players"][1]["phone_number"]
    assert all(entry["contact_identity_id"] is None for entry in game["players"])
    contact = f"{path}/players/{returning}/contact"
    preview = path + "/messages/preview"
    query = {"player_id": first, "message_type": "final", "include_linked": True}
    assert client.post(preview, headers=owner, json=query).status_code == 409
    assert (
        mutate(client, "PATCH", contact, token, 3, {"link_to_player_id": first}).status_code == 422
    )
    linked = mutate(
        client, "PATCH", contact, token, 3, {"link_to_player_id": first, "confirm_identity": True}
    ).json()
    assert (
        linked["players"][0]["contact_identity_id"] == linked["players"][1]["contact_identity_id"]
    )
    with postgres.begin() as db:
        db.get(Game, path.split("/")[-1]).expires_at = now() - timedelta(seconds=1)
    assert mutate(client, "PATCH", contact, token, 4, {"phone_number": None}).status_code == 409
    draft = {"values": {first: 0, returning: 10000}}
    assert mutate(client, "PUT", path + "/settlement/draft", token, 4, draft).json()["balanced"]
    final = mutate(client, "POST", path + "/complete", token, 5).json()
    assert final["status"] == "COMPLETED"
    response = client.post(preview, headers=owner, json=query)
    assert response.headers["Cache-Control"] == "no-store"
    assert "סך הרכישות: 100 ₪" in response.json()["message"]
    assert "מקופת המזומן: 50 ₪" in response.json()["message"]
    assert "נועה (2)" in response.json()["message"]
    assert len(final["transfers"]) == 1
    assert (
        mutate(client, "PATCH", contact, token, 6, {"phone_number": "+12025550103"}).status_code
        == 200
    )
