"""Claude Code PostToolUse hook: lint/type/secret-check the edited file quickly.

Reads the hook JSON on stdin. Exit 2 = feedback to Claude (problem found). Fast checks only;
full suites run via `make test` at each module gate.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run(cmd: list[str], cwd: Path) -> tuple[int, str]:
    env = dict(os.environ)
    alt = Path.home() / ".venvs" / "importcheck"
    if alt.exists():  # backend/.venv can be locked by antivirus on Windows; see CLAUDE.md
        env.setdefault("UV_PROJECT_ENVIRONMENT", str(alt))
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False, timeout=90, env=env)
    return p.returncode, (p.stdout + p.stderr)[-3000:]


def main() -> int:
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    fp = (data.get("tool_input") or {}).get("file_path")
    if not fp:
        return 0
    path = Path(fp).resolve()
    problems: list[str] = []
    code, out = run([sys.executable, str(ROOT / "scripts" / "secret_scan.py"), str(path)], ROOT)
    if code:
        problems.append("SECRET SCAN:\n" + out)
    try:
        rel = path.relative_to(ROOT)
    except ValueError:
        rel = None
    if rel and rel.parts[0] == "backend" and path.suffix == ".py":
        code, out = run(["uv", "run", "--quiet", "ruff", "check", str(path)], ROOT / "backend")
        if code and "os error 32" not in out and "Failed to spawn" not in out:
            problems.append("RUFF:\n" + out)  # tool locked by antivirus => skip; full lint runs at the gate
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
