import json
import os
import re
import subprocess
import time
import tomllib
from pathlib import Path

VERSION_PATH = Path("version.toml")
VERSION_MARKER = r"^Version-PR: #[1-9][0-9]*$"


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], text=True).strip()


def bump_version(path: Path, count: int) -> str:
    original = path.read_text(encoding="utf-8")
    version = tomllib.loads(original)["app"]["version"]
    match = re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)", version)
    if match is None:
        raise SystemExit(f"Expected a major.minor.patch app version, got {version!r}")

    major, minor, patch = match.groups()
    new_version = f"{major}.{minor}.{int(patch) + count}"
    updated, count = re.subn(
        rf'(?m)^(version\s*=\s*)"{re.escape(version)}"',
        lambda match: f'{match[1]}"{new_version}"',
        original,
    )
    if count != 1 or tomllib.loads(updated)["app"]["version"] != new_version:
        raise SystemExit("Could not update the app version field")
    path.write_text(updated, encoding="utf-8")
    return new_version


def merged_pull_requests(repository: str, after: str) -> set[int]:
    numbers = set()
    for commit in git("rev-list", "--first-parent", f"{after}..HEAD").splitlines():
        response = subprocess.check_output(
            [
                "gh",
                "api",
                "--paginate",
                "--slurp",
                f"repos/{repository}/commits/{commit}/pulls",
            ],
            text=True,
        )
        for page in json.loads(response):
            for pr in page:
                if (
                    pr["merged_at"]
                    and pr["base"]["ref"] == "main"
                    and pr["merge_commit_sha"] == commit
                ):
                    numbers.add(pr["number"])
    return numbers


def dispatch_checks(repository: str, version: str) -> None:
    # Tags pin workflow_dispatch to the checked commit even if another PR lands first.
    subprocess.run(
        [
            "gh",
            "workflow",
            "run",
            "ci.yml",
            "--repo",
            repository,
            "--ref",
            f"app-v{version}",
        ],
        check=True,
    )


def is_ancestor(older: str, newer: str) -> bool:
    return (
        subprocess.run(["git", "merge-base", "--is-ancestor", older, newer], check=False).returncode
        == 0
    )


def main() -> None:
    repository = os.environ["GITHUB_REPOSITORY"]
    trigger = os.environ["GITHUB_EVENT_NAME"]
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    for attempt in range(1, 9):
        git("fetch", "origin", "main")
        git("reset", "--hard", "origin/main")
        released = git("log", "--first-parent", "-1", "--format=%H", f"--grep={VERSION_MARKER}")
        before = event.get("before", "0" * 40)
        baseline = released
        if before != "0" * 40 and (not released or is_ancestor(before, released)):
            baseline = before
        if not baseline:
            introduction = git(
                "log",
                "--first-parent",
                "--diff-filter=A",
                "-1",
                "--format=%H",
                "--",
                str(VERSION_PATH),
            )
            baseline = git("rev-list", "--first-parent", "--parents", "-1", introduction).split()[
                -1
            ]
        recorded = git("log", "--first-parent", "--format=%B", f"--grep={VERSION_MARKER}")
        published = {int(number) for number in re.findall(r"(?m)^Version-PR: #(\d+)$", recorded)}
        numbers = merged_pull_requests(repository, baseline) - published

        if not numbers:
            # A retry after a successful push must dispatch checks without incrementing again.
            if released and (
                trigger == "workflow_dispatch" or is_ancestor(event["after"], released)
            ):
                version = tomllib.loads(git("show", f"{released}:{VERSION_PATH}"))["app"]["version"]
                if (
                    git("ls-remote", "--refs", "origin", f"refs/tags/app-v{version}")
                    == f"{released}\trefs/tags/app-v{version}"
                ):
                    dispatch_checks(repository, version)
            print("No unversioned merged pull requests")
            return

        version = bump_version(VERSION_PATH, len(numbers))
        markers = "\n".join(f"Version-PR: #{number}" for number in sorted(numbers))
        git("add", "--", str(VERSION_PATH))
        git("commit", "-m", f"Bump app version to {version}", "-m", markers)
        push = subprocess.run(
            [
                "git",
                "push",
                "--atomic",
                "origin",
                "HEAD:refs/heads/main",
                f"HEAD:refs/tags/app-v{version}",
            ],
            check=False,
        )
        if push.returncode == 0:
            dispatch_checks(repository, version)
            return
        if attempt < 8:
            time.sleep(attempt)
    raise SystemExit("Could not publish the version commit and its release tag")


if __name__ == "__main__":
    main()
