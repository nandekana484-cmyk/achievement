// 管理表の内容の「Excelから取り込む」の出し分け。config.toml の [admin] control_sheet_import_enabled(/api/admin/me が返す)が true のときだけ出す(既定は出さない)。
import { useEffect, useState } from "react";
import type { components } from "../../api/schema";
import { adminApi, useAdminCall } from "../adminApi";
import { ImportPanel } from "./ImportPanel";

type Me = components["schemas"]["AdminMeOut"];

/** /api/admin/me の応答から、取り込みを出すか。値が無い・読めないときは出さない。 */
export const importEnabledOf = (me: Pick<Me, "control_sheet_import_enabled"> | null | undefined): boolean => me?.control_sheet_import_enabled === true;

/** /api/admin/me を読んで、取り込みを出すか返す(読むまでは出さない)。 */
export function useImportEnabled(): boolean {
  const call = useAdminCall();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    void call(() => adminApi.GET("/api/admin/me")).then((r) => r.ok && setEnabled(importEnabledOf(r.data)));
  }, [call]);
  return enabled;
}

/** enabled が true のときだけ、取り込みの画面を出す。 */
export function ImportSection({ enabled, onApplied }: { enabled: boolean; onApplied: () => void }) {
  return enabled ? <ImportPanel onApplied={onApplied} /> : null;
}
