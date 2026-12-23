"""管理表の「登録した部品」(control_parts)と履歴(control_part_history)。最初に、様式の例の2行を部品として入れる

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-13

工程の行の高さ(height_mm)は、版の rows_json に入るので、control_sheet_versions の列は変えない(高さの無い行は既定の高さ)。
詳細: docs/design/control-sheet.md
"""

from __future__ import annotations

import json
from collections.abc import Sequence
import sqlalchemy as sa
from alembic import op

from app.core import clock

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EXAMPLES = [  # 様式の例の2行
    ("SMT-1(例)", {"name": "SMT-1(リフロー)", "name_vi": None, "kind": "internal", "procedure": "Side B", "use_line": True, "link": "none", "height_mm": None}),
    ("X線検査(例)", {"name": "X線検査", "name_vi": None, "kind": "internal", "procedure": "ロケーション\n検査数 5 枚", "use_line": False, "link": "none", "height_mm": None}),
]


def upgrade() -> None:
    parts = op.create_table(
        "control_parts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("row_json", sa.Text(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(), nullable=True),
        sa.Column("updated_by", sa.Integer(), sa.ForeignKey("operators.id"), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_control_parts_name", "control_parts", ["name"])
    history = op.create_table(
        "control_part_history",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("part_id", sa.Integer(), sa.ForeignKey("control_parts.id"), nullable=False),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("row_json", sa.Text(), nullable=False),
        sa.Column("changed_by", sa.Integer(), sa.ForeignKey("operators.id"), nullable=True),
        sa.Column("changed_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_control_part_history_part", "control_part_history", ["part_id"])
    now = clock.now().astimezone(clock.JST).replace(tzinfo=None)  # TZDateTime は日本時間の時刻で保存する(app/db/types.py)
    for i, (name, row) in enumerate(EXAMPLES, start=1):
        text = json.dumps(row, ensure_ascii=False)
        op.bulk_insert(parts, [{"id": i, "name": name, "row_json": text, "deleted_at": None, "updated_by": None, "updated_at": now}])
        op.bulk_insert(history, [{"part_id": i, "action": "create", "name": name, "row_json": text, "changed_by": None, "changed_at": now}])


def downgrade() -> None:
    op.drop_index("ix_control_part_history_part", table_name="control_part_history")
    op.drop_table("control_part_history")
    op.drop_index("ix_control_parts_name", table_name="control_parts")
    op.drop_table("control_parts")
