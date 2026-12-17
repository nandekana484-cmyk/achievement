// 編集の画面の右: 選んだ行の詳細。直すとすぐ中央に反映する。「この行を部品に登録」「この行を消す」「この行の写しを下に足す」。
import { useState } from "react";
import { DEFAULT_ROW_MM } from "../../print/idslips/controlSheetLayout";
import { ce } from "../messagesCsEditor";
import { type ERow, MAX_ROW_MM, MIN_ROW_MM, type Row } from "./editorState";

const KINDS: Row["kind"][] = ["none", "internal", "external"];
const LINKS: Row["link"][] = ["none", "run1", "run2", "xray"];

type Props = {
  row: ERow | null; no: number; onChange: (patch: Partial<Row>) => void; onHeight: (mm: number | null) => void;
  onRemove: () => void; onDuplicate: () => void; onRegister: (name: string) => Promise<boolean>;
};

export function RowInspector({ row, no, onChange, onHeight, onRemove, onDuplicate, onRegister }: Props) {
  const [partName, setPartName] = useState<string | null>(null);
  if (!row) return <aside className="ce-right" aria-label={ce("ce.detail")}><h2>{ce("ce.detail")}</h2><p>{ce("ce.noSelection")}</p></aside>;
  const register = async () => {
    if (partName !== null && (await onRegister(partName))) setPartName(null);
  };
  return (
    <aside className="ce-right" aria-label={ce("ce.detail")} data-row-id={row.id}>
      <h2>{ce("ce.detail")}({ce("ce.rowNo", { no })})</h2>
      <label>{ce("ce.f.name")}<input value={row.name} maxLength={100} onChange={(e) => onChange({ name: e.target.value })} /></label>
      <label>{ce("ce.f.nameVi")}<input value={row.name_vi ?? ""} maxLength={200} onChange={(e) => onChange({ name_vi: e.target.value || null })} /></label>
      <label>{ce("ce.f.kind")}
        <select value={row.kind} onChange={(e) => onChange({ kind: e.target.value as Row["kind"] })}>
          {KINDS.map((k) => <option key={k} value={k}>{ce(`ce.kind.${k}`)}</option>)}
        </select>
      </label>
      <label>{ce("ce.f.procedure")}<textarea rows={5} value={row.procedure} maxLength={2000} onChange={(e) => onChange({ procedure: e.target.value })} /></label>
      <label className="ce-check"><input type="checkbox" checked={row.use_line} onChange={(e) => onChange({ use_line: e.target.checked })} />{ce("ce.f.useLine")}</label>
      <label>{ce("ce.f.link")}
        <select value={row.link} onChange={(e) => onChange({ link: e.target.value as Row["link"] })}>
          {LINKS.map((k) => <option key={k} value={k}>{ce(`ce.link.${k}`)}</option>)}
        </select>
      </label>
      <label>{ce("ce.height")}
        <input type="number" min={MIN_ROW_MM} max={MAX_ROW_MM} step={1} value={row.height_mm ?? ""} placeholder={ce("ce.heightDefault", { mm: DEFAULT_ROW_MM })}
          onChange={(e) => onHeight(e.target.value === "" ? null : Number(e.target.value))} />
      </label>
      <div className="ce-actions">
        {partName === null ? (
          <button type="button" className="admin-btn" onClick={() => setPartName(row.name)}>{ce("ce.registerPart")}</button>
        ) : (
          <span className="ce-register">
            <input aria-label={ce("ce.partName")} placeholder={ce("ce.partName")} autoFocus value={partName} maxLength={100} onChange={(e) => setPartName(e.target.value)} />
            <button type="button" className="admin-btn admin-primary" disabled={!partName.trim()} onClick={() => void register()}>{ce("ce.partRegister")}</button>
          </span>
        )}
        <button type="button" className="admin-btn" onClick={onDuplicate}>{ce("ce.duplicateRow")}</button>
        <button type="button" className="admin-btn" onClick={onRemove}>{ce("ce.removeRow")}</button>
      </div>
    </aside>
  );
}
