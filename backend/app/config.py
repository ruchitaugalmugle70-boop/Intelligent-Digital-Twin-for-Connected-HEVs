import os
from pathlib import Path

try:
    from dotenv import load_dotenv
    _ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
    load_dotenv(_ENV_PATH)
except ImportError:
    pass

_DEFAULT_SQLITE_PATH = Path(__file__).resolve().parents[1] / "elespa_twin.db"
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{_DEFAULT_SQLITE_PATH}"
IS_SQLITE = DATABASE_URL.startswith("sqlite")

# Optional API key for securing ingest/AI/enterprise endpoints (SRS §4)
DIGITAL_TWIN_API_KEY = os.getenv("DIGITAL_TWIN_API_KEY", "").strip()
SQL_ECHO = os.getenv("SQL_ECHO", "false").lower() == "true"
