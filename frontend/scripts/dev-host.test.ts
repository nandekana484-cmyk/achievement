import { describe, expect, it } from "vitest";
import { devHost } from "../vite.config";

describe("開発用サーバー(npm run dev)の待ち受け", () => {
  it("既定は自分のPCの中(127.0.0.1)だけ", () => {
    expect(devHost({})).toBe("127.0.0.1");
    expect(devHost({ GENBA_DEV_HOST: "" })).toBe("127.0.0.1");
    expect(devHost({ GENBA_DEV_HOST: "0" })).toBe("127.0.0.1");
    expect(devHost({ GENBA_DEV_HOST: "true" })).toBe("127.0.0.1"); // 「1」のときだけ開く
  });

  it("GENBA_DEV_HOST=1 のときだけ、ネットワークに開く", () => {
    expect(devHost({ GENBA_DEV_HOST: "1" })).toBe(true);
  });
});
