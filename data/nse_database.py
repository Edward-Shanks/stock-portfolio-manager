"""
Build a securities database from NSE Equity, BSE, ETF, and/or SME list reports.
Optionally save locally and/or upload to Azure Blob Storage.

Usage examples:
    python nse_database.py --equity EQUITY_L.csv --bse bse_report.csv --etf eq_etfseclist.csv --sme sme.csv
    python nse_database.py --equity EQUITY_L.csv --output nse_database.parquet
    python nse_database.py --equity EQUITY_L.csv --output ./out/nse.csv --no-azure
    python nse_database.py --sme sme_equity_list.csv --no-azure -o sme_out.parquet

If only one report is provided, that report is processed alone (no merge).
If multiple reports are provided, they are concatenated, company names standardized,
and duplicates on (isin_number, symbol) are dropped (longer company name kept).
"""

from __future__ import annotations

import argparse
import re
from io import BytesIO
from pathlib import Path

import pandas as pd
from azure.storage.blob import BlobServiceClient, BlobType

# ==========================================================
# Azure defaults (edit these, or pass via CLI / interactive)
# ==========================================================
AZURE_STORAGE_ACCOUNT_NAME = "kineticadbms"  # e.g. "thriveclientdatabase"
AZURE_CONNECTION_STRING = "DefaultEndpointsProtocol=https;AccountName=kineticadbms;AccountKey=JfMzO69p3Ip+Sz+YkXxp7sHxZw0O/JunSaS5qKnSSQnxk1lPhwiQwnGyyJif7sGB01l9amAdvU/t+ASthIK/ZQ==;EndpointSuffix=core.windows.net"     # full connection string
AZURE_CONTAINER_NAME = "stock-watcher"        # e.g. "thrive-client-ecosoulhome"
AZURE_BLOB_PATH = "nse_database.parquet"  # path inside container

# Prefer richer / primary exchange rows when company-name lengths tie
REPORT_PRIORITY = {"nse": 0, "sme": 1, "etf": 2, "bse": 3}


def to_snake(name: str) -> str:
    """Convert column name to snake_case format."""
    name = name.strip()
    name = name.lower()
    name = re.sub(r"[^a-z0-9]+", "_", name)
    name = re.sub(r"_+", "_", name)
    name = name.strip("_")
    return name


def standardize_company_name(name: object) -> str:
    """Proper-case company name and normalize Ltd / Lim / L → Limited."""
    if name is None or (isinstance(name, float) and pd.isna(name)):
        return ""
    s = str(name).strip()
    if not s or s.lower() == "nan":
        return ""

    s = re.sub(r"\s+", " ", s)
    s = s.title()

    # Legal-form abbreviations → full words
    s = re.sub(r"\bPvt\.?\b", "Private", s, flags=re.IGNORECASE)
    s = re.sub(r"\bLtd\.?\b", "Limited", s, flags=re.IGNORECASE)
    s = re.sub(r"\bLim\.?\b", "Limited", s, flags=re.IGNORECASE)
    # Trailing lone "L" / "L." often means Limited on truncated feeds
    s = re.sub(r"\bL\.?$", "Limited", s, flags=re.IGNORECASE)
    # Collapse "Private Limited Limited" style doubles
    s = re.sub(r"\bLimited(\s+Limited)+\b", "Limited", s, flags=re.IGNORECASE)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def dedupe_by_isin_symbol(df: pd.DataFrame) -> pd.DataFrame:
    """
    Standardize name_of_company, then drop duplicates on (isin_number, symbol).
    Keep the row with the longer company name; ties prefer nse > sme > etf > bse
    and more populated columns.
    """
    if df.empty:
        return df

    out = df.copy()
    if "name_of_company" not in out.columns:
        out["name_of_company"] = ""
    if "symbol" not in out.columns:
        raise ValueError("Expected column 'symbol' for deduplication")
    if "isin_number" not in out.columns:
        out["isin_number"] = pd.NA

    out["name_of_company"] = out["name_of_company"].map(standardize_company_name)
    out["symbol"] = out["symbol"].astype(str).str.strip().str.upper()
    out["isin_number"] = (
        out["isin_number"]
        .astype(str)
        .str.strip()
        .str.upper()
        .replace({"": pd.NA, "NAN": pd.NA, "NONE": pd.NA})
    )

    before = len(out)
    out["_name_len"] = out["name_of_company"].str.len().fillna(0).astype(int)
    out["_prio"] = (
        out.get("report_type", pd.Series(["z"] * len(out)))
        .astype(str)
        .str.lower()
        .map(lambda x: REPORT_PRIORITY.get(x, 9))
    )
    out["_filled"] = out.notna().sum(axis=1)

    has_isin = out["isin_number"].notna()
    with_isin = out.loc[has_isin].sort_values(
        by=["isin_number", "symbol", "_name_len", "_filled", "_prio"],
        ascending=[True, True, False, False, True],
    )
    with_isin = with_isin.drop_duplicates(subset=["isin_number", "symbol"], keep="first")

    without_isin = out.loc[~has_isin].copy()
    # No ISIN: still collapse exact symbol duplicates (longer name wins)
    if not without_isin.empty:
        without_isin = without_isin.sort_values(
            by=["symbol", "_name_len", "_filled", "_prio"],
            ascending=[True, False, False, True],
        ).drop_duplicates(subset=["symbol"], keep="first")

    result = pd.concat([with_isin, without_isin], ignore_index=True)
    result = result.drop(columns=["_name_len", "_prio", "_filled"], errors="ignore")
    dropped = before - len(result)
    print(f"Company names    : standardized (title case, Ltd/Lim/L → Limited)")
    print(f"Deduped rows     : {dropped:,} dropped on (isin_number, symbol)")
    print(f"Rows after dedupe: {len(result):,}")
    return result.reset_index(drop=True)


def process_equity(path: str | Path) -> pd.DataFrame:
    """Read and clean an NSE equity list CSV (e.g. EQUITY_L.csv)."""
    equity = pd.read_csv(path)
    equity.columns = [to_snake(col) for col in equity.columns]
    equity["report_type"] = "nse"
    print(f"Equity rows      : {len(equity):,}")
    if "series" in equity.columns:
        print(f"Equity series    : {sorted(equity['series'].dropna().unique().tolist())}")
    return equity


def process_bse(path: str | Path) -> pd.DataFrame:
    """Read and clean a BSE equity list CSV."""
    bse = pd.read_csv(path)
    bse.columns = [to_snake(col) for col in bse.columns]

    # Some BSE files use different header names. Normalize them to the common schema.
    alias_map = {
        "date_of_listing": ["date_of_listing", "traddt", "listing_date", "list_date"],
        "series": ["series", "src"],
        "isin_number": ["isin_number", "isin"],
        "symbol": ["symbol", "tckr_symb", "ticker", "scrip_code", "tckrsymb"],
        "name_of_company": [
            "name_of_company",
            "fininstrmnm",
            "security_name",
            "company_name",
        ],
    }

    for target_col, aliases in alias_map.items():
        for alias in aliases:
            if alias in bse.columns:
                if alias != target_col:
                    bse = bse.rename(columns={alias: target_col})
                break

    bse["report_type"] = "bse"
    required_cols = [
        "date_of_listing",
        "series",
        "isin_number",
        "symbol",
        "name_of_company",
        "report_type",
    ]
    bse = bse.reindex(columns=required_cols)

    print(f"BSE rows         : {len(bse):,}")
    if "series" in bse.columns:
        print(f"BSE series       : {sorted(bse['series'].dropna().unique().tolist())}")
    return bse


def process_etf(path: str | Path) -> pd.DataFrame:
    """Read and clean an NSE ETF list CSV (e.g. eq_etfseclist.csv)."""
    etf = pd.read_csv(path, encoding="ISO-8859-1")
    etf.columns = [to_snake(col) for col in etf.columns]

    rename_map = {
        "isinnumber": "isin_number",
        "securityname": "name_of_company",
        "dateoflisting": "date_of_listing",
        "facevalue": "face_value",
        "marketlot": "market_lot",
    }
    etf = etf.rename(columns={k: v for k, v in rename_map.items() if k in etf.columns})
    etf["series"] = "ETF"
    etf["report_type"] = "etf"

    print(f"ETF rows         : {len(etf):,}")
    return etf


def process_sme(path: str | Path) -> pd.DataFrame:
    """
    Read and clean an NSE SME list CSV.

    Expected columns (any case):
      SYMBOL, NAME_OF_COMPANY, SERIES, DATE_OF_LISTING,
      PAID_UP_VALUE, ISIN_NUMBER, FACE_VALUE
    Series is kept from the file (typically SM / ST / etc.).
    """
    sme = pd.read_csv(path)
    sme.columns = [to_snake(col) for col in sme.columns]

    rename_map = {
        "isin": "isin_number",
        "isinnumber": "isin_number",
        "company_name": "name_of_company",
        "security_name": "name_of_company",
        "listing_date": "date_of_listing",
        "dateoflisting": "date_of_listing",
        "paidupvalue": "paid_up_value",
        "facevalue": "face_value",
    }
    sme = sme.rename(columns={k: v for k, v in rename_map.items() if k in sme.columns})

    keep = [
        "symbol",
        "name_of_company",
        "series",
        "date_of_listing",
        "paid_up_value",
        "isin_number",
        "face_value",
    ]
    for col in keep:
        if col not in sme.columns:
            sme[col] = pd.NA
    sme = sme[keep].copy()
    sme["report_type"] = "sme"

    # Keep series from file; empty → SM (common SME default)
    if "series" in sme.columns:
        sme["series"] = sme["series"].astype(str).str.strip().str.upper()
        sme.loc[sme["series"].isin({"", "NAN", "NONE"}), "series"] = "SM"

    print(f"SME rows         : {len(sme):,}")
    if "series" in sme.columns:
        print(f"SME series       : {sorted(sme['series'].dropna().unique().tolist())}")
    return sme


def build_nse_database(
    equity_path: str | Path | None = None,
    etf_path: str | Path | None = None,
    bse_path: str | Path | None = None,
    sme_path: str | Path | None = None,
) -> pd.DataFrame:
    """
    Build securities database from whichever reports are provided.

    - One or more reports → concat (if multiple)
    - Always standardize company names and dedupe on (isin_number, symbol)
    """
    if not any([equity_path, etf_path, bse_path, sme_path]):
        raise ValueError("Provide at least one report: equity, BSE, ETF, and/or SME.")

    frames: list[pd.DataFrame] = []

    if equity_path:
        print(f"Reading equity   : {equity_path}")
        frames.append(process_equity(equity_path))
    if bse_path:
        print(f"Reading BSE      : {bse_path}")
        frames.append(process_bse(bse_path))
    if etf_path:
        print(f"Reading ETF      : {etf_path}")
        frames.append(process_etf(etf_path))
    if sme_path:
        print(f"Reading SME      : {sme_path}")
        frames.append(process_sme(sme_path))

    if len(frames) == 1:
        print("Mode             : single report")
        combined = frames[0].reset_index(drop=True)
    else:
        print(f"Mode             : {len(frames)} reports — concatenating")
        combined = pd.concat(frames, ignore_index=True)

    return dedupe_by_isin_symbol(combined)

def df_to_bytes(df: pd.DataFrame, blob_path: str) -> tuple[bytes, str]:
    """Serialize dataframe based on blob path extension."""
    suffix = Path(blob_path).suffix.lower()
    buffer = BytesIO()

    if suffix == ".parquet":
        df.to_parquet(buffer, index=False)
        fmt = "parquet"
    elif suffix in {".xlsx", ".xls"}:
        df.to_excel(buffer, index=False)
        fmt = "excel"
    else:
        # default to csv (also used when extension is missing/.csv)
        text = df.to_csv(index=False, encoding="utf-8-sig")
        buffer.write(text.encode("utf-8-sig"))
        fmt = "csv"

    return buffer.getvalue(), fmt


def save_database_local(df: pd.DataFrame, output_path: str | Path) -> Path:
    """Save the securities database to a local parquet / csv / excel file."""
    path = Path(output_path).expanduser().resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    suffix = path.suffix.lower()

    print("Saving locally...")
    print(f"  Path            : {path}")
    print(f"  Rows            : {len(df):,}")

    if suffix == ".parquet":
        df.to_parquet(path, index=False)
        fmt = "parquet"
    elif suffix in {".xlsx", ".xls"}:
        df.to_excel(path, index=False)
        fmt = "excel"
    else:
        # default / .csv
        if suffix not in {".csv", ""}:
            print(f"  Note            : unknown extension {suffix!r}, writing CSV")
        if not path.suffix:
            path = path.with_suffix(".csv")
        df.to_csv(path, index=False, encoding="utf-8-sig")
        fmt = "csv"

    size_mb = path.stat().st_size / (1024 ** 2)
    print(f"  Format          : {fmt}")
    print(f"  File size       : {size_mb:.2f} MB")
    print("  Save status     : success")
    return path


def upload_database_to_azure(
    df: pd.DataFrame,
    *,
    connection_string: str,
    container_name: str,
    blob_path: str,
    storage_account_name: str | None = None,
) -> str:
    """Upload the NSE database dataframe directly to Azure Blob Storage."""
    if not connection_string.strip():
        raise ValueError("Azure connection string is required.")
    if not container_name.strip():
        raise ValueError("Azure container name is required.")
    if not blob_path.strip():
        raise ValueError("Azure blob path is required.")

    blob_path = blob_path.lstrip("/")
    data, fmt = df_to_bytes(df, blob_path)

    print("Uploading to Azure...")
    if storage_account_name:
        print(f"  Storage account : {storage_account_name}")
    print(f"  Container       : {container_name}")
    print(f"  Blob path       : {blob_path}")
    print(f"  Format          : {fmt}")
    print(f"  Rows            : {len(df):,}")
    print(f"  Upload size    : {len(data) / (1024 ** 2):.2f} MB")

    blob_service = BlobServiceClient.from_connection_string(connection_string)
    blob_client = blob_service.get_blob_client(container=container_name, blob=blob_path)
    blob_client.upload_blob(
        data=data,
        overwrite=True,
        blob_type=BlobType.BLOCKBLOB,
    )

    print("  Upload status   : success")
    return f"{container_name}/{blob_path}"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Build securities database from NSE Equity, BSE, ETF, and/or SME reports. "
            "Dedupes on ISIN+symbol, saves locally and/or uploads to Azure."
        )
    )
    parser.add_argument(
        "--equity",
        type=str,
        default=None,
        help="Path to NSE equity list CSV (e.g. EQUITY_L.csv)",
    )
    parser.add_argument(
        "--etf",
        type=str,
        default=None,
        help="Path to NSE ETF list CSV (e.g. eq_etfseclist.csv)",
    )
    parser.add_argument(
        "--bse",
        type=str,
        default=None,
        help="Path to BSE equity list CSV (e.g. BSE_EQUITY_L.csv)",
    )
    parser.add_argument(
        "--sme",
        type=str,
        default=None,
        help="Path to NSE SME list CSV (SYMBOL, NAME_OF_COMPANY, SERIES, …)",
    )
    parser.add_argument(
        "--output",
        "-o",
        type=str,
        default=None,
        help="Local output path (.parquet / .csv / .xlsx). Example: nse_database.parquet",
    )
    parser.add_argument(
        "--no-azure",
        action="store_true",
        help="Skip Azure upload (local save only; requires --output)",
    )
    parser.add_argument(
        "--storage-account",
        type=str,
        default=AZURE_STORAGE_ACCOUNT_NAME or None,
        help="Azure storage account name",
    )
    parser.add_argument(
        "--connection-string",
        type=str,
        default=AZURE_CONNECTION_STRING or None,
        help="Azure storage connection string",
    )
    parser.add_argument(
        "--container",
        type=str,
        default=AZURE_CONTAINER_NAME or None,
        help="Azure container name",
    )
    parser.add_argument(
        "--blob-path",
        type=str,
        default=AZURE_BLOB_PATH,
        help="Blob path inside container (e.g. sanity_data/nse/nse_database.parquet)",
    )
    return parser.parse_args()


def prompt_optional_path(label: str) -> str | None:
    """Ask for an optional file path in interactive mode."""
    value = input(f"{label} path (press Enter to skip): ").strip().strip('"')
    return value or None


def prompt_required(label: str, default: str | None = None) -> str:
    """Ask for a required value, with optional default."""
    suffix = f" (Enter for '{default}')" if default else ""
    value = input(f"{label}{suffix}: ").strip().strip('"')
    if value:
        return value
    if default:
        return default
    raise SystemExit(f"Error: {label} is required.")


def _yes_no(prompt: str, default: bool = True) -> bool:
    suffix = " [Y/n]" if default else " [y/N]"
    value = input(f"{prompt}{suffix}: ").strip().lower()
    if not value:
        return default
    return value in {"y", "yes", "1", "true"}


def main() -> None:
    args = parse_args()

    equity_path = args.equity
    etf_path = args.etf
    bse_path = args.bse
    sme_path = args.sme
    output_path = args.output
    skip_azure = bool(args.no_azure)
    storage_account = args.storage_account
    connection_string = args.connection_string
    container_name = args.container
    blob_path = args.blob_path

    interactive = not any([equity_path, etf_path, bse_path, sme_path])

    # Interactive fallback when no report args are passed
    if interactive:
        print("Securities Database Builder → Local save / Azure upload")
        print("Provide Equity, BSE, ETF, and/or SME report paths. Skip any with Enter.")
        print("-" * 50)
        equity_path = prompt_optional_path("Equity report")
        bse_path = prompt_optional_path("BSE report")
        etf_path = prompt_optional_path("ETF report")
        sme_path = prompt_optional_path("SME report")

    if not any([equity_path, etf_path, bse_path, sme_path]):
        raise SystemExit("Error: insert at least one report (equity, BSE, ETF, or SME).")

    for label, path in (
        ("equity", equity_path),
        ("bse", bse_path),
        ("etf", etf_path),
        ("sme", sme_path),
    ):
        if path and not Path(path).exists():
            raise SystemExit(f"Error: {label} file not found: {path}")

    if interactive:
        print("-" * 50)
        if _yes_no("Save a local copy?", default=True):
            output_path = prompt_required(
                "Local output path",
                default=output_path or "nse_database.parquet",
            )
        else:
            output_path = None
        skip_azure = not _yes_no("Upload to Azure?", default=True)

    if skip_azure and not output_path:
        raise SystemExit(
            "Error: nothing to do — pass --output for a local file, "
            "or omit --no-azure to upload to Azure."
        )

    # Prompt for any missing Azure settings when uploading
    if not skip_azure and (not connection_string or not container_name or not blob_path):
        print("-" * 50)
        print("Azure upload settings")
        storage_account = storage_account or input(
            "Storage account name (optional, Enter to skip): "
        ).strip().strip('"') or None
        connection_string = connection_string or prompt_required("Connection string")
        container_name = container_name or prompt_required("Container name")
        blob_path = prompt_required("Blob path", default=blob_path or AZURE_BLOB_PATH)

    print("=" * 60)
    database = build_nse_database(
        equity_path=equity_path,
        etf_path=etf_path,
        bse_path=bse_path,
        sme_path=sme_path,
    )
    print("=" * 60)

    local_path: Path | None = None
    if output_path:
        local_path = save_database_local(database, output_path)
        print("=" * 60)

    remote_uri: str | None = None
    if not skip_azure:
        remote_uri = upload_database_to_azure(
            database,
            connection_string=connection_string or "",
            container_name=container_name or "",
            blob_path=blob_path or AZURE_BLOB_PATH,
            storage_account_name=storage_account,
        )
        print("=" * 60)

    if local_path:
        print(f"Local file       : {local_path}")
    if remote_uri:
        print(f"Azure URI        : {remote_uri}")
    print(f"Total rows       : {len(database):,}")
    print(f"Columns          : {list(database.columns)}")
    print(database.head())


if __name__ == "__main__":
    main()


