import { defineConfig, type Options } from "tsup";
import type { PluginBuild } from "esbuild";
import { resolve } from "path";

const aliasCorePlugin = {
  name: "alias-core",
  setup(build: PluginBuild) {
    build.onResolve({ filter: /^\.\.\/lib$/ }, () => ({
      path: "skullet",
      external: true,
    }));
  },
};

const browserInlinePlugin = {
  name: "browser-inline",
  setup(build: PluginBuild) {
    build.onResolve({ filter: /^\.\/inline\.generated$/ }, () => ({
      path: resolve("src/lib/inline.browser.ts"),
    }));
  },
};

export default defineConfig((options) => {
  const configs: Options[] = [
    // Core
    {
      entry: {
        index: "src/lib/index.ts",
      },
      format: ["cjs", "esm"],
      // One runtime, two sets of types: the public surface, and everything the wrappers use
      dts: {
        entry: { index: "src/index.ts", internal: "src/lib/index.ts" },
      },
      clean: true,
      target: "es2022",
      treeshake: true,
      minify: !options.watch,
    },
    // Core for browser bundles, without the inline script
    {
      entry: {
        "index.browser": "src/lib/index.ts",
      },
      format: ["cjs", "esm"],
      target: "es2022",
      treeshake: true,
      esbuildPlugins: [browserInlinePlugin],
      minify: !options.watch,
    },
    // React
    {
      entry: {
        "react/index": "src/react/index.ts",
      },
      format: ["cjs", "esm"],
      dts: true,
      target: "es2022",
      // No rollup treeshake pass — it strips the "use client" banner
      external: ["react", "react/jsx-runtime"],
      esbuildPlugins: [aliasCorePlugin],
      minify: !options.watch,
      banner: { js: '"use client";' },
    },
    // Vue
    {
      entry: {
        "vue/index": "src/vue/index.ts",
      },
      format: ["cjs", "esm"],
      dts: true,
      target: "es2022",
      treeshake: true,
      external: ["vue", "#vue-server"],
      esbuildPlugins: [aliasCorePlugin],
      minify: !options.watch,
    },
    // Custom element
    {
      entry: {
        "element/index": "src/element/index.ts",
      },
      format: ["cjs", "esm"],
      dts: true,
      target: "es2022",
      treeshake: true,
      esbuildPlugins: [aliasCorePlugin],
      minify: !options.watch,
    },
    // Svelte - DTS build (from types.ts only)
    {
      entry: {
        "svelte/index": "src/svelte/types.ts",
      },
      format: ["cjs", "esm"],
      dts: {
        only: true,
      },
      external: ["svelte"],
    },
  ];

  return configs;
});
