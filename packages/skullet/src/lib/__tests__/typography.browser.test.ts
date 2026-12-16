import { bonesIn } from "@skullet/test-cases";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Ghost, INLINE_SCRIPT, SKULLET_CSS } from "..";

// A URL of its own each time: Firefox draws with a font any test has loaded at once
const lateFont = () =>
  `${new URL("../../../../../site/src/fonts/OpenRunde-Bold.woff2", import.meta.url).href}?${crypto.randomUUID()}`;

afterEach(() => {
  document.body.replaceChildren();
});

// Where the type's lines fall, measured the same way a browser lays the text out
function lines(text: Element) {
  const style = getComputedStyle(text);
  const context = text.ownerDocument.createElement("canvas").getContext("2d")!;
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const box = context.measureText("H");
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  const rect = range.getClientRects()[0]!;
  const baseline =
    rect.top +
    (rect.height - box.fontBoundingBoxAscent - box.fontBoundingBoxDescent) / 2 +
    box.fontBoundingBoxAscent;
  return {
    baseline,
    capHeight: box.actualBoundingBoxAscent,
    xHeight: context.measureText("xz").actualBoundingBoxAscent,
    ascender: context.measureText("bdfhkl").actualBoundingBoxAscent,
    descender: context.measureText("gjpqy").actualBoundingBoxDescent,
  };
}

function bar(rules: string) {
  const root = document.body.appendChild(document.createElement("div"));
  root.style.cssText = `font: 40px/2 sans-serif; ${rules}`;
  root.innerHTML = `<div skullet-ghost><span>Typography</span></div>`;
  new Ghost(root, { exact: true }).destroy();
  const type = lines(root.querySelector("span")!);
  const rect = bonesIn(root)[0]!.getBoundingClientRect();
  return { rect, type };
}

describe("typography rules", () => {
  it("runs from ascender to descender by default — hanging letters included", () => {
    const { rect, type } = bar("");
    expect(rect.top).toBeCloseTo(type.baseline - type.ascender, 0);
    expect(rect.bottom).toBeCloseTo(type.baseline + type.descender, 0);
  });

  it("follows the rules it is given", () => {
    const { rect, type } = bar(
      "--skullet-text-top: x-height; --skullet-text-bottom: baseline",
    );
    expect(rect.top).toBeCloseTo(type.baseline - type.xHeight, 0);
    expect(rect.bottom).toBeCloseTo(type.baseline, 0);
  });

  it("stops at cap height when asked", () => {
    const { rect, type } = bar("--skullet-text-top: cap-height");
    expect(rect.top).toBeCloseTo(type.baseline - type.capHeight, 0);
  });

  it("ignores a rule it doesn't know", () => {
    const { rect, type } = bar("--skullet-text-top: shoulder");
    expect(rect.top).toBeCloseTo(type.baseline - type.ascender, 0);
  });

  const late = () =>
    `<style>@font-face { font-family: Late; src: url("${lateFont()}") }</style><div skullet-loading style="position: relative; font: 40px/2 Late, monospace"><div skullet-ghost><span>Typography</span></div><div skullet-layer></div></div>`;

  // Between the lines of the font that arrived, not those of the one it stood in for
  const settlesOnItsFont = async (page: Document) => {
    const root = page.querySelector<HTMLElement>("[skullet-loading]")!;
    await page.fonts.ready;
    await vi.waitFor(() => {
      const type = lines(root.querySelector("span")!);
      const rect = bonesIn(root)[0]!.getBoundingClientRect();
      expect(rect.top).toBeCloseTo(type.baseline - type.ascender, 0);
      expect(rect.bottom).toBeCloseTo(type.baseline + type.descender, 0);
    });
  };

  it("reads a font again once it has loaded", async () => {
    await document.fonts.ready;
    document.body.innerHTML = late();
    const ghost = new Ghost(document.querySelector("[skullet-loading]")!, {
      exact: true,
    });
    await settlesOnItsFont(document);
    ghost.destroy();
  });

  it("reads a font again once it has loaded, in server-rendered HTML", async () => {
    const frame = document.createElement("iframe");
    frame.width = "600";
    frame.srcdoc = `<!doctype html><style>${SKULLET_CSS}</style>${late()}<script>${INLINE_SCRIPT}</script>`;
    document.body.append(frame);
    await new Promise((resolve) => (frame.onload = resolve));
    await settlesOnItsFont(frame.contentDocument!);
  });

  it("reads a font first needed after the page's others had loaded, in server-rendered HTML", async () => {
    const frame = document.createElement("iframe");
    frame.width = "600";
    frame.srcdoc = `<!doctype html><style>${SKULLET_CSS}</style><main hidden>${late()}<script>${INLINE_SCRIPT}</script></main>`;
    document.body.append(frame);
    await new Promise((resolve) => (frame.onload = resolve));
    const page = frame.contentDocument!;
    await page.fonts.ready;
    page.querySelector("main")!.hidden = false;
    await vi.waitFor(() => expect(bonesIn(page.body)).toHaveLength(1));
    await settlesOnItsFont(page);
  });
});
