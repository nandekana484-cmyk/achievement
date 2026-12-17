// 画面の確認用のバックエンドを起動する(playwright.config.ts の webServer から呼ぶ)。
// test-results/e2e-data/ に確認用のDBを作り直し、決まった稼働日の確認用のデータを入れてから、ビルドした画面ごと配信する。
// 撮る時刻によって画面が変わらないよう、サーバーの時計は GENBA_CLOCK_START(確認用の稼働日の 10:00)から進める。
// 既存アプリのDBは設定しない(legacy_app_dir なし)。
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const E2E_DATE = "2026-10-21"; // e2e/screens.spec.ts の日付と合わせる
const CLOCK_START = `${E2E_DATE}T10:00:00+09:00`;
const E2E_ADMIN_PASSWORD = "e2e-admin-pass"; // 確認用のDBだけで使う(毎回作り直す)

const port = process.argv[2] ?? "8765";
const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backend = resolve(frontend, "../backend");
const python =
  process.env.GENBA_PYTHON ??
  (process.platform === "win32" ? join(backend, ".venv", "Scripts", "python.exe") : join(backend, ".venv", "bin", "python"));

const dataDir = join(frontend, "test-results", "e2e-data");
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });
const config = join(dataDir, "config.toml");
const posix = (path) => path.replaceAll("\\", "/");
// 実績の書き出し(e2e/actuals.spec.ts)の保存先も、確認用のフォルダの中にする
writeFileSync(config, `[paths]\ndatabase = "${posix(join(dataDir, "genba.db"))}"\nexchange_dir = "${posix(join(dataDir, "exchange"))}"\n\n[admin]\ncontrol_sheet_import_enabled = true\n`, "utf-8");

// テスト用の時計は GENBA_TEST_MODE=1 と組でだけ有効になる(app/core/clock.py)
const env = {
  ...process.env, GENBA_CONFIG: config, GENBA_STATIC_DIR: join(frontend, "dist"),
  GENBA_CLOCK_START: CLOCK_START, GENBA_TEST_MODE: "1",
};
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "S", "--date", E2E_DATE], { cwd: backend, env, stdio: "inherit" });
// 日報が2ページ以上になる確認用(e2e/reports.spec.ts)。ラインSのテストに影響しないよう、別のラインTに同じ計画を入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "T", "--date", E2E_DATE], { cwd: backend, env, stdio: "inherit" });
// 実績の書き出しの確認用(e2e/actuals.spec.ts)。ロットNo.を分け(DEMO-101U など)、面1と面2のひも付けが1つに決まるようにする
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "U", "--date", E2E_DATE, "--lot-suffix", "U"], { cwd: backend, env, stdio: "inherit" });
// 引き継ぎの確認の確認用(e2e/z-handover.spec.ts)。ほかの確認に影響しないよう、別のラインVに入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "V", "--date", E2E_DATE, "--handover"], { cwd: backend, env, stdio: "inherit" });
// 面1と面2の紐づけ(e2e/z-side-link.spec.ts)。1回目 Sライン、2回目 Uライン、同じロットNo.・ファイルNo.(--lot-suffix は使わない)
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "S", "--date", E2E_DATE, "--side-pair"], { cwd: backend, env, stdio: "inherit" });
// 生産記録票の印刷(e2e/zz-production-record.spec.ts)。別のラインRに、10ロットの両面の組・片面だけ・面1とつながらない面2を入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "R", "--date", E2E_DATE, "--record-samples"], { cwd: backend, env, stdio: "inherit" });
// 表示範囲の確認(e2e/zz-timetable-range.spec.ts)。記録を入れても、ほかの確認に影響しないよう、別のラインXに入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "X", "--date", E2E_DATE], { cwd: backend, env, stdio: "inherit" });
// 終了していない古い記録(e2e/zz-open-runs.spec.ts)。別のラインWに、10日前に始めて終了していない段取りと生産を入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "W", "--date", E2E_DATE, "--stale-open"], { cwd: backend, env, stdio: "inherit" });
// 計画終了(e2e/zz-plan-close.spec.ts)。遅れた未着手の計画は、そのラインの一番古い記録より後に始まる計画だけ数えるので、どちらも11日前の記録を入れる。別のラインYに確認用の計画を、ラインZに加えて10日前に終わった未着手の計画を入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "Y", "--date", E2E_DATE, "--old-record"], { cwd: backend, env, stdio: "inherit" });
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "Z", "--date", E2E_DATE, "--old-unstarted"], { cwd: backend, env, stdio: "inherit" });
// K社製品ロット管理票(e2e/zz-control-sheet.spec.ts)。管理表の内容を登録・印刷しても、ほかの確認に影響しないよう、別のラインKに入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "K", "--date", E2E_DATE], { cwd: backend, env, stdio: "inherit" });
// 表示する日の選択(e2e/zz-day-select.spec.ts)。今日(10/21)ではない稼働日 10/24 の計画を、別のラインDに入れる
execFileSync(python, ["-m", "app.cli", "demo-seed", "--line", "D", "--date", "2026-10-24"], { cwd: backend, env, stdio: "inherit" });
// 管理表の内容の Excel 取り込み(e2e/zz-control-sheet-import.spec.ts)。取り込むブックは、テストのコードで作る(ユーザーの Excel ではない)
execFileSync(python, ["tests/make_e2e_book.py", join(dataDir, "import-test.xlsx")], { cwd: backend, env, stdio: "inherit" });
// 管理画面の確認用: demo-seed が入れた管理者 A001 のパスワード(e2e/admin.spec.ts と合わせる)
execFileSync(python, ["-m", "app.cli", "admin", "set-password", "--worker-id", "A001", "--stdin"], {
  cwd: backend, env, input: `${E2E_ADMIN_PASSWORD}
`, stdio: ["pipe", "inherit", "inherit"],
});

const server = spawn(python, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", port], {
  cwd: backend, env, stdio: "inherit",
});
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
server.on("exit", (code) => process.exit(code ?? 0));
