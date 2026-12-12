import re
import tomllib
from pathlib import Path


def main() -> None:
    path = Path("version.toml")
    original = path.read_text(encoding="utf-8")
    version = tomllib.loads(original)["app"]["version"]
    match = re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)", version)
    if match is None:
        raise SystemExit(f"Expected a major.minor.patch app version, got {version!r}")

    major, minor, patch = match.groups()
    new_version = f"{major}.{minor}.{int(patch) + 1}"
    updated, count = re.subn(
        rf'(?m)^(version\s*=\s*)"{re.escape(version)}"',
        lambda match: f'{match[1]}"{new_version}"',
        original,
    )
    if count != 1 or tomllib.loads(updated)["app"]["version"] != new_version:
        raise SystemExit("Could not update the app version field")
    path.write_text(updated, encoding="utf-8")
    print(new_version)


if __name__ == "__main__":
    main()
