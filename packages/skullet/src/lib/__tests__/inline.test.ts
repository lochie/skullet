// @vitest-environment node
import { expect, it } from "vitest";
import {
  committed,
  inlineScript,
  source,
} from "../../../scripts/build-inline.mjs";
import { exports } from "../../../package.json";
import * as browser from "../inline.browser";
import * as generated from "../inline.generated";

it("inline.generated.ts is built from the current boot.ts", async () => {
  expect(committed(), "run `node scripts/build-inline.mjs`").toBe(
    source(await inlineScript()),
  );
});

it("the browser's stand-in exports the same names", () => {
  expect(Object.keys(browser).sort()).toEqual(Object.keys(generated).sort());
});

// A worker's bundler sets `browser` too, and renders on the server
it.each([".", "./internal"] as const)(
  "%s gives workers the full core before the browser's",
  (entry) => {
    const conditions = Object.keys(exports[entry]);
    const at = conditions.indexOf("browser");
    expect(conditions.indexOf("worker")).toBeLessThan(at);
    expect(conditions.indexOf("edge-light")).toBeLessThan(at);
    expect(exports[entry].worker.import).toBe(exports[entry].import);
    expect(exports[entry]["edge-light"].import).toBe(exports[entry].import);
  },
);
