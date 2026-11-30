"""Configuration loader for BolOrder.

Loads optional `.env` variables via python-dotenv without failing if `.env`
is missing, allowing zero-key startup for UI review and sample walkthroughs.
"""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

_ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(dotenv_path=_ROOT_DIR / ".env", override=False)


def env_str(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


class Settings:
    @property
    def port(self) -> int:
        raw = env_str("PORT", "3000")
        try:
            return int(raw)
        except ValueError:
            return 3000

    @property
    def db_path(self) -> Path:
        raw = env_str("BOLORDER_DB_PATH", str(_ROOT_DIR / "data" / "bolorder.db"))
        path = Path(raw)
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def static_dir(self) -> Path:
        raw = env_str("BOLORDER_STATIC_DIR", str(_ROOT_DIR / "frontend" / "dist"))
        return Path(raw)

    @property
    def wispr_api_key(self) -> str:
        return env_str("WISPR_API_KEY")

    @property
    def wispr_api_url(self) -> str:
        return (
            env_str("WISPR_API_URL", "https://platform-api.wisprflow.ai/api/v1/dash/api")
            or "https://platform-api.wisprflow.ai/api/v1/dash/api"
        )

    @property
    def gemini_api_key(self) -> str:
        return env_str("GEMINI_API_KEY")

    @property
    def gemini_model(self) -> str:
        return env_str("GEMINI_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite"

    def integration_status(self) -> dict:
        return {
            "wispr": {
                "configured": bool(self.wispr_api_key),
                "url": self.wispr_api_url,
                "missing_env": [] if self.wispr_api_key else ["WISPR_API_KEY"],
            },
            "gemini": {
                "configured": bool(self.gemini_api_key),
                "model": self.gemini_model,
                "missing_env": [] if self.gemini_api_key else ["GEMINI_API_KEY"],
            },
        }


settings = Settings()
