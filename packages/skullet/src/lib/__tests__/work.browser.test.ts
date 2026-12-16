import { afterEach, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { Ghost } from "../ghost";
import { measureSkeleton } from "../measure";

// A URL of its own each time: Firefox draws with a font any test has loaded at once
const lateFont = () =>
  `${new URL("../../../../../site/src/fonts/OpenRunde-Bold.woff2", import.meta.url).href}?${crypto.randomUUID()}`;

const ghosts: Ghost[] = [];
const frames = async (count = 4) => {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

const TEXT = `<p style="margin: 0">A line of text</p><span style="background: #eee">A chip</span>`;

// A skeleton, and how many times it has been measured
const skeleton = (html = TEXT, style = "") => {
  const root = document.body.appendChild(document.createElement("div"));
  root.innerHTML = `<div skullet-loading style="position: relative; ${style}"><div skullet-ghost>${html}</div></div>`;
  const measures = vi.spyOn(
    Ghost.prototype as unknown as { measure(): void },
    "measure",
  );
  ghosts.push(new Ghost(root.firstElementChild as HTMLElement));
  return { root, measures };
};
const widths = (root: Element) =>
  bonesIn(root).map((bone) => Math.round(bone.getBoundingClientRect().width));

afterEach(() => {
  for (const ghost of ghosts.splice(0)) ghost.destroy();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("reads a painted surface's text once, however much of it there is", () => {
  const reads = (rows: number) => {
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = `<div><div style="background: #eee">${"<p>Name</p>".repeat(rows)}</div></div><div></div>`;
    const [ghost, layer] = root.children as unknown as HTMLElement[];
    const top = vi.spyOn(DOMRectReadOnly.prototype, "top", "get");
    const bones = measureSkeleton(ghost!, layer!, { mark: false });
    const count = top.mock.calls.length;
    top.mockRestore();
    root.remove();
    expect(bones).toHaveLength(rows);
    return count;
  };
  expect(reads(200)).toBeLessThan(reads(50) * 5);
});

it("measures a skeleton once while nothing changes", async () => {
  await document.fonts.ready;
  const { measures } = skeleton();
  await frames();
  expect(measures).toHaveBeenCalledTimes(1);
});

it("measures once more for a resize, with what it marks on the way", async () => {
  await document.fonts.ready;
  const { root, measures } = skeleton(
    `<div style="background: #eee">A label which wraps</div>`,
  );
  await frames();
  root.style.width = "60px";
  dispatchEvent(new Event("resize"));
  await frames();
  expect(measures).toHaveBeenCalledTimes(2);
  expect(widths(root)).toEqual([60]);
});

it("measures again when the page moves it or its theme changes as it goes up", async () => {
  await document.fonts.ready;
  const { root, measures } = skeleton();
  const height = () => bonesIn(root).at(-1)!.getBoundingClientRect().height;
  const before = height();
  root.style.setProperty("--skullet-text-top", "x-height");
  // Within a frame, so it's never painted as it was
  await frames(1);
  await new Promise((resolve) => setTimeout(resolve));
  expect(height()).toBeLessThan(before);
  await frames();
  expect(measures).toHaveBeenCalledTimes(2);

  const moved = skeleton();
  moved.root.style.marginTop = "40px";
  moved.measures.mockClear();
  await frames();
  expect(moved.measures).toHaveBeenCalled();
});

it("measures again once a font it's the first to use has loaded, with no change to its size", async () => {
  await document.fonts.ready;
  const style = document.head.appendChild(document.createElement("style"));
  style.textContent = `@font-face { font-family: Late; src: url("${lateFont()}") }`;
  const { root } = skeleton(
    `<p style="margin: 0; font-family: Late, monospace">Late text</p>`,
    "width: 300px; height: 80px",
  );
  const [before] = widths(root);
  expect([...document.fonts].at(-1)!.status).toBe("loading");
  await document.fonts.ready;
  await frames();
  style.remove();
  expect(widths(root)[0]).not.toBe(before);
});
