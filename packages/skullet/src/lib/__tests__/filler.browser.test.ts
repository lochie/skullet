import { bonesIn } from "@skullet/test-cases";
import { afterEach, describe, expect, it } from "vitest";
import { forgetShapes, Ghost, Memory, INLINE_SCRIPT, SKULLET_CSS } from "..";

const ghosts: Ghost[] = [];

function load(markup: string, width = 340) {
  const root = document.body.appendChild(document.createElement("div"));
  root.style.cssText = `width: ${width}px; font: 16px/24px sans-serif`;
  root.innerHTML = `<style>:is(h1, h2, h3, p) { margin: 0; font: inherit }</style><div skullet-ghost>${markup}</div>`;
  ghosts.push(new Ghost(root, { exact: true }));
  return root;
}

const contents = (root: Element, selector: string) =>
  [...root.querySelectorAll(selector)].map(
    (element) => getComputedStyle(element, "::before").content,
  );

const boxes = (root: Element) => {
  const origin = root.getBoundingClientRect();
  return bonesIn(root).map((bone) => {
    const box = bone.getBoundingClientRect();
    return [
      box.left - origin.left,
      box.top - origin.top,
      box.width,
      box.height,
    ].map(Math.round) as [number, number, number, number];
  });
};

afterEach(() => {
  ghosts.splice(0).forEach((ghost) => ghost.destroy());
  document.body.replaceChildren();
});

describe("filler in empty text", () => {
  it.each(["h1", "h2", "h3", "h4", "h5", "h6", "li", "dt"])(
    "gives %s a couple of words",
    (tag) => {
      const root = load(`<${tag}></${tag}>`);
      expect(contents(root, tag)).toEqual(['"000000 00000"']);
    },
  );

  it.each(["p", "dd"])("gives %s a couple of sentences", (tag) => {
    const root = load(`<${tag} style="margin: 0"></${tag}>`);
    expect(contents(root, tag)[0]!.length).toBeGreaterThan(100);
    expect(boxes(root).length).toBeGreaterThan(1);
  });

  it.each(["span", "a", "b", "code", "i", "label", "small", "time"])(
    "keeps %s to one short word, as it may be a dot or a badge",
    (tag) => {
      expect(contents(load(`<${tag}></${tag}>`), tag)).toEqual(['"000000"']);
    },
  );

  it("keeps a paragraph in a cell, link, button or label to a couple of words", () => {
    const root = load(
      `<table><tbody><tr><td><p></p></td></tr></tbody></table><a><p></p></a><button><p></p></button><label><p></p></label>`,
    );
    expect(contents(root, "p")).toEqual(Array(4).fill('"000000 00000"'));
  });

  it("draws one bar a line, the last one shorter, at any width", () => {
    for (let width = 200; width <= 760; width += 7) {
      const root = load(`<p></p>`, width);
      const bars = boxes(root);
      const lines = root.querySelector("p")!.offsetHeight / 24;
      expect(new Set(bars.map(([, y]) => y)).size, `${width}px`).toBe(lines);
      expect(bars.every(([x, , wide]) => x >= 0 && x + wide <= width)).toBe(
        true,
      );
    }
  });

  it("follows the text's alignment, and its cell's", () => {
    const root = load(
      `<p style="text-align: right"></p><p dir="rtl"></p><h1 style="text-align: center"></h1>
      <table style="width: 100%; border-spacing: 0"><tbody><tr><td style="padding: 0"></td><td style="height: 72px"><b>Tall</b></td></tr></tbody></table>`,
    );
    const within = (selector: string) => {
      const box = root.querySelector(selector)!.getBoundingClientRect();
      return bonesIn(root)
        .map((bone) => bone.getBoundingClientRect())
        .filter(({ top, left }) => {
          return top >= box.top && top < box.bottom && left < box.right;
        });
    };
    const edge = root.getBoundingClientRect();
    for (const selector of ["p", "[dir=rtl]"]) {
      const bars = within(selector);
      for (const { top } of bars) {
        const row = bars.filter((bar) => bar.top === top);
        expect(Math.max(...row.map((bar) => bar.right))).toBeCloseTo(
          edge.right,
          0,
        );
      }
    }
    const [title] = within("h1");
    expect(title!.left - edge.left).toBeCloseTo(edge.right - title!.right, 0);
    const cell = root.querySelector("td")!.getBoundingClientRect();
    const [bar] = within("td");
    expect(
      Math.abs(bar!.top + bar!.bottom - cell.top - cell.bottom) / 2,
    ).toBeLessThan(3);
  });

  it("draws clamped and truncated text only as far as it shows", () => {
    const clamped = load(
      `<p style="display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden"></p>`,
    );
    expect(boxes(clamped)).toHaveLength(2);
    const truncated = load(
      `<p style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis"></p>`,
    );
    expect(boxes(truncated)).toHaveLength(1);
    expect(boxes(truncated)[0]![2]).toBe(340);
  });

  it("never pushes the page or a row wider than its container", () => {
    const root = load(
      `<p style="white-space: nowrap"></p>
      <div style="display: flex; white-space: nowrap"><p></p><b>Beside it</b></div>
      <table><tbody><tr><td style="white-space: nowrap"><p></p></td></tr></tbody></table>`,
    );
    expect(root.scrollWidth).toBe(340);
    expect(root.querySelector("b")!.offsetWidth).toBeGreaterThan(40);
  });

  it("differs a little between siblings and rows, the same in every render", () => {
    const markup = `<p></p><p></p><p></p>
      <ul>${"<li><b></b><i></i><h3></h3></li>".repeat(3)}</ul>
      <table><tbody>${"<tr><td></td><td></td></tr>".repeat(3)}</tbody></table>`;
    const root = load(markup);
    expect(new Set(contents(root, "div > p")).size).toBe(3);
    expect(new Set(contents(root, "h3")).size).toBe(3);
    const cells = contents(root, "td");
    expect(new Set(cells).size).toBe(3);
    expect(cells[0]).toBe(cells[1]);
    expect(boxes(load(markup))).toEqual(boxes(root));
  });

  it("varies names and paragraphs from one div to the next, with less in each than on its own", () => {
    const card = "<div><img><h3></h3><b></b><p></p></div>";
    const root = load(`<section>${card.repeat(5)}</section>`);
    for (const tag of ["h3", "b", "p"]) {
      expect(new Set(contents(root, tag)).size, tag).toBe(5);
    }
    const [alone] = contents(load("<p></p>"), "p");
    for (const content of contents(root, "p")) {
      expect(content.length).toBeLessThan(alone!.length * 0.7);
    }
  });

  it("draws the same bars from the server's script as in the browser", async () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.style.cssText = "width: 340px; height: 600px; border: 0";
    const markup = `<h1></h1><p></p><p></p><div><p></p></div><div><b></b><p></p></div><table><tbody><tr><td></td></tr></tbody></table>`;
    frame.srcdoc = `<!doctype html><style>${SKULLET_CSS} body { margin: 0; font: 16px/24px sans-serif }</style><div id="root" skullet-loading><div skullet-ghost>${markup}</div><div skullet-layer></div></div><script>${INLINE_SCRIPT}</script>`;
    await new Promise((resolve) => (frame.onload = resolve));
    const root = frame.contentDocument!.querySelector<HTMLElement>("#root")!;
    await expect.poll(() => bonesIn(root).length).toBeGreaterThan(4);
    const served = boxes(root);
    ghosts.push(new Ghost(root, { exact: true }));
    expect(boxes(root)).toEqual(served);
  });

  it("keeps text that was empty when last shown to a stub", () => {
    const shown = document.body.appendChild(document.createElement("div"));
    shown.innerHTML = `<b>Ada</b><p></p>`;
    new Memory(shown, { id: "bio" }).destroy();
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = `<div skullet-ghost><b></b><p></p></div>`;
    ghosts.push(new Ghost(root, { id: "bio" }));
    expect(contents(root, "[skullet-snapshot] p")).toEqual(['"000000"']);
    forgetShapes();
  });

  it("never grows a dot, whatever tag draws it", () => {
    for (const tag of ["span", "i", "li", "p"]) {
      const root = load(
        `<div style="display: flex; align-items: center"><${tag} style="width: 8px; height: 8px; margin: 0; background: #888"></${tag}><b>Online</b></div>`,
      );
      const dot = root.querySelector(`div > ${tag}`)!.getBoundingClientRect();
      expect([dot.width, dot.height]).toEqual([8, 8]);
      expect(root.scrollWidth).toBe(340);
    }
  });

  it("gives way to an element's own ::before", () => {
    const root = load(
      `<style>.own::before { content: "★" }</style><p class="own"></p>`,
    );
    expect(contents(root, "p")).toEqual(['"★"']);
  });

  it("breaks every other line of a long paragraph, in the same place each time", () => {
    const text = "A few words of real text to wrap. ".repeat(6);
    for (const inside of ["", text, `${text}<a>${text}</a>`]) {
      const markup = `<p>${inside}</p>`;
      const root = load(markup);
      const bars = boxes(root).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      const rows = [...new Set(bars.map(([, y]) => y))].map((y) =>
        bars.filter((bar) => bar[1] === y),
      );
      expect(rows.length).toBeGreaterThan(2);
      rows.forEach((row, i) => {
        const whole = i % 2 || i === rows.length - 1;
        expect(row).toHaveLength(whole ? 1 : 2);
        if (whole) return;
        const gap = row[1]![0] - row[0]![0] - row[0]![2];
        expect(Math.abs(gap - 7)).toBeLessThanOrEqual(2);
        expect(Math.min(row[0]![2], row[1]![2])).toBeGreaterThan(50);
      });
      expect(boxes(load(markup))).toEqual(boxes(root));
    }
  });

  it.each([
    ["h2", 4],
    ["label", 4],
    ["p", 2],
  ])("keeps a %s of %i lines whole", (tag, lines) => {
    const text = Array(lines).fill("Long enough to have a gap").join("<br>");
    const root = load(`<${tag} style="display: block">${text}</${tag}>`);
    expect(boxes(root)).toHaveLength(lines);
  });
});
