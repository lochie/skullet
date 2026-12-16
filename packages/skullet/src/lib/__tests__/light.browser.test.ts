import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { addStyles, createSkeletonBox, removeStyles } from "..";

beforeAll(addStyles);
afterAll(removeStyles);
afterEach(() => document.body.replaceChildren());

const frame = () => new Promise(requestAnimationFrame);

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
