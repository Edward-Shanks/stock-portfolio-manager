from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from backend.auth.deps import ensure_user_workspace, get_current_user, require_admin
from backend.auth.security import create_access_token, hash_password, verify_password
from backend.database.connection import get_db
from backend.database.models import Portfolio, Settings, User

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AdminCreateUser(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(default="user", pattern="^(admin|user)$")


class AdminUpdateUser(BaseModel):
    email: EmailStr | None = None
    name: str | None = Field(default=None, min_length=1, max_length=80)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    role: str | None = Field(default=None, pattern="^(admin|user)$")
    is_active: bool | None = None


@router.post("/register", response_model=TokenResponse)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    # First user becomes admin; later users are regular users
    is_first = db.query(User).count() == 0
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        name=payload.name.strip(),
        password_hash=hash_password(payload.password),
        role="admin" if is_first else "user",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    ensure_user_workspace(db, user)
    token = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    password = payload.password.strip() if isinstance(payload.password, str) else ""
    user = db.query(User).filter(User.email == email).first()
    if not user or not password or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive")
    ensure_user_workspace(db, user)
    token = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.created_at.asc()).all()


@router.post("/users", response_model=UserOut)
def admin_create_user(
    payload: AdminCreateUser,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(400, "Email already registered")
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        name=payload.name.strip(),
        password_hash=hash_password(payload.password.strip()),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    ensure_user_workspace(db, user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def admin_update_user(
    user_id: str,
    payload: AdminUpdateUser,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")

    data = payload.model_dump(exclude_unset=True)

    if "email" in data and data["email"] is not None:
        email = str(data["email"]).lower().strip()
        clash = db.query(User).filter(User.email == email, User.id != user_id).first()
        if clash:
            raise HTTPException(400, "Email already registered")
        user.email = email

    if "name" in data and data["name"] is not None:
        user.name = data["name"].strip()

    if "password" in data and data["password"]:
        # Ignore blank / whitespace-only so browser autofill cannot wipe passwords
        pw = str(data["password"]).strip()
        if pw:
            user.password_hash = hash_password(pw)

    if "role" in data and data["role"] is not None:
        new_role = data["role"]
        if user.role == "admin" and new_role != "admin":
            admin_count = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).count()
            if admin_count <= 1:
                raise HTTPException(400, "Cannot demote the last active admin")
        user.role = new_role

    if "is_active" in data and data["is_active"] is not None:
        if user.id == admin.id and data["is_active"] is False:
            raise HTTPException(400, "Cannot deactivate your own account")
        if user.role == "admin" and data["is_active"] is False:
            admin_count = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).count()
            if admin_count <= 1:
                raise HTTPException(400, "Cannot deactivate the last active admin")
        user.is_active = data["is_active"]

    db.commit()
    db.refresh(user)
    return user


@router.delete("/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if user.id == admin.id:
        raise HTTPException(400, "Cannot delete your own account")
    if user.role == "admin":
        admin_count = db.query(User).filter(User.role == "admin").count()
        if admin_count <= 1:
            raise HTTPException(400, "Cannot delete the last admin")

    settings = db.get(Settings, user.id)
    if settings:
        db.delete(settings)

    portfolios = db.query(Portfolio).filter(Portfolio.user_id == user.id).all()
    for pf in portfolios:
        db.delete(pf)

    db.delete(user)
    db.commit()
    return {"ok": True, "id": user_id}
