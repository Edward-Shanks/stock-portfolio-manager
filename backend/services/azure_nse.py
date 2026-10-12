from __future__ import annotations

import io
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import pandas as pd
from azure.core.exceptions import AzureError
from azure.storage.blob import BlobServiceClient
from sqlalchemy.orm import Session

from backend.database.models import MasterStock
from backend.services.import_service import import_service

logger = logging.getLogger(__name__)

# Admin NSE master CSV (source of truth for ISIN ↔ symbol) — project data/
_PROJECT_ROOT = Path(__file__).resolve().parents[2]
LOCAL_MASTER_CSV = _PROJECT_ROOT / "data" / "stock_list_database.csv"


@lru_cache(maxsize=1)
def azure_config() -> dict[str, str]:
    return {
        "connection_string": (os.getenv("AZURE_CONNECTION_STRING") or "").strip(),
        "container": (os.getenv("AZURE_CONTAINER_NAME") or "stock-watcher").strip(),
        "blob_path": (os.getenv("AZURE_BLOB_PATH") or "nse_database.parquet").strip(),
        "account_name": (os.getenv("AZURE_STORAGE_ACCOUNT_NAME") or "").strip(),
    }


def is_azure_configured() -> bool:
    cfg = azure_config()
    return bool(cfg["connection_string"] and cfg["container"] and cfg["blob_path"])


def download_nse_parquet() -> bytes:
    cfg = azure_config()
    if not cfg["connection_string"]:
        raise ValueError("AZURE_CONNECTION_STRING is not configured")

    try:
        client = BlobServiceClient.from_connection_string(cfg["connection_string"])
        container = client.get_container_client(cfg["container"])
        if not container.exists():
            raise ValueError(
                f"Azure container not found: '{cfg['container']}'. "
                "Create it in the storage account or fix AZURE_CONTAINER_NAME in .env."
            )
        blob = client.get_blob_client(container=cfg["container"], blob=cfg["blob_path"])
        if not blob.exists():
            raise ValueError(
                f"Blob not found: {cfg['container']}/{cfg['blob_path']}. "
                "Upload nse_database.parquet or fix AZURE_BLOB_PATH in .env."
            )
        return blob.download_blob().readall()
    except ValueError:
        raise
    except AzureError as e:
        raise ValueError(f"Azure download failed: {e}") from e


def read_nse_parquet(content: bytes) -> pd.DataFrame:
    try:
        df = pd.read_parquet(io.BytesIO(content))
    except Exception as e:
        raise ValueError(f"Unable to parse NSE parquet: {e}") from e
    if df.empty:
        raise ValueError("NSE parquet is empty")
    return df


def sync_nse_master_from_azure(db: Session, *, force: bool = False) -> dict[str, Any]:
    """Download shared NSE master parquet and upsert into master_stocks."""
    if not is_azure_configured():
        raise ValueError("Azure NSE master is not configured")

    count = db.query(MasterStock).count()
    if count > 0 and not force:
        return {
            "skipped": True,
            "reason": "master already loaded",
            "success": count,
            "failed": 0,
            "total": count,
            "source": "azure",
        }

    content = download_nse_parquet()
    df = read_nse_parquet(content)
    cfg = azure_config()
    result = import_service.import_master_dataframe(
        db,
        df,
        filename=f"azure://{cfg['container']}/{cfg['blob_path']}",
    )
    result["source"] = "azure"
    result["skipped"] = False
    return result


def sync_nse_master_from_local_csv(
    db: Session,
    *,
    path: Path | str | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """Load admin stock list CSV into master_stocks (ISIN/symbol source of truth)."""
    csv_path = Path(path) if path else LOCAL_MASTER_CSV
    if not csv_path.is_file():
        raise ValueError(f"Local NSE master CSV not found: {csv_path}")

    count = db.query(MasterStock).count()
    if count > 0 and not force:
        return {
            "skipped": True,
            "reason": "master already loaded",
            "success": count,
            "failed": 0,
            "total": count,
            "source": "local_csv",
            "path": str(csv_path),
        }

    df = pd.read_csv(csv_path)
    result = import_service.import_master_dataframe(
        db,
        df,
        filename=str(csv_path),
    )
    result["source"] = "local_csv"
    result["path"] = str(csv_path)
    result["skipped"] = False
    return result


def ensure_nse_master(db: Session) -> dict[str, Any] | None:
    """On startup: prefer local stock_list_database.csv, else Azure if configured."""
    count = db.query(MasterStock).count()
    if count > 0:
        logger.info("NSE master already present (%s rows); skip auto-sync", count)
        return {"skipped": True, "success": count, "source": "db"}

    # 1) Local admin CSV (primary source of truth for this project)
    if LOCAL_MASTER_CSV.is_file():
        try:
            logger.info("Loading NSE master from %s …", LOCAL_MASTER_CSV)
            result = sync_nse_master_from_local_csv(db, force=True)
            logger.info(
                "NSE master local load: %s success / %s failed",
                result.get("success"),
                result.get("failed"),
            )
            return result
        except Exception:
            logger.exception("Local NSE master CSV load failed; trying Azure if configured")

    # 2) Azure fallback
    if not is_azure_configured():
        logger.info(
            "No local master CSV at %s and Azure not configured; "
            "import via Reports → NSE master",
            LOCAL_MASTER_CSV,
        )
        return None
    try:
        logger.info("Syncing NSE master from Azure…")
        result = sync_nse_master_from_azure(db, force=True)
        logger.info(
            "NSE master sync complete: %s success / %s failed",
            result.get("success"),
            result.get("failed"),
        )
        return result
    except ValueError as e:
        logger.warning(
            "NSE master auto-sync skipped: %s. "
            "App will keep running. Import CSV via Reports, or place "
            "data/stock_list_database.csv.",
            e,
        )
        return None
    except Exception:
        logger.exception("NSE master auto-sync failed unexpectedly")
        return None
