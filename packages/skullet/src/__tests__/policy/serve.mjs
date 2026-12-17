import { build } from "esbuild";
import { readFileSync } from "fs";
import { createServer } from "http";
import { createRequire } from "module";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { compile } from "svelte/compiler";

// As in app.ts
const NONCE = "r4nd0m";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const site = resolve(here, "../../../../../site");

export const FRAMEWORKS = {
  "react 18": "react",
  "react 19": "react",
  vue: "vue",
  svelte: "svelte",
  vanilla: "vanilla",
  element: "element",
};

const svelte = (generate, dev) => ({
  name: "svelte",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
      contents: compile(readFileSync(path, "utf8"), {
        filename: path,
        generate,
        dev,
      }).js.code,
      resolveDir: dirname(path),
    }));
  },
});

// The site is on React 19, the library's own tests on 18
const react19 = {
  name: "react-19",
  setup(build) {
    build.onResolve({ filter: /^react(-dom)?($|\/)/ }, ({ path }) => ({
      path: require.resolve(path, { paths: [site] }),
    }));
  },
};

// As a browser's bundle is: without the inline script
const browserInline = {
  name: "browser-inline",
  setup(build) {
    build.onResolve({ filter: /^\.\/inline\.generated$/ }, () => ({
      path: resolve(here, "../../lib/inline.browser.ts"),
    }));
  },
};

const bundles = new Map();

function bundle(framework, server, dev) {
  const key = `${framework} ${server} ${dev}`;
  const entry = resolve(here, FRAMEWORKS[framework]);
  if (!bundles.has(key)) {
    const made = build({
      entryPoints: [
        server
          ? `${entry}.server.${framework.startsWith("react") ? "tsx" : "ts"}`
          : resolve(here, "client.ts"),
      ],
      alias: { app: entry },
      bundle: true,
      write: false,
      jsx: "automatic",
      format: server ? "cjs" : "iife",
      platform: server ? "node" : "browser",
      define: {
        "process.env.NODE_ENV": dev ? `"development"` : `"production"`,
        __VUE_OPTIONS_API__: "true",
        __VUE_PROD_DEVTOOLS__: "false",
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "true",
      },
      logLevel: "error",
      plugins: [
        svelte(server ? "server" : "client", dev),
        ...(framework === "react 19" ? [react19] : []),
        ...(server ? [] : [browserInline]),
      ],
    });
    bundles.set(
      key,
      made.then(({ outputFiles }) => outputFiles[0].text),
    );
  }
  return bundles.get(key);
}

/** Svelte's server render of `file`, beside this one, given its props. */
export async function svelteServer(file) {
  const { outputFiles } = await build({
    stdin: {
      contents: `import { render } from "svelte/server"; import Page from ${JSON.stringify(file)}; export const go = (props) => render(Page, { props }).body;`,
      resolveDir: here,
    },
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    plugins: [svelte("server", false)],
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(
    module,
    module.exports,
    require,
  );
  return module.exports.go;
}

/** Serves the app under a real policy header and hands `drive` its page; what the policy blocked and what went wrong come back with the result. */
export async function underPolicy(
  browser,
  { framework, policy, options, server = false, css = false, body },
  drive,
) {
  const script = await bundle(framework, false, server);
  let html = "";
  if (server) {
    const module = { exports: {} };
    const code = await bundle(framework, true, true);
    new Function("module", "exports", "require", code)(
      module,
      module.exports,
      require,
    );
    html = await module.exports.render(options);
  }
  const { SKULLET_CSS } = await styles();
  const requests = [];
  const http = createServer(({ url }, response) => {
    requests.push(url);
    if (url === "/app.js" || url === "/styles.css") {
      const js = url === "/app.js";
      response.setHeader("content-type", js ? "text/javascript" : "text/css");
      return response.end(js ? script : SKULLET_CSS);
    }
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.setHeader("content-security-policy", policy);
    response.end(
      `<!doctype html><html><head><script nonce="${NONCE}">violations = []; addEventListener("securitypolicyviolation", (event) => violations.push(event.effectiveDirective + " " + event.sourceFile + ":" + event.lineNumber + " " + event.sample))</script>${
        css ? `<link rel="stylesheet" href="/styles.css" nonce="${NONCE}">` : ""
      }</head><body><div id="root">${html}</div>${body ?? ""}<script nonce="${NONCE}" src="/app.js"></script></body></html>`,
    );
  });
  await new Promise((done) => http.listen(0, "127.0.0.1", done));
  const { port } = http.address();
  const fresh = await browser.newContext();
  try {
    const page = await fresh.newPage();
    const errors = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(`http://127.0.0.1:${port}/`);
    const result = await drive(page);
    const violations = await page.evaluate(() => globalThis.violations);
    return { result, violations, errors, requests };
  } finally {
    await fresh.close();
    http.close();
  }
}

let css;
const styles = () =>
  (css ??= build({
    entryPoints: [resolve(here, "../../lib/styles.ts")],
    bundle: true,
    write: false,
    format: "cjs",
  }).then(({ outputFiles }) => {
    const module = { exports: {} };
    new Function("module", "exports", outputFiles[0].text)(
      module,
      module.exports,
    );
    return module.exports;
  }));
