// K社製品ロット管理票の部品(上の欄、ロットの欄、工程の行、下の欄)。印刷(ControlSheet.tsx)と、管理画面の編集の画面(admin/controlsheets)が同じ部品を使う。
// 編集の画面は、工程の行の描き方(Row)・行の左端に重ねる印(extra)・管理Noの場所(managerNode)だけを差し替える。見た目は印刷と同じ。
import type { ComponentType, ReactNode } from "react";
import { lotCounts, type SheetRow } from "./controlSheetLayout";
import { SHEET_TEXT, type SheetTextKey } from "./controlSheetTexts";
import type { IdSlip } from "./idSlipLogic";
import { Fit } from "./SlipParts";

/** 日本語の下に、ベトナム語を小さい字で付ける。 */
export function Bi({ k, vi = true }: { k: SheetTextKey; vi?: boolean }) {
  const { ja, vi: v } = SHEET_TEXT[k];
  return <>{ja}{vi && v && <span className="sk-vi">{v}</span>}</>;
}

export const COLS = [4, 11, 33, 10, 12, 9, 7, 14];
export const HEADS: SheetTextKey[] = ["no", "processName", "procedure", "lineName", "worker", "passQty", "ngQty", "ngReason"];

function ProcessCell({ row }: { row: SheetRow }) {
  const kind = row.kind === "none" ? null : SHEET_TEXT[row.kind];
  return (
    <td className="sk-name">
      {row.name && <b>{row.name}</b>}
      {row.nameVi && <span className="sk-vi">{row.nameVi}</span>}
      {kind && <span className="sk-kind">{kind.ja}<span className="sk-vi-inline"> {kind.vi}</span></span>}
    </td>
  );
}

/** 工程の行1つの外側(tr)。children は行のセル。高さは保存した高さ(mm)に、詰め具合の倍率 --rk を掛ける(印刷。収まるときは 1)。 */
export type RowShell = ComponentType<{ row: SheetRow; children: ReactNode }>;

function PrintRow({ row, children }: { row: SheetRow; children: ReactNode }) {
  return <tr className="sk-row" data-row={row.no} style={{ height: `calc(${row.heightMm}mm * var(--rk))` }}>{children}</tr>;
}

export function Rows({ rows, Shell = PrintRow, extra }: { rows: SheetRow[]; Shell?: RowShell; extra?: (row: SheetRow) => ReactNode }) {
  return (
    <>
      {rows.map((r) => (
        <Shell key={r.id ?? r.no} row={r}>
          <td className="sk-no">{r.no}{extra?.(r)}</td>
          <ProcessCell row={r} />
          <td className="sk-proc sk-lined">{r.procedure}</td>
          <td className={r.useLine ? "" : "sk-diagonal"} />
          <td /><td /><td /><td />
        </Shell>
      ))}
      <tr className="sk-last">
        <td /><td />
        <td className="sk-to-assembly"><b>{SHEET_TEXT.toAssembly.ja}</b><span className="sk-vi">{SHEET_TEXT.toAssembly.vi}</span></td>
        <td /><td /><td /><td /><td />
      </tr>
    </>
  );
}

function Hanko({ k }: { k: SheetTextKey }) {
  return <><tr><td className="sk-hanko-head"><Bi k={k} /></td></tr><tr><td className="sk-hanko-cell" /></tr></>;
}

export function Top({ slip, managerNode }: { slip: IdSlip; managerNode?: ReactNode }) {
  return (
    <>
      <table className="sk-header">
        <tbody><tr>
          <td className="sk-h-left">
            <table className="sk-group">
              <tbody>
                <tr><td colSpan={2} className="sk-group-top"><Bi k="group" /></td></tr>
                <tr><td className="sk-group-label"><Bi k="setupFileNo" /></td><td className="sk-fileno">{slip.file_no}</td></tr>
              </tbody>
            </table>
          </td>
          <td className="sk-h-title"><div className="sk-title">{SHEET_TEXT.title.ja}</div></td>
          <td className="sk-h-right">
            <div className="sk-managerno"><Bi k="managerNo" /></div>
            <div className="sk-manager-value">{managerNode ?? slip.control_sheet.manager_no}</div>
            <div className="sk-mp">{SHEET_TEXT.mp.ja}</div>
          </td>
        </tr></tbody>
      </table>
      <table className="sk-product">
        <tbody><tr><td>
          <div className="sk-product-in">
            <span className="sk-product-label"><Bi k="productName" /></span>
            <span className="sk-product-value"><Fit text={slip.product_name} widthMm={140} heightMm={9} maxPx={20} maxLines={2} className="sk-fit-left" /></span>
          </div>
        </td></tr></tbody>
      </table>
    </>
  );
}

export function LotBlock({ slip, lotNo }: { slip: IdSlip; lotNo: string }) {
  const { a, c } = lotCounts(slip, lotNo);
  return (
    <table className="sk-lot">
      <colgroup><col style={{ width: "50%" }} /><col style={{ width: "25%" }} /><col style={{ width: "25%" }} /></colgroup>
      <tbody>
        <tr className="sk-lot-row">
          <td className="sk-lot-left">
            <div className="sk-lot-line">
              <span className="sk-lot-label"><Bi k="lotNo" /></span>
              <div className="sk-lot-box">
                <div className="sk-lot-main"><Fit text={lotNo} widthMm={49} heightMm={7.4} maxPx={18} maxLines={1} /></div>
                <div className="sk-lot-small" />
              </div>
            </div>
            <div className="sk-final-arrow"><span>{SHEET_TEXT.arrow.ja}</span><span className="sk-final-bar" /><span><Bi k="finalMark" /></span></div>
          </td>
          <td className="sk-qty-label"><Bi k="lotQty" /></td>
          <td className="sk-qty-value">
            <span className="sk-qty-line"><b className="sk-a">{a}</b><span className="sk-slash">{SHEET_TEXT.slash.ja}</span><b className="sk-c">{c}</b></span>
            <span className="sk-qty-total"><Bi k="lotTotal" /></span>
          </td>
        </tr>
        <tr className="sk-circle-row">
          <td />
          <td colSpan={2}><div className="sk-final-circle" /></td>
        </tr>
      </tbody>
    </table>
  );
}

export function Bottom() {
  return (
    <>
      <table className="sk-bottom">
        <tbody><tr>
          <td className="sk-b-left">
            <div className="sk-skip-wrap">
              <table className="sk-skip">
                <tbody><tr><td className="sk-skip-head"><Bi k="skipStamp" /></td></tr><tr><td className="sk-skip-cell" /></tr></tbody>
              </table>
            </div>
            <div className="sk-memo-title"><Bi k="memo" /></div>
            <div className="sk-memo-box sk-lined" />
          </td>
          <td className="sk-b-right">
            <table className="sk-hanko"><tbody><Hanko k="made" /><Hanko k="checked" /><Hanko k="approved" /></tbody></table>
          </td>
        </tr></tbody>
      </table>
      <div className="sk-white">{SHEET_TEXT.whitePaper.ja}</div>
    </>
  );
}
