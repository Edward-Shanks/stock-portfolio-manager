from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from backend.auth.deps import require_admin
from backend.database.connection import get_db
from backend.database.models import User
from backend.services.users_yaml_service import (
    config_status,
    export_users_yaml_text,
    load_yaml_text,
    resolve_users_yaml_path,
    sync_users_from_config,
    sync_users_yaml_file,
)

router = APIRouter(prefix="/auth/users/config", tags=["users-config"])


@router.get("/status")
def users_config_status(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return config_status(db)


@router.get("/export")
def export_users_config(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    text = export_users_yaml_text(db)
    return PlainTextResponse(
        content=text,
        media_type="text/yaml",
        headers={"Content-Disposition": 'attachment; filename="users.yaml"'},
    )


@router.post("/sync")
def sync_from_default_file(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Apply config/users.yaml (or STOCK_WATCHER_USERS_YAML) to the database."""
    try:
        return sync_users_yaml_file(db)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/sync/upload")
async def sync_from_upload(
    file: UploadFile = File(...),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    try:
        config = load_yaml_text(content.decode("utf-8-sig"))
        return sync_users_from_config(db, config, source_label=file.filename or "upload.yaml")
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@router.post("/save")
async def save_upload_to_config_path(
    file: UploadFile = File(...),
    _: User = Depends(require_admin),
):
    """Write uploaded YAML to config/users.yaml on the server (admin only)."""
    path = resolve_users_yaml_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    content = await file.read()
    try:
        load_yaml_text(content.decode("utf-8-sig"))
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    path.write_bytes(content)
    return {"ok": True, "path": str(path)}
