// 編集の画面の中央: 管理票の見た目(A4縦)。印刷と同じ部品(print/idslips の SheetView)で描き、編集のための印(選んだ行の枠、つまみ、高さの境目)だけを重ねる。
// 並べ替えは @dnd-kit/sortable、高さの変更は境目のドラッグ(1mm 刻み、6〜60mm)。計画の値は見本の値(グレー)。
import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createContext, type CSSProperties, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SheetView } from "../../print/idslips/ControlSheet";
import type { RowShell } from "../../print/idslips/ControlSheetParts";
import type { SheetRow } from "../../print/idslips/controlSheetLayout";
import type { IdSlip } from "../../print/idslips/idSlipLogic";
import { ce } from "../messagesCsEditor";
import { clampHeight, type ERow, fitStatus, PX_PER_MM, toSheetRows } from "./editorState";

type DragApi = { listeners?: Record<string, unknown>; attributes?: Record<string, unknown>; setActivatorNodeRef?: (el: HTMLElement | null) => void };
const DragCtx = createContext<DragApi>({});

type Canvas = { selectedId: string | null; onSelect: (id: string) => void; onResize: (id: string, mm: number, final: boolean) => void };
const CanvasCtx = createContext<Canvas>({ selectedId: null, onSelect: () => undefined, onResize: () => undefined });

/** 編集できる行(tr)。クリックで選ぶ。並べ替えの対象。部品をドラッグして重ねたとき、その行の上に線を出す。 */
const GhostRow: RowShell = ({ row, children }) => {
  const drop = useDroppable({ id: row.id as string }); // 足される空の行にも部品を落とせる(最後に入れる)
  return <tr ref={drop.setNodeRef} className={`sk-row ce-ghost${drop.isOver ? " ce-over" : ""}`} data-row={row.no} style={{ height: `${row.heightMm}mm` }}>{children}</tr>;
};

const RealRow: RowShell = ({ row, children }) => {
  const { selectedId, onSelect } = useContext(CanvasCtx);
  const sortable = useSortable({ id: row.id as string });
  const style: CSSProperties = { height: `${row.heightMm}mm`, transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition };
  const cls = `sk-row ce-row${selectedId === row.id ? " ce-selected" : ""}${sortable.isOver && !sortable.isDragging ? " ce-over" : ""}${sortable.isDragging ? " ce-dragging" : ""}`;
  return (
    <DragCtx.Provider value={{ listeners: sortable.listeners as Record<string, unknown>, attributes: sortable.attributes as unknown as Record<string, unknown>, setActivatorNodeRef: sortable.setActivatorNodeRef }}>
      <tr ref={sortable.setNodeRef} className={cls} data-row={row.no} data-row-id={row.id} style={style} onClick={() => onSelect(row.id as string)}>{children}</tr>
    </DragCtx.Provider>
  );
};

const EditableRow: RowShell = (props) => (props.row.ghost ? <GhostRow {...props} /> : <RealRow {...props} />);

/** 行の左端のつまみ(並べ替え)と、行の下の境目(高さを変える)。 */
function RowTools({ row }: { row: SheetRow }) {
  const drag = useContext(DragCtx);
  const { onResize } = useContext(CanvasCtx);
  const start = useRef<{ y: number; mm: number } | null>(null);
  if (row.ghost) return null;
  const move = (e: React.PointerEvent, final: boolean) => {
    if (!start.current) return;
    onResize(row.id as string, clampHeight(start.current.mm + (e.clientY - start.current.y) / PX_PER_MM), final);
    if (final) start.current = null;
  };
  return (
    <>
      <span ref={drag.setActivatorNodeRef} className="ce-handle" role="button" aria-label={ce("ce.handle", { no: row.no })} title={ce("ce.handle", { no: row.no })}
        {...(drag.attributes as object)} {...(drag.listeners as object)} onClick={(e) => e.stopPropagation()}>⋮⋮</span>
      <span className="ce-resize" role="separator" aria-label={ce("ce.resize", { no: row.no })} title={ce("ce.resize", { no: row.no })}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture(e.pointerId); start.current = { y: e.clientY, mm: row.heightMm }; }}
        onPointerMove={(e) => move(e, false)} onPointerUp={(e) => move(e, true)} onPointerCancel={(e) => move(e, true)} />
    </>
  );
}

/** 管理Noの場所。クリックして直す。 */
function ManagerField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <input className="ce-manager-input" aria-label={ce("ce.managerNo")} autoFocus value={value} maxLength={50} onChange={(e) => onChange(e.target.value)} onBlur={() => setEditing(false)} onKeyDown={(e) => e.key === "Enter" && setEditing(false)} />;
  return <button type="button" className="ce-manager-button" aria-label={ce("ce.managerNo")} onClick={() => setEditing(true)}>{value || <span className="ce-placeholder">{ce("ce.managerEmpty")}</span>}</button>;
}

type Props = {
  slip: IdSlip; rows: ERow[]; managerNo: string; selectedId: string | null; preview: { id: string; mm: number } | null;
  onSelect: (id: string) => void; onResize: (id: string, mm: number, final: boolean) => void; onManagerNo: (v: string) => void; onMeasure: (px: number) => void;
};

export function SheetCanvas({ slip, rows, managerNo, selectedId, preview, onSelect, onResize, onManagerNo, onMeasure }: Props) {
  const inner = useRef<HTMLDivElement>(null);
  const tail = useDroppable({ id: "tail" });
  const sheetRows = useMemo(() => toSheetRows(rows, preview), [rows, preview]);
  const ctx = useMemo<Canvas>(() => ({ selectedId, onSelect, onResize }), [selectedId, onSelect, onResize]);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => onMeasure(el.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMeasure]);
  const edit = { rows: sheetRows, Shell: EditableRow, extra: (row: SheetRow): ReactNode => <RowTools row={row} />, sample: true, managerNode: <ManagerField value={managerNo} onChange={onManagerNo} /> };
  return (
    <CanvasCtx.Provider value={ctx}>
      <div className="ce-paper" data-testid="sheet-paper">
        <SheetView slip={slip} lotNo={slip.lots[0].lot_no} level={0} inner={inner} edit={edit} />
        <div ref={tail.setNodeRef} className={`ce-tail${tail.isOver ? " ce-over" : ""}`} aria-hidden="true" />
      </div>
    </CanvasCtx.Provider>
  );
}

/** 残りの高さ(A4の1ページに収まるまで)。はみ出したら赤くして、はみ出した分を出す。 */
export function FitBar({ contentPx }: { contentPx: number }) {
  const fit = fitStatus(contentPx);
  return (
    <p className={`ce-fit${fit.over ? " ce-fit-over" : ""}`} role="status" data-over={fit.over ? "1" : "0"}>
      {fit.over ? ce("ce.over", { mm: fit.overMm.toFixed(1) }) : ce("ce.remaining", { mm: fit.remainingMm.toFixed(1) })}
    </p>
  );
}
