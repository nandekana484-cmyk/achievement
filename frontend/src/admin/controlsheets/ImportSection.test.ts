import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ImportSection, importEnabledOf } from "./ImportSection";

const render = (enabled: boolean) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ImportSection, { enabled, onApplied: () => undefined })));

describe("Excel取り込みの出し分け(/api/admin/me の control_sheet_import_enabled)", () => {
  it("false のときは「Excelから取り込む」を出さない", () => {
    const html = render(importEnabledOf({ control_sheet_import_enabled: false }));
    expect(html).toBe("");
    expect(html).not.toContain("Excelから取り込む");
  });

  it("true のときは「Excelから取り込む」を出す", () => {
    const html = render(importEnabledOf({ control_sheet_import_enabled: true }));
    expect(html).toContain("Excelから取り込む");
    expect(html).toContain("ブックを選ぶ");
  });

  it("まだ読んでいない・値が無いときは出さない", () => {
    expect(importEnabledOf(null)).toBe(false);
    expect(importEnabledOf(undefined)).toBe(false);
    expect(importEnabledOf({} as { control_sheet_import_enabled: boolean })).toBe(false);
  });
});
