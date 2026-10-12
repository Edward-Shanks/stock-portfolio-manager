"""Start FastAPI reading BACKEND_PORT / BACKEND_HOST from project root .env."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv

load_dotenv(ROOT / ".env")


def main() -> None:
    import uvicorn

    host = os.getenv("BACKEND_HOST", "127.0.0.1").strip() or "127.0.0.1"
    port = int(os.getenv("BACKEND_PORT", "8005"))
    uvicorn.run(
        "backend.main:app",
        host=host,
        port=port,
        reload=True,
    )


if __name__ == "__main__":
    main()
