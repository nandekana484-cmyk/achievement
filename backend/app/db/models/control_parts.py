"""管理表の「登録した部品」(名前を付けて登録した工程の行のひな形)と、その変更の履歴。詳細: docs/design/control-sheet.md"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.db.types import TZDateTime


class ControlPart(Base):
    """登録した部品の今の状態。名前は消していない部品の中で重複しない(サービスで確かめる)。消すときは deleted_at を入れる(行は消さない)。

    row_json は工程の行の項目(工程名、ベトナム語、区分、作業要領、ライン名の欄、対応、高さ)。表に入れた行は写しなので、部品を直しても変わらない。
    """

    __tablename__ = "control_parts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String)
    row_json: Mapped[str] = mapped_column(Text)
    deleted_at: Mapped[datetime | None] = mapped_column(TZDateTime)
    updated_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("operators.id"))
    updated_at: Mapped[datetime] = mapped_column(TZDateTime)

    __table_args__ = (Index("ix_control_parts_name", "name"),)


class ControlPartHistory(Base):
    """部品の登録・直し・削除の履歴(追加するだけ。物理削除も更新もしない)。action: create / update / delete。"""

    __tablename__ = "control_part_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    part_id: Mapped[int] = mapped_column(Integer, ForeignKey("control_parts.id"))
    action: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String)
    row_json: Mapped[str] = mapped_column(Text)
    changed_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("operators.id"))
    changed_at: Mapped[datetime] = mapped_column(TZDateTime)

    __table_args__ = (Index("ix_control_part_history_part", "part_id"),)
