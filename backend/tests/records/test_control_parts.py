"""管理表の編集の画面(AD-29)のAPI: 行の高さ、登録した部品、使われている行、版の食い違い(409)。"""

import time

from sqlalchemy import select

from actuals_helpers import H, admin, login  # noqa: F401
from app.db.models import AuditLog, ControlPart, ControlPartHistory
from app.services.control_sheets import DEFAULT_ROW_MM
from records_helpers import K1, new_session, ok

SHEETS = "/api/admin/control-sheets"
PARTS = "/api/admin/control-parts"
ROW = {"name": "検査", "name_vi": "Kiem tra", "kind": "internal", "procedure": "全数", "use_line": False, "link": "xray", "height_mm": 20}


def put(client, file_no="0722", rows=None, **extra):
    return client.put(f"{SHEETS}/{file_no}", json={"manager_no": "M", "rows": rows if rows is not None else [ROW], **extra}, headers=H)


def part(client, name="部品A", row=None):
    return client.post(PARTS, json={"name": name, "row": row or ROW}, headers=H)


def test_row_height_is_saved_validated_and_defaults(client, admin):
    login(client)
    saved = ok(put(client, rows=[ROW, {"name": "高さなし"}]))
    assert [r["height_mm"] for r in saved["rows"]] == [20, None]  # 高さの無い行は None = 様式の既定の高さ
    assert put(client, rows=[{**ROW, "height_mm": 5}]).status_code == 422  # 最小 6mm
    assert put(client, rows=[{**ROW, "height_mm": 61}]).status_code == 422  # 最大 60mm
    assert ok(put(client, rows=[{**ROW, "height_mm": 6}, {**ROW, "height_mm": 60}]))["rows"][1]["height_mm"] == 60
    slip = ok(client.get(f"/api/id-slips/{K1}"))["control_sheet"]  # 印刷のデータ: 保存した高さはそのまま。足す空の行は高さなし(既定)
    assert [r["height_mm"] for r in slip["rows"]] == [6, 60] + [None] * 6
    assert DEFAULT_ROW_MM == 12.7


def test_old_rows_without_height_are_still_readable(client, admin):
    login(client)
    ok(client.put(f"{SHEETS}/0800", json={"manager_no": "", "rows": [{"name": "旧"}]}, headers=H))
    assert ok(client.get(f"{SHEETS}/0800", headers=H))["rows"][0]["height_mm"] is None


def test_example_parts_are_seeded(client, admin):
    login(client)
    parts = {p["name"]: p for p in ok(client.get(PARTS, headers=H))}
    assert set(parts) == {"SMT-1(例)", "X線検査(例)"}
    smt, xray = parts["SMT-1(例)"]["row"], parts["X線検査(例)"]["row"]
    assert (smt["name"], smt["kind"], smt["procedure"], smt["use_line"]) == ("SMT-1(リフロー)", "internal", "Side B", True)
    assert (xray["name"], xray["kind"], xray["procedure"], xray["use_line"]) == ("X線検査", "internal", "ロケーション\n検査数 5 枚", False)
    with new_session() as s:
        assert len(s.scalars(select(ControlPartHistory)).all()) == 2


def test_part_create_update_delete_with_history_and_audit(client, admin):
    login(client)
    made = ok(part(client))
    assert (made["name"], made["row"]["height_mm"], made["updated_by_name"]) == ("部品A", 20, "管理 花子")
    assert part(client).status_code == 409  # 名前は重複しない
    assert client.post(PARTS, json={"name": " ", "row": ROW}, headers=H).status_code == 409
    upd = ok(client.put(f"{PARTS}/{made['id']}", json={"name": "部品A2", "row": {**ROW, "procedure": "直した"}}, headers=H))
    assert (upd["name"], upd["row"]["procedure"]) == ("部品A2", "直した")
    other = ok(part(client, "部品B"))
    assert client.put(f"{PARTS}/{other['id']}", json={"name": "部品A2", "row": ROW}, headers=H).status_code == 409  # 直して重複させない
    assert ok(client.put(f"{PARTS}/{other['id']}", json={"name": "部品B", "row": ROW}, headers=H))["name"] == "部品B"  # 自分の名前のままは通る
    assert client.delete(f"{PARTS}/{made['id']}", headers=H).status_code == 204
    assert "部品A2" not in [p["name"] for p in ok(client.get(PARTS, headers=H))]
    assert client.delete(f"{PARTS}/{made['id']}", headers=H).status_code == 404
    assert ok(part(client, "部品A2"))["id"] != made["id"]  # 消した名前は、また使える
    hist = ok(client.get(f"{PARTS}/{made['id']}/history", headers=H))
    assert [(h["action"], h["name"]) for h in hist] == [("delete", "部品A2"), ("update", "部品A2"), ("create", "部品A")]
    with new_session() as s:
        assert s.get(ControlPart, made["id"]).deleted_at is not None  # 行は消さない
        acts = [a.action for a in s.scalars(select(AuditLog).where(AuditLog.target_table == "control_parts", AuditLog.target_key == str(made["id"])).order_by(AuditLog.id))]
        assert acts == ["control_part_create", "control_part_update", "control_part_delete"]


def test_rows_put_into_a_sheet_are_copies_of_the_part(client, admin):
    login(client)
    made = ok(part(client))
    ok(put(client, rows=[made["row"]]))  # 部品の内容を行として保存(画面でドラッグして入れたのと同じ)
    ok(client.put(f"{PARTS}/{made['id']}", json={"name": "部品A", "row": {**ROW, "name": "部品のほうを直した", "height_mm": 40}}, headers=H))
    assert client.delete(f"{PARTS}/{made['id']}", headers=H).status_code == 204
    row = ok(client.get(f"{SHEETS}/0722", headers=H))["rows"][0]
    assert (row["name"], row["height_mm"]) == ("検査", 20)  # 部品を直しても消しても、入れた行は変わらない


def test_only_admins_use_parts(client, admin):
    assert client.get(PARTS).status_code == 401
    assert client.get(f"{PARTS}/used").status_code == 401
    assert client.post(PARTS, json={"name": "x", "row": ROW}, headers=H).status_code == 401
    login(client)
    assert client.post(PARTS, json={"name": "x", "row": ROW}).status_code == 403  # X-Genba-Admin が無い


def test_used_rows_are_grouped_and_ordered_by_file_count(client, admin):
    login(client)
    common = {"name": "共通", "kind": "internal", "procedure": "同じ"}
    ok(put(client, "0001", rows=[common, {"name": "少数", "procedure": "1つだけ"}]))
    ok(put(client, "0002", rows=[{**common, "height_mm": 30}, {"name": "二つ", "procedure": "x"}]))  # 高さが違っても、同じ内容
    ok(put(client, "0003", rows=[common, {"name": "二つ", "procedure": "x"}]))
    ok(put(client, "0003", rows=[common, {"name": "二つ", "procedure": "x"}, {"name": "3版で足した"}]))  # 最後の版だけを数える
    ok(put(client, "0004", rows=[{**common, "procedure": "違う"}]))  # 作業要領が違えば別
    used = ok(client.get(f"{PARTS}/used", headers=H))
    assert [(u["row"]["name"], u["row"]["procedure"], u["file_count"]) for u in used] == [
        ("共通", "同じ", 3), ("二つ", "x", 2), ("3版で足した", "", 1), ("共通", "違う", 1), ("少数", "1つだけ", 1)]
    assert used[0]["example_file_no"] == "0001" and used[0]["row"]["height_mm"] is None
    assert [u["row"]["name"] for u in ok(client.get(f"{PARTS}/used", params={"q": "二"}, headers=H))] == ["二つ"]  # 工程名で検索


def test_used_rows_for_1000_files_is_fast(client, admin):
    login(client)
    from app.services import control_sheets
    from app.db.models import Operator

    rows = [control_sheets.ControlRow(name=f"工程{i % 30}", kind="internal", procedure=f"作業 {i % 7}", use_line=i % 2 == 0) for i in range(20)]
    with new_session() as s:
        who = s.scalars(select(Operator).where(Operator.worker_key.is_not(None))).first()
        for n in range(1000):
            control_sheets.save(s, who, f"{n:04d}", "M", rows)
    t = time.perf_counter()
    used = ok(client.get(f"{PARTS}/used", headers=H))
    took = time.perf_counter() - t
    print(f"USED1000 {took:.2f}s groups={len(used)}")
    assert took < 1.0
    assert used[0]["file_count"] == 1000


def test_save_with_a_stale_base_version_is_refused(client, admin):
    login(client)
    assert ok(put(client, rows=[ROW], base_version=0))["version"] == 1  # 未登録は 0
    assert put(client, rows=[{**ROW, "name": "別の人が先に"}], base_version=0).status_code == 409  # 開いたとき未登録 → 今は版 1
    r = put(client, rows=[{**ROW, "name": "別の人が先に"}], base_version=0)
    assert "別の人が保存しました" in r.json()["detail"] and "版 1" in r.json()["detail"]
    assert ok(client.get(f"{SHEETS}/0722", headers=H))["rows"][0]["name"] == "検査"  # 保存されていない
    assert ok(put(client, rows=[{**ROW, "name": "続けて直した"}], base_version=1))["version"] == 2
    assert put(client, rows=[{**ROW, "name": "古い画面から"}], base_version=1).status_code == 409
    assert ok(put(client, rows=[{**ROW, "name": "確かめない"}]))["version"] == 3  # base_version を省くと確かめない(今までのAPI)
