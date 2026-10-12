from __future__ import annotations

from backend.services.broker_trades.parser import parse_executed_at, parse_trading_file

CUPID_CSV = """Stock name,Symbol,ISIN,Type,Quantity,Value,Exchange,Exchange Order Id,Execution date and time,Order status
CUPID LIMITED,CUPID,INE509F01029,BUY,2,258.54,NSE,10000000083419591,29-05-2026 03:11 PM,Executed
CUPID LIMITED,CUPID,INE509F01029,SELL,2,424.4,NSE,10000000083419592,16-07-2026 01:51 PM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,20,4231.8,NSE,10000000083419593,24-07-2026 09:42 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,SELL,20,5727.6,NSE,10000000083419594,24-08-2026 10:05 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,10,2802,BSE,1788233400523001360,01-09-2026 09:00 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,10,2800,NSE,10000000083419595,01-09-2026 09:00 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,SELL,20,5662,NSE,10000000083419596,16-09-2026 09:34 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,10,2490,BSE,1788233400523001361,21-09-2026 01:49 PM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,5,1250,NSE,10000000083419597,21-09-2026 01:49 PM,Executed
CUPID LIMITED,CUPID,INE509F01029,SELL,15,3997.5,NSE,10000000083419598,24-09-2026 10:32 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,5,1554,NSE,10000000083419599,01-10-2026 09:24 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,SELL,5,1546.5,NSE,10000000083419600,01-10-2026 09:35 AM,Executed
CUPID LIMITED,CUPID,INE509F01029,BUY,15,4811.25,NSE,10000000083419601,06-10-2026 10:35 AM,Executed
"""


def test_parse_groww_datetime():
    dt = parse_executed_at("29-05-2026 03:11 PM")
    assert dt.year == 2026 and dt.month == 5 and dt.day == 29
    assert dt.hour == 15 and dt.minute == 11


def test_parse_cupid_csv_all_executed():
    result = parse_trading_file(CUPID_CSV.encode("utf-8"), "cupid.csv")
    assert not result.errors
    assert len(result.valid_rows) == 13
    assert all(r.instrument_key == "INE509F01029" for r in result.valid_rows)
    # Same-timestamp multi-exchange buys both present
    sept1 = [r for r in result.valid_rows if r.executed_at.strftime("%d-%m-%Y %H:%M") == "01-09-2026 09:00"]
    assert len(sept1) == 2
    assert {r.exchange for r in sept1} == {"BSE", "NSE"}
    sept21 = [r for r in result.valid_rows if "21-09-2026" in r.executed_at.strftime("%d-%m-%Y") and r.side == "BUY"]
    assert len(sept21) == 2
    assert {r.exchange for r in sept21} == {"BSE", "NSE"}


def test_skip_non_executed_by_default():
    csv = CUPID_CSV + "CUPID LIMITED,CUPID,INE509F01029,BUY,1,100,NSE,999,06-10-2026 11:00 AM,Rejected\n"
    result = parse_trading_file(csv.encode("utf-8"), "cupid.csv", include_non_executed=False)
    assert len(result.valid_rows) == 13
    assert len(result.skipped) == 1


def test_include_non_executed():
    csv = CUPID_CSV + "CUPID LIMITED,CUPID,INE509F01029,BUY,1,100,NSE,999,06-10-2026 11:00 AM,Rejected\n"
    result = parse_trading_file(csv.encode("utf-8"), "cupid.csv", include_non_executed=True)
    assert len(result.valid_rows) == 14


def test_missing_headers_error():
    bad = b"Foo,Bar\n1,2\n"
    result = parse_trading_file(bad, "bad.csv")
    assert result.errors
    assert "Missing required columns" in result.errors[0]["error"]
