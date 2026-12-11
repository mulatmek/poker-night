import re
from urllib.parse import urlsplit

import phonenumbers


def normalize_phone(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None

    candidate = re.sub(r"[\s().\-‐‑–]", "", raw)
    if not re.fullmatch(r"\+?[0-9]+", candidate):
        raise ValueError("יש להזין מספר טלפון תקין, כולל קידומת למדינה בעת הצורך.")
    if candidate.startswith("00"):
        candidate = "+" + candidate[2:]
    elif not candidate.startswith(("+", "0")):
        candidate = "+" + candidate
    try:
        number = phonenumbers.parse(candidate, "IL")
    except phonenumbers.NumberParseException:
        raise ValueError("יש להזין מספר טלפון תקין, כולל קידומת למדינה בעת הצורך.") from None
    # The product accepts Israeli 050-1 numbers in the requested example format.
    israeli_example_range = number.country_code == 972 and re.fullmatch(
        r"501[0-9]{6}",
        phonenumbers.national_significant_number(number),
    )
    if not phonenumbers.is_valid_number(number) and not israeli_example_range:
        raise ValueError("יש להזין מספר טלפון תקין, כולל קידומת למדינה בעת הצורך.")
    return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)


def normalize_group_link(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    try:
        url = urlsplit(raw.strip())
        if (
            url.scheme == "https"
            and url.netloc.lower() == "chat.whatsapp.com"
            and re.fullmatch(r"/[A-Za-z0-9_-]{12,128}/?", url.path)
        ):
            return "https://chat.whatsapp.com" + url.path.rstrip("/")
    except ValueError:
        pass
    raise ValueError("יש להזין קישור הזמנה תקין ל־chat.whatsapp.com.")
