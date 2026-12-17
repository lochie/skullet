import { execFileSync } from "child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { build as esbuild } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "../../..");

/** Builds the package into a temp consumer directory so dist tests never touch the workspace's own dist. */
export function buildDistFixture() {
  const workDir = mkdtempSync(join(tmpdir(), "skullet-bundle-"));
  const pkgDir = join(workDir, "node_modules", "skullet");
  const distDir = join(pkgDir, "dist");
  mkdirSync(pkgDir, { recursive: true });
  cpSync(join(pkgRoot, "package.json"), join(pkgDir, "package.json"));
  cpSync(
    join(pkgRoot, "server.browser.mjs"),
    join(pkgDir, "server.browser.mjs"),
  );
  symlinkSync(
    join(pkgRoot, "node_modules", "react"),
    join(workDir, "node_modules", "react"),
  );
  symlinkSync(
    join(pkgRoot, "node_modules", "vue"),
    join(workDir, "node_modules", "vue"),
  );
  writeFileSync(
    join(workDir, "package.json"),
    JSON.stringify({ name: "consumer", type: "module", private: true }),
  );

  execFileSync(
    join(pkgRoot, "node_modules", ".bin", "tsup"),
    ["--no-dts", "--silent", "--out-dir", distDir],
    { cwd: pkgRoot, stdio: "pipe" },
  );

  return {
    async bundle(name, code, platform = "browser") {
      const entry = join(workDir, `${name}.mjs`);
      writeFileSync(entry, code);
      const result = await esbuild({
        entryPoints: [entry],
        bundle: true,
        format: "esm",
        platform,
        conditions:
          platform === "node" ? ["node"] : ["browser", "module", "import"],
        external: ["react", "react/jsx-runtime", "react-dom", "vue", "svelte"],
        minify: true,
        define: { "process.env.NODE_ENV": '"production"' },
        write: false,
      });
      return {
        code: result.outputFiles[0].text,
        warnings: result.warnings.map((warning) => warning.text),
      };
    },
    importDist(relativePath) {
      return import(pathToFileURL(join(distDir, relativePath)).href);
    },
    cleanup() {
      rmSync(workDir, { recursive: true, force: true });
    },
  };
}
