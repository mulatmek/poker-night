import re
from typing import Annotated, Literal
from urllib.parse import parse_qs, urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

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
Method = Literal["CASH", "BIT", "SETTLE_LATER"]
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
    amount: PositiveMoney | None = None
    method: Method = "SETTLE_LATER"


class CreateGame(Input):
    name: Name
    buy_in: PositiveMoney = 5000
    chips_per_buy_in: PositiveMoney | None = None
    access_code: Code
    admin_password: AdminPIN
    hours: Hours = 24
    admin_player: AdminPlayer | None = None
    bit_group_url: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None
    ) = None
    bit_custodian: Name | None = None

    @model_validator(mode="after")
    def bit_collection(self) -> "CreateGame":
        if self.bit_group_url is None and self.bit_custodian is None:
            return self
        link = self.bit_group_url or ""
        if (
            self.bit_custodian
            and re.fullmatch(r"https://(?:www\.)?bitpay\.co\.il/app/share-info\?[!-~]+", link)
            and "\\" not in link
        ):
            url = urlsplit(link)
            if not url.fragment and parse_qs(url.query).get("i"):
                return self
        raise ValueError("invalid bit collection")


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
    final_chip_value: Money | None = None
    final_chip_count: Money | None = None


class BitReceipt(Input):
    amount: Money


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
    values: Annotated[dict[PlayerId, Money], Field(max_length=2000)] | None = None
    chip_counts: Annotated[dict[PlayerId, Money], Field(max_length=2000)] | None = None
