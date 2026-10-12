"""Market status / India exchange helpers."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.auth.deps import get_current_user
from backend.database.models import User
from backend.market.nse_client import nse_client

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/status")
def market_status(_: User = Depends(get_current_user)):
    """NSE Capital Market open/closed (best-effort)."""
    return nse_client.market_status()
