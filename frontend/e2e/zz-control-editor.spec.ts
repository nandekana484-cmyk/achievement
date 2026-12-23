// 管理表の内容の編集の画面(AD-29): 印刷と同じ見た目の上で、部品をドラッグして入れ、並べ替え、行の高さをドラッグで変え、保存して、識別票のページで印刷すると同じ並びと高さで出る。
// ファイルNo. 0960(ラインK)を使う。0722・0800・0915・0930・0940・1000 は ほかの spec が使うので触らない。
import { expect, type Locator, type Page, test } from "@playwright/test";
import { pdfPageCount } from "./pdf";

const SCREENS = "test-results/screens";
const FILE = "0960";
const MM = 96 / 25.4;
const H = { "X-Genba-Admin": "1" };

test.use({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 1 });

async function drag(page: Page, from: Locator, to: Locator, opts: { offsetY?: number; release?: boolean } = {}) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const sx = a.x + a.width / 2, sy = a.y + a.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 8, sy + 8, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + (opts.offsetY ?? 0), { steps: 15 });
  if (opts.release !== false) await page.mouse.up();
}

const rows = (page: Page) => page.locator(".ce-paper .ce-row");
const rowNames = (page: Page) => rows(page).evaluateAll((all) => all.map((r) => r.querySelector(".sk-name b")?.textContent ?? ""));
const heightsMm = (page: Page) => rows(page).evaluateAll((all, k) => all.map((r) => Math.round((r.getBoundingClientRect().height / k) * 10) / 10), MM);
const part = (page: Page, name: string) => page.locator(".ce-card", { hasText: name }).first();

async function openEditor(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("作業者ID").fill("a001");
  await page.getByLabel("パスワード").fill("e2e-admin-pass");
  await page.getByRole("button", { name: "ログイン" }).click();
  await page.getByRole("link", { name: "管理表の内容" }).click();
  await page.getByLabel("ファイルNo.", { exact: true }).fill(FILE);
  await page.getByRole("button", { name: "編集の画面を開く" }).click();
  await expect(page.getByRole("heading", { name: `ファイルNo. ${FILE} の管理表の内容(編集)` })).toBeVisible();
}

test("77 新しく作る(空の8行から)→ 部品をドラッグして入れる → 並べ替え → 高さをドラッグで変える → 保存", async ({ page }) => {
  await openEditor(page);
  await expect(rows(page)).toHaveCount(8); // 空の8行から始める
  await expect(page.locator(".ce-dirty")).toBeVisible(); // 新しく作るので、保存していない変更あり
  await expect(page.getByRole("status").filter({ hasText: "A4の1ページに収まるまで、あと" })).toBeVisible();
  await page.screenshot({ path: `${SCREENS}/77-editor-overview.png` });

  // 部品(様式の例)をドラッグして、3行目の位置に入れる(途中のスクリーンショット)
  await drag(page, part(page, "SMT-1(例)"), rows(page).nth(2), { release: false });
  await expect(page.locator(".ce-over").first()).toBeVisible(); // 入れる位置の線
  await page.screenshot({ path: `${SCREENS}/79-editor-dragging.png` });
  await page.mouse.up();
  await expect(rows(page)).toHaveCount(9);
  expect((await rowNames(page))[2]).toBe("SMT-1(リフロー)");
  await expect(rows(page).nth(2)).toHaveClass(/ce-selected/); // 入れた行を選ぶ
  await expect(page.getByLabel("工程名(日本語)")).toHaveValue("SMT-1(リフロー)");

  // ダブルクリックで、選んだ行の下に入れる
  await part(page, "X線検査(例)").dblclick();
  await expect(rows(page)).toHaveCount(10);
  expect((await rowNames(page)).slice(2, 4)).toEqual(["SMT-1(リフロー)", "X線検査"]);

  // 並べ替え: 4行目のつまみを3行目の上へ
  await drag(page, page.getByRole("button", { name: "4 行目を並べ替える" }), rows(page).nth(2), { offsetY: -8 });
  await expect.poll(async () => (await rowNames(page)).slice(2, 4)).toEqual(["X線検査", "SMT-1(リフロー)"]);
  await expect(page.locator(".ce-paper .ce-row .sk-no").nth(2)).toContainText("3"); // 行の番号は並び順で振り直す

  // 右の詳細で直すと、すぐ中央に反映する
  await rows(page).nth(2).click();
  await page.getByLabel("作業要領・注意点").fill("ロケーション\n検査数 5 枚\n追加の注意");
  await expect(rows(page).nth(2).locator(".sk-proc")).toContainText("追加の注意");
  await page.getByLabel("区分").selectOption("external");
  await expect(rows(page).nth(2).locator(".sk-kind")).toContainText("社外");
  await page.screenshot({ path: `${SCREENS}/78-editor-selected.png` });

  // 行の高さ: 境目をドラッグ(1mm 刻み)。1行目を 40px(約 10.6mm)広げる
  const before = (await heightsMm(page))[0];
  expect(before).toBeCloseTo(12.7, 0);
  const handle = page.getByRole("separator", { name: "1 行目の高さを変える" });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + box.height / 2 + 40, { steps: 10 });
  await page.mouse.up();
  await rows(page).nth(0).click();
  await expect(page.getByLabel("行の高さ(mm。6〜60)")).toHaveValue("23"); // 12.7 + 10.6 → 23(1mm 刻み)
  expect((await heightsMm(page))[0]).toBeCloseTo(23, 0);
  // 数でも入れられる。最小 6、最大 60
  await page.getByLabel("行の高さ(mm。6〜60)").fill("2");
  await expect.poll(async () => (await heightsMm(page))[0]).toBeCloseTo(6, 0);
  await page.getByLabel("行の高さ(mm。6〜60)").fill("99");
  await expect.poll(async () => (await heightsMm(page))[0]).toBeCloseTo(60, 0);
  await page.getByLabel("行の高さ(mm。6〜60)").fill("23");

  // 末尾の空の行2つを消して8行にし、下の2行を低くして、A4の1ページに収める(1行目を広げたぶん)
  for (let i = 0; i < 2; i += 1) {
    await rows(page).nth(8 - i).click();
    await page.getByRole("button", { name: "この行を消す" }).click();
  }
  await expect(rows(page)).toHaveCount(8);
  for (const i of [6, 7]) {
    await rows(page).nth(i).click();
    await page.getByLabel("行の高さ(mm。6〜60)").fill("6");
  }
  await expect(page.locator(".ce-fit")).toHaveAttribute("data-over", "0");

  // 管理Noは見た目の上の場所をクリックして直す
  await page.getByRole("button", { name: "管理No(クリックして直す)" }).click();
  await page.getByRole("textbox", { name: "管理No(クリックして直す)" }).fill("MP-E2E");
  await page.keyboard.press("Enter");

  // 元に戻す・やり直す(Ctrl+Z / Ctrl+Y)
  await page.locator(".ce-center").click({ position: { x: 2, y: 2 } }); // 入力欄の外
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("button", { name: "管理No(クリックして直す)" })).not.toContainText("MP-E2E");
  await page.keyboard.press("Control+y");
  await expect(page.getByRole("button", { name: "管理No(クリックして直す)" })).toContainText("MP-E2E");

  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("status").filter({ hasText: "保存しました(版 1)" })).toBeVisible();
  await expect(page.locator(".ce-clean")).toBeVisible();
  const saved = await (await page.request.get(`/api/admin/control-sheets/${FILE}`, { headers: H })).json();
  expect(saved.manager_no).toBe("MP-E2E");
  expect(saved.rows[0].height_mm).toBe(23);
  expect(saved.rows.slice(2, 4).map((r: { name: string }) => r.name)).toEqual(["X線検査", "SMT-1(リフロー)"]);
});

test("78 保存した内容を識別票のページで印刷すると、同じ並びと高さで出る", async ({ page }) => {
  const saved = await (await page.request.post("/api/admin/login", { data: { worker_id: "A001", password: "e2e-admin-pass" }, headers: H })).status();
  expect(saved).toBe(200);
  const content = await (await page.request.get(`/api/admin/control-sheets/${FILE}`, { headers: H })).json();
  const board = await (await page.request.get("/api/lines/K/board", { params: { date: "2026-10-22" } })).json();
  const kno = board.plans.find((p: { plan: { kitting_no: string } }) => p.plan.kitting_no.startsWith(`${FILE}-1-`))?.plan.kitting_no;
  expect(kno, "ラインKに 0960 の計画").toBeTruthy();
  await page.addInitScript(() => { window.print = () => undefined; });
  await page.goto(`/field/print/id-slips/${kno}`);
  for (const k of ["1 基板製品ロット現品票", "2 バーコード印字 完了", "3 1回目完了済み", "4 バーコード照合用"]) await page.getByRole("checkbox", { name: k }).setChecked(false);
  await page.getByRole("checkbox", { name: "5 管理表(A4縦)" }).setChecked(true);
  await page.getByRole("row", { name: "5 管理表(A4縦)" }).getByRole("button", { name: "この種類を印刷" }).click();
  await page.emulateMedia({ media: "print" });
  const sheet = page.locator(".idslip-group.is-printing .sk").first();
  await expect(sheet).toHaveAttribute("data-level", "0"); // 収まるので、保存した高さのまま
  const printed = await sheet.locator(".sk-row").evaluateAll((all, k) => all.map((r) => ({ name: r.querySelector(".sk-name b")?.textContent ?? "", mm: Math.round((r.getBoundingClientRect().height / k) * 10) / 10 })), MM);
  expect(printed.map((r) => r.name)).toEqual(content.rows.map((r: { name: string }) => r.name).concat(Array(Math.max(0, 8 - content.rows.length)).fill("")));
  content.rows.forEach((r: { height_mm: number | null }, i: number) => expect(printed[i].mm).toBeCloseTo(r.height_mm ?? 12.7, 0)); // 保存した高さ(なければ既定)
  await expect(sheet.locator(".sk-manager-value")).toHaveText("MP-E2E");
  expect(pdfPageCount(await page.pdf({ preferCSSPageSize: true }))).toBe(1);
  await page.emulateMedia({ media: "screen" });
  await page.locator(".idslip-group[data-kind='5'] .slip-frame").first().screenshot({ path: `${SCREENS}/81-editor-printed.png` });
});

test("79 はみ出したら赤く出す(保存は止めない)。部品の登録・名前の変更・消す。保存していないとき離れる確認。版の食い違いは保存しない", async ({ page }) => {
  await openEditor(page); // 保存済みの 0960 を開く
  await expect(page.locator(".ce-clean")).toBeVisible();
  await rows(page).nth(0).click();
  for (const i of [0, 1, 4]) {
    await rows(page).nth(i).click();
    await page.getByLabel("行の高さ(mm。6〜60)").fill("60");
  }
  const fit = page.locator(".ce-fit");
  await expect(fit).toHaveAttribute("data-over", "1"); // はみ出し
  await expect(fit).toContainText("はみ出し");
  await page.screenshot({ path: `${SCREENS}/80-editor-overflow.png` });
  await page.getByRole("button", { name: "保存する" }).click(); // はみ出していても保存できる
  await expect(page.getByRole("status").filter({ hasText: "保存しました(版 2)" })).toBeVisible();

  // 部品の登録 → 名前の変更 → 消す
  await rows(page).nth(2).click();
  await page.getByRole("button", { name: "この行を部品に登録" }).click();
  await page.getByRole("textbox", { name: "部品の名前" }).fill("E2Eの部品");
  await page.getByRole("button", { name: "登録", exact: true }).click();
  await expect(part(page, "E2Eの部品")).toBeVisible();
  await part(page, "E2Eの部品").getByRole("button", { name: "名前を変える" }).click();
  await part(page, "E2Eの部品").getByRole("textbox", { name: "部品の名前" }).fill("E2Eの部品2");
  await part(page, "E2Eの部品").getByRole("button", { name: "登録", exact: true }).click();
  await expect(part(page, "E2Eの部品2")).toBeVisible();
  await part(page, "E2Eの部品2").getByRole("button", { name: "消す" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "消す" }).click();
  await expect(page.locator(".ce-card", { hasText: "E2Eの部品2" })).toHaveCount(0);
  expect(await rowNames(page)).toContain("SMT-1(リフロー)"); // 部品を消しても、入れた行は変わらない

  // 使われている行(登録済みの全ファイルNo.の行)
  await page.getByRole("tab", { name: "使われている行" }).click();
  await expect(page.locator(".ce-card", { hasText: "SMT-1(リフロー)" }).first()).toContainText("件のファイルNo.で使用");

  // 保存していない変更があるときに離れようとすると、確認を出す
  await rows(page).nth(0).click();
  await page.getByLabel("工程名(日本語)").fill("離れる前の変更");
  let asked = 0;
  page.once("dialog", (d) => { asked += 1; void d.dismiss(); });
  await page.getByRole("button", { name: "一覧に戻る" }).click();
  expect(asked).toBe(1);
  await expect(page.getByRole("heading", { name: `ファイルNo. ${FILE} の管理表の内容(編集)` })).toBeVisible(); // 離れない

  // 開いたあとに別の人が保存した → 保存せずに知らせる(409)
  const current = await (await page.request.get(`/api/admin/control-sheets/${FILE}`, { headers: H })).json();
  const other = await page.request.put(`/api/admin/control-sheets/${FILE}`, { data: { manager_no: "別の人", rows: current.rows }, headers: H });
  expect(other.status()).toBe(200);
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "開いたあとに別の人が保存しました" })).toBeVisible();
  const after = await (await page.request.get(`/api/admin/control-sheets/${FILE}`, { headers: H })).json();
  expect(after.manager_no).toBe("別の人"); // こちらの変更は保存されていない
  expect(after.rows[0].name).not.toBe("離れる前の変更");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "一覧に戻る" }).click();
  await expect(page.getByRole("table", { name: "管理表の内容" })).toBeVisible();
});
