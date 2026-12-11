"""Export or drift-check the OpenAPI 3.1 contract.

    python scripts/openapi.py --write   # regenerate docs/specs/openapi.yaml
    python scripts/openapi.py --check   # CI: fail if the committed spec != the code
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("ZN_ENV", "test")
SPEC = Path(__file__).resolve().parents[3] / "docs" / "specs" / "openapi.yaml"


def render() -> str:
    from app.main import app

    spec = app.openapi()
    spec["servers"] = [
        {"url": "https://api.zannote.kz", "description": "prod"},
        {"url": "https://dev.zannote.kz/api", "description": "dev (mobile-deployed)"},
        {"url": "http://localhost:8000", "description": "local"},
    ]
    return yaml.safe_dump(spec, sort_keys=False, allow_unicode=True, width=100)


def main() -> int:
    rendered = render()
    if "--write" in sys.argv:
        SPEC.write_text(rendered, encoding="utf-8")
        print(f"wrote {SPEC}")
        return 0
    current = SPEC.read_text(encoding="utf-8") if SPEC.exists() else ""
    if current != rendered:
        print("::error::openapi.yaml drifted from the API code. Run `make contract`.")
        return 1
    print("openapi.yaml in sync")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
