from __future__ import annotations

import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from backend.database.connection import get_db
from backend.models.schemas import ImportPreviewResponse
from backend.services.import_service import import_service

router = APIRouter(prefix="/import", tags=["import"])


@router.post("/master")
async def import_master(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    try:
        result = import_service.import_master(db, content, filename=file.filename)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return result


@router.post("/holdings/preview", response_model=ImportPreviewResponse)
async def preview_holdings(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    try:
        result = import_service.preview_holdings(db, content)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return result


@router.post("/holdings")
async def import_holdings(
    file: UploadFile | None = File(None),
    rows_json: str | None = Form(None),
    merge_duplicates: bool = Form(True),
    db: Session = Depends(get_db),
):
    if rows_json:
        rows = json.loads(rows_json)
        return import_service.commit_holdings(
            db, rows, filename="preview-commit", merge_duplicates=merge_duplicates
        )
    if not file:
        raise HTTPException(400, "Provide file or rows_json")
    content = await file.read()
    try:
        preview = import_service.preview_holdings(db, content)
        return import_service.commit_holdings(
            db,
            preview["rows"],
            filename=file.filename,
            merge_duplicates=merge_duplicates,
        )
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
