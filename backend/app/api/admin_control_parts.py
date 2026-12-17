"""管理画面の編集の画面の、左の部品の一覧のAPI(登録した部品と、使われている行)。管理者のログインが要る。ルールは services/control_parts.py。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.admin import current_admin, require_header_for_writes
from app.db.models import Operator
from app.db.session import get_session
from app.services import control_parts
from app.services.control_parts import PartHistoryOut, PartIn, PartOut, UsedRowOut

router = APIRouter(prefix="/api/admin/control-parts", tags=["admin"], dependencies=[Depends(require_header_for_writes)])

Admin = Annotated[Operator, Depends(current_admin)]
Db = Annotated[Session, Depends(get_session)]


@router.get("", response_model=list[PartOut])
def list_parts(_: Admin, session: Db) -> list[PartOut]:
    """登録した部品(消していないもの。名前順)。"""
    return control_parts.list_parts(session)


@router.get("/used", response_model=list[UsedRowOut])
def used_rows(_: Admin, session: Db, q: str = Query(default="", max_length=100, description="工程名の一部")) -> list[UsedRowOut]:
    """使われている行(登録済みの全ファイルNo.の行を、内容が同じものにまとめたもの。ファイルNo.の数の多い順)。"""
    return control_parts.used_rows(session, q)


@router.post("", response_model=PartOut)
def create_part(body: PartIn, admin: Admin, session: Db) -> PartOut:
    """部品を登録する(名前は重複しない)。"""
    return control_parts.create_part(session, admin, body)


@router.put("/{part_id}", response_model=PartOut)
def update_part(part_id: int, body: PartIn, admin: Admin, session: Db) -> PartOut:
    """部品を直す(名前の変更を含む)。表に入れた行は変わらない。"""
    return control_parts.update_part(session, admin, part_id, body)


@router.delete("/{part_id}", status_code=204)
def delete_part(part_id: int, admin: Admin, session: Db) -> Response:
    """部品を消す(履歴は残る。表に入れた行は変わらない)。"""
    control_parts.delete_part(session, admin, part_id)
    return Response(status_code=204)


@router.get("/{part_id}/history", response_model=list[PartHistoryOut])
def part_history(part_id: int, _: Admin, session: Db) -> list[PartHistoryOut]:
    """部品の変更の履歴(新しい順)。"""
    return control_parts.part_history(session, part_id)
