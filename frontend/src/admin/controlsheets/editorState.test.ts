import { describe, expect, it } from "vitest";
import { MAX_HEIGHT_PX } from "../../print/idslips/controlSheetLayout";
import {
  blankRow, clampHeight, duplicateRow, fitStatus, initState, insertBelowSelected, insertRow, isDirty, markSaved, moveRow, payload, PX_PER_MM, redo, removeRow, select,
  setHeight, setManagerNo, toSheetRows, undo, updateRow,
} from "./editorState";

const row = (name: string) => ({ ...blankRow(), name });
const names = (s: ReturnType<typeof initState>) => s.present.rows.map((r) => r.name);
const make = (...n: string[]) => initState(n.map(row), "M");

describe("部品を入れる", () => {
  it("指定の位置に入れ、入れた行を選ぶ。入れたのは写し(元の部品を直しても変わらない)", () => {
    const part = { ...row("部品"), procedure: "元" };
    let s = insertRow(make("A", "B"), 1, part);
    expect(names(s)).toEqual(["A", "部品", "B"]);
    expect(s.selectedId).toBe(s.present.rows[1].id);
    part.procedure = "部品のほうを直した";
    expect(s.present.rows[1].procedure).toBe("元");
    s = updateRow(s, s.present.rows[1].id, { procedure: "行を直した" });
    expect(part.procedure).toBe("部品のほうを直した");
  });

  it("範囲の外の位置は最後に入れる。選んだ行の下に入れる(選んでいなければ最後)", () => {
    expect(names(insertRow(make("A"), 99, row("X")))).toEqual(["A", "X"]);
    const base = make("A", "B", "C");
    expect(names(insertBelowSelected(select(base, base.present.rows[0].id), row("X")))).toEqual(["A", "X", "B", "C"]);
    expect(names(insertBelowSelected(base, row("X")))).toEqual(["A", "B", "C", "X"]);
  });

  it("行の番号は並び順で振り直される", () => {
    const s = insertRow(make("A", "B"), 0, row("X"));
    expect(toSheetRows(s.present.rows).slice(0, 3).map((r) => [r.no, r.name])).toEqual([[1, "X"], [2, "A"], [3, "B"]]);
  });
});

describe("並べ替えと消す・写し", () => {
  it("行を別の行の位置へ動かす", () => {
    const s = make("A", "B", "C");
    const [a, , c] = s.present.rows;
    expect(names(moveRow(s, a.id, c.id))).toEqual(["B", "C", "A"]);
    expect(names(moveRow(s, c.id, a.id))).toEqual(["C", "A", "B"]);
    expect(moveRow(s, a.id, a.id)).toBe(s);
  });

  it("消す(選んでいた行なら選びを外す)。写しは、すぐ下に足して選ぶ", () => {
    let s = make("A", "B");
    const [a, b] = s.present.rows;
    s = duplicateRow(select(s, a.id), a.id);
    expect(names(s)).toEqual(["A", "A", "B"]);
    expect(s.present.rows[1].id).not.toBe(a.id);
    expect(s.selectedId).toBe(s.present.rows[1].id);
    s = removeRow(s, s.present.rows[1].id);
    expect(names(s)).toEqual(["A", "B"]);
    expect(s.selectedId).toBeNull();
    expect(names(removeRow(s, b.id))).toEqual(["A"]);
  });
});

describe("行の高さ(1mm 刻み、6〜60mm)", () => {
  it("最小と最大に収める。四捨五入して整数にする", () => {
    expect([clampHeight(2), clampHeight(6), clampHeight(12.4), clampHeight(12.6), clampHeight(60), clampHeight(99)]).toEqual([6, 6, 12, 13, 60, 60]);
  });

  it("高さを変える。空(null)は様式の既定の高さに戻す", () => {
    const s = make("A");
    const id = s.present.rows[0].id;
    expect(setHeight(s, id, 3).present.rows[0].height_mm).toBe(6);
    expect(setHeight(s, id, 100).present.rows[0].height_mm).toBe(60);
    expect(setHeight(setHeight(s, id, 20), id, null).present.rows[0].height_mm).toBeNull();
    expect(toSheetRows(s.present.rows)[0].heightMm).toBe(12.7); // 高さの無い行は既定
    expect(toSheetRows(setHeight(s, id, 20).present.rows)[0].heightMm).toBe(20);
    expect(setHeight(s, id, null)).toBe(s); // 変わらなければ何もしない
  });

  it("ドラッグの途中の高さ(preview)で描く", () => {
    const s = make("A");
    expect(toSheetRows(s.present.rows, { id: s.present.rows[0].id, mm: 33 })[0].heightMm).toBe(33);
  });
});

describe("印刷と同じ行: 8行に満たないときは空の行(斜線)が足される", () => {
  it("登録した行の下に、8行になるまで足す。足した行は編集できない(ghost)", () => {
    const rows = toSheetRows(make("A", "B").present.rows);
    expect(rows).toHaveLength(8);
    expect(rows.slice(2).every((r) => r.ghost && !r.useLine && r.heightMm === 12.7)).toBe(true);
    expect(toSheetRows(initState(Array.from({ length: 9 }, () => blankRow()), "").present.rows)).toHaveLength(9);
  });
});

describe("右の詳細の変更がすぐ中央に反映する", () => {
  it("直した項目が、中央に描く行(toSheetRows)にそのまま出る", () => {
    let s = make("A", "B");
    const id = s.present.rows[1].id;
    s = updateRow(s, id, { name: "直した工程名", name_vi: "vi", kind: "external", procedure: "直した作業要領", use_line: false });
    s = setHeight(s, id, 30);
    expect(toSheetRows(s.present.rows)[1]).toMatchObject({ name: "直した工程名", nameVi: "vi", kind: "external", procedure: "直した作業要領", useLine: false, heightMm: 30, no: 2 });
  });
});

describe("残りの高さとはみ出し", () => {
  it("上限(1ページに収まる高さ)までの残りを mm で出す。超えたらはみ出し", () => {
    expect(fitStatus(MAX_HEIGHT_PX - 10 * PX_PER_MM)).toEqual({ remainingMm: 10, over: false, overMm: 0 });
    expect(fitStatus(MAX_HEIGHT_PX)).toEqual({ remainingMm: 0, over: false, overMm: 0 });
    const over = fitStatus(MAX_HEIGHT_PX + 5.5 * PX_PER_MM);
    expect(over.over).toBe(true);
    expect(over.overMm).toBe(5.5);
    expect(over.remainingMm).toBe(0);
  });
});

describe("元に戻す・やり直す", () => {
  it("操作ごとに戻せる。新しい操作をするとやり直しは消える", () => {
    let s = make("A");
    s = insertRow(s, 1, row("B"));
    s = insertRow(s, 2, row("C"));
    expect(names(undo(s))).toEqual(["A", "B"]);
    expect(names(undo(undo(s)))).toEqual(["A"]);
    expect(names(redo(undo(undo(s))))).toEqual(["A", "B"]);
    const fresh = make("A");
    expect(undo(fresh)).toBe(fresh); // 戻すものが無ければ何もしない
    const back = undo(s);
    expect(names(redo(insertRow(back, 2, row("X"))))).toEqual(["A", "B", "X"]); // やり直しは空
  });

  it("続けて同じ項目を直している間は、元に戻すが1つにまとまる", () => {
    let s = make("A");
    const id = s.present.rows[0].id;
    for (const text of ["あ", "あい", "あいう"]) s = updateRow(s, id, { procedure: text });
    expect(s.present.rows[0].procedure).toBe("あいう");
    expect(undo(s).present.rows[0].procedure).toBe("");
    s = updateRow(s, id, { name: "別の項目" }); // 項目が変われば別の操作
    expect(undo(s).present.rows[0].procedure).toBe("あいう");
  });

  it("管理Noの変更も戻せる", () => {
    const s = setManagerNo(make("A"), "MP-9");
    expect(undo(s).present.manager_no).toBe("M");
  });

  it("消えた行を選んでいても、戻したあとの選びは行があるときだけ", () => {
    const s0 = make("A");
    const s1 = insertRow(s0, 1, row("B"));
    expect(undo(s1).selectedId).toBeNull();
  });
});

describe("保存していない変更", () => {
  it("開いたときと同じなら変更なし。直すと変更あり。保存したら変更なし。戻して同じになれば変更なし", () => {
    let s = make("A");
    expect(isDirty(s)).toBe(false);
    s = updateRow(s, s.present.rows[0].id, { name: "B" });
    expect(isDirty(s)).toBe(true);
    expect(isDirty(markSaved(s))).toBe(false);
    expect(isDirty(undo(s))).toBe(false);
  });

  it("新しく作る(コピーして始める)ときは、開いた直後から保存していない変更あり", () => {
    expect(isDirty(initState([blankRow()], "", true))).toBe(true);
  });

  it("保存する形は id を外したもの", () => {
    const body = payload(setManagerNo(make("A"), " MP-1 "));
    expect(body.manager_no).toBe("MP-1");
    expect(body.rows[0]).not.toHaveProperty("id");
    expect(body.rows[0]).toMatchObject({ name: "A", height_mm: null });
  });
});
