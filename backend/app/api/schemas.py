from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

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


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class CreateGame(Input):
    name: Name
    buy_in: PositiveMoney = 5000
    access_code: Code
    admin_password: AdminPIN
    hours: Hours = 24


class Credentials(Input):
    secret: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class PurchaseInput(Input):
    amount: PositiveMoney
    method: Method = "SETTLE_LATER"


class PlayerInput(PurchaseInput):
    name: Name


class Rename(Input):
    name: Name


class Chips(Input):
    final_chip_value: Money


class Duration(Input):
    hours: Hours


class Draft(Input):
    values: Annotated[dict[PlayerId, Money], Field(max_length=2000)]
