import json
import os
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[3] / ".github/scripts/bump-app-version.py"


def test_main_push_versions_multiple_merges_once_and_dispatches_the_release_tag(tmp_path):
    origin = tmp_path / "origin.git"
    work = tmp_path / "work"
    work.mkdir()

    def git(*args, cwd=work):
        return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()

    def commit(message):
        git("commit", "--allow-empty", "-m", message)
        return git("rev-parse", "HEAD")

    git("init", "--bare", "--initial-branch=main", str(origin), cwd=tmp_path)
    git("init", "--initial-branch=main")
    git("config", "user.name", "Test")
    git("config", "user.email", "test@example.invalid")
    git("remote", "add", "origin", str(origin))
    (work / "version.toml").write_text('[app]\nversion = "1.0.1"\n')
    git("add", "version.toml")
    previous = commit("Bump app version to 1.0.1\n\nVersion-PR: #1")
    merged = [commit("Merge PR #2"), commit("Squash PR #3")]
    git("push", "origin", "main")

    # Respond with GitHub's commit-to-PR data and record the CI ref requested.
    gh = tmp_path / "gh"
    gh.write_text(
        "#!/bin/sh\n"
        'if [ "$1" = workflow ]; then printf "%s\\n" "$*" >> "$DISPATCH"; exit; fi\n'
        'case "$*" in\n'
        '  *"$PR_TWO"*) printf "%s\\n" "[$PR_TWO_DATA]" ;;\n'
        '  *"$PR_THREE"*) printf "%s\\n" "[$PR_THREE_DATA]" ;;\n'
        '  *) printf "%s\\n" "[[]]" ;;\n'
        "esac\n"
    )
    gh.chmod(0o755)
    event = tmp_path / "push.json"
    event.write_text(json.dumps({"before": previous, "after": merged[-1]}))
    env = {
        **os.environ,
        "PATH": f"{tmp_path}:{os.environ['PATH']}",
        "GITHUB_REPOSITORY": "fixture/poker",
        "GITHUB_EVENT_NAME": "push",
        "GITHUB_EVENT_PATH": str(event),
        "DISPATCH": str(tmp_path / "dispatch"),
        "PR_TWO": merged[0],
        "PR_THREE": merged[1],
    }
    for label, number, sha in zip(("TWO", "THREE"), (2, 3), merged, strict=True):
        env[f"PR_{label}_DATA"] = json.dumps(
            [
                {
                    "base": {"ref": "main"},
                    "merged_at": "2026-01-01",
                    "merge_commit_sha": sha,
                    "number": number,
                }
            ]
        )

    for _ in range(2):
        subprocess.run(["python3", str(SCRIPT)], cwd=work, env=env, check=True)

    release = git("rev-parse", "origin/main")
    assert git("rev-parse", "HEAD^") == merged[-1]
    assert git("rev-parse", "app-v1.0.3", cwd=origin) == release
    assert git("show", f"{release}:version.toml") == '[app]\nversion = "1.0.3"'
    assert (tmp_path / "dispatch").read_text().splitlines() == [
        "workflow run ci.yml --repo fixture/poker --ref app-v1.0.3",
    ] * 2
