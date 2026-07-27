from __future__ import annotations

import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError
from sqlalchemy.orm import Session

from backend.auth.security import decode_access_token
from backend.database.connection import get_db
from backend.database.models import Portfolio, Settings, User, Watchlist

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None or not creds.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    try:
        payload = decode_access_token(creds.credentials)
        user_id = payload.get("sub")
    except InvalidTokenError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token") from e
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return user


def ensure_user_workspace(db: Session, user: User) -> Portfolio:
    """Ensure the user has a portfolio, settings row, and default watchlist."""
    portfolio = db.query(Portfolio).filter(Portfolio.user_id == user.id).first()
    if not portfolio:
        portfolio = Portfolio(
            id=f"pf_{user.id}",
            user_id=user.id,
            name="Primary",
            cash=0.0,
        )
        db.add(portfolio)
        db.flush()

    settings = db.get(Settings, user.id)
    if not settings:
        db.add(Settings(id=user.id))

    has_watch = (
        db.query(Watchlist).filter(Watchlist.portfolio_id == portfolio.id).first() is not None
    )
    if not has_watch:
        db.add(
            Watchlist(
                id=str(uuid.uuid4()),
                portfolio_id=portfolio.id,
                name="Default",
            )
        )

    db.commit()
    db.refresh(portfolio)
    return portfolio


def get_user_portfolio(db: Session, user: User) -> Portfolio:
    return ensure_user_workspace(db, user)
