import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSkeletonBox, Ghost } from "..";
import { skulletCSS } from "../theme";

const ghosts: Ghost[] = [];
const frames = async (count = 4) => {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

const measure = () =>
  vi.spyOn(Ghost.prototype as unknown as { measure(): void }, "measure");

// A skeleton under a section to theme, its first measures over
const settled = async () => {
  const section = document.body.appendChild(document.createElement("div"));
  section.innerHTML = `<div skullet-loading style="position: relative"><div skullet-ghost><p style="margin: 0">A line of text</p></div></div>`;
  ghosts.push(new Ghost(section.firstElementChild as HTMLElement));
  await frames(8);
  return section;
};

const layerIn = (section: Element) =>
  section.querySelector("[skullet-layer]")!.shadowRoot!;
const bone = (section: Element) => bonesIn(section)[0] as HTMLElement;
const loopIn = (root: ShadowRoot | Element) =>
  [...root.querySelectorAll("*")]
    .flatMap((element) => element.getAnimations())
    .find((animation) => !(animation instanceof CSSTransition))!;
const duration = (animation: Animation) =>
  Number(animation.effect!.getTiming().duration);

beforeEach(() => document.fonts.ready);

afterEach(() => {
  for (const ghost of ghosts.splice(0)) ghost.destroy();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  document.head.querySelector("#theme")?.remove();
});

describe("a theme changed over a settled skeleton", () => {
  it("draws each line from the new --skullet-text-top", async () => {
    const section = await settled();
    const { height } = bone(section).getBoundingClientRect();
    section.style.setProperty("--skullet-text-top", "x-height");
    await expect
      .poll(() => bone(section).getBoundingClientRect().height)
      .toBeLessThan(height);
  });

  it("draws each line down to the new --skullet-text-bottom", async () => {
    const section = await settled();
    const { height } = bone(section).getBoundingClientRect();
    section.style.setProperty("--skullet-text-bottom", "baseline");
    await expect
      .poll(() => bone(section).getBoundingClientRect().height)
      .toBeLessThan(height);
  });

  it("takes the new --skullet-radius", async () => {
    const section = await settled();
    section.style.setProperty("--skullet-radius", "1px");
    await expect.poll(() => bone(section).style.borderRadius).toBe("1px");
  });

  it("switches --skullet-animation, there and back", async () => {
    const section = await settled();
    section.style.setProperty("--skullet-animation", "none");
    await expect
      .poll(() => layerIn(section).querySelector("[skullet-light]"))
      .toBeNull();
    section.style.setProperty("--skullet-animation", "pulse");
    await expect.poll(() => bone(section).getAnimations().length).toBe(1);
    section.style.removeProperty("--skullet-animation");
    await expect
      .poll(() => layerIn(section).querySelector("[skullet-light]"))
      .not.toBeNull();
  });

  it("switches --skullet-speed", async () => {
    const section = await settled();
    const slow = duration(loopIn(layerIn(section)));
    section.style.setProperty("--skullet-speed", "fast");
    await expect
      .poll(() => duration(loopIn(layerIn(section))))
      .toBeCloseTo(slow / 2);
  });

  it("follows a class on the page, though the page turns transitions off as it changes", async () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.id = "theme";
    style.textContent = `.dark { --skullet-radius: 1px } * { transition: none !important }`;
    const section = await settled();
    section.classList.add("dark");
    await expect.poll(() => bone(section).style.borderRadius).toBe("1px");
  });

  it("measures once for a change, however many options it makes", async () => {
    const measures = measure();
    const section = await settled();
    expect(measures).toHaveBeenCalledTimes(1);
    section.style.cssText =
      "--skullet-radius: 1px; --skullet-text-top: x-height; --skullet-speed: fast";
    await expect.poll(() => measures.mock.calls.length).toBe(2);
    await frames(20);
    expect(measures).toHaveBeenCalledTimes(2);
  });

  it("recolours by color-scheme alone, measuring nothing", async () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.id = "theme";
    style.textContent = `${skulletCSS({ mode: "system" })} .light { color-scheme: light } .dark { color-scheme: dark }`;
    const measures = measure();
    const section = await settled();
    section.className = "light";
    const colour = () => getComputedStyle(bone(section)).backgroundColor;
    const light = colour();
    section.className = "dark";
    expect(colour()).not.toBe(light);
    await frames(20);
    expect(measures).toHaveBeenCalledTimes(1);
  });

  it("tells the page nothing", async () => {
    const heard = vi.fn();
    const events = ["transitionrun", "transitionstart", "transitionend"];
    for (const event of events) document.addEventListener(event, heard, true);
    const section = await settled();
    section.style.setProperty("--skullet-radius", "1px");
    await expect.poll(() => bone(section).style.borderRadius).toBe("1px");
    await frames();
    for (const event of events) {
      document.removeEventListener(event, heard, true);
    }
    expect(heard).not.toHaveBeenCalled();
  });

  it("holds a skeleton on its way out as it was", async () => {
    const section = await settled();
    const { borderRadius } = bone(section).style;
    section.setAttribute("skullet-exiting", "");
    section.style.setProperty("--skullet-radius", "1px");
    await frames(10);
    expect(bone(section).style.borderRadius).toBe(borderRadius);
  });
});

describe("a theme changed over a single box", () => {
  it("switches its animation and speed, there and back", async () => {
    const section = document.body.appendChild(document.createElement("div"));
    const box = section.appendChild(createSkeletonBox());
    await frames(8);
    const slow = duration(loopIn(box.shadowRoot!));
    section.style.setProperty("--skullet-speed", "fast");
    await expect
      .poll(() => duration(loopIn(box.shadowRoot!)))
      .toBeCloseTo(slow / 2);
    section.style.setProperty("--skullet-animation", "none");
    await expect.poll(() => loopIn(box.shadowRoot!)).toBeUndefined();
    section.style.setProperty("--skullet-animation", "pulse");
    await expect.poll(() => box.getAnimations().length).toBe(1);
    section.style.cssText = "";
    await expect.poll(() => !!loopIn(box.shadowRoot!)).toBe(true);
    expect(box.getAnimations()).toHaveLength(0);
  });
});
