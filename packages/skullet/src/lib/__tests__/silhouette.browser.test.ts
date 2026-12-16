import { afterEach, describe, expect, it } from "vitest";

import { drawSkeleton, measureSkeleton, rectsOf } from "..";
import { ease, PEAK, SLANT_COS, SLANT_TAN } from "../shimmer";

const STROKED = `viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"`;
const SOLID = `viewBox="0 0 24 24" width="24" height="24"`;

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

/** What `draw` reads once it has started writing: each would lay the page out again. */
const readsAmidWrites = (draw: () => void) => {
  let writing = false;
  const reads: string[] = [];
  const watch = (
    on: object,
    name: string,
    note: (target: Node) => void,
    kind: "get" | "value" = "value",
  ) => {
    const own = Object.getOwnPropertyDescriptor(on, name)!;
    const original = own[kind] as (...args: unknown[]) => unknown;
    Object.defineProperty(on, name, {
      ...own,
      [kind](this: Node, ...args: unknown[]) {
        note(this);
        return original.apply(this, args);
      },
    });
    return () => Object.defineProperty(on, name, own);
  };
  const read = (on: object, name: string, kind?: "get") =>
    watch(on, name, () => writing && reads.push(name), kind);
  const write = (on: object, name: string) =>
    watch(on, name, (target) => (writing ||= target.isConnected));
  const restore = [
    read(window, "getComputedStyle"),
    read(Element.prototype, "getBoundingClientRect"),
    read(Element.prototype, "getAnimations"),
    read(Element.prototype, "clientWidth", "get"),
    write(DocumentFragment.prototype, "append"),
    write(Element.prototype, "replaceChildren"),
    write(Element.prototype, "animate"),
  ];
  try {
    draw();
  } finally {
    for (const undo of restore) undo();
  }
  expect(writing).toBe(true);
  return reads;
};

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
    expect(bone.childElementCount).toBeGreaterThan(0);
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

  const lightOn = (bone: Element) =>
    [...bone.querySelectorAll("*")].flatMap((node) => node.getAnimations());
  const keyframesOf = (animation: Animation) =>
    (animation.effect as KeyframeEffect).getKeyframes();

  it("lights an icon by opacity alone, as bright as the band over its middle", () => {
    const { bone } = draw(
      `<svg ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`,
    );
    const [light, ...more] = lightOn(bone);
    expect(more).toHaveLength(0);
    // Safari ignores iterationStart when it runs a fade itself, which no computed style shows
    expect(light!.effect!.getTiming().iterationStart).toBe(0);
    expect(keyframesOf(light!).every((frame) => !frame.transform)).toBe(true);

    // The band's own brightness there, from the tile a line of text beside it would be lit by
    const { left, top } = bone.getBoundingClientRect();
    const page = document.documentElement.clientWidth;
    const band = Math.min(Math.max(page * 0.4, 80), 320);
    const period = 800;
    const along = left + 12 + (top + 12) * SLANT_TAN;
    const { duration } = light!.effect!.getTiming();
    const started = Number(light!.startTime);
    light!.pause();
    for (let step = 0; step < 1; step += 0.04) {
      light!.currentTime = step * Number(duration) - started;
      const at = along * SLANT_COS - step * period;
      const over = (((at % period) + period) % period) / band;
      const lit =
        over > 1
          ? 0
          : over < PEAK
            ? ease(over / PEAK)
            : ease((1 - over) / (1 - PEAK));
      const target = (light!.effect as KeyframeEffect).target!;
      expect(Number(getComputedStyle(target).opacity)).toBeCloseTo(lit, 1);
    }
  });

  it("sweeps the band across a shape big enough to see it cross", () => {
    const { bone } = draw(
      `<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/></svg>`,
    );
    const [light] = lightOn(bone);
    expect(keyframesOf(light!).every((frame) => frame.transform)).toBe(true);
  });

  it("keeps shapes and text in one sweep, drawn or redrawn on a scrolled page", () => {
    const html = `<svg viewBox="0 0 24 24" width="64" height="64"><circle cx="12" cy="12" r="9"/></svg><svg ${STROKED}><circle cx="12" cy="12" r="9"/></svg><p>Text</p>`;
    const spacer = document.createElement("div");
    spacer.style.height = "5000px";
    // Each light's place in its sweep
    const sweepOf = (layer: ParentNode) =>
      [...layer.querySelectorAll("*")].flatMap((node) =>
        node
          .getAnimations()
          .map((loop) => [
            (node as HTMLElement).style.left,
            keyframesOf(loop)[0]!.transform,
            loop.startTime,
          ]),
      );

    const first = draw(html);
    document.body.append(spacer);
    const layer = first.bone.getRootNode() as ShadowRoot;
    const sweep = sweepOf(layer);
    expect(sweep).toHaveLength(3);

    scrollTo(0, 250);
    first.content.style.paddingBottom = "20px";
    first.redraw();
    expect(sweepOf(layer)).toEqual(sweep);

    first.content.parentElement!.remove();
    const second = draw(html);
    document.body.prepend(second.content.parentElement!);
    scrollTo(0, 250);
    second.redraw();
    expect(sweepOf(second.bone.getRootNode() as ShadowRoot)).toEqual(sweep);
    scrollTo(0, 0);
  });

  const cut = (bone: Element) =>
    [...bone.querySelectorAll("mask :is([fill='#000'], [stroke='#000'])")].map(
      (shape) => shape.localName,
    );
  const CIRCLE = `<circle cx="12" cy="12" r="10"/>`;
  const FACE = `<circle cx="12" cy="12" r="9" fill="white"/>`;
  const RING = `<path fill-rule="evenodd" d="M12 1a11 11 0 1 0 0 22a11 11 0 1 0 0-22zM12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z"/>`;
  const EYE = `<circle cx="9" cy="12" r="2"/>`;

  it.each([
    ["hands in a clock", STROKED, `${CIRCLE}<path d="M12 6v6l4 2"/>`, ["path"]],
    [
      "a detail drawn before its outline",
      STROKED,
      `<path d="M12 6v6l4 2"/>${CIRCLE}`,
      ["path"],
    ],
    [
      "lines as big as their outline",
      STROKED,
      `${CIRCLE}<path d="M2 12h20M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20z"/>`,
      ["path"],
    ],
    [
      "a tick on a disc",
      SOLID,
      `<circle cx="12" cy="12" r="10" fill="green"/><path d="M8 12l3 3 5-6" fill="none" stroke="white" stroke-width="2"/>`,
      ["path"],
    ],
    [
      "an eye in a face, whose ring has the eye's paint",
      SOLID,
      `${FACE}${RING}${EYE}`,
      ["circle"],
    ],
    [
      "an eye in a transformed group",
      SOLID,
      `${FACE}<g transform="translate(-20 0)"><g transform="rotate(90 9 12) translate(0 -20)">${EYE}</g></g>`,
      ["circle"],
    ],
    [
      "an eye halfway through a blink",
      SOLID,
      `${FACE}<circle cx="9" cy="12" r="2" style="transform: translate(40px) scaleY(0.01)"/>`,
      ["circle"],
    ],
  ])("cuts out %s", (_, attributes, shapes, expected) => {
    const { bone } = draw(`<svg ${attributes}>${shapes}</svg>`);
    expect(cut(bone)).toEqual(expected);
  });

  it.each([
    [
      "one beside another",
      STROKED,
      `<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>`,
    ],
    ["one in the same paint", SOLID, `<circle cx="12" cy="12" r="10"/>${EYE}`],
    [
      "a shade",
      SOLID,
      `${FACE}<circle cx="9" cy="12" r="2" fill-opacity="0.2"/>`,
    ],
    [
      "one too fine to see",
      STROKED,
      `${CIRCLE}<path d="M12 6v6" stroke-width="0.5"/>`,
    ],
    ["a ring round the same face", SOLID, `${FACE}${RING}`],
  ])("leaves in %s", (_, attributes, shapes) => {
    const { bone } = draw(`<svg ${attributes}>${shapes}</svg>`);
    expect(cut(bone)).toEqual([]);
  });

  it("puts back a detail of a detail, like the glint in an eye", () => {
    const { bone } = draw(
      `<svg ${SOLID}>${FACE}<circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="2" fill="white"/></svg>`,
    );
    expect(cut(bone)).toEqual(["circle"]);
    expect(bone.querySelector("mask svg")!.lastElementChild).toMatchObject({
      localName: "circle",
    });
    expect(
      bone.querySelector("mask svg")!.lastElementChild!.getAttribute("fill"),
    ).toBe("#fff");
  });

  it("cuts only inside the holder, so a calendar's rings still poke out", () => {
    const { bone } = draw(
      `<svg ${STROKED}><rect x="3" y="4" width="18" height="18"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>`,
    );
    const clip = bone.querySelector("clipPath")!;
    expect(clip.firstElementChild!.localName).toBe("rect");
    expect(
      bone.querySelector(`[clip-path="url(#${clip.id})"] [stroke="#000"]`),
    ).not.toBeNull();
    expect(bone.querySelectorAll(`path[stroke="#fff"]`)).toHaveLength(1);
  });

  it("closes the seam between a face and the ring round it", () => {
    const { bone } = draw(`<svg ${SOLID}>${FACE}${RING}</svg>`);
    expect(bone.querySelector("mask circle")!.getAttribute("stroke")).toBe(
      "#fff",
    );
  });

  it("stays filled in where a point can't be tested", () => {
    const original = SVGGeometryElement.prototype.isPointInFill;
    delete (SVGGeometryElement.prototype as Partial<SVGGeometryElement>)
      .isPointInFill;
    try {
      const { bone } = draw(
        `<svg ${STROKED}>${CIRCLE}<path d="M12 6v6l4 2"/></svg>`,
      );
      expect(outlines(bone)).toHaveLength(2);
    } finally {
      SVGGeometryElement.prototype.isPointInFill = original;
    }
  });

  it("is drawn without reading the page between bones, which would lay it out for each", () => {
    const root = document.createElement("div");
    root.style.cssText = "position: relative; width: 300px";
    root.innerHTML = `<div>${`<p>Text</p><svg ${STROKED}><circle cx="12" cy="12" r="9"/></svg>`.repeat(4)}</div><div style="position: absolute; inset: 0"></div>`;
    document.body.append(root);
    const [content, layer] = [...root.children] as HTMLElement[];
    const rects = measureSkeleton(content!, layer!);
    expect(readsAmidWrites(() => drawSkeleton(layer!, rects))).toEqual([]);
    const moved = rects.map((rect) => ({ ...rect, x: rect.x + 10 }));
    expect(readsAmidWrites(() => drawSkeleton(layer!, moved))).toEqual([]);
    expect(rectsOf(layer!)).toHaveLength(8);
  });
});
