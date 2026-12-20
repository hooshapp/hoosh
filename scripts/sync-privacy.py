"""Keep the published policy identical to the app when Render builds from services/api."""

import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / "apps/mobile/src/features/legal/copy.json"
target = root / "services/api/app/privacy.json"
policy = json.loads(source.read_text())["Privacy Policy"]
content = json.dumps(policy, ensure_ascii=False, indent=2) + "\n"
if sys.argv[1:] == ["--check"]:
    if not target.is_file() or target.read_text() != content:
        raise SystemExit(
            "Policy drift. Review the in-app text, then run python3 scripts/sync-privacy.py"
        )
elif not sys.argv[1:]:
    target.write_text(content)
else:
    raise SystemExit("Usage: python3 scripts/sync-privacy.py [--check]")
