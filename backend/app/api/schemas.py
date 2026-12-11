from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.domain.contacts import normalize_phone

MAX_AMOUNT = 100_000_000_000
Money = Annotated[int, Field(ge=0, le=MAX_AMOUNT, strict=True)]
PositiveMoney = Annotated[int, Field(gt=0, le=MAX_AMOUNT, strict=True)]
Hours = Annotated[int, Field(ge=1, le=8760, strict=True)]
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=r"^[^\x00]+$"),
]
Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=128)]
AdminPIN = Annotated[str, StringConstraints(pattern=r"^[0-9]{4}$")]
Method = Literal["CASH", "SETTLE_LATER"]
Role = Literal["viewer", "admin"]
PlayerId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{24}$")]
HandoffCode = Annotated[
    str,
    StringConstraints(
        pattern=r"^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$"
    ),
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class PhoneInput(Input):
    phone_number: Annotated[str, StringConstraints(max_length=64)] | None = None

    @field_validator("phone_number")
    @classmethod
    def e164(cls, value: str | None) -> str | None:
        return normalize_phone(value)


class AdminPlayer(Input):
    name: Name
    method: Method = "SETTLE_LATER"


class CreateGame(Input):
    name: Name
    buy_in: PositiveMoney = 5000
    access_code: Code
    admin_password: AdminPIN
    hours: Hours = 24
    admin_player: AdminPlayer | None = None


class Credentials(Input):
    secret: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class PurchaseInput(Input):
    amount: PositiveMoney
    method: Method = "SETTLE_LATER"


class PlayerInput(PurchaseInput, PhoneInput):
    name: Name


class Rename(Input):
    name: Name


class Chips(Input):
    final_chip_value: Money


class StartHandoff(Chips):
    recipient_id: PlayerId
    code: HandoffCode


class ClaimHandoff(Input):
    code: HandoffCode
    admin_password: AdminPIN


class ResetViewerCode(Input):
    access_code: Code
    confirmed: Literal[True]


class Duration(Input):
    hours: Hours


class Draft(Input):
    values: Annotated[dict[PlayerId, Money], Field(max_length=2000)]
