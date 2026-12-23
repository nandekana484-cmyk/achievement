// 管理表の内容の編集の画面(AD-29): 印刷と同じ見た目の上で、部品を選んで並べ、ドラッグで並べ替えと行の高さの変更ができる。
// 左 = 部品の一覧(PartsPanel)、中央 = 管理票(SheetCanvas)、右 = 選んだ行の詳細(RowInspector)。保存の形は AD-27 のまま(ファイルNo.ごとの版)。
// 保存のとき、開いたときの版を送り、今の版と違えば保存せずに知らせる(409)。詳細: docs/design/control-sheet.md
import { closestCenter, DndContext, type DragEndEvent, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { components } from "../../api/schema";
import { adminApi, useAdminCall } from "../adminApi";
import { ce } from "../messagesCsEditor";
import { Feedback } from "../parts";
import { blankRow, type EditorState, initState, insertBelowSelected, insertRow, isDirty, markSaved, moveRow, payload, PRINT_MIN_ROWS, redo, removeRow, duplicateRow, select, setHeight, setManagerNo, undo, updateRow, type Row } from "./editorState";
import { PartCardPreview, PartsPanel } from "./PartsPanel";
import { RowInspector } from "./RowInspector";
import { sampleSlip } from "./sampleSlip";
import { FitBar, SheetCanvas } from "./SheetCanvas";
import { useLeaveGuard } from "./useLeaveGuard";

type Sheet = components["schemas"]["ControlSheetOut"];
/** 開き方: open = 登録済みを開く(未登録なら空の8行から)/ blank = 空の8行から始める / copy = 別のファイルNo.の内容をコピーして始める。 */
export type Start = { kind: "open" } | { kind: "blank" } | { kind: "copy"; source: string };

const time = (iso: string) => iso.slice(0, 16).replace("T", " ");
const message = (ok: boolean, text: string) => ({ ok, text });

export function ControlSheetEditorPage({ fileNo, start, onBack, onSaved }: { fileNo: string; start: Start; onBack: () => void; onSaved: () => void }) {
  const call = useAdminCall();
  const [st, setSt] = useState<EditorState | null>(null);
  const [history, setHistory] = useState<Sheet[]>([]);
  const [baseVersion, setBaseVersion] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [contentPx, setContentPx] = useState(0);
  const [preview, setPreview] = useState<{ id: string; mm: number } | null>(null);
  const [partsVersion, setPartsVersion] = useState(0);
  const [dragging, setDragging] = useState<{ title: string; row: Row } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const apply = useCallback((fn: (s: EditorState) => EditorState) => setSt((s) => (s ? fn(s) : s)), []);

  const loadHistory = useCallback(async (): Promise<Sheet[]> => {
    const r = await call(() => adminApi.GET("/api/admin/control-sheets/{file_no}/history", { params: { path: { file_no: fileNo } } }));
    if (!r.ok) { setMsg(message(false, r.message)); return []; }
    setHistory(r.data);
    return r.data;
  }, [call, fileNo]);

  useEffect(() => {
    void (async () => {
      const versions = await loadHistory();
      if (versions[0]) { // 登録済み: 最後の版を開く
        setBaseVersion(versions[0].version);
        return setSt(initState(versions[0].rows, versions[0].manager_no));
      }
      setBaseVersion(0);
      if (start.kind === "copy") {
        const r = await call(() => adminApi.GET("/api/admin/control-sheets/{file_no}", { params: { path: { file_no: start.source } } }));
        if (r.ok) return setSt(initState(r.data.rows, "", true)); // 管理No はファイルNo.ごとに違うのでコピーしない
        setMsg(message(false, r.message));
      }
      setSt(initState(Array.from({ length: PRINT_MIN_ROWS }, blankRow), "", true)); // 空の8行から
    })();
  }, [call, fileNo, loadHistory, start]);

  const dirty = st ? isDirty(st) : false;
  useLeaveGuard(dirty);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || el.closest?.("input, textarea, select")) return; // 入力欄の中は、ブラウザの元に戻すに任せる
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); apply(undo); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); apply(redo); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [apply]);

  const slip = useMemo(() => sampleSlip(fileNo, st?.present.manager_no ?? ""), [fileNo, st?.present.manager_no]);
  const selected = st?.present.rows.find((r) => r.id === st.selectedId) ?? null;
  const selectedNo = st && selected ? st.present.rows.indexOf(selected) + 1 : 0;

  const save = async () => {
    if (!st) return;
    const r = await call(() => adminApi.PUT("/api/admin/control-sheets/{file_no}", { params: { path: { file_no: fileNo } }, body: { ...payload(st), base_version: baseVersion } }));
    if (!r.ok) return setMsg(message(false, r.message)); // 409(ほかの管理者が保存した)など。保存していない
    setBaseVersion(r.data.version);
    apply(markSaved);
    setMsg(message(true, ce("ce.saved", { version: r.data.version })));
    void loadHistory();
    onSaved();
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const over = e.over?.id;
    if (!st || over === undefined) return;
    const rows = st.present.rows;
    const index = over === "tail" || String(over).startsWith("ghost") ? rows.length : rows.findIndex((r) => r.id === over);
    const part = e.active.data.current as { row: Row } | undefined;
    if (String(e.active.id).startsWith("part:") || String(e.active.id).startsWith("used:")) {
      if (part && index >= 0) apply((s) => insertRow(s, index, part.row));
    } else if (index >= 0 && over !== "tail" && !String(over).startsWith("ghost")) {
      apply((s) => moveRow(s, String(e.active.id), String(over)));
    }
  };

  const registerPart = async (name: string): Promise<boolean> => {
    if (!selected) return false;
    const { id: _id, ...row } = selected;
    const r = await call(() => adminApi.POST("/api/admin/control-parts", { body: { name, row } }));
    setMsg(r.ok ? message(true, ce("ce.partRegistered", { name })) : message(false, r.message));
    if (r.ok) setPartsVersion((v) => v + 1);
    return r.ok;
  };

  const loadVersion = (v: Sheet) => {
    setSt(initState(v.rows, v.manager_no, true)); // 読み込んだ内容は、保存すると新しい版になる(今の版とは違うので、保存していない変更あり)
    setMsg(message(true, ce("ce.loaded", { version: v.version })));
  };

  const back = () => { if (!dirty || window.confirm(ce("ce.confirmLeave"))) onBack(); };
  if (!st) return <p className="admin-loading">{msg?.text ?? ce("ce.loading")}</p>;
  return (
    <section className="ce" aria-label={ce("ce.title", { file: fileNo })}>
      <header className="ce-head">
        <h1>{ce("ce.title", { file: fileNo })}</h1>
        <button type="button" className="admin-btn" onClick={back}>{ce("ce.back")}</button>
        <button type="button" className="admin-btn" disabled={st.past.length === 0} onClick={() => apply(undo)}>{ce("ce.undo")}</button>
        <button type="button" className="admin-btn" disabled={st.future.length === 0} onClick={() => apply(redo)}>{ce("ce.redo")}</button>
        <button type="button" className="admin-btn admin-primary" onClick={() => void save()}>{ce("ce.save")}</button>
        <span className={dirty ? "ce-dirty" : "ce-clean"} role="status">{dirty ? ce("ce.dirty") : ce("ce.clean")}</span>
      </header>
      <Feedback message={msg} />
      <p className="admin-note">{ce("ce.help")}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => setDragging(e.active.data.current?.row ? { title: String(e.active.data.current.title ?? ""), row: e.active.data.current.row as Row } : null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="ce-body">
          <PartsPanel onInsert={(row) => apply((s) => insertBelowSelected(s, row))} partsVersion={partsVersion} onMessage={setMsg} onPartsChanged={() => setPartsVersion((v) => v + 1)} />
          <div className="ce-center">
            <SortableContext items={st.present.rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
              <SheetCanvas slip={slip} rows={st.present.rows} managerNo={st.present.manager_no} selectedId={st.selectedId} preview={preview} onMeasure={setContentPx}
                onSelect={(id) => apply((s) => select(s, id))} onManagerNo={(v) => apply((s) => setManagerNo(s, v))}
                onResize={(id, mm, final) => { if (final) { setPreview(null); apply((s) => setHeight(s, id, mm)); } else setPreview({ id, mm }); }} />
            </SortableContext>
            <FitBar contentPx={contentPx} />
            <p className="admin-note">{ce("ce.sampleNote")}</p>
          </div>
          <RowInspector row={selected} no={selectedNo} onChange={(patch) => selected && apply((s) => updateRow(s, selected.id, patch))} onHeight={(mm) => selected && apply((s) => setHeight(s, selected.id, mm))}
            onRemove={() => selected && apply((s) => removeRow(s, selected.id))} onDuplicate={() => selected && apply((s) => duplicateRow(s, selected.id))} onRegister={registerPart} />
        </div>
        <DragOverlay>{dragging ? <PartCardPreview title={dragging.title} row={dragging.row} /> : null}</DragOverlay>
      </DndContext>
      {history.length > 0 && (
        <>
          <h2>{ce("ce.history")}</h2>
          <ul className="cs-history">
            {history.map((v) => (
              <li key={v.version}>
                {ce("ce.historyRow", { version: v.version, when: time(v.saved_at), who: v.saved_by_name ?? "", note: v.copied_from ? ce("ce.fromCopy", { file: v.copied_from }) : v.action === "import" ? ce("ce.fromImport", { name: v.import_filename ?? "" }) : "" })}{" "}
                <button type="button" className="admin-btn" onClick={() => loadVersion(v)}>{ce("ce.loadVersion")}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
