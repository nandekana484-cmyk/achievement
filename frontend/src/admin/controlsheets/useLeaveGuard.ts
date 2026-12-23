// 保存していない変更があるときに、画面を離れようとしたら確認を出す(ブラウザの再読み込み・閉じる、管理画面のメニューなどのリンク)。
// この画面は BrowserRouter(データルーターではない)なので、リンクのクリックを先に受けて確かめる。
import { useEffect } from "react";
import { ce } from "../messagesCsEditor";

export function useLeaveGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest?.("a[href]");
      if (!link || (link as HTMLAnchorElement).target === "_blank") return;
      if (!window.confirm(ce("ce.confirmLeave"))) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true); // 捕まえる段階で受けて、リンクの移動より先に確かめる
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", click, true); };
  }, [dirty]);
}
