// 識別票の5つ目: K社製品ロット管理票(A4縦。ロットごとに1枚)。様式: docs/design/forms/control-sheet-k.html。欄と元データ: docs/design/control-sheet.md
// 工程の行はファイルNo.ごとの内容(管理画面で登録)。1ページに収まるまで、描いてから測って、行の高さを先に、文字をあとから縮める(最小 8px)。
// 内容が変わったら、呼ぶ側が key を変えて作り直す(詰め具合を 0 からやり直すため)。
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { type SheetRow, nextLevel, overflowsAtLimit, sheetRows } from "./controlSheetLayout";
import { Bottom, Bi, COLS, HEADS, LotBlock, Rows, type RowShell, Top } from "./ControlSheetParts";
import type { IdSlip } from "./idSlipLogic";

/** 編集の画面が差し替えるもの: 行の並び(rows)、工程の行の外側(Shell)、行の左端に重ねる印(extra)、管理Noの場所(managerNode)。 */
export type SheetEdit = { rows: SheetRow[]; Shell?: RowShell; extra?: (row: SheetRow) => ReactNode; managerNode?: ReactNode; sample?: boolean };

type ViewProps = { slip: IdSlip; lotNo: string; level: number; overflow?: boolean; inner: RefObject<HTMLDivElement>; edit?: SheetEdit };

/** 管理票の見た目(印刷と、管理画面の編集の画面で同じ)。level は詰め具合(0 が様式のまま)。 */
export function SheetView({ slip, lotNo, level, overflow = false, inner, edit }: ViewProps) {
  return (
    <div className={`sk sk-d${level}${edit?.sample ? " sk-sample" : ""}`} data-level={level} data-overflow={overflow ? "1" : undefined}>
      <div ref={inner} className="sk-inner">
        <Top slip={slip} managerNode={edit?.managerNode} />
        <LotBlock slip={slip} lotNo={lotNo} />
        <div className="sk-progress-title"><Bi k="progressTitle" /></div>
        <table className="sk-main">
          <colgroup>{COLS.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
          <tbody>
            <tr className="sk-head-row">{HEADS.map((k) => <td key={k}><Bi k={k} /></td>)}</tr>
            <Rows rows={edit?.rows ?? sheetRows(slip.control_sheet)} Shell={edit?.Shell} extra={edit?.extra} />
          </tbody>
        </table>
        <Bottom />
      </div>
    </div>
  );
}

/** onOverflow: 一番詰めても1ページに収まらないとき(行の数)と、収まったとき(null)を知らせる。収まらないときは、枠を伸ばして2ページ目に続ける(controlsheet.css)。 */
export function ControlSheet({ slip, lotNo, onOverflow }: { slip: IdSlip; lotNo: string; onOverflow?: (lotNo: string, rows: number | null) => void }) {
  const inner = useRef<HTMLDivElement>(null);
  const [level, setLevel] = useState(0);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const height = inner.current?.getBoundingClientRect().height ?? 0;
    const next = nextLevel(level, height);
    if (next !== null) { setLevel(next); return; }
    const over = overflowsAtLimit(level, height);
    setOverflow(over);
    onOverflow?.(lotNo, over ? slip.control_sheet.rows.length : null);
  }, [level, slip, lotNo, onOverflow]);
  useLayoutEffect(() => () => onOverflow?.(lotNo, null), [lotNo, onOverflow]);
  return <SheetView slip={slip} lotNo={lotNo} level={level} overflow={overflow} inner={inner} />;
}
