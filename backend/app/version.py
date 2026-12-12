import tomllib
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
with (BACKEND_ROOT.parent / "version.toml").open("rb") as version_file:
    APP_VERSION: str = tomllib.load(version_file)["app"]["version"]
with (BACKEND_ROOT / "pyproject.toml").open("rb") as project_file:
    BACKEND_VERSION: str = tomllib.load(project_file)["project"]["version"]
