import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import path from "path";

export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: {
      "skullet/solid": path.resolve(
        __dirname,
        "../../packages/skullet/src/solid",
      ),
    },
    dedupe: ["solid-js", "@solidjs/web"],
  },
});
