// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDistFixture, type DistFixture } from "./bundle.mjs";

// Signatures that belong to the skeleton engine or SSR inline script
const ENGINE = {
  ghost: /Nothing to draw a skeleton|remembered shape/,
  memory: /skullet:shapes|skullet:era|has no `sample`/,
  measure: /measureText|getClientRects/,
  shimmer: /skullet-cut-|clip-path:path\(/,
  sweep: /feComposite|objectBoundingBox/,
  standIn: /\u206B\u206D|\\u206B\\u206D|Not drawable without data/,
  inlineScript: /Symbol\.for\(["'`]skullet\.boot["'`]\)/,
};

let fixture: DistFixture;

beforeAll(() => {
  fixture = buildDistFixture();
}, 30_000);

afterAll(() => {
  fixture?.cleanup();
});

describe("dist tree-shaking", () => {
  it("drops the skeleton engine when only SkulletProvider is imported from skullet/react", async () => {
    const { code, warnings } = await fixture.bundle(
      "react-provider",
      `export { SkulletProvider } from "skullet/react";`,
    );
    expect(warnings).toEqual([]);
    for (const [name, pattern] of Object.entries(ENGINE)) {
      expect(code, `${name} leaked into SkulletProvider`).not.toMatch(pattern);
    }
  });

  it("drops CSS, debug and the engine when only hooks are imported from skullet/react", async () => {
    const { code, warnings } = await fixture.bundle(
      "react-hooks",
      `export { useSkullet, useReveal } from "skullet/react";`,
    );
    expect(warnings).toEqual([]);
    expect(code).not.toMatch(/--skullet: 1/);
    expect(code).not.toMatch(/skullet debug/);
    for (const [name, pattern] of Object.entries(ENGINE)) {
      expect(code, `${name} leaked into react hooks`).not.toMatch(pattern);
    }
  });

  it("drops CSS and the skeleton engine when only SkulletProvider is imported from skullet/vue", async () => {
    const { code, warnings } = await fixture.bundle(
      "vue-provider",
      `export { SkulletProvider } from "skullet/vue";`,
    );
    expect(warnings).toEqual([]);
    expect(code).not.toMatch(/--skullet: 1/);
    for (const [name, pattern] of Object.entries(ENGINE)) {
      expect(code, `${name} leaked into Vue SkulletProvider`).not.toMatch(
        pattern,
      );
    }
  });

  it("drops everything but theme helpers when skulletCSS is imported from skullet", async () => {
    const { code, warnings } = await fixture.bundle(
      "core-theme",
      `export { skulletCSS, themeVariables } from "skullet";`,
    );
    expect(warnings).toEqual([]);
    expect(code).not.toMatch(/--skullet: 1/);
    expect(code).not.toMatch(/skullet debug/);
    for (const [name, pattern] of Object.entries(ENGINE)) {
      expect(code, `${name} leaked into skulletCSS`).not.toMatch(pattern);
    }
  });

  it("excludes INLINE_SCRIPT from browser bundles and keeps it in server bundles", async () => {
    const browser = await fixture.bundle(
      "browser-skeleton",
      `export { SkulletProvider, Skeleton } from "skullet/react";`,
      "browser",
    );
    const server = await fixture.bundle(
      "server-skeleton",
      `export { SkulletProvider, Skeleton } from "skullet/react";`,
      "node",
    );
    expect(browser.warnings).toEqual([]);
    expect(server.warnings).toEqual([]);
    expect(browser.code).not.toMatch(ENGINE.inlineScript);
    expect(server.code).toMatch(ENGINE.inlineScript);
  });
});

describe("dist singletons across split modules", () => {
  it("shares debug state between the browser entry and internal debug module", async () => {
    const browserEntry = (await fixture.importDist("index.browser.mjs")) as {
      setDebug: (on: boolean) => void;
    };
    const debugModule = (await fixture.importDist("lib/debug.mjs")) as {
      debugging: () => boolean;
    };
    try {
      browserEntry.setDebug(true);
      expect(debugModule.debugging()).toBe(true);
      browserEntry.setDebug(false);
      expect(debugModule.debugging()).toBe(false);
    } finally {
      browserEntry.setDebug(false);
    }
  });

  it("shares React context between SkulletProvider and the config hook module", async () => {
    const reactEntry = (await fixture.importDist("react/index.mjs")) as {
      SkulletProvider: React.ComponentType<Record<string, unknown>>;
    };
    const configModule = (await fixture.importDist("react/config.mjs")) as {
      useSkullet: () => Record<string, unknown>;
    };
    let seen: Record<string, unknown> | undefined;
    const Reader = () => {
      seen = configModule.useSkullet();
      return null;
    };
    renderToStaticMarkup(
      React.createElement(
        reactEntry.SkulletProvider,
        { nonce: "shared-nonce", reveal: "together", remember: false },
        React.createElement(Reader),
      ),
    );
    expect(seen).toMatchObject({
      nonce: "shared-nonce",
      reveal: "together",
      remember: false,
    });
  });
});
