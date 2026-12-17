import { afterEach, describe, expect, it } from "vitest";
import { bonesIn } from "@skullet/test-cases";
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
    const paragraph = root.querySelector("p")!.getBoundingClientRect().height;
    expect(paragraph).toBeGreaterThanOrEqual(24);
    expect(paragraph % 24).toBe(0);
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

  // What torph 0.2 renders for "Copy", its probes 100px off the label
  const MORPH = `<span><span aria-hidden="true"><i style="position: absolute; left: 0; top: 0"><i style="position: absolute; left: 100px; top: 0"></i><i style="position: absolute; left: 0; top: 100px"></i></i>Copy</span></span>`;

  it("draws nothing for the empty probes a text morph measures with", () => {
    const root = mount(
      `<div style="position:relative;width:60px;font:16px/24px sans-serif">${MORPH}</div>`,
    );
    load(root);
    const bones = bonesIn(root).map((bone) => bone.getBoundingClientRect());
    expect(bones).toHaveLength(1);
    expect(bones[0]!.right).toBeLessThan(
      root.getBoundingClientRect().left + 60,
    );
  });

  it("draws a button around a morphing label as one block", () => {
    const root = mount(
      `<button style="position:relative;border:0;padding:8px;background:#888">${MORPH}</button>`,
    );
    load(root);
    expect(bonesIn(root)).toHaveLength(1);
    expect(bonesIn(root)[0]!.getBoundingClientRect().height).toBeCloseTo(
      root.querySelector("button")!.getBoundingClientRect().height,
      0,
    );
  });

  it("still supplies a line for empty text in a hidden subtree, or out of flow", () => {
    const root = mount(
      `<div aria-hidden="true"><b></b></div><b style="position: absolute"></b>`,
    );
    load(root);
    for (const text of root.querySelectorAll("b")) {
      expect(getComputedStyle(text, "::before").content).toMatch(/^"0+"$/);
    }
  });

  const MASK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Crect width='20' height='20'/%3E%3C/svg%3E")`;
  const OWN_BEFORE = {
    "an inline ::before": `.icon::before { content: "★" }`,
    "an icon font's ::before": `.icon { display: inline-block; line-height: 1 } .icon::before { display: inline-block; content: "★" }`,
    "a ::before of fixed size": `.icon::before { content: ""; display: inline-block; width: 20px; height: 20px; background: #000 }`,
  };
  const OTHERS = {
    "an ::after": `.icon::after { content: "★" }`,
    "a ::before in a layer": `@layer icons { .icon::before { content: "★" } }`,
    "a mask": `.icon { display: inline-block; width: 20px; height: 20px; background: #000; -webkit-mask-image: ${MASK}; mask-image: ${MASK} }`,
    "a padded background image": `.icon { display: inline-block; padding: 10px; background-image: ${MASK} }`,
  };

  it.each([
    ...Object.entries(OWN_BEFORE).flatMap(([name, css]) =>
      ["<i>", "<span>", `<i aria-hidden="true">`].map((tag) => [
        name,
        tag,
        css,
      ]),
    ),
    [
      "an inline ::before",
      `<span aria-hidden="true">`,
      OWN_BEFORE["an inline ::before"],
    ],
    ...Object.entries(OTHERS).map(([name, css]) => [
      name,
      `<i aria-hidden="true">`,
      css,
    ]),
  ])("keeps an icon drawn with %s its own size: %s", (_, tag, css) => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = css;
    const root = mount(
      `<p style="margin:0;font:16px/24px sans-serif">${tag.replace(">", ` class="icon">`)}</${tag.match(/\w+/)![0]}><b> Starred</b></p>`,
    );
    const boxes = () =>
      ["p", ".icon", "b"].flatMap((selector) => {
        const box = root.querySelector(selector)!.getBoundingClientRect();
        return [box.left, box.top, box.width, box.height];
      });
    const before = boxes();
    load(root);
    boxes().forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 1));
    style.remove();
  });
});
