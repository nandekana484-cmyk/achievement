// 自前の符号(code39.ts の encodeCode39)が、Code 39 の規格の表(各文字 = 9本の bar/space、太い w か細い n)と一致すること。
// 表はこのファイルに自分で書いた(JsBarcode には頼らない)。比 3:1、文字の間のすきまは細い白 1本分。
import { describe, expect, it } from "vitest";
import { encodeCode39 } from "./code39";

const TABLE: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn",
  "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "$": "nwnwnwnnn", "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn", "*": "nwnnwnwnn",
};

/** 表から期待する 0/1 の列を作る。 */
function expected(value: string): string {
  return [...`*${value}*`].map((c) => [...TABLE[c]].map((e, i) => (i % 2 === 0 ? "1" : "0").repeat(e === "w" ? 3 : 1)).join("")).join("0");
}

/** 0/1 の列を、同じ値の連なりの長さ(細い = 1、太い = 3)に直す。 */
function runs(data: string): number[] {
  return [...data.matchAll(/1+|0+/g)].map((m) => m[0].length);
}

describe("自前の Code 39 の符号が規格の表と一致する", () => {
  const values = ["SUF-0722", "722", "0722-2-L-250512-01", "123456-", "A1.2", "116713-2", "A B$/+%", "0", "Z"];
  it.each(values)("%s: バーとすきまの並びが表のとおり", (v) => {
    expect(encodeCode39(v)).toBe(expected(v));
  });

  it.each(values)("%s: バーとすきまの幅は細い(1)か太い(3)だけで、1文字に 9 本(文字の間のすきまを除く)", (v) => {
    const r = runs(encodeCode39(v) as string);
    expect(r.every((n) => n === 1 || n === 3)).toBe(true);
    expect(r.length).toBe((v.length + 2) * 10 - 1); // 1文字 = 9本 + 文字の間の白 1本
    expect(r.filter((_, i) => i % 10 !== 9).length).toBe((v.length + 2) * 9);
  });

  it("表の1文字は、9本のうち太いのが 3本(Code 39 の名前の由来)", () => {
    for (const [c, p] of Object.entries(TABLE)) expect([...p].filter((e) => e === "w").length, c).toBe(3);
  });

  it("始まりと終わりは * (nwnnwnwnn = 100010111011101)", () => {
    for (const v of ["SUF-0722", "722", "A1.2"]) {
      const d = encodeCode39(v) as string;
      expect(d.startsWith("100010111011101")).toBe(true);
      expect(d.endsWith("100010111011101")).toBe(true);
    }
    expect(expected("")).toBe("100010111011101" + "0" + "100010111011101");
  });

  it("表の全文字が符号にできる(表と一致)", () => {
    for (const c of Object.keys(TABLE).filter((k) => k !== "*")) expect(encodeCode39(c), c).toBe(expected(c));
  });
});
