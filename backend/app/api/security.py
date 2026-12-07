"""
API Security Helper
===================
Enforces optional X-API-Key validation when DIGITAL_TWIN_API_KEY is configured.
"""

from typing import Optional

from fastapi import Header, HTTPException, status

from app.config import DIGITAL_TWIN_API_KEY


def verify_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:
    """Validate X-API-Key header if DIGITAL_TWIN_API_KEY is enabled."""
    if not DIGITAL_TWIN_API_KEY:
        return
    if x_api_key != DIGITAL_TWIN_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-API-Key header",
        )
