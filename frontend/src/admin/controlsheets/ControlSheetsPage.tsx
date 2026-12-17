// 管理表の内容(K社製品ロット管理票のファイルNo.ごとの内容): 一覧(登録済みと、今の計画にあって未登録のファイルNo.。検索と、未登録だけの絞り込み)と、新しく作る(空の8行から / 別のファイルNo.の内容をコピーして)。
// 内容の編集は、印刷と同じ見た目の上で行う編集の画面(ControlSheetEditorPage)。
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { components } from "../../api/schema";
import { adminApi, useAdminCall } from "../adminApi";
import { ct } from "../messagesControlSheet";
import { Feedback, useAdminList } from "../parts";
import type { Start } from "./ControlSheetEditorPage";
import { ImportPanel } from "./ImportPanel";

// 編集の画面は、ドラッグの部品(@dnd-kit)を含むので、開くときに読み込む(現場の画面や一覧を重くしない)
const ControlSheetEditorPage = lazy(() => import("./ControlSheetEditorPage").then((m) => ({ default: m.ControlSheetEditorPage })));

type Summary = components["schemas"]["ControlSheetSummaryOut"];
const time = (iso: string) => iso.slice(0, 16).replace("T", " ");

export function ControlSheetsPage() {
  const load = useCallback(() => adminApi.GET("/api/admin/control-sheets"), []);
  const { rows, error, reload } = useAdminList<Summary>(load);
  const [editing, setEditing] = useState<{ fileNo: string; start: Start } | null>(null);
  const [fileNo, setFileNo] = useState("");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState("");
  const [onlyUnregistered, setOnlyUnregistered] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const call = useAdminCall();
  const [importEnabled, setImportEnabled] = useState(false); // Excel 取り込みは、config.toml の [admin] control_sheet_import_enabled が true のときだけ出す
  useEffect(() => {
    void call(() => adminApi.GET("/api/admin/me")).then((r) => r.ok && setImportEnabled(r.data.control_sheet_import_enabled));
  }, [call]);

  if (editing) {
    return (
      <Suspense fallback={<p className="admin-loading">{ct("cs.loading")}</p>}>
        <ControlSheetEditorPage fileNo={editing.fileNo} start={editing.start} onBack={() => { setEditing(null); reload(); }} onSaved={reload} />
      </Suspense>
    );
  }

  const create = () => {
    const key = fileNo.trim();
    if (!key) return setLocalError(ct("cs.needFileNo"));
    setLocalError(null);
    setEditing({ fileNo: key, start: source ? { kind: "copy", source } : { kind: "blank" } });
  };
  const needle = search.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => (!onlyUnregistered || !r.registered) && (!needle || r.file_no.toLowerCase().includes(needle) || (r.product_name ?? "").toLowerCase().includes(needle)));

  return (
    <section aria-label={ct("cs.title")}>
      <h1>{ct("cs.title")}</h1>
      <p className="admin-note">{ct("cs.note")}</p>
      <Feedback error={error ?? localError} />
      {importEnabled && <ImportPanel onApplied={reload} />}
      <form className="admin-add" aria-label={ct("cs.newTitle")} onSubmit={(e) => { e.preventDefault(); create(); }}>
        <h2>{ct("cs.newTitle")}</h2>
        <input aria-label={ct("cs.fileNo")} placeholder={ct("cs.fileNo")} value={fileNo} maxLength={20} onChange={(e) => setFileNo(e.target.value)} />
        <select aria-label={ct("cs.copyFrom")} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">{ct("cs.copyNone")}</option>
          {rows?.filter((r) => r.registered).map((r) => <option key={r.file_no} value={r.file_no}>{r.file_no}</option>)}
        </select>
        <button type="submit" className="admin-btn admin-primary">{ct("cs.create")}</button>
      </form>
      <div className="cs-filter">
        <input aria-label={ct("cs.search")} placeholder={ct("cs.search")} value={search} onChange={(e) => setSearch(e.target.value)} />
        <label><input type="checkbox" checked={onlyUnregistered} onChange={(e) => setOnlyUnregistered(e.target.checked)} />{ct("cs.onlyUnregistered")}</label>
      </div>
      {rows && rows.length === 0 && <p>{ct("cs.empty")}</p>}
      {rows && rows.length > 0 && (
        <table className="admin-table" aria-label={ct("cs.title")}>
          <thead>
            <tr>
              <th>{ct("cs.col.fileNo")}</th><th>{ct("cs.col.product")}</th><th>{ct("cs.col.state")}</th><th>{ct("cs.col.manager")}</th>
              <th>{ct("cs.col.rows")}</th><th>{ct("cs.col.version")}</th><th>{ct("cs.col.savedBy")}</th><th>{ct("cs.col.savedAt")}</th><th />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.file_no} className={r.registered ? "" : "cs-unregistered"}>
                <td>{r.file_no}</td>
                <td>{r.product_name ?? ""}</td>
                <td>{r.registered ? ct("cs.registered") : ct("cs.unregistered")}</td>
                <td>{r.manager_no ?? ""}</td>
                <td>{r.row_count ?? ""}</td>
                <td>{r.version ?? ""}</td>
                <td>{r.saved_by_name ?? ""}</td>
                <td>{r.saved_at ? time(r.saved_at) : ""}</td>
                <td><button type="button" className="admin-btn" onClick={() => setEditing({ fileNo: r.file_no, start: { kind: "open" } })}>{r.registered ? ct("cs.edit") : ct("cs.register")}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
