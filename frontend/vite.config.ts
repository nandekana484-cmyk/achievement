import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";

// 開発用サーバー(npm run dev)は、既定では自分のPCの中(127.0.0.1)だけで待つ。タブレットなどから見たいときだけ、環境変数 GENBA_DEV_HOST=1 でネットワークに開く。
// ネットワークに開くと、IPアドレスの制限は効かない(本番の 8000 番だけに効く)ので、起動のログで知らせる。詳細: docs/design/packaging.md(開発用サーバーとタブレットでの確認)
export const devHost = (env: Record<string, string | undefined> = process.env): true | string => (env.GENBA_DEV_HOST === "1" ? true : "127.0.0.1");

const warnWhenExposed: PluginOption = {
  name: "genba-warn-exposed-dev-server",
  configureServer(server) {
    server.httpServer?.once("listening", () => {
      if (devHost() === true) server.config.logger.warn("開発用サーバーをネットワークに公開しています(IP制限は効きません)。必要がなくなったら止めてください", { timestamp: true });
    });
  },
};

// 開発中は /api をバックエンド(uvicorn, 8000番)へ転送する。
// 本番はビルドした dist をFastAPIが配信するので、この設定は使われない。
export default defineConfig({
  plugins: [react(), warnWhenExposed],
  server: {
    host: devHost(),
    port: 5173,
    proxy: { "/api": "http://localhost:8000" },
  },
});
