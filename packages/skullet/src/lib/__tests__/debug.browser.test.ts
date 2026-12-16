import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetShapes, Reveal, setDebug } from "..";

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// Lets the frame already asked for run
const frameless = () => new Promise((resolve) => setTimeout(resolve, 100));

const html = (markup: string) => {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content;
};

const overlay = () =>
  [...document.body.children].find((element) =>
    element.shadowRoot?.querySelector(".boxes"),
  )?.shadowRoot ?? null;

const ROWS = `<p>One line of text</p><p>Another, a little longer</p>`;

const reveal = (scope: Element, width = "300px") => {
  const root = scope.appendChild(document.createElement("div"));
  root.style.width = width;
  const reveal = new Reveal(root, { reveal: "together" });
  reveal.load(html(ROWS));
  return { root, reveal };
};

afterEach(() => {
  setDebug(false);
  forgetShapes();
  document.body.replaceChildren();
});

describe("debug", () => {
  it("outlines a reveal inside [skullet-debug], with no page-wide panel", async () => {
    const scope = document.body.appendChild(document.createElement("div"));
    scope.setAttribute("skullet-debug", "");
    const { reveal: r } = reveal(scope);
    await frame();

    expect(overlay()?.querySelectorAll(".box")).toHaveLength(1);
    expect(overlay()?.querySelector(".panel")).toBeNull();
    r.destroy();
  });

  it("leaves a reveal outside any scope alone", async () => {
    const { reveal: r } = reveal(document.body);
    await frame();
    expect(overlay()?.querySelectorAll(".box").length ?? 0).toBe(0);
    r.destroy();
  });

  it("shows the panel when debugging the whole page", async () => {
    setDebug(true);
    await frame();
    expect(overlay()?.querySelector(".panel")).not.toBeNull();
  });

  const scrollable = (position: string) => {
    const scope = document.body.appendChild(document.createElement("div"));
    scope.setAttribute("skullet-debug", "");
    scope.style.cssText = `position: ${position}; top: 40px`;
    const room = document.body.appendChild(document.createElement("div"));
    room.style.height = "3000px";
    return reveal(scope);
  };

  // Scrolling doesn't wait for a script, so nor can the outline
  it.each(["relative", "fixed"])(
    "keeps its outline on a %s reveal as the page scrolls, without a frame",
    async (position) => {
      const { root, reveal: r } = scrollable(position);
      await frame();
      const frames = vi
        .spyOn(window, "requestAnimationFrame")
        .mockReturnValue(1);
      await frameless();
      scrollTo(0, 120);

      const box = overlay()!.querySelector(".box")!.getBoundingClientRect();
      const target = root.getBoundingClientRect();
      expect(scrollY).toBe(120);
      expect(box.top).toBeCloseTo(target.top, 1);
      expect(box.left).toBeCloseTo(target.left, 1);
      expect(box.width).toBeCloseTo(target.width, 1);

      frames.mockRestore();
      scrollTo(0, 0);
      r.destroy();
    },
  );

  it("never makes the page wider", async () => {
    const scope = document.body.appendChild(document.createElement("div"));
    scope.setAttribute("skullet-debug", "");
    scope.style.cssText = "display: flex; justify-content: flex-end";
    const { reveal: r } = reveal(scope, "120px");
    await frame();

    const label = overlay()!.querySelector(".label")!;
    expect(label.getBoundingClientRect().right).toBeGreaterThan(innerWidth);
    expect(document.documentElement.scrollWidth).toBe(innerWidth);
    r.destroy();
  });
});
