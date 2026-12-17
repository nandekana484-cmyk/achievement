// 編集の画面の見本の値(グレーで出す)。計画の値(製品名、ロットNo.、当ロット数)は、印刷のときに計画から入る。
import type { IdSlip } from "../../print/idslips/idSlipLogic";
import { ce } from "../messagesCsEditor";

/** ファイルNo.の表示(数字だけなら先頭の0を外す。識別票と同じ規則 = backend domain/id_slip.py の display_file_no)。 */
export const displayFileNo = (fileNo: string): string => (/^\d+$/.test(fileNo) ? fileNo.replace(/^0+/, "") || "0" : fileNo);

export function sampleSlip(fileNo: string, managerNo: string): IdSlip {
  return {
    kitting_no: ce("ce.sampleKitting"), line_code: "", run_no: 1, file_no: displayFileNo(fileNo), suf: `SUF-${fileNo}`, product_name: ce("ce.sampleProduct"),
    lots: [{ lot_no: "LOT-0001", order_qty: 1000, planned_qty: 300 }], lot_list: "LOT-0001",
    control_sheet: { registered: true, manager_no: managerNo, rows: [] },
  };
}
