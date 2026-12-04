"""Minimal secret scanner (used by git pre-commit and the Claude edit hook).

Usage: python scripts/secret_scan.py [files...]   (no args = staged files)
Exit 1 if a likely secret is found. Prints file:line and the rule name, never the secret itself.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

RULES = {
    "google_api_key": re.compile(r"AIza[0-9A-Za-z_\-]{35}"),
    "private_key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----"),
    "aws_access_key": re.compile(r"AKIA[0-9A-Z]{16}"),
    "generic_assignment": re.compile(
        r"(?i)\b(api[_-]?key|secret|password|token)\b\s*[:=]\s*['\"][^'\"\s]{16,}['\"]"
    ),
    "slack_token": re.compile(r"xox[baprs]-[0-9A-Za-z-]{10,}"),
    "github_token": re.compile(r"gh[pousr]_[0-9A-Za-z]{36}"),
}
SKIP_SUFFIXES = {".jpg", ".png", ".pdf", ".mp4", ".webp", ".avif", ".ico", ".woff", ".woff2", ".lock"}
ALLOW_MARKER = "secret-scan: allow"


def staged_files() -> list[str]:
    out = subprocess.run(
        ["git", "diff", "--cached", "--name-only", "--diff-filter=ACM"],
        capture_output=True, text=True, check=False,
    ).stdout
    return [line for line in out.splitlines() if line]


def scan(path: Path) -> list[str]:
    if path.suffix.lower() in SKIP_SUFFIXES or not path.is_file():
        return []
    if path.name == ".env" or (path.name.startswith(".env.") and path.name != ".env.example"):
        return [f"{path}: env file must never be committed"]
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return []
    hits = []
    for n, line in enumerate(text.splitlines(), 1):
        if ALLOW_MARKER in line:
            continue
        for name, rx in RULES.items():
            if rx.search(line):
                hits.append(f"{path}:{n}: possible {name}")
    return hits


def main(argv: list[str]) -> int:
    files = argv or staged_files()
    hits = [h for f in files for h in scan(Path(f))]
    for h in hits:
        print(h)
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
