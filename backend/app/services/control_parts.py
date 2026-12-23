"""管理表の「登録した部品」と「使われている行」(AD-29)。管理画面の編集の画面の、左の部品の一覧に出す。

- 登録した部品: 管理者が名前を付けて登録した工程の行のひな形。名前は、消していない部品の中で重複しない。直す・消すは履歴(control_part_history)と audit_log に残す
  (行は消さず、deleted_at を入れる)。表に入れた行は写しなので、部品を直したり消したりしても、入れた行は変わらない(ここは部品の表だけを変える)
- 使われている行: 登録済みの全ファイルNo.(最後の版)の行から、内容(工程名、ベトナム語、区分、作業要領、ライン名の欄、対応。高さは含めない)が同じものをまとめる。
  使われているファイルNo.の数の多い順。保存せず、その都度計算する

詳細: docs/design/control-sheet.md
"""

from __future__ import annotations

import json
from datetime import datetime

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import clock
from app.db.models import ControlPart, ControlPartHistory, ControlSheetVersion, Operator
from app.db.session import write_transaction
from app.services import audit
from app.services.control_sheets import ControlRow
from app.services.errors import NotFound, RuleViolation


class PartIn(BaseModel):
    name: str = Field(max_length=100, description="部品の名前(必須。消していない部品の中で重複しない)")
    row: ControlRow


class PartOut(BaseModel):
    id: int
    name: str
    row: ControlRow
    updated_by_name: str | None
    updated_at: datetime


class PartHistoryOut(BaseModel):
    action: str
    name: str
    row: ControlRow
    changed_by_name: str | None
    changed_at: datetime


class UsedRowOut(BaseModel):
    row: ControlRow  # 高さは含まない(None)
    file_count: int  # この内容の行がある、登録済みのファイルNo.の数
    example_file_no: str  # その1つ(最小のファイルNo.)


def _name(session: Session, operator_id: int | None) -> str | None:
    op = session.get(Operator, operator_id) if operator_id else None
    return op.name if op else None


def _out(session: Session, p: ControlPart) -> PartOut:
    return PartOut(id=p.id, name=p.name, row=ControlRow(**json.loads(p.row_json)), updated_by_name=_name(session, p.updated_by), updated_at=p.updated_at)


def list_parts(session: Session) -> list[PartOut]:
    """消していない部品(名前順)。"""
    rows = session.scalars(select(ControlPart).where(ControlPart.deleted_at.is_(None)).order_by(ControlPart.name, ControlPart.id))
    return [_out(session, p) for p in rows]


def part_history(session: Session, part_id: int) -> list[PartHistoryOut]:
    """部品の変更の履歴(新しい順)。"""
    if session.get(ControlPart, part_id) is None:
        raise NotFound("部品が見つかりません")
    rows = session.scalars(select(ControlPartHistory).where(ControlPartHistory.part_id == part_id).order_by(ControlPartHistory.id.desc()))
    return [PartHistoryOut(action=h.action, name=h.name, row=ControlRow(**json.loads(h.row_json)), changed_by_name=_name(session, h.changed_by), changed_at=h.changed_at) for h in rows]


def _clean(body: PartIn) -> tuple[str, ControlRow]:
    name = body.name.strip()
    if not name:
        raise RuleViolation("部品の名前を入れてください")
    row = body.row.model_copy(update={"name": body.row.name.strip(), "name_vi": (body.row.name_vi or "").strip() or None, "procedure": body.row.procedure.rstrip()})
    return name, row


def _check_unique(session: Session, name: str, except_id: int | None = None) -> None:
    found = session.scalars(select(ControlPart).where(ControlPart.name == name, ControlPart.deleted_at.is_(None))).first()
    if found is not None and found.id != except_id:
        raise RuleViolation(f"部品の名前「{name}」はすでにあります。別の名前にしてください")


def _record(session: Session, admin: Operator, part: ControlPart, action: str, before: dict | None) -> None:
    session.add(ControlPartHistory(part_id=part.id, action=action, name=part.name, row_json=part.row_json, changed_by=admin.id, changed_at=part.updated_at))
    audit.record_change(session, admin.id, ControlPart.__tablename__, str(part.id), f"control_part_{action}", before,
                        {"name": part.name, "row": json.loads(part.row_json), **({"deleted": True} if action == "delete" else {})})


def _snapshot(part: ControlPart) -> dict:
    return {"name": part.name, "row": json.loads(part.row_json)}


def create_part(session: Session, admin: Operator, body: PartIn) -> PartOut:
    name, row = _clean(body)
    with write_transaction(session):
        _check_unique(session, name)
        part = ControlPart(name=name, row_json=json.dumps(row.model_dump(), ensure_ascii=False), updated_by=admin.id, updated_at=clock.now())
        session.add(part)
        session.flush()
        _record(session, admin, part, "create", None)
        session.commit()
    return _out(session, part)


def _live(session: Session, part_id: int) -> ControlPart:
    part = session.get(ControlPart, part_id)
    if part is None or part.deleted_at is not None:
        raise NotFound("部品が見つかりません")
    return part


def update_part(session: Session, admin: Operator, part_id: int, body: PartIn) -> PartOut:
    name, row = _clean(body)
    with write_transaction(session):
        part = _live(session, part_id)
        _check_unique(session, name, part_id)
        before = _snapshot(part)
        part.name, part.row_json, part.updated_by, part.updated_at = name, json.dumps(row.model_dump(), ensure_ascii=False), admin.id, clock.now()
        session.flush()
        _record(session, admin, part, "update", before)
        session.commit()
    return _out(session, part)


def delete_part(session: Session, admin: Operator, part_id: int) -> None:
    """部品を消す(deleted_at を入れる。履歴は残る。表に入れた行は変わらない)。"""
    with write_transaction(session):
        part = _live(session, part_id)
        before = _snapshot(part)
        part.deleted_at = part.updated_at = clock.now()
        part.updated_by = admin.id
        session.flush()
        _record(session, admin, part, "delete", before)
        session.commit()


def _key(row: dict) -> tuple:
    return (row.get("name", ""), row.get("name_vi") or "", row.get("kind", "none"), row.get("procedure", ""), bool(row.get("use_line", True)), row.get("link", "none"))


def used_rows(session: Session, q: str = "", limit: int | None = None) -> list[UsedRowOut]:
    """使われている行(登録済みの全ファイルNo.の最後の版の行)を、内容が同じものにまとめる。ファイルNo.の数の多い順(同数なら工程名順)。q は工程名の一部。"""
    seen: set[str] = set()
    groups: dict[tuple, list] = {}  # key → [行, ファイルNo.の集合]
    stmt = select(ControlSheetVersion.file_no, ControlSheetVersion.rows_json).order_by(ControlSheetVersion.file_no, ControlSheetVersion.version.desc())
    for file_no, rows_json in session.execute(stmt):
        if file_no in seen:
            continue
        seen.add(file_no)
        for row in json.loads(rows_json):
            g = groups.setdefault(_key(row), [row, set()])
            g[1].add(file_no)
    needle = q.strip().lower()
    items = []
    for row, files in groups.values():
        if needle and needle not in row.get("name", "").lower():
            continue
        items.append(UsedRowOut(row=ControlRow(**{**row, "height_mm": None}), file_count=len(files), example_file_no=min(files)))
    items.sort(key=lambda x: (-x.file_count, x.row.name, x.example_file_no))
    return items[:limit] if limit else items
