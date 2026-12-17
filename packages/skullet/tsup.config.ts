import { defineConfig, type Options } from "tsup";
import type { PluginBuild } from "esbuild";
import { readdirSync } from "fs";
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

// Keep each module separate in ESM so bundlers tree-shake unused features without breaking shared singletons
const coreEsmPlugin = {
  name: "core-esm",
  setup(build: PluginBuild) {
    build.onResolve({ filter: /^\.\// }, (args) => {
      if (args.kind === "entry-point") return undefined;
      const rootEntry = /\/index(\.browser)?\.ts$/.test(args.importer);
      return {
        path: `${rootEntry ? "./lib/" : "./"}${args.path.slice(2)}.mjs`,
        external: true,
      };
    });
  },
};

const wrapperEsmPlugin = {
  name: "wrapper-esm",
  setup(build: PluginBuild) {
    build.onResolve({ filter: /^\.\.\/lib$/ }, () => ({
      path: "skullet",
      external: true,
    }));
    build.onResolve({ filter: /^\.\// }, (args) => {
      if (args.kind === "entry-point") return undefined;
      return { path: `${args.path}.mjs`, external: true };
    });
  },
};

const entries = (dir: string, outPrefix: string, exclude: string[] = []) =>
  Object.fromEntries(
    readdirSync(resolve("src", dir))
      .filter(
        (file) =>
          /\.(ts|tsx)$/.test(file) &&
          !file.endsWith(".d.ts") &&
          !exclude.includes(file),
      )
      .map((file) => [
        `${outPrefix}${file.replace(/\.(ts|tsx)$/, "")}`,
        `src/${dir}/${file}`,
      ]),
  );

export default defineConfig((options) => {
  const minify = !options.watch;
  const configs: Options[] = [
    // Core ESM
    {
      entry: {
        index: "src/lib/index.ts",
        "index.browser": "src/lib/index.browser.ts",
        ...entries("lib", "lib/", ["boot.ts", "index.ts", "index.browser.ts"]),
      },
      format: ["esm"],
      // One runtime, two sets of types: the public surface, and everything the wrappers use
      dts: {
        entry: { index: "src/index.ts", internal: "src/lib/index.ts" },
      },
      clean: true,
      target: "es2022",
      esbuildPlugins: [coreEsmPlugin],
      minify,
    },
    // Core CJS
    {
      entry: {
        index: "src/lib/index.ts",
        "index.browser": "src/lib/index.browser.ts",
      },
      format: ["cjs"],
      dts: {
        entry: { index: "src/index.ts", internal: "src/lib/index.ts" },
      },
      target: "es2022",
      treeshake: true,
      minify,
    },
    // React ESM
    {
      entry: entries("react", "react/"),
      format: ["esm"],
      dts: {
        entry: { "react/index": "src/react/index.ts" },
      },
      target: "es2022",
      // No rollup treeshake pass — it strips the "use client" directive
      external: ["react", "react/jsx-runtime"],
      esbuildPlugins: [wrapperEsmPlugin],
      minify,
    },
    // React CJS
    {
      entry: {
        "react/index": "src/react/index.ts",
      },
      format: ["cjs"],
      dts: true,
      target: "es2022",
      external: ["react", "react/jsx-runtime"],
      esbuildPlugins: [aliasCorePlugin],
      minify,
      banner: { js: '"use client";' },
    },
    // Vue ESM
    {
      entry: entries("vue", "vue/", ["types.ts"]),
      format: ["esm"],
      dts: {
        entry: { "vue/index": "src/vue/index.ts" },
      },
      target: "es2022",
      external: ["vue", "#vue-server"],
      esbuildPlugins: [wrapperEsmPlugin],
      minify,
    },
    // Vue CJS
    {
      entry: {
        "vue/index": "src/vue/index.ts",
      },
      format: ["cjs"],
      dts: true,
      target: "es2022",
      treeshake: true,
      external: ["vue", "#vue-server"],
      esbuildPlugins: [aliasCorePlugin],
      minify,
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
      minify,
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
