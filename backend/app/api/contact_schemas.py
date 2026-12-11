from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator

from app.domain.contacts import normalize_group_link

from .schemas import Input, PhoneInput, PlayerId

MessageType = Literal["invitation", "purchases", "account", "exit", "final", "custom"]


class ContactInput(PhoneInput):
    link_to_player_id: PlayerId | None = None
    confirm_identity: Literal[True] | None = None


class GroupInput(Input):
    url: Annotated[str, StringConstraints(max_length=300)] | None = None

    @field_validator("url")
    @classmethod
    def whatsapp_group(cls, value: str | None) -> str | None:
        return normalize_group_link(value)


class MessageInput(Input):
    player_id: PlayerId
    message_type: Literal["purchases", "account", "exit", "final"]
    include_linked: Annotated[bool, Field(strict=True)] = False


class CommunicationInput(Input):
    player_id: PlayerId
    message_type: MessageType
    status: Literal["OPENED", "SENT"]
