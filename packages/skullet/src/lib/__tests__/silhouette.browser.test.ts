import { afterEach, describe, expect, it } from "vitest";

import { drawSkeleton, measureSkeleton, rectsOf } from "..";

const STROKED = `viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"`;

const draw = (html: string) => {
  const root = document.createElement("div");
  root.style.cssText = "position: relative; width: 300px";
  root.innerHTML = `<div>${html}</div><div style="position: absolute; inset: 0"></div>`;
  document.body.append(root);
  const [content, layer] = [...root.children] as HTMLElement[];
  const redraw = () => {
    drawSkeleton(layer!, measureSkeleton(content!, layer!));
    return rectsOf(layer!)[0]!;
  };
  return { redraw, content: content!, bone: redraw() };
};

const outlines = (bone: Element) =>
  [...bone.querySelectorAll("mask :is(path, circle, rect, line)")].map(
    (shape) => [shape.localName, shape.getAttribute("fill")],
  );

afterEach(() => document.body.replaceChildren());

describe("an svg's skeleton", () => {
  it("is its own shape, filled in", () => {
    const { bone } = draw(
      `<svg ${STROKED}><circle cx="11" cy="11" r="8"/><path d="M21 21l-4-4"/></svg>`,
    );
    expect(outlines(bone)).toEqual([
      ["circle", "#fff"],
      ["path", "none"],
    ]);
    expect(bone.style.backgroundColor).toBe("transparent");
    expect(bone.getBoundingClientRect().width).toBeCloseTo(24, 0);
  });

  it("leaves out what paints nothing, like the box an icon set draws behind", () => {
    const { bone } = draw(
      `<svg viewBox="0 0 24 24" width="24" height="24"><path d="M0 0h24v24H0z" fill="none"/><path d="M12 2l9 20H3z"/></svg>`,
    );
    expect(outlines(bone)).toHaveLength(1);
  });

  it.each([
    ["a sprite", `<svg ${STROKED}><use href="#icon"/></svg>`],
    ["an empty one", `<svg ${STROKED}></svg>`],
    [
      "one marked as a block",
      `<svg skullet-block ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`,
    ],
    [
      "one with a background",
      `<svg style="background: red" ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`,
    ],
  ])("is its box for %s", (_, html) => {
    const { bone } = draw(html);
    expect(bone.childElementCount).toBe(0);
    expect(bone.style.backgroundColor).not.toBe("transparent");
  });

  it("goes back to a plain bar when text takes its place", () => {
    const { bone, content, redraw } = draw(
      `<svg ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`,
    );
    expect(bone.childElementCount).toBe(1);
    content.innerHTML = "<p>Text</p>";
    expect(redraw()).toBe(bone);
    expect(bone.childElementCount).toBe(0);
    expect(bone.style.backgroundColor).not.toBe("transparent");
    expect(bone.style.overflow).toBe("");
  });

  it("stays put when nothing changed, so its shimmer runs on", () => {
    const { bone, redraw } = draw(
      `<svg ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`,
    );
    const drawn = bone.firstElementChild;
    expect(redraw().firstElementChild).toBe(drawn);
  });
});
