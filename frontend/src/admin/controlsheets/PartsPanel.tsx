// 編集の画面の左: 部品の一覧。「登録した部品」(名前を付けて登録。名前・工程名で検索。名前の変更と消すもここ)と、「使われている行」(登録済みの全ファイルNo.の行を、内容が同じものにまとめたもの)。
// どちらも、中央の表へドラッグして入れる(ダブルクリックで、選んだ行の下に入れる)。入れたものは写し。「空の行」は一覧の先頭。
import { useDraggable } from "@dnd-kit/core";
import { useCallback, useEffect, useState } from "react";
import type { components } from "../../api/schema";
import { adminApi, useAdminCall } from "../adminApi";
import { ConfirmDialog } from "../ConfirmDialog";
import { ce } from "../messagesCsEditor";
import { blankRow, type Row } from "./editorState";

type Part = components["schemas"]["PartOut"];
type Used = components["schemas"]["UsedRowOut"];

const summary = (row: Row): string => [row.kind === "none" ? "" : ce(`ce.kind.${row.kind}`), row.procedure.split("\n")[0], row.use_line ? "" : ce("ce.noLine")].filter(Boolean).join(" ");

/** ドラッグできる部品1つ。data.row が、入れる行の写し。 */
function Card({ id, row, title, note, onInsert, children }: { id: string; row: Row; title: string; note?: string; onInsert: (row: Row) => void; children?: React.ReactNode }) {
  const drag = useDraggable({ id, data: { row, title } });
  return (
    <li ref={drag.setNodeRef} className={`ce-card${drag.isDragging ? " ce-card-dragging" : ""}`} data-part={id} title={ce("ce.drag")} onDoubleClick={() => onInsert(row)} {...drag.listeners} {...drag.attributes}>
      <strong>{title}</strong>
      <span className="ce-card-sub">{summary(row)}</span>
      {note && <span className="ce-card-note">{note}</span>}
      {children}
    </li>
  );
}

export function PartCardPreview({ title, row }: { title: string; row: Row }) {
  return <div className="ce-card ce-card-overlay"><strong>{title}</strong><span className="ce-card-sub">{summary(row)}</span></div>;
}

type Props = { onInsert: (row: Row) => void; partsVersion: number; onMessage: (m: { ok: boolean; text: string }) => void; onPartsChanged: () => void };

export function PartsPanel({ onInsert, partsVersion, onMessage, onPartsChanged }: Props) {
  const call = useAdminCall();
  const [tab, setTab] = useState<"parts" | "used">("parts");
  const [q, setQ] = useState("");
  const [parts, setParts] = useState<Part[]>([]);
  const [used, setUsed] = useState<Used[]>([]);
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Part | null>(null);

  const loadParts = useCallback(() => { void call(() => adminApi.GET("/api/admin/control-parts")).then((r) => r.ok && setParts(r.data)); }, [call]);
  useEffect(loadParts, [loadParts, partsVersion]);
  useEffect(() => {
    if (tab !== "used") return;
    const timer = window.setTimeout(() => { void call(() => adminApi.GET("/api/admin/control-parts/used", { params: { query: { q } } })).then((r) => r.ok && setUsed(r.data)); }, 200);
    return () => window.clearTimeout(timer);
  }, [call, tab, q]);

  const needle = q.trim().toLowerCase();
  const shown = parts.filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.row.name.toLowerCase().includes(needle));

  const rename = async (p: Part, name: string) => {
    const r = await call(() => adminApi.PUT("/api/admin/control-parts/{part_id}", { params: { path: { part_id: p.id } }, body: { name, row: p.row } }));
    onMessage(r.ok ? { ok: true, text: ce("ce.partRenamed", { name }) } : { ok: false, text: r.message });
    if (r.ok) { setRenaming(null); loadParts(); onPartsChanged(); }
  };
  const remove = async (p: Part) => {
    setDeleting(null);
    const r = await call(() => adminApi.DELETE("/api/admin/control-parts/{part_id}", { params: { path: { part_id: p.id } } }));
    onMessage(r.ok ? { ok: true, text: ce("ce.partDeleted", { name: p.name }) } : { ok: false, text: r.message });
    if (r.ok) { loadParts(); onPartsChanged(); }
  };

  return (
    <aside className="ce-left" aria-label={ce("ce.parts")}>
      <div className="ce-tabs" role="tablist">
        {(["parts", "used"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`ce-tab${tab === t ? " ce-tab-on" : ""}`} onClick={() => { setTab(t); setQ(""); }}>{ce(`ce.tab.${t}`)}</button>
        ))}
      </div>
      <input className="ce-search" aria-label={ce(tab === "parts" ? "ce.search.parts" : "ce.search.used")} placeholder={ce(tab === "parts" ? "ce.search.parts" : "ce.search.used")} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="ce-cards">
        {tab === "parts" && <Card id="part:blank" row={blankRow()} title={ce("ce.blankRow")} note={ce("ce.blankRowNote")} onInsert={onInsert} />}
        {tab === "parts" && shown.map((p) => (
          <Card key={p.id} id={`part:${p.id}`} row={p.row} title={p.name} onInsert={onInsert}>
            <span className="ce-card-tools" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
              {renaming?.id === p.id ? (
                <>
                  <input aria-label={ce("ce.partName")} value={renaming.name} onChange={(e) => setRenaming({ id: p.id, name: e.target.value })} />
                  <button type="button" className="admin-btn" onClick={() => void rename(p, renaming.name)}>{ce("ce.partRegister")}</button>
                </>
              ) : (
                <>
                  <button type="button" className="admin-btn" onClick={() => setRenaming({ id: p.id, name: p.name })}>{ce("ce.partRename")}</button>
                  <button type="button" className="admin-btn" onClick={() => setDeleting(p)}>{ce("ce.partDelete")}</button>
                </>
              )}
            </span>
          </Card>
        ))}
        {tab === "parts" && shown.length === 0 && <li className="ce-empty">{ce("ce.partsEmpty")}</li>}
        {tab === "used" && used.slice(0, 200).map((u, i) => (
          <Card key={`${u.example_file_no}:${i}`} id={`used:${i}`} row={u.row} title={u.row.name || ce("ce.blankRow")} note={ce("ce.usedNote", { count: u.file_count, file: u.example_file_no })} onInsert={onInsert} />
        ))}
        {tab === "used" && used.length === 0 && <li className="ce-empty">{ce("ce.usedEmpty")}</li>}
      </ul>
      {deleting && <ConfirmDialog message={ce("ce.partDeleteConfirm", { name: deleting.name })} confirmLabel={ce("ce.partDelete")} cancelLabel={ce("ce.cancel")} onConfirm={() => void remove(deleting)} onCancel={() => setDeleting(null)} />}
    </aside>
  );
}
