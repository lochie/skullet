// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import {
  applyTheme,
  DEFAULT_COLORS,
  skulletCSS,
  themeStyleTag,
  themeVariables,
  type SkulletTheme,
} from "..";

afterEach(() => vi.restoreAllMocks());

const VALID = [
  "4px",
  "0",
  "50% / 10%",
  "calc(1px + (2 * var(--gap, 4px)))",
  "var(--brand)",
  "#0af8",
  "rgb(0 0 0 / 0.07)",
  "oklch(70% 0.1 250deg / 0.5)",
  "light-dark(#fff, color-mix(in oklch, var(--a) 40%, transparent))",
  "color-mix(\n  in srgb,\n  red 20%,\n  blue\n)",
  `var(--a, "it's")`,
  "red !important",
];

const BROKEN = [
  "0}</style><img src=x onerror=alert(1)>",
  "0} body { color: red",
  "0; position: fixed",
  "{}",
  "</style",
  "<!--",
  "0 /* on and on",
  "calc(1px",
  "1px)",
  "var(--a, [)])",
  `"unclosed`,
  "'unclosed",
  `"broken\nacross lines"`,
  `"broken\facross a page"`,
  "0\\",
  "\\7d ",
  "url(a')')",
  "URL(//example.com)",
];

const themed = (value: string) =>
  ({
    light: { base: value, highlight: value },
    dark: { base: value, highlight: value },
    radius: value,
    animation: value,
    speed: value,
    text: { top: value, bottom: value },
  }) as unknown as SkulletTheme;

it.each(VALID)("passes %j through unchanged", (value) => {
  const warn = vi.spyOn(console, "warn");
  expect(new Set(Object.values(themeVariables(themed(value), "dark")))).toEqual(
    new Set([value]),
  );
  expect(skulletCSS({ theme: { radius: value } })).toBe(
    `:root { --skullet-radius: ${value}; }`,
  );
  expect(warn).not.toHaveBeenCalled();
});

it.each(BROKEN)("leaves out %j", (value) => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { base, highlight } = DEFAULT_COLORS.light;
  const safe = { "--skullet-base": base, "--skullet-highlight": highlight };
  expect(themeVariables(themed(value), "light")).toEqual(safe);

  const clean = skulletCSS({ mode: "system" });
  expect(skulletCSS({ theme: themed(value) })).toBe(clean);
  expect(themeStyleTag({ theme: themed(value) })).toBe(
    `<style>${clean}</style>`,
  );
  applyTheme(themed(value));
  expect(document.head.querySelector("style")!.textContent).toBe(clean);
});

it("reads a value once, whatever it is", () => {
  let reads = 0;
  const shifty = { toString: () => (reads++ ? "0} body {" : "4px") };
  expect(themeVariables({ radius: shifty as unknown as string })).toEqual({
    "--skullet-radius": "4px",
  });
  expect(themeVariables({ radius: 4 as unknown as string })).toEqual({
    "--skullet-radius": "4",
  });
});

it("can't pick a set of colours by mode", () => {
  const mode = "dark}" as "dark";
  expect(skulletCSS({ mode })).not.toContain("}}");
  expect(themeVariables({}, "__proto__" as "dark")).toEqual({});
});
