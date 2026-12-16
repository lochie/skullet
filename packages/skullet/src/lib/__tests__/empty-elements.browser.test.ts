import { afterEach, describe, expect, it } from "vitest";
import { Ghost } from "..";

const ghosts: Ghost[] = [];

const MARKED = ['aria-hidden="true"', "skullet-block"];

function mount(markup: string) {
  const root = document.body.appendChild(document.createElement("div"));
  root.innerHTML = `<div skullet-ghost>${markup}</div>`;
  return root;
}

function load(root: HTMLElement) {
  ghosts.push(new Ghost(root, { exact: true }));
}

afterEach(() => {
  ghosts.splice(0).forEach((ghost) => ghost.destroy());
  document.body.replaceChildren();
});

describe("empty elements while loading", () => {
  it("does not add a text baseline to decorative and explicitly hinted boxes", () => {
    for (const attributes of ['aria-hidden="true"', "skullet-block"]) {
      const root =
        mount(`<div style="display:flex;align-items:baseline;gap:8px;font:16px/24px sans-serif">
        <span ${attributes} style="display:inline-block;width:10px;height:10px;background:#888"></span>
        <p style="margin:0">An activity</p>
      </div>`);
      const dot = root.querySelector("span")!;
      const text = root.querySelector("p")!;
      const before = {
        dot: dot.getBoundingClientRect().top,
        text: text.getBoundingClientRect().top,
      };
      load(root);
      expect(dot.getBoundingClientRect().top).toBeCloseTo(before.dot, 1);
      expect(text.getBoundingClientRect().top).toBeCloseTo(before.text, 1);
    }
  });

  it.each(MARKED)("keeps a dot between words in place: %s", (attribute) => {
    const root = mount(`<p style="margin:0;font:16px/24px sans-serif">Draft
        <span ${attribute} style="display:inline-block;width:4px;height:4px;background:#888"></span>
        Today</p>`);
    const dot = root.querySelector("span")!;
    const before = dot.getBoundingClientRect().top;
    load(root);
    expect(dot.getBoundingClientRect().top).toBeCloseTo(before, 1);
  });

  it.each(MARKED)("keeps a line in text waiting for data: %s", (attribute) => {
    const root = mount(
      `<p ${attribute} style="margin:0;font:16px/24px sans-serif"></p>
      <h3 ${attribute} style="margin:0;font:20px/28px sans-serif"></h3>`,
    );
    load(root);
    expect(root.querySelector("p")!.getBoundingClientRect().height).toBe(24);
    expect(root.querySelector("h3")!.getBoundingClientRect().height).toBe(28);
  });

  it.each(MARKED)("keeps an empty pill its full height: %s", (attribute) => {
    const root = mount(
      `<span ${attribute} style="display:inline-block;padding:4px 12px;font:16px/24px sans-serif;background:#888"></span>`,
    );
    load(root);
    const pill = root.querySelector("span")!.getBoundingClientRect();
    expect(pill.height).toBe(32);
    expect(pill.width).toBeGreaterThan(24);
  });

  it("leaves an ignored icon on its own baseline", () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = `.icon { display: inline-block; line-height: 1 } .icon::before { content: "★" }`;
    const root = mount(
      `<p style="margin:0;font:16px/24px sans-serif"><i class="icon" aria-hidden="true" skullet-ignore></i> Starred</p>`,
    );
    const icon = root.querySelector("i")!;
    const before = icon.getBoundingClientRect().top;
    load(root);
    expect(icon.getBoundingClientRect().top).toBeCloseTo(before, 1);
    style.remove();
  });

  it("still supplies a line for ordinary empty text", () => {
    const root = mount(`<span></span>`);
    load(root);
    expect(
      root.querySelector("span")!.getBoundingClientRect().width,
    ).toBeGreaterThan(0);
    expect(
      getComputedStyle(root.querySelector("span")!, "::before").content,
    ).toBe('"000000"');
  });
});
