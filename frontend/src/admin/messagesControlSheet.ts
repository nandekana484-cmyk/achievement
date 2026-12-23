// 管理画面「管理表の内容」(K社製品ロット管理票のファイルNo.ごとの内容)の文言(日本語だけ)。詳細: docs/design/control-sheet.md
import { format, type Params } from "../i18n/translate";

const text = {
  "menu.controlSheets": "管理表の内容",
  "cs.title": "管理表の内容",
  "cs.note": "K社製品ロット管理票(識別票の5つ目)の、ファイルNo.ごとの内容です。管理No と工程の行(工程名・区分・作業要領・ライン名の欄・将来の自動入力の対応)を登録します。印刷のとき、この内容で表を作ります。保存のたびに版が増え、前の版も見られます(消えません)。",
  "cs.newTitle": "新しく作る(始め方を選ぶ)",
  "cs.fileNo": "ファイルNo.",
  "cs.copyFrom": "コピー元",
  "cs.copyNone": "空の8行から始める",
  "cs.create": "編集の画面を開く",
  "cs.loading": "読み込んでいます…",
  "cs.search": "ファイルNo.・製品名で検索",
  "cs.onlyUnregistered": "未登録だけ",
  "cs.needFileNo": "ファイルNo.を入れてください",
  "cs.col.fileNo": "ファイルNo.",
  "cs.col.product": "製品名(今の計画)",
  "cs.col.state": "状態",
  "cs.col.manager": "管理No",
  "cs.col.rows": "行数",
  "cs.col.version": "版",
  "cs.col.savedBy": "最後に直した人",
  "cs.col.savedAt": "日時",
  "cs.registered": "登録済み",
  "cs.unregistered": "未登録(今の計画にある)",
  "cs.edit": "編集",
  "cs.register": "登録する",
  "cs.rows": "工程の行(上から順。行の番号は印刷のときに1から振ります。工程名も作業要領も空の行は、手で書く行になります)",
  "cs.kind.none": "なし",
  "cs.kind.internal": "社内",
  "cs.kind.external": "社外",
  "cs.link.none": "なし",
  "cs.link.run1": "1回目",
  "cs.link.run2": "2回目",
  "cs.link.xray": "X線検査",
  "cs.empty": "登録済みのファイルNo.も、今の計画のファイルNo.もありません",
} as const;

export type ControlSheetKey = keyof typeof text;

/** 「管理表の内容」の文言。 */
export function ct(key: ControlSheetKey, params?: Params): string {
  return format(text[key], params);
}
