"""設定の読み込み。

PCに依存する値(ポート、パス、同期間隔)はすべて config.toml に出す。
基準のフォルダ(GENBA_HOME): exe では環境変数 GENBA_HOME、無ければ exe の2つ上(C:\\GenbaApp\\app\\v1.0.0\\ → C:\\GenbaApp)。
開発では GENBA_HOME があればそれ、無ければ起動したフォルダ。config.toml は <基準>\\data\\config.toml(GENBA_CONFIG で変えられる)。
config.toml の相対パスは基準のフォルダから見た位置。詳細: docs/design/packaging.md
"""

from __future__ import annotations

import logging
import os
import sys
import tomllib
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, time
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

# 以前の設定項目(既存アプリのDBを1つずつ指定していた)。書かれていたら知らせる
_REMOVED_PATH_KEYS = {"legacy_database", "legacy_master_database"}


class ConfigError(Exception):
    """config.toml を読めない(書き方の誤り)。アプリは起動しない。"""


@dataclass(frozen=True)
class ServerConfig:
    host: str = "0.0.0.0"
    port: int = 8000
    # /docs・/redoc・/openapi.json を出すか。本番は出さない(開発で確かめたいときだけ true)。詳細: docs/design/security.md(S-02)
    expose_docs: bool = False
    max_body_mb: int = 5  # リクエスト本文の上限(MB)。超えたら 413(S-11)
    control_sheet_import_max_mb: int = 50  # 管理表の内容のExcel取り込みだけ、本文の上限を広げる(MB。AD-28)


@dataclass(frozen=True)
class PathsConfig:
    database: Path = Path("data/genba.db")
    # 既存アプリのフォルダ。<ここ>\db\<フォルダ名>\inventory.db(月次DB)と <ここ>\db\master.db を読み取り専用で開く
    legacy_app_dir: Path | None = None
    exchange_dir: Path = Path("exchange")
    backup_dir: Path | None = None  # 共有フォルダ
    log_dir: Path = Path("logs")


@dataclass(frozen=True)
class SyncConfig:
    plan_interval_sec: int = 60
    # 一括取消の安全装置: 取消が cancel_guard_min 件以上 かつ
    # 有効な計画(計画終了が今日の 0:00 以降、または空)の cancel_guard_ratio 以上なら反映しない
    cancel_guard_min: int = 10
    cancel_guard_ratio: float = 0.3
    # ファイルの更新日時がこの日数より古い月次DBは読まない
    # TODO(要確認): 読む月次DBの古さの上限
    legacy_db_max_age_days: int = 120


@dataclass(frozen=True)
class ScheduleConfig:
    # 稼働日の始まり。稼働日 = この時刻から翌日のこの時刻まで(これより前は前日の稼働日)
    day_start: time = time(8, 15)
    # 片付けが終わっていない計画があるとき、ライン画面の表示範囲の始まりを広げる限度(稼働日の始まりの何時間前まで)
    display_extend_max_hours: int = 72
    # 現場アプリを使い始めた日。遅れた未着手の計画は、この日の稼働日の始まりより後に始まる計画だけ数える(空なら、ラインごとの一番古い記録から)
    lagging_since: date | None = None


@dataclass(frozen=True)
class BackupConfig:
    daily_at: time = time(12, 30)  # 毎日のバックアップの時刻
    keep: int = 30  # 残す数。超えたら古い順に消す


@dataclass(frozen=True)
class AdminConfig:
    idle_minutes: int = 30  # 操作が無い時間がこれを超えたら、管理画面のログインを切る
    max_hours: int = 12  # ログインからこの時間で切る
    lockout_failures: int = 5  # 続けてこの回数間違えたら
    lockout_minutes: int = 5  # この時間ログインできない
    ip_lockout_failures: int = 20  # 同じ接続元から(作業者IDを問わず)続けてこの回数間違えたら(S-07)
    ip_lockout_minutes: int = 5  # その接続元は、この時間ログインできない
    control_sheet_import_enabled: bool = False  # 管理表の内容の Excel 取り込み(AD-28)を使うか。false のときは、画面に出さず、APIは 404(今後検討する。作ったものは残してある)


@dataclass(frozen=True)
class ReportsConfig:
    max_days: int = 93  # 管理画面から出す CSV の期間の上限(日数)


@dataclass(frozen=True)
class ProductionRecordConfig:
    """生産記録票の上の欄(承認・確認・作成、改正日、Ver.)。既定は様式(Ver.02)のとおり。空にすれば空欄で印刷する。詳細: docs/design/production-record.md"""

    approver: str = "木下"
    checker: str = "北村"
    author: str = "シマダ"
    revision_date: str = "2025/02/25"
    version: str = "02"


@dataclass(frozen=True)
class AppConfig:
    server: ServerConfig = field(default_factory=ServerConfig)
    paths: PathsConfig = field(default_factory=PathsConfig)
    sync: SyncConfig = field(default_factory=SyncConfig)
    schedule: ScheduleConfig = field(default_factory=ScheduleConfig)
    backup: BackupConfig = field(default_factory=BackupConfig)
    admin: AdminConfig = field(default_factory=AdminConfig)
    reports: ReportsConfig = field(default_factory=ReportsConfig)
    production_record: ProductionRecordConfig = field(default_factory=ProductionRecordConfig)
    timezone: str = "Asia/Tokyo"
    home: Path | None = None  # 基準のフォルダ(開発で GENBA_HOME が無ければ None = 起動したフォルダ)
    unused_settings: tuple[str, ...] = ()  # config.toml に残っている、もう使わない設定(起動のログに出す)


def is_frozen() -> bool:
    """exe(PyInstaller)として動いているか。"""
    return bool(getattr(sys, "frozen", False))


def app_home(env: Mapping[str, str] = os.environ, frozen: bool | None = None, executable: str = sys.executable) -> Path | None:
    """基準のフォルダ。exe では GENBA_HOME か exe の2つ上。開発では GENBA_HOME か None(起動したフォルダ)。"""
    if env.get("GENBA_HOME"):
        return Path(env["GENBA_HOME"])
    if is_frozen() if frozen is None else frozen:
        return Path(executable).resolve().parents[2]
    return None


def config_path(env: Mapping[str, str] = os.environ, home: Path | None = None) -> Path:
    if env.get("GENBA_CONFIG"):
        return Path(env["GENBA_CONFIG"])
    return (home or Path()) / "data" / "config.toml"


def _at(home: Path | None, path: Path) -> Path:
    """config.toml の相対パスを、基準のフォルダから見た位置にする(基準が無ければそのまま = 起動したフォルダ)。"""
    return home / path if home is not None and not path.is_absolute() else path


def _opt_path(v: str | None) -> Path | None:
    return Path(v) if v else None


def _read_toml(path: Path) -> dict:
    try:
        # メモ帳や PowerShell が付ける BOM があっても読めるように utf-8-sig で読む
        return tomllib.loads(path.read_bytes().decode("utf-8-sig"))
    except (tomllib.TOMLDecodeError, UnicodeDecodeError) as e:
        raise ConfigError(f"config.toml の書き方に誤りがあります({path}): {e}") from e


def _paths_from(p: dict) -> PathsConfig:
    for old in _REMOVED_PATH_KEYS & p.keys():
        logger.warning("config.toml の paths.%s は使われなくなりました。paths.legacy_app_dir を設定してください", old)
    defaults = PathsConfig()
    return PathsConfig(
        database=Path(p.get("database", defaults.database)),
        legacy_app_dir=_opt_path(p.get("legacy_app_dir")),
        exchange_dir=Path(p.get("exchange_dir", defaults.exchange_dir)),
        backup_dir=_opt_path(p.get("backup_dir")),
        log_dir=Path(p.get("log_dir", defaults.log_dir)),
    )


def _sync_from(y: dict) -> SyncConfig:
    return SyncConfig(
        plan_interval_sec=int(y.get("plan_interval_sec", 60)),
        cancel_guard_min=int(y.get("cancel_guard_min", SyncConfig.cancel_guard_min)),
        cancel_guard_ratio=float(y.get("cancel_guard_ratio", SyncConfig.cancel_guard_ratio)),
        legacy_db_max_age_days=int(y.get("legacy_db_max_age_days", SyncConfig.legacy_db_max_age_days)),
    )


# 廃止した設定(config.toml に残っていても無視する。起動のログに「使われていない設定」と出す)
REMOVED_SETTINGS = {
    "[corrections] field_margin_hours": lambda raw: "field_margin_hours" in raw.get("corrections", {}),  # AD-23 で表示範囲と同じ計算にした
}


def load_config(path: Path | None = None, home: Path | None = None) -> AppConfig:
    path = path or config_path(home=home)
    if not path.exists():
        return _resolve(AppConfig(), home)

    raw = _read_toml(path)
    s, b, a = raw.get("server", {}), raw.get("backup", {}), raw.get("admin", {})
    r, pr = raw.get("reports", {}), raw.get("production_record", {})
    return _resolve(AppConfig(
        server=ServerConfig(host=s.get("host", "0.0.0.0"), port=int(s.get("port", 8000)),
                            expose_docs=bool(s.get("expose_docs", False)), max_body_mb=int(s.get("max_body_mb", 5)),
                            control_sheet_import_max_mb=int(s.get("control_sheet_import_max_mb", ServerConfig.control_sheet_import_max_mb))),
        paths=_paths_from(raw.get("paths", {})),
        sync=_sync_from(raw.get("sync", {})),
        schedule=ScheduleConfig(
            day_start=time.fromisoformat(raw.get("schedule", {}).get("day_start", ScheduleConfig.day_start.isoformat("minutes"))),
            display_extend_max_hours=int(raw.get("schedule", {}).get("display_extend_max_hours", ScheduleConfig.display_extend_max_hours)),
            lagging_since=date.fromisoformat(str(raw["schedule"]["lagging_since"])) if raw.get("schedule", {}).get("lagging_since") else None,
        ),
        backup=BackupConfig(
            daily_at=time.fromisoformat(b.get("daily_at", BackupConfig.daily_at.isoformat("minutes"))),
            keep=int(b.get("keep", BackupConfig.keep)),
        ),
        admin=AdminConfig(**{k: (bool(a.get(k, getattr(AdminConfig, k))) if k == "control_sheet_import_enabled" else int(a.get(k, getattr(AdminConfig, k)))) for k in AdminConfig.__dataclass_fields__}),
        reports=ReportsConfig(max_days=int(r.get("max_days", ReportsConfig.max_days))),
        production_record=ProductionRecordConfig(**{k: str(pr.get(k, getattr(ProductionRecordConfig, k))) for k in ProductionRecordConfig.__dataclass_fields__}),
        timezone=raw.get("timezone", "Asia/Tokyo"),
        unused_settings=tuple(name for name, still in REMOVED_SETTINGS.items() if still(raw)),
    ), home)


def _resolve(cfg: AppConfig, home: Path | None) -> AppConfig:
    p = cfg.paths
    opt = lambda v: _at(home, v) if v is not None else None  # noqa: E731
    paths = PathsConfig(
        database=_at(home, p.database), legacy_app_dir=opt(p.legacy_app_dir), exchange_dir=_at(home, p.exchange_dir),
        backup_dir=opt(p.backup_dir), log_dir=_at(home, p.log_dir),
    )
    return AppConfig(server=cfg.server, paths=paths, sync=cfg.sync, schedule=cfg.schedule, backup=cfg.backup, admin=cfg.admin,
                     reports=cfg.reports, production_record=cfg.production_record, timezone=cfg.timezone, home=home,
                     unused_settings=cfg.unused_settings)


@lru_cache
def get_config() -> AppConfig:
    home = app_home()
    return load_config(config_path(home=home), home)
