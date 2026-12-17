import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  addStyles,
  createSkeletonBox,
  drawSkeleton,
  Ghost,
  lightsOf,
  removeStyles,
  type SkeletonRect,
} from "..";

beforeAll(() => addStyles());
afterAll(removeStyles);
afterEach(() => document.body.replaceChildren());

const frame = () => new Promise(requestAnimationFrame);

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  radius = "0px",
): SkeletonRect => ({ x, y, width, height, radius });

const layer = (css = "") => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.cssText = `position: absolute; left: 10px; top: 10px; width: 400px; height: 200px; ${css}`;
  return element;
};

/** Whether the light over `element`'s bones shows at a point in the layer. */
const litIn = (element: HTMLElement) => {
  const [light] = lightsOf(element);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", light!.style.clipPath.match(/["'](.+)["']/)![1]!);
  document.body
    .appendChild(document.createElementNS(path.namespaceURI!, "svg"))
    .append(path);
  const box = light!.getBoundingClientRect();
  const origin = element.getBoundingClientRect();
  return (x: number, y: number) =>
    (path as SVGPathElement).isPointInFill({
      x: x - (box.left - origin.left),
      y: y - (box.top - origin.top),
    } as DOMPoint);
};

describe("the light over a skeleton's bones", () => {
  it("moves by transform alone, so nothing repaints", () => {
    const element = layer();
    drawSkeleton(element, [rect(0, 0, 100, 10), rect(0, 20, 60, 10)]);
    const [light, ...more] = lightsOf(element);
    expect(more).toHaveLength(0);

    const [loop] = light!.firstElementChild!.getAnimations();
    for (const { transform, backgroundPosition } of (
      loop!.effect as KeyframeEffect
    ).getKeyframes()) {
      expect(transform).toBeTruthy();
      expect(backgroundPosition).toBeUndefined();
    }
  });

  it("shows on every bone and nowhere between them", () => {
    const element = layer();
    drawSkeleton(element, [
      rect(5, 5, 100, 10),
      rect(5, 30, 60, 10),
      rect(200, 30, 40, 40, "50%"),
    ]);
    const lit = litIn(element);
    expect(lit(50, 10)).toBe(true);
    expect(lit(50, 35)).toBe(true);
    expect(lit(220, 50)).toBe(true);
    expect(lit(50, 22)).toBe(false);
    expect(lit(80, 35)).toBe(false);
    expect(lit(202, 32)).toBe(false);
  });

  it.each([
    "12px",
    "calc(1em - 4px)",
    "0.75rem",
    "999px",
    "12px / 50%",
    "0 12px",
  ])("turns a bone's corners at a radius of %s", (radius) => {
    const element = layer("font-size: 16px");
    drawSkeleton(element, [rect(0, 0, 100, 24, radius)]);
    const lit = litIn(element);
    expect(lit(50, 12)).toBe(true);
    expect(lit(99, 1)).toBe(false);
    expect(lit(1, 1)).toBe(radius === "0 12px");
  });

  it("never makes the page wider", () => {
    const element = layer();
    const width = () => document.documentElement.scrollWidth;
    const before = width();
    drawSkeleton(element, [rect(0, 0, 100, 10)]);
    expect(width()).toBe(before);
  });

  it("leaves with the last bar", () => {
    const element = layer();
    drawSkeleton(element, [rect(0, 0, 100, 10)]);
    expect(lightsOf(element)).toHaveLength(1);
    drawSkeleton(element, []);
    expect(lightsOf(element)).toHaveLength(0);
  });

  it("carries on when redrawn after a scroll", () => {
    const element = layer();
    const spacer = document.body.appendChild(document.createElement("div"));
    spacer.style.height = "5000px";
    drawSkeleton(element, [rect(0, 0, 100, 10)]);
    const [loop] = lightsOf(element)[0]!.firstElementChild!.getAnimations();
    scrollTo(0, 100);
    drawSkeleton(element, [rect(0, 0, 100, 10)]);
    expect(lightsOf(element)[0]!.firstElementChild!.getAnimations()).toEqual([
      loop,
    ]);
    scrollTo(0, 0);
  });
});

describe("a standalone box", () => {
  const add = (css = "") => {
    const box = createSkeletonBox({ width: 100, height: 20 });
    box.style.cssText += `;${css}`;
    document.body.append(box);
    return box;
  };

  it("holds its light where no page style or framework meets it", async () => {
    const box = add();
    const before = box.getBoundingClientRect().toJSON();
    const overflow = box.style.overflow;
    await frame();
    expect(box.shadowRoot!.querySelectorAll("div")).toHaveLength(2);
    expect(box.childNodes).toHaveLength(0);
    expect(box.style.overflow).toBe(overflow);
    expect(box.getBoundingClientRect().toJSON()).toEqual(before);
  });

  it("keeps the position it's given, then or later", async () => {
    const placed = add("position: absolute; top: 30px; left: 40px");
    const later = add();
    await frame();
    expect(getComputedStyle(placed).position).toBe("absolute");
    expect(later.style.position).toBe("");

    const sheet = document.head.appendChild(document.createElement("style"));
    sheet.textContent = "span { position: sticky }";
    expect(getComputedStyle(later).position).toBe("sticky");
    sheet.remove();
  });

  it("still shows what's put in it", async () => {
    const box = add();
    box.append("Text");
    await frame();
    expect(box.shadowRoot!.querySelector("slot")!.assignedNodes()).toHaveLength(
      1,
    );
  });

  it("shows over its own background and under its children", async () => {
    const box = add();
    const child = box.appendChild(document.createElement("b"));
    child.style.cssText = "display: block; width: 40px; height: 20px";
    await frame();
    const root = box.shadowRoot!;
    // Hit testing follows paint order, once the light can be hit
    for (const part of root.querySelectorAll("div")) {
      part.style.pointerEvents = "auto";
    }
    const { left, top } = box.getBoundingClientRect();
    expect(document.elementFromPoint(left + 20, top + 10)).toBe(child);
    expect(root.elementFromPoint(left + 70, top + 10)?.tagName).toBe("DIV");
  });

  it("starts with every other box that frame, reading the page once for all", async () => {
    const boxes = Array.from({ length: 5 }, () => add());
    const order: string[] = [];
    const { getBoundingClientRect, animate } = Element.prototype;
    Element.prototype.getBoundingClientRect = function () {
      if (boxes.includes(this as HTMLSpanElement)) order.push("read");
      return getBoundingClientRect.call(this);
    };
    Element.prototype.animate = function (...args) {
      order.push("start");
      return animate.apply(this, args);
    };
    try {
      await frame();
    } finally {
      Object.assign(Element.prototype, { getBoundingClientRect, animate });
    }
    expect(order.slice(0, 5)).toEqual(Array(5).fill("read"));
    expect(order.slice(5)).toEqual(Array(5).fill("start"));
  });
});

describe("the light over a ghost measured once", () => {
  const settled = async () => {
    for (let i = 0; i < 3; i++) await frame();
  };
  const ghosted = async () => {
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = `<div skullet-ghost><p style="margin:0">Some text</p></div>`;
    const ghost = new Ghost(root, { remember: false });
    await settled();
    const moving = () =>
      lightsOf(root.querySelector("[skullet-layer]")!)[0]!
        .firstElementChild as HTMLElement;
    return { root, ghost, moving };
  };

  it("isn't drawn again while nothing changes", async () => {
    const { root, ghost, moving } = await ghosted();
    const [loop] = moving().getAnimations();
    root.style.height = `${root.offsetHeight}px`;
    await settled();
    expect(moving().getAnimations()[0]).toBe(loop);
    ghost.destroy();
  });

  it("is placed again when the skeleton moves, still on the document clock", async () => {
    const { root, ghost, moving } = await ghosted();
    const before = parseFloat(moving().style.left);
    root.style.marginLeft = "50px";
    await settled();
    const { left } = moving().style;
    const [loop, ...more] = moving().getAnimations();
    const across = new DOMMatrix(
      (loop!.effect as KeyframeEffect).getKeyframes()[1]!.transform as string,
    ).m41;
    const moved = (before - parseFloat(left) + across) % across;
    expect(
      Math.min(Math.abs(moved - 50), Math.abs(moved - 50 - across)),
    ).toBeLessThan(0.1);
    expect(more).toHaveLength(0);
    expect(loop!.startTime).toBe(0);
    ghost.destroy();
  });

  it("is drawn again when the page's width changes its band", async () => {
    const { ghost, moving } = await ghosted();
    const before = moving().style.backgroundImage;
    const width = document.documentElement.clientWidth;
    const page = vi
      .spyOn(document.documentElement, "clientWidth", "get")
      .mockReturnValue(width / 2);
    dispatchEvent(new Event("resize"));
    await settled();
    const after = moving().style.backgroundImage;
    page.mockRestore();
    expect(after).not.toBe(before);
    ghost.destroy();
  });
});
