from __future__ import annotations

import hashlib
import re
from pathlib import Path
from uuid import uuid4


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def safe_name(filename: str) -> str:
        suffix = Path(filename).suffix.lower()
        stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(filename).stem).strip("-")[:40] or "file"
        return f"{stem}{suffix}"

    async def save(self, content: bytes, filename: str) -> tuple[str, str]:
        safe = self.safe_name(filename)
        key = f"{uuid4()}-{safe}"
        path = self.root / key
        path.write_bytes(content)
        return key, hashlib.sha256(content).hexdigest()

    def path(self, key: str) -> Path:
        return self.root / key
