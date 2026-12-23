"""版 0.4.0 への更新(AD-26): 0.3.0 のときの形のDB(マイグレーション 0017)を 0.4.0 で開くと、記録を残したまま最新(0023)に上がり、
ライン画面と管理画面のAPIが開けること。新しく作るDBでも同じことを確かめる。手順は docs/releases/0.4.0.md。"""

from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import __version__
from app.db.migrate import alembic_config, upgrade_to_head
from app.db.session import make_engine

T = "2026-10-21 09:00:00.000000"
H = {"X-Genba-Admin": "1"}


def insert(conn, table: str, **given) -> None:
    """表に1行入れる。指定しなかった NOT NULL の列(既定値なし)は、型に合う適当な値で埋める。"""
    cols = conn.execute(text(f"PRAGMA table_info({table})")).all()
    values = dict(given)
    for _cid, name, ctype, notnull, default, pk in cols:
        if name in values or default is not None or not notnull or (pk and ctype.upper().startswith("INTEGER")):
            continue
        t = ctype.upper()
        values[name] = "2026-10-21" if t == "DATE" else T if "DATE" in t else 0 if "INT" in t or "BOOL" in t else "x"
    keys = ", ".join(values)
    conn.execute(text(f"INSERT INTO {table} ({keys}) VALUES ({', '.join(':' + k for k in values)})"), values)


def make_030_db(path) -> None:
    """0.3.0 の形(マイグレーション 0017)のDBに、現場の記録を入れる。"""
    engine = make_engine(path)
    cfg = alembic_config()
    with engine.begin() as c:
        cfg.attributes["connection"] = c
        command.upgrade(cfg, "0017")
        assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0017"
        insert(c, "lines", line_code="S", name="Sライン")
        insert(c, "operators", id=1, name="山田", worker_id="Y001", worker_key="Y001", active=1, sort_order=1)
        insert(c, "plans", kitting_no="0722-1-S-251014-01", lot_no="L001", file_no="0722", line_code="S", product_name="基板A", run_no=1,
               planned_qty=300, planned_start="2026-10-21 08:30:00.000000", planned_end="2026-10-21 11:30:00.000000", status="active")
        insert(c, "run_events", kitting_no="0722-1-S-251014-01", step_type="setup", seq=1, start_at=T, end_at="2026-10-21 09:10:00.000000",
               started_by=1, ended_by=1, start_request_id="old-1", created_at=T)
        insert(c, "side_links", lot_no="L001", side1_kitting_no="K1", side2_kitting_no="K2", decided_by=1, decided_at=T)
    engine.dispose()


def open_app(tmp_path, monkeypatch, db):
    cfg = tmp_path / "config.toml"
    cfg.write_text(f'[paths]\ndatabase = "{db.as_posix()}"\n', encoding="utf-8")
    monkeypatch.setenv("GENBA_CONFIG", str(cfg))
    from app.core.config import get_config

    get_config.cache_clear()
    from app.main import app

    return TestClient(app), get_config


def check_screens(client, with_line: bool):
    """ライン画面と管理画面のAPIが開けること。"""
    assert client.get("/api/health").json()["version"] == __version__ == "0.4.0"
    board = client.get("/api/lines/S/board")
    assert board.status_code == (200 if with_line else 404), board.text  # 新しいDBには、計画の同期が作るラインがまだ無い
    assert client.get("/api/masters").status_code == 200
    slip = client.get("/api/id-slips/0722-1-S-251014-01")  # 識別票(管理表を含む)
    assert slip.status_code == (200 if with_line else 404)
    if with_line:
        assert slip.json()["control_sheet"]["registered"] is False and len(slip.json()["control_sheet"]["rows"]) == 8


def admin_checks(client, tmp_path):
    from sqlalchemy.orm import Session

    from app.services import admin_auth, masters

    engine = make_engine(tmp_path / "api.db")
    with Session(engine) as s:
        masters.add_operator(s, "管理 花子", worker_id="K0042", role="admin")
        admin_auth.set_password(s, "K0042", "right-pass-1")
    engine.dispose()
    r = client.post("/api/admin/login", json={"worker_id": "K0042", "password": "right-pass-1"}, headers=H)
    assert r.status_code == 200, r.text
    assert client.get("/api/admin/me").json()["control_sheet_import_enabled"] is False  # 既定では取り込みは隠れている
    for path in ("/api/admin/lines", "/api/admin/operators", "/api/admin/control-sheets", "/api/admin/open-runs"):
        assert client.get(path).status_code == 200, path
    parts = client.get("/api/admin/control-parts").json()
    assert {p["name"] for p in parts} == {"SMT-1(例)", "X線検査(例)"}  # 0023 が入れた部品の例
    assert client.put("/api/admin/control-sheets/0722", json={"manager_no": "MP-1", "rows": [parts[0]["row"]], "base_version": 0}, headers=H).status_code == 200


def test_0_3_0_db_upgrades_to_0_4_0_keeping_the_records(tmp_path, monkeypatch):
    db = tmp_path / "api.db"
    make_030_db(db)
    client, get_config = open_app(tmp_path, monkeypatch, db)
    with client:  # 起動(lifespan)で、マイグレーションが 0023 まで当たる
        engine = make_engine(db)
        with engine.connect() as c:
            assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0023"
            tables = {r[0] for r in c.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))}
            assert {"plan_closures", "lot_allocation_changes", "control_sheet_versions", "control_sheet_imports", "control_parts", "control_part_history", "exported_rows"} <= tables
            # 0.3.0 の記録はそのまま残る
            assert c.execute(text("SELECT count(*) FROM run_events")).scalar_one() == 1
            assert c.execute(text("SELECT count(*) FROM plans")).scalar_one() == 1
            link = c.execute(text("SELECT action, source, side2_kitting_no FROM side_links")).one()
            assert tuple(link) == ("link", "admin", "K2")  # 0018: 古い確定の行は「つなぐ(管理者)」に読み替わる
        engine.dispose()
        check_screens(client, True)
        board = client.get("/api/lines/S/board", params={"date": "2026-10-21"}).json()
        assert [p["plan"]["kitting_no"] for p in board["plans"]] == ["0722-1-S-251014-01"]  # 0.3.0 のときの計画と記録が画面に出る
        assert [e["step_type"] for e in board["plans"][0]["events"]] == ["setup"]
        admin_checks(client, tmp_path)
    get_config.cache_clear()


def test_new_db_has_everything_too(tmp_path, monkeypatch):
    db = tmp_path / "api.db"
    client, get_config = open_app(tmp_path, monkeypatch, db)
    with client:
        engine = make_engine(db)
        with engine.connect() as c:
            assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0023"
        engine.dispose()
        check_screens(client, False)
        admin_checks(client, tmp_path)
    get_config.cache_clear()


def test_upgrade_is_repeatable(tmp_path):
    db = tmp_path / "api.db"
    make_030_db(db)
    engine = make_engine(db)
    upgrade_to_head(engine)
    upgrade_to_head(engine)  # 何度呼んでもよい
    with engine.connect() as c:
        assert c.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == "0023"
    engine.dispose()
