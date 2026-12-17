// 管理表の編集の画面の状態(React に依存しない): 行の追加・並べ替え・高さ・消す・写し、元に戻す・やり直す、保存していない変更、残りの高さ。詳細: docs/design/control-sheet.md
import type { components } from "../../api/schema";
import { DEFAULT_ROW_MM, type SheetRow } from "../../print/idslips/controlSheetLayout";
import { MAX_HEIGHT_PX } from "../../print/idslips/controlSheetLayout";

export type Row = components["schemas"]["ControlRow"];
/** 編集中の行。id は並べ替えの目印(保存しない)。 */
export type ERow = Row & { id: string };
export type Snap = { rows: ERow[]; manager_no: string };

export const MIN_ROW_MM = 6;
export const MAX_ROW_MM = 60;
export const PX_PER_MM = 96 / 25.4;
export const PRINT_MIN_ROWS = 8; // 印刷では、8行になるまで下に空の行が足される
const HISTORY_LIMIT = 100;

export type EditorState = {
  present: Snap;
  past: Snap[];
  future: Snap[];
  saved: string; // 保存した(開いた)内容。present がこれと違えば、保存していない変更がある
  selectedId: string | null;
  lastKey: string | null; // 続けて同じ項目を直しているとき、元に戻すを1つにまとめるための印
};

let counter = 0;
export const newId = (): string => `r${++counter}`;

export const blankRow = (): Row => ({ name: "", name_vi: null, kind: "none", procedure: "", use_line: true, link: "none", height_mm: null });

export const withId = (row: Row): ERow => ({ ...row, id: newId() });

const serialize = (s: Snap): string => JSON.stringify({ m: s.manager_no, r: s.rows.map(({ id: _id, ...row }) => row) });

/** 開いたときの状態。savedBlank が true なら、保存した内容は「空」とみなす(新しく作る・コピーして始める = 保存していない変更あり)。 */
export function initState(rows: Row[], manager_no: string, savedBlank = false): EditorState {
  const present: Snap = { rows: rows.map(withId), manager_no };
  return { present, past: [], future: [], saved: savedBlank ? serialize({ rows: [], manager_no: "" }) : serialize(present), selectedId: null, lastKey: null };
}

export const isDirty = (s: EditorState): boolean => serialize(s.present) !== s.saved;

/** 保存したとき(保存した内容を今の内容にする)。 */
export const markSaved = (s: EditorState): EditorState => ({ ...s, saved: serialize(s.present) });

function commit(s: EditorState, present: Snap, key: string | null = null): EditorState {
  if (key !== null && key === s.lastKey) return { ...s, present, future: [] }; // 続けて同じ項目を直している間は、元に戻すを1つにまとめる
  return { ...s, present, past: [...s.past, s.present].slice(-HISTORY_LIMIT), future: [], lastKey: key };
}

export const select = (s: EditorState, id: string | null): EditorState => ({ ...s, selectedId: id, lastKey: null });

export function undo(s: EditorState): EditorState {
  const prev = s.past[s.past.length - 1];
  if (!prev) return s;
  return { ...s, present: prev, past: s.past.slice(0, -1), future: [s.present, ...s.future], lastKey: null, selectedId: keep(s.selectedId, prev) };
}

export function redo(s: EditorState): EditorState {
  const next = s.future[0];
  if (!next) return s;
  return { ...s, present: next, past: [...s.past, s.present], future: s.future.slice(1), lastKey: null, selectedId: keep(s.selectedId, next) };
}

const keep = (id: string | null, snap: Snap): string | null => (id && snap.rows.some((r) => r.id === id) ? id : null);

export const clampHeight = (mm: number): number => Math.min(MAX_ROW_MM, Math.max(MIN_ROW_MM, Math.round(mm)));

/** index の位置に、行の写し(部品・使われている行・空の行)を入れる(index が範囲の外なら最後)。入れた行を選ぶ。 */
export function insertRow(s: EditorState, index: number, template: Row): EditorState {
  const at = Math.max(0, Math.min(index, s.present.rows.length));
  const row = withId(template);
  const rows = [...s.present.rows.slice(0, at), row, ...s.present.rows.slice(at)];
  return { ...commit(s, { ...s.present, rows }), selectedId: row.id };
}

/** 選んだ行の下に入れる(選んだ行が無ければ最後)。 */
export function insertBelowSelected(s: EditorState, template: Row): EditorState {
  const i = s.present.rows.findIndex((r) => r.id === s.selectedId);
  return insertRow(s, i < 0 ? s.present.rows.length : i + 1, template);
}

/** 行を、別の行の位置へ動かす(並べ替え)。行の番号は並び順で振り直される。 */
export function moveRow(s: EditorState, fromId: string, toId: string): EditorState {
  const rows = s.present.rows;
  const from = rows.findIndex((r) => r.id === fromId);
  const to = rows.findIndex((r) => r.id === toId);
  if (from < 0 || to < 0 || from === to) return s;
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return commit(s, { ...s.present, rows: next });
}

export function removeRow(s: EditorState, id: string): EditorState {
  const rows = s.present.rows.filter((r) => r.id !== id);
  if (rows.length === s.present.rows.length) return s;
  return { ...commit(s, { ...s.present, rows }), selectedId: s.selectedId === id ? null : s.selectedId };
}

/** 選んだ行の写しを、すぐ下に足す(足した行を選ぶ)。 */
export function duplicateRow(s: EditorState, id: string): EditorState {
  const i = s.present.rows.findIndex((r) => r.id === id);
  if (i < 0) return s;
  const { id: _id, ...row } = s.present.rows[i];
  return insertRow(s, i + 1, row);
}

/** 行の項目を直す(右の詳細)。続けて同じ項目を直している間は、元に戻すを1つにまとめる。 */
export function updateRow(s: EditorState, id: string, patch: Partial<Row>): EditorState {
  if (!s.present.rows.some((r) => r.id === id)) return s;
  const rows = s.present.rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
  return commit(s, { ...s.present, rows }, `${id}:${Object.keys(patch).join(",")}`);
}

/** 行の高さ(mm)を変える。1mm 刻みで、6〜60mm。null は様式の既定の高さに戻す。 */
export function setHeight(s: EditorState, id: string, mm: number | null): EditorState {
  const value = mm === null || Number.isNaN(mm) ? null : clampHeight(mm);
  const row = s.present.rows.find((r) => r.id === id);
  if (!row || row.height_mm === value) return s;
  return updateRow({ ...s, lastKey: null }, id, { height_mm: value });
}

export function setManagerNo(s: EditorState, manager_no: string): EditorState {
  if (manager_no === s.present.manager_no) return s;
  return commit(s, { ...s.present, manager_no }, "manager_no");
}

/** 保存のときに送る形(id を外す)。 */
export function payload(s: EditorState): { manager_no: string; rows: Row[] } {
  return { manager_no: s.present.manager_no.trim(), rows: s.present.rows.map(({ id: _id, ...row }) => row) };
}

/** 印刷と同じ並びの行(登録した行 + 8行になるまでの空の行)。preview は、高さをドラッグしている途中の行(id と mm)。 */
export function toSheetRows(rows: ERow[], preview: { id: string; mm: number } | null = null): SheetRow[] {
  const real: SheetRow[] = rows.map((r, i) => ({
    no: i + 1, id: r.id, name: r.name, nameVi: r.name_vi ?? "", kind: r.kind, procedure: r.procedure, useLine: r.use_line,
    heightMm: preview?.id === r.id ? preview.mm : r.height_mm ?? DEFAULT_ROW_MM,
  }));
  const ghosts: SheetRow[] = Array.from({ length: Math.max(0, PRINT_MIN_ROWS - rows.length) }, (_, k) => ({
    no: rows.length + k + 1, id: `ghost${k}`, name: "", nameVi: "", kind: "none", procedure: "", useLine: false, heightMm: DEFAULT_ROW_MM, ghost: true,
  }));
  return [...real, ...ghosts];
}

/** A4 の1ページに収まるまでの残りの高さ。contentPx は管理票の描いた高さ(px)。残りが負ならはみ出し(overMm)。 */
export function fitStatus(contentPx: number): { remainingMm: number; over: boolean; overMm: number } {
  const remaining = (MAX_HEIGHT_PX - contentPx) / PX_PER_MM;
  const rounded = Math.round(remaining * 10) / 10;
  return { remainingMm: Math.max(0, rounded), over: rounded < 0, overMm: Math.max(0, -rounded) };
}
