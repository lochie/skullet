import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ghost } from "../ghost";
import { Memory } from "../memory";
import { Reveal } from "../reveal";
import {
  forgetShapes,
  recallShape,
  recallStored,
  rememberShape,
  storeShapes,
} from "../shapes";
import { restore } from "../snapshot";
import { store } from "../stored";

const KEY = "skullet:shapes";
const whole = () => localStorage.getItem(KEY) ?? "";
/** Less the era's random letters, which could spell anything. */
const raw = () => whole().replace(/"era":"\w*",/, "");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Two frames, the first of which paints, however long a busy machine takes over them. */
const painted = async () => {
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  await wait(0);
};

const fragment = (markup: string) => {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content;
};

const place = (width = 400) => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.width = `${width}px`;
  return element;
};

const css = (text: string) => {
  const style = document.body.appendChild(document.createElement("style"));
  style.textContent = text;
  return style;
};

/** Shows `markup`, then leaves only what a later visit would find. */
const visit = (markup: string, width?: number, id = "shape") => {
  const root = place(width);
  const reveal = new Reveal(root, { id });
  reveal.show(fragment(markup));
  storeShapes();
  reveal.destroy();
  root.remove();
  forgetShapes({ persisted: false });
};

const comeBack = (width?: number, id = "shape") => {
  const root = place(width);
  const reveal = new Reveal(root, { id });
  const pane = reveal.load();
  const shape = root.querySelector<HTMLElement>("[skullet-snapshot]")!;
  return { root, reveal, pane, shape };
};

const real = (markup: string, width?: number) => {
  const root = place(width);
  root.append(fragment(markup));
  return root;
};

const linesOf = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set(
    [...range.getClientRects()].map((rect) => Math.round(rect.top)),
  ).size;
};

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.classList.remove("dark");
  forgetShapes();
});

describe("what a stored shape holds", () => {
  const PROBES: [name: string, secret: string, markup: string][] = [
    ["a link", "zqhref", `<a href="/u/zqhref">x</a>`],
    ["a label", "zqaria", `<b aria-label="zqaria">x</b>`],
    ["a title", "zqtitle", `<b title="zqtitle">x</b>`],
    ["an id", "zqid", `<b id="zqid">x</b>`],
    ["a data attribute", "zqdata", `<b data-user="zqdata">x</b>`],
    ["a data attribute's name", "zqname", `<b data-zqname>x</b>`],
    ["a class", "zqclass", `<b class="user-zqclass">x</b>`],
    ["a role", "zqrole", `<b role="zqrole">x</b>`],
    ["a placeholder", "zqplace", `<input placeholder="zqplace">`],
    ["an input's name", "zqinput", `<input name="zqinput" type="zqinput">`],
    ["a date", "2031-07", `<time datetime="2031-07-01">x</time>`],
    [
      "a number",
      "48151623",
      `<table><tr><td width="48151623" id="48151623">x</td></tr></table>`,
    ],
    ["a language", "zq-lang", `<p lang="zq-lang">x</p>`],
    ["an image", "zqsrc", `<img src="data:,zqsrc" alt="zqsrc">`],
    ["a frame", "zqframe", `<iframe name="zqframe" srcdoc="zqframe"></iframe>`],
    [
      "a style's file",
      "zqurl",
      `<p style="background:url('/a;b/zqurl.png')">x</p>`,
    ],
    [
      "a style's variable",
      "zqvar",
      `<p style="--name:'zqvar';--zqvar:1px">x</p>`,
    ],
    ["a variable read", "zqread", `<p style="width:var(--zqread)">x</p>`],
    [
      "a style's string",
      "zqstring",
      `<p style="--a:'b;width:zqstring;'">x</p>`,
    ],
    [
      "a font",
      "zqfont",
      `<p style="font-family:zqfont;font:12px zqfont">x</p>`,
    ],
    [
      "a variable's fallback",
      "zqfall",
      `<style>b{width:var(--w)}</style><p style="width:var(--w, zqfall)">x</p>`,
    ],
    [
      "a grid area with a variable",
      "zqarea",
      `<style>b{width:var(--w)}</style><p style="grid-area:var(--w) / zqarea">x</p>`,
    ],
    ["a fallback", "zqback", `<p style="width:env(zqback, 5px)">x</p>`],
    [
      "a grid line",
      "zqline",
      `<p style="grid-template-columns:[zqline] 1fr;grid-row:zqline / span 2">x</p>`,
    ],
    [
      "a border's image",
      "zqimage",
      `<p style="border-image:url(/zqimage.png) 30">x</p>`,
    ],
    ["a grid area", "zqarea", `<p style="grid-area:zqarea">x</p>`],
    [
      "a transition name",
      "zqmove",
      `<p style="view-transition-name:zqmove">x</p>`,
    ],
    ["Latin text", "zqtext", `<p>zqtext</p>`],
    ["digits", "90210", `<p>90210</p>`],
    ["punctuation", "@", `<p>a@b.c</p>`],
    ["accented text", "é", `<p>Zéé</p>`],
    ["Cyrillic text", "Иван", `<p>Иван Петров</p>`],
    ["Japanese text", "田中", `<p>田中太郎</p>`],
    ["Arabic text", "محمد", `<p dir="auto">محمد علي</p>`],
    ["an emoji", "💀", `<p>hi 💀</p>`],
    ["a comment", "zqcomment", `<p>x<!-- zqcomment --></p>`],
    ["a field's text", "Ольга", `<textarea>Ольга</textarea>`],
    [
      "an option",
      "zqoption",
      `<select><option value="zqoption">zqoption</select>`,
    ],
    [
      "a drawing's title",
      "Борис",
      `<svg><title>Борис</title><desc>Борис</desc></svg>`,
    ],
    [
      "a drawing's text",
      "zqsvg",
      `<svg><text>zqsvg</text><image href="/zqsvg.png"/></svg>`,
    ],
    ["a drawing's path", "M1 2 3 4", `<svg><path d="M1 2 3 4"/></svg>`],
    ["a custom element", "zqcustom", `<x-user name="zqcustom">x</x-user>`],
  ];

  it("isn't any of a drawing", async () => {
    visit(
      `<a id="zq1" href="#zq2"><svg viewBox="0 0 48 24" width="48" height="24" id="zq3" aria-label="zq4" aria-labelledby="zq5" data-icon="zq6" class="zq7" style="fill: red; d: path('M9 9h3'); --zq8: 1">
        <title id="zq9">zqtitle</title><desc>zqdesc</desc><defs><symbol id="zq10" viewBox="0 0 7 7"><path d="M7 7h9z"/></symbol></defs>
        <g transform="translate(3 4)"><path id="zq11" d="M1 2h3z" stroke-dasharray="5 7"/><polygon points="1,2 3,4 5,6"/><circle cx="17" cy="19" r="3"/><text x="1" y="2">zqtext</text><use href="#zq10"/></g>
      </svg></a>`,
    );
    expect(raw()).toContain("<svg");
    expect(raw()).not.toMatch(
      /zq|viewBox|path|polygon|circle|points|M\d|translate|0 0/,
    );
    const { shape, root } = comeBack();
    const icon = shape.querySelector("svg")!;
    expect(icon.childNodes).toHaveLength(0);
    expect(icon.getBoundingClientRect().width).toBe(48);
    expect(icon.getBoundingClientRect().height).toBe(24);
    await Promise.resolve();
    const [bone] = bonesIn(root);
    expect(bone!.getBoundingClientRect().width).toBeCloseTo(48, 0);
    expect(bone!.getBoundingClientRect().height).toBeCloseTo(24, 0);
  });

  it.each(PROBES)("isn't %s", (_, secret, markup) => {
    visit(markup);
    expect(raw()).not.toBe("");
    expect(raw()).not.toContain(secret);
  });

  it("never empties a drawing's attribute, which logs an error", () => {
    css(`svg[width], svg[viewBox] { display: block }`);
    const set = vi.spyOn(Element.prototype, "setAttribute");
    visit(`<svg viewBox="0 0 24 24" width="1em" height="1em"></svg>`);
    comeBack();
    expect(recallStored("shape")).toContain(`width="0"`);
    for (const [name, value] of set.mock.calls) {
      if (/^(viewBox|width|height)$/.test(name)) expect(value).not.toBe("");
    }
    set.mockRestore();
  });

  it("isn't a shadow root", () => {
    const content = fragment(`<div style="height: 40px"></div>`);
    content.firstElementChild!.attachShadow({ mode: "open" }).innerHTML =
      "<p>zqshadow</p>";
    const reveal = new Reveal(place(), { id: "shape" });
    reveal.show(content);
    storeShapes();
    reveal.destroy();
    expect(raw()).not.toBe("");
    expect(raw()).not.toContain("zqshadow");
  });

  it("isn't a custom element that would run again", () => {
    let ran = 0;
    customElements.define(
      "x-counted",
      class extends HTMLElement {
        connectedCallback() {
          ran++;
          this.attachShadow({ mode: "open" }).innerHTML =
            `<p style="margin: 0; height: 70px">zqshadow</p>`;
        }
      },
    );
    css("x-counted { display: block }");
    visit(`<x-counted name="zqname"></x-counted>`);
    expect(ran).toBe(1);
    expect(raw()).not.toContain("zq");
    expect(comeBack().pane.offsetHeight).toBe(70);
    expect(ran).toBe(1);
  });

  it("isn't its key", () => {
    visit("<p>x</p>", 400, "user:zqkey@example.com");
    expect(raw()).not.toContain("zqkey");
    expect(recallStored("user:zqkey@example.com")).not.toBeNull();

    const before = location.href;
    history.replaceState(null, "", "/projects/zqpath");
    const reveal = new Reveal(place());
    reveal.show(fragment("<p>x</p>"));
    storeShapes();
    reveal.destroy();
    history.replaceState(null, "", before);
    expect(raw()).not.toContain("zqpath");
  });

  it("is only what the page's CSS selects by", () => {
    css(`
      .card .md\\:w-1\\/2, #hero { color: red }
      [data-state="open"], [data-size^="l" i], [aria-busy], [data-user$=".png"] { color: red }
      @media (min-width: 1px) { @supports (color: red) { .nested { color: red } } }
      [class*="col-"] { color: red }
    `);
    visit(
      `<div class="card zqone md:w-1/2 nested" id="hero" data-state="open" data-size="Large-zqtwo" aria-busy="zqthree" data-user="zqfour.png">x</div>
       <div class="zqcol-5" id="zqfive" data-state="zqsix">x</div>`,
    );
    const shape = fragment(recallStored("shape")!);
    const [first, second] = shape.children;
    expect(first!.className).toBe("card md:w-1/2 nested");
    expect(first!.matches(`#hero[data-state="open"][data-size^="l" i]`)).toBe(
      true,
    );
    expect(first!.matches(`[aria-busy][data-user$=".png"]`)).toBe(true);
    expect(second!.matches(`[class*="col-"][data-state]`)).toBe(true);
    expect(second!.matches(`[data-state="open"]`)).toBe(false);
    expect(raw()).not.toContain("zq");
  });

  it("reads constructed sheets, and rules added since", () => {
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets.push(sheet);
    visit(`<p class="late">x</p>`);
    expect(recallStored("shape")).not.toContain("late");

    sheet.insertRule(".late { color: red }");
    visit(`<p class="late">x</p>`);
    expect(recallStored("shape")).toContain("late");
    document.adoptedStyleSheets.pop();
  });

  it("reads past rules that select nothing", async () => {
    css(`
      @charset "utf-8"; @import url("data:text/css,.imported{color:red}"); @namespace svg url(http://www.w3.org/2000/svg);
      @layer one, two;
      @font-face { font-family: Face; src: local("Arial") }
      @property --zqsize { syntax: "<length>"; inherits: true; initial-value: 0px }
      @counter-style dots { system: cyclic; symbols: "-" }
      @keyframes spin { from { opacity: 0 } to { opacity: 1 } }
      @page { margin: 1cm }
      @font-palette-values --pal { font-family: Face }
      @position-try --above { top: 0 }
      @view-transition { navigation: auto }
      @starting-style { .starting { opacity: 0 } }
      @scope (.scope) to (.limit) { .scoped { color: red } }
      .last { color: red }
    `);
    // Firefox has no sheet until its imports load
    await wait(100);
    visit(`<p class="scope last imported zqother">x</p>`);
    expect(recallStored("shape")).toMatch(/class="(scope )?last( imported)?"/);
  });

  it("is one rough width for each text", () => {
    visit(`<p>Hello <b>Ada</b> and everyone</p>`);
    expect(recallStored("shape")).toMatch(
      /^<p>\d+(\.5)? <b>\d+(\.5)?<\/b> \d+(\.5)?<\/p>$/,
    );
  });

  it("never rounds a text to nothing", () => {
    visit(`<b>1</b><b>.</b><b>99+</b>`);
    const widths = recallStored("shape")!
      .match(/[\d.]+(?=<)/g)!
      .map(Number);
    expect(widths).toHaveLength(3);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(0.5);
  });

  it("is the same however often it's saved", () => {
    const text = `<p>${"Some longer words to measure ".repeat(6)}</p>`;
    visit(text);
    const first = recallStored("shape");
    for (let i = 0; i < 10; i++) visit(text);
    expect(recallStored("shape")).toBe(first);
  });

  it("says a text was broken, and roughly how often, never where", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `zq${i}`);
    const numbers = /^<(p|pre)( style="[^"]*")?>[\d.]+\/\d+<\/\1>$/;
    visit(`<pre>${lines.join("\n")}</pre>`);
    expect(recallStored("shape")).toMatch(numbers);
    visit(`<p>${lines.join("<br>")}</p>`);
    expect(recallStored("shape")).toMatch(numbers);

    visit(`<p>one\nline</p>`);
    expect(recallStored("shape")).not.toContain("/</p>");
    expect(recallStored("shape")).toMatch(/^<p>[\d.]+<\/p>$/);
  });

  describe("counts typed breaks", () => {
    const breaksOf = (count: number) => {
      visit(
        `<p>${Array(count + 1)
          .fill("A line")
          .join("<br>")}</p>`,
      );
      return Number(/\/(\d+)</.exec(recallStored("shape")!)?.[1] ?? 0);
    };
    const storedAs = (random: number, count: number) => {
      vi.spyOn(Math, "random").mockReturnValue(random);
      const breaks = breaksOf(count);
      vi.restoreAllMocks();
      forgetShapes();
      return breaks;
    };

    it.each([0, 1, 2, 3])("exactly up to three: %i", (count) => {
      expect([0, 0.5, 0.99].map((random) => storedAs(random, count))).toEqual([
        count,
        count,
        count,
      ]);
    });

    it.each([
      [4, 1],
      [14, 1],
      [15, 2],
      [24, 2],
    ])("%i give or take %i", (count, most) => {
      expect(storedAs(0, count)).toBe(count - most);
      expect(storedAs(0.5, count)).toBe(count);
      expect(storedAs(0.99, count)).toBe(count + most);
    });

    it.each([4, 20])("the same however often they're saved: %i", (count) => {
      for (const random of [0, 0.99]) {
        vi.spyOn(Math, "random").mockReturnValue(random);
        const first = breaksOf(count);
        vi.restoreAllMocks();
        for (let i = 0; i < 12; i++) expect(breaksOf(count)).toBe(first);
        forgetShapes();
      }
    });

    it("again once they've changed", () => {
      expect(breaksOf(20)).toBeGreaterThan(17);
      expect(breaksOf(2)).toBe(2);
      expect(Math.abs(breaksOf(4) - 4)).toBeLessThanOrEqual(1);
    });
  });

  it("goes when it's from another version, even with nothing to remember", () => {
    const old = JSON.stringify({ v: 2, shapes: { a: `<a href="/zqold">` } });
    localStorage.setItem(KEY, old);
    visit("<p>x</p>");
    expect(raw()).not.toContain("zqold");

    localStorage.setItem(KEY, old);
    const reveal = new Reveal(place(), { id: "other", remember: false });
    reveal.show(fragment("<p>x</p>"));
    reveal.destroy();
    expect(raw()).not.toContain("zqold");
  });
});

describe("a stored shape at another width", () => {
  const LINE = "Some words that take up room. ";
  const WIDTHS = [
    [400, 400],
    [400, 250],
    [400, 392],
    [250, 400],
    [900, 340],
  ] as const;

  it.each([
    [
      "a state",
      `.panel[data-state="open"] { padding: 40px 0 }`,
      `<div class="panel" data-state="open"><p>One</p><p>Two</p></div>`,
    ],
    ["an id", `#hero { padding: 30px 0 }`, `<div id="hero"><p>One</p></div>`],
    [
      "Vue's scoped CSS",
      `.card[data-v-7ba5bd90] { display: flex; flex-direction: column; gap: 16px }`,
      `<div class="card" data-v-7ba5bd90><p>One</p><p>Two</p></div>`,
    ],
    [
      "a link",
      `a[href] { display: block; padding: 10px }`,
      `<a href="/x">One</a><a href="/y">Two</a>`,
    ],
    [
      "printed attributes",
      `[data-label]::before { content: attr(data-label); display: block }`,
      `<p data-label="Total">5</p>`,
    ],
    [
      "its place among others",
      `li:nth-child(2) { padding: 20px } li:last-child { padding: 30px } li:empty { height: 50px } b:only-child { display: block; padding: 9px }`,
      `<ul><li>a</li><li>b</li><li></li><li><b>c</b> d</li></ul>`,
    ],
    [
      "a container's width",
      `.wrap { container-type: inline-size } .grid { display: grid; gap: 8px } @container (min-width: 300px) { .grid { grid-template-columns: 1fr 1fr } }`,
      `<div class="wrap"><div class="grid"><p>One</p><p>Two</p><p>Three</p></div></div>`,
    ],
    [
      "inline styles",
      `p { height: calc(var(--rows) * 10px) }`,
      `<p style="--rows: 5; padding: 8px 4%">x</p><div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(120px, 1fr));gap:8px"><i>a</i><i>b</i><i>c</i></div>`,
    ],
    [
      "a drawing and a field",
      `svg { width: 48px }`,
      `<svg viewBox="0 0 24 12"><path d="M0 0h24v12H0z"/></svg><textarea rows="3">a</textarea>`,
    ],
    [
      "fields by kind",
      ``,
      `<input type="checkbox"><br><input type="hidden" value="x"><input type="RADIO"> <input type="range"><br><input><select multiple size="3"><option>a</option></select>`,
    ],
    [
      "a grid's lines",
      ``,
      `<div style="display:grid;grid-template-columns:repeat(3, 1fr);grid-auto-rows:minmax(30px, auto);gap:4px"><i style="grid-column:span 2">a</i><i style="grid-row:1 / span 3">b</i><i>c</i><i style="grid-column:1 / -1">d</i></div>`,
    ],
    [
      "a shorthand with a variable",
      `:root { --space: 12px } b { color: var(--space) }`,
      `<p style="padding:var(--space) 4px;margin:1px">x</p>`,
    ],
    [
      "a table",
      `td { padding: 6px }`,
      `<table><tr><td colspan="2">One</td></tr><tr><td rowspan="2">Two</td><td>x</td></tr><tr><td>y</td></tr></table>`,
    ],
    [
      "a hint",
      `p { line-height: 24px }`,
      `<table style="border-spacing: 0"><tr skullet-ignore style="height: 4px"><td style="height: 4px; padding: 0"></td></tr><tr><td>Available</td></tr></table><div skullet-block style="height: 30px"></div><p skullet-ignore>Not drawn</p>`,
    ],
    ...['aria-hidden="true"', "skullet-block", "skullet-ignore"].map(
      (hint) =>
        [
          `a dot with ${hint}`,
          `p { font: 16px/24px sans-serif }`,
          `<div style="display: flex; align-items: baseline; gap: 8px"><span ${hint} style="display: inline-block; width: 10px; height: 10px"></span><p>An activity</p></div><p>Draft <span ${hint} style="display: inline-block; width: 4px; height: 4px"></span> Today</p>`,
        ] as [string, string, string],
    ),
  ])("keeps the height of content styled by %s", (_, rules, markup) => {
    css(`${rules} p, ul { margin: 0 }`);
    for (const [from, to] of WIDTHS) {
      visit(markup, from);
      const { pane, reveal } = comeBack(to);
      const { offsetHeight } = real(markup, to);
      expect(pane.offsetHeight, `${from} to ${to}`).toBe(offsetHeight);
      reveal.destroy();
      forgetShapes();
    }
  });

  it("wraps as many lines as the real text where it was saved", () => {
    css(`p { margin: 0; font: 16px/24px sans-serif }`);
    for (let words = 1; words < 12; words++) {
      const markup = `<p>${LINE.repeat(words)}</p>`;
      visit(markup, 400);
      const { pane, reveal } = comeBack(400);
      expect(pane.offsetHeight).toBe(real(markup, 400).offsetHeight);
      reveal.destroy();
      forgetShapes();
    }
  });

  it("keeps a photo beside text at its size, this visit and the next", () => {
    const text = "Some words that run on past the end of a line or two ";
    const markup = `<div style="display: flex; gap: 12px"><img width="64" height="64"><p style="margin: 0">${text.repeat(3)}</p></div>`;
    const box = (root: Element) => {
      const { width, height } = root
        .querySelector("img")!
        .getBoundingClientRect();
      return [width, height];
    };
    rememberShape("shape", real(markup, 374));
    const now = real("", 374);
    now.append(restore(recallShape("shape")!));
    expect(box(now)).toEqual([64, 64]);
    visit(markup, 374);
    expect(box(comeBack(374).shape)).toEqual([64, 64]);
  });

  it("wraps text beside an image as the real one does", () => {
    const words = "Some words that run on past the end of a line or two";
    const markup = Array.from(
      { length: 10 },
      (_, i) =>
        `<div style="display: flex; gap: 12px"><img width="64" height="64" style="border-radius: 8px"><p style="margin: 0">${words.repeat(2).slice(i * 3)}</p></div>`,
    ).join("");
    const fitted: number[] = [];
    const { remove } = Element.prototype;
    const spy = vi
      .spyOn(Element.prototype, "remove")
      .mockImplementation(function (this: Element) {
        if (this.isConnected && (this as HTMLElement).inert)
          for (const image of this.querySelectorAll("img"))
            fitted.push(image.getBoundingClientRect().width);
        remove.call(this);
      });
    visit(markup, 374);
    spy.mockRestore();
    expect(fitted).toEqual(Array(10).fill(64));
    expect(comeBack(374).shape.offsetHeight).toBe(
      real(markup, 374).offsetHeight,
    );
  });

  it("wraps generic words closely at any other", () => {
    css(`p { margin: 0; font: 16px/24px sans-serif }`);
    const markup = `<p>${LINE.repeat(8)}</p>`;
    for (const [from, to] of WIDTHS) {
      visit(markup, from);
      const { pane, reveal } = comeBack(to);
      const miss = pane.offsetHeight - real(markup, to).offsetHeight;
      expect(Math.abs(miss), `${from} to ${to}`).toBeLessThanOrEqual(48);
      reveal.destroy();
      forgetShapes();
    }
  });

  it("scales with the font across a breakpoint", () => {
    css(
      `.wrap { container-type: inline-size } p { margin: 0; width: max-content; font-size: 32px } @container (max-width: 500px) { p { font-size: 16px } }`,
    );
    visit(`<div class="wrap"><p>Quarterly planning notes</p></div>`, 900);
    const wide = comeBack(900).shape.querySelector("p")!.offsetWidth;
    const narrow = comeBack(400).shape.querySelector("p")!.offsetWidth;
    expect(wide / narrow).toBeCloseTo(2, 1);
  });

  it("allows for letter-spacing and case", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5); // No offset, so what's left is a letter or so
    css(
      `p { margin: 0; width: max-content; font-family: sans-serif } .a { letter-spacing: 4px } .b { text-transform: uppercase }`,
    );
    for (const name of ["a", "b"]) {
      const markup = `<p class="${name}">Quarterly planning notes</p>`;
      visit(markup);
      const shape = comeBack().shape.querySelector("p")!.offsetWidth;
      const width = real(markup).querySelector("p")!.offsetWidth;
      expect(Math.abs(shape / width - 1)).toBeLessThan(0.08);
      forgetShapes();
    }
    vi.restoreAllMocks();
  });

  it("looks the same each time, and after it's resized there and back", async () => {
    visit(`<p>${LINE.repeat(5)}</p><pre>a\nb\nc\nd\ne\nf</pre>`);
    const first = comeBack();
    const second = comeBack();
    const before = first.shape.innerHTML;
    expect(second.shape.innerHTML).toBe(before);

    first.root.style.width = "250px";
    await wait(100);
    first.root.style.width = "400px";
    await wait(100);
    expect(first.shape.innerHTML).toBe(before);
  });

  it("follows the page from light to dark", () => {
    css(
      `.card { background: rgb(255, 255, 255) } .dark .card { background: rgb(0, 0, 0) }`,
    );
    visit(`<div class="card"><p>One</p><p>Two</p></div>`);
    document.documentElement.classList.add("dark");
    const card = comeBack().shape.querySelector(".card")!;
    expect(getComputedStyle(card).backgroundColor).toBe("rgb(0, 0, 0)");
  });

  it("eases to the real height where a broken text missed it", async () => {
    css(`p { margin: 0; font: 16px/24px sans-serif; white-space: pre-line }`);
    const markup = `<p>One\nTwo\nThree\nFour\nFive</p><p>One</p><p>Two</p>`;
    vi.spyOn(Math, "random").mockReturnValue(0); // One break fewer than it has
    visit(markup);
    vi.restoreAllMocks();
    const { root, reveal, pane } = comeBack();
    expect(pane.offsetHeight).toBe(6 * 24);
    // Data any sooner reveals at once, with no skeleton shown
    await wait(200);
    reveal.show(fragment(markup));
    await Promise.resolve();
    const eases = root
      .getAnimations()
      .map(({ effect }) => (effect as KeyframeEffect).getKeyframes())
      .map((frames) => frames.map(({ height }) => height));
    expect(eases).toEqual([["144px", "168px"]]);
    reveal.destroy();
  });

  it("is stored though another script's font sets taller lines", () => {
    visit(`<p>Nice 🎉</p><p>สวัสดีครับ</p><p>محمد</p>`);
    expect(recallStored("shape")).not.toBeNull();
  });

  it("counts its words again before paint when its font changes", async () => {
    // Letters so much wider that the old words must resize the box, whatever fonts a machine has
    const wide = `p { margin: 0; font: 16px/24px monospace; letter-spacing: 8px }`;
    const style = css(wide);
    visit(`<p>${"A paragraph that runs to several lines. ".repeat(6)}</p>`);
    const real = comeBack().pane.offsetHeight;
    style.textContent = `p { margin: 0; font: 16px/24px serif }`;
    const { pane } = comeBack();
    await Promise.resolve();
    const heights: number[] = [];
    const watch = new ResizeObserver(() => heights.push(pane.offsetHeight));
    watch.observe(pane);
    await painted();
    const words = pane.textContent;
    heights.length = 0;
    style.textContent = wide;
    await painted();
    watch.disconnect();
    expect(pane.textContent).not.toBe(words);
    expect(heights.every((height) => height === real)).toBe(true);
    expect(pane.offsetHeight).toBe(real);
  });

  it("counts its words again when a web font loads, with no change to its size", async () => {
    const url = new URL(
      "../../../../../site/src/fonts/OpenRunde-Bold.woff2?stored",
      import.meta.url,
    ).href;
    css(`@font-face { font-family: Stored; src: url("${url}") }
      p { margin: 0; font: 16px/24px Stored, monospace }`);
    visit(`<p>Some words on a line</p>`);
    await document.fonts.ready;
    css(`@font-face { font-family: Late; src: url("${url}&late") }
      p { font-family: Late, monospace }`);
    const { pane } = comeBack();
    const before = { words: pane.textContent, height: pane.offsetHeight };
    await document.fonts.ready;
    await painted();
    expect(pane.offsetHeight).toBe(before.height);
    expect(pane.textContent).not.toBe(before.words);
    expect(pane.textContent).toBe(comeBack().pane.textContent);
  });

  it("isn't stored when the CSS that lays it out can't be read", () => {
    const style = css(`.box { padding: 60px }`);
    Object.defineProperty(style.sheet, "cssRules", {
      get() {
        throw new DOMException("Not allowed", "SecurityError");
      },
    });
    visit(`<div class="box">x</div>`, 400, "boxed");
    visit(`<div>x</div>`, 400, "plain");
    expect(recallStored("boxed")).toBeNull();
    expect(recallStored("plain")).not.toBeNull();
  });

  describe("needn't be exact", () => {
    // `:checked` isn't stored, so the copy misses what it adds
    const ticked = (height: number, name = "") => {
      css(`input:checked + p { height: ${height}px; margin: 0 }`);
      return `<div class="${name}"><input type="checkbox" checked><p>x</p><div style="height: 200px"></div></div>`;
    };
    const blind = (text: string) =>
      Object.defineProperty(css(text).sheet, "cssRules", {
        get() {
          throw new DOMException("Not allowed", "SecurityError");
        },
      });

    it("stored and recalled when it's a little off", () => {
      const markup = ticked(80);
      visit(markup);
      const { shape } = comeBack();
      const off = real(markup).offsetHeight - shape.offsetHeight;
      expect(off).toBeGreaterThan(20);
      expect(off).toBeLessThan(80);
    });

    it("not stored when it's far off", () => {
      visit(ticked(400));
      expect(recallStored("shape")).toBeNull();
    });

    it("not stored a little off when an unreadable stylesheet may be why", () => {
      const markup = ticked(80, "from-elsewhere");
      blind(`.from-elsewhere { color: red }`);
      visit(markup);
      expect(recallStored("shape")).toBeNull();
    });

    it("stored though a stylesheet that names nothing in it can't be read", () => {
      const markup = ticked(80);
      blind(`@font-face { font-family: Elsewhere; src: local(Elsewhere) }`);
      visit(markup);
      expect(recallStored("shape")).not.toBeNull();
    });
  });
});

describe("a shape that only fits as it was", () => {
  const each = async (markup: string, width: number, times = 8) => {
    for (let i = 0; i < times; i++) {
      visit(markup, width);
      expect(raw(), "stored").toContain("<");
      const { pane, reveal } = comeBack(width);
      expect(pane.offsetHeight).toBe(real(markup, width).offsetHeight);
      reveal.destroy();
      forgetShapes();
      document.body.replaceChildren();
    }
  };

  it.each([
    "white-space: nowrap",
    "white-space: nowrap; overflow: hidden; text-overflow: ellipsis",
    "text-wrap: nowrap",
    "white-space: pre",
  ])("keeps %s on one line", async (style) => {
    await each(
      `<p style="margin: 0; ${style}">A preview far too long to fit on the one line it is given</p>`,
      200,
    );
  });

  it("keeps balanced text balanced", () => {
    visit(`<p style="text-wrap: balance">Some words go here</p>`);
    expect(raw()).toMatch(/text-wrap(-style)?: balance/);
  });

  it.each([
    [
      "an address in a table",
      380,
      `<table style="width: 100%"><tr><th>Name</th><th>Email</th><th>Role</th></tr>${[
        ["Ada Lovelace", "ada@example.com", "Owner"],
        ["Grace Hopper", "grace.hopper@navy.example.com", "Admin"],
        ["Alan Turing", "alan@example.com", "Member"],
      ]
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td style="padding: 8px">${cell}</td>`).join("")}</tr>`,
        )
        .join("")}</table>`,
    ],
    [
      "an address in a row",
      250,
      `<div style="display: flex; gap: 8px"><b>Ada Lovelace</b><span>ada.lovelace@example.com</span></div>`,
    ],
  ] as const)("never breaks %s", async (_, width, markup) => {
    css(`body { font: 16px/24px sans-serif }`);
    await each(markup, width);
  });
});

describe("what's sized by its text", () => {
  const SECRETS = ["Epilepsy", "Type 2 diabetes"];
  customElements.define(
    "skullet-test-chip",
    class extends HTMLElement {
      connectedCallback() {
        this.attachShadow({ mode: "open" }).textContent =
          this.getAttribute("n");
      }
    },
  );

  it.each([
    [
      "a custom element",
      (t: string) => `<skullet-test-chip n="${t}"></skullet-test-chip>`,
    ],
    ["a button", (t: string) => `<input type="button" value="${t}">`],
    ["a submit", (t: string) => `<input type="submit" value="${t}">`],
    ["a select", (t: string) => `<select><option>${t}</option></select>`],
    [
      "a field",
      (t: string) => `<input style="field-sizing: content" value="${t}">`,
    ],
  ])("keeps only a rough width of %s", (_, markup) => {
    for (const secret of SECRETS) {
      const widths = new Set<string>();
      const exact = real(`<div>${markup(secret)}</div>`).querySelector(
        "div > *",
      )!;
      const { width } = exact.getBoundingClientRect();
      for (let i = 0; i < 12; i++) {
        visit(`<div>${markup(secret)}</div>`);
        const stored = recallStored("shape")!;
        expect(stored, "stored").toContain("<div>");
        expect(stored).not.toContain(String(width));
        expect(stored).not.toContain(`${Math.round(width * 1000) / 1000}px`);
        expect(stored).not.toContain("aspect-ratio");
        widths.add(/[^-]width: ([^;]+);/.exec(stored)![1]!);
        // Saved again, the offset can't be averaged away
        visit(`<div>${markup(secret)}</div>`);
        expect(recallStored("shape")!).toBe(stored);
        forgetShapes();
      }
      for (const stored of widths) expect(stored).toMatch(/^\d+(\.5)?em$/);
      // A short one has few to land on
      if (secret.length > 10) expect(widths.size).toBeGreaterThan(1);
    }
  });

  it("still fills what it filled", () => {
    const markup = `<div><input type="submit" value="Pay" style="width: 100%"></div>`;
    visit(markup, 400);
    const { shape } = comeBack(300);
    expect(shape.querySelector("input")!.offsetWidth).toBe(300);
  });
});

describe("a very long text", () => {
  const LOG = "2026-03-14 INFO request served in 14ms by worker seven ";

  it("isn't stored", () => {
    visit(`<p>${LOG.repeat(2000)}</p>`, 800);
    expect(raw()).not.toContain("<p>");
  });

  it.each(["<p>1000000</p>", "<pre>3000/3000000</pre>", "<i>9000</i>"])(
    "from a corrupt shape is cut short: %s",
    (markup) => {
      visit("<p>a</p>");
      const good = whole();
      localStorage.setItem(
        KEY,
        good.replace(/<p>.*<\/p>/, markup.repeat(markup[1] === "i" ? 50 : 1)),
      );
      const { shape } = comeBack();
      expect(shape.textContent!.length).toBeLessThan(60_000);
    },
    5000,
  );

  it("is filled however tight its letters", () => {
    css(`p { letter-spacing: -1em }`);
    visit("<p>Ada Lovelace</p>");
    expect(comeBack().shape.textContent!.length).toBeLessThan(1000);
  });
});

describe("text on one line", () => {
  const TEXTS = [
    "Ada",
    "Priya Raghunathan",
    "$1,204.50",
    "Save changes",
    "Terms of service",
    "99+",
    "3",
    "Delivered",
  ];
  const KINDS: [name: string, markup: (text: string) => string][] = [
    ["a name", (text) => `<p>${text}</p>`],
    [
      "a button",
      (text) => `<button style="padding: 4px 12px">${text}</button>`,
    ],
    [
      "a nav item",
      (text) =>
        `<nav style="display: flex; gap: 8px"><a href="/">${text}</a><a href="/">${text}</a></nav>`,
    ],
    [
      "a table cell",
      (text) => `<table><tr><td>${text}</td><td>${text}</td></tr></table>`,
    ],
    [
      "a flex row",
      (text) => `<div style="display: flex"><p>${text}</p><b>${text}</b></div>`,
    ],
  ];

  // Each tried several times, as the offset is drawn at random
  it.each(KINDS)("stays on one in %s that only just fits", (_, markupOf) => {
    css(`* { margin: 0 } body { font: 16px/24px sans-serif }`);
    for (const text of TEXTS) {
      const markup = markupOf(text);
      const probe = real(markup);
      probe.style.width = "max-content";
      const fits = Math.ceil(probe.getBoundingClientRect().width * 8) / 8;
      probe.remove();
      for (let i = 0; i < 4; i++) {
        visit(markup, fits);
        const { shape, pane, reveal } = comeBack(fits);
        for (const part of shape.querySelectorAll("p, b, a, td, button")) {
          expect(linesOf(part), `${text} at ${fits}px`).toBe(1);
        }
        expect(pane.offsetHeight).toBe(real(markup, fits).offsetHeight);
        reveal.destroy();
        forgetShapes();
      }
    }
  });
});

describe("forgetting", () => {
  const show = () => {
    const root = place();
    const reveal = new Reveal(root, { id: "shape" });
    reveal.show(fragment("<p>Ada</p>"));
    return { root, reveal };
  };

  const otherTabForgets = () => {
    localStorage.setItem("skullet:era", "another");
    localStorage.removeItem(KEY);
  };

  it("stops what's waiting, on screen, changed, reloaded or leaving", async () => {
    const { root, reveal } = show();
    forgetShapes();
    await wait(700);
    expect(raw()).toBe("");

    root.querySelector("p")!.textContent = "Ada again";
    await wait(900);
    expect(raw()).toBe("");

    reveal.load();
    expect(raw()).toBe("");
    reveal.destroy();
    expect(raw()).toBe("");
  });

  it("stops a save already under way", async () => {
    const { root, reveal } = show();
    root.querySelector("p")!.textContent = "Ada again";
    await wait(50);
    forgetShapes();
    await wait(900);
    expect(raw()).toBe("");
    reveal.destroy();
  });

  it("stores what's shown next", async () => {
    const before = show();
    forgetShapes();
    before.reveal.destroy();
    const after = show();
    await wait(900);
    expect(raw()).not.toBe("");
    after.reveal.destroy();
  });

  it("reaches another tab, though nothing is stored yet", async () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const page = frame.contentWindow as unknown as {
      p?: HTMLElement;
      reveal: Reveal;
    };
    const script = document.createElement("script");
    script.type = "module";
    script.textContent = `
      import { Reveal } from ${JSON.stringify(new URL("../index.ts", import.meta.url).href)};
      const root = document.body.appendChild(document.createElement("div"));
      window.reveal = new Reveal(root, { id: "tab" });
      const p = document.createElement("p");
      p.textContent = "Ada";
      window.reveal.show(p);
      window.p = p;`;
    frame.contentDocument!.body.append(
      frame.contentDocument!.importNode(script, true),
    );
    while (!page.p) await wait(20);
    forgetShapes();
    await wait(200);
    page.p.textContent = "Ada again";
    await wait(900);
    page.reveal.destroy();
    expect(raw()).not.toContain("<p>");
  });

  it("stops one in another tab halfway through a save", () => {
    visit("<p>Account</p>", 400, "account");
    const { root, reveal } = show();
    const element = root.querySelector<HTMLElement>("[skullet-pane]")!;
    const clone = element.cloneNode;
    let forgot = false;
    // As its copy is laid out, another tab forgets
    element.cloneNode = function (deep) {
      forgot = true;
      otherTabForgets();
      return clone.call(this, deep);
    };
    storeShapes();
    reveal.destroy();
    expect(forgot).toBe(true);
    expect(raw()).not.toContain("<p>");
    expect(recallStored("account")).toBeNull();
  });

  it("ignores what another tab wrote from before it", async () => {
    visit("<p>Account</p>", 400, "account");
    const late = whole();
    forgetShapes();
    localStorage.setItem(KEY, late);
    expect(recallStored("account")).toBeNull();
    expect(raw()).not.toContain("<p>");
  });

  it("follows storage cleared by hand", () => {
    visit("<p>Account</p>", 400, "account");
    const { reveal } = show();
    localStorage.clear();
    const next = place();
    const other = new Reveal(next, { id: "next" });
    other.show(fragment("<p>Grace</p>"));
    storeShapes();
    reveal.destroy();
    other.destroy();
    expect(recallStored("shape")).toBeNull();
    expect(recallStored("next")).not.toBeNull();
  });

  it("stops what's shown once its key is no longer remembered", () => {
    const { reveal } = show();
    new Reveal(place(), { id: "shape", remember: false }).load();
    storeShapes();
    reveal.destroy();
    expect(recallStored("shape")).toBeNull();
  });

  it("stamps storage as content is shown, not as it's saved", () => {
    localStorage.clear();
    const { reveal } = show();
    expect(localStorage.getItem("skullet:era")).not.toBeNull();
    // Signed out elsewhere before this tab has saved, in a browser new to skullet
    otherTabForgets();
    storeShapes();
    reveal.destroy();
    expect(localStorage.getItem("skullet:era")).toBe("another");
    expect(raw()).toBe("");
  });

  it("drops the old stamp when storage refuses a new one", () => {
    visit("<p>Account</p>", 400, "account");
    const late = whole();
    const set = vi.spyOn(Storage.prototype, "setItem");
    set.mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    forgetShapes();
    set.mockRestore();
    expect(localStorage.getItem("skullet:era")).toBeNull();
    localStorage.setItem(KEY, late);
    expect(recallStored("account")).toBeNull();
  });

  it("leaves a tab open since before the first stamp to save what it shows", async () => {
    localStorage.clear();
    const { root, reveal } = show();
    // Another tab shows content, and stamps storage only if it needs to
    const stamp = localStorage.getItem("skullet:era");
    visit("<p>Grace</p>", 400, "other");
    expect(localStorage.getItem("skullet:era")).toBe(stamp);
    root.querySelector("p")!.textContent = "Ada again";
    await vi.waitFor(() => expect(recallStored("shape")).not.toBeNull(), 8000);
    reveal.destroy();
    expect(recallStored("shape")).not.toBeNull();
  });

  it("starts no observers with nothing to remember", () => {
    const observe = MutationObserver.prototype.observe;
    let observed = 0;
    MutationObserver.prototype.observe = function (...args) {
      observed++;
      return observe.apply(this, args);
    };
    const root = real("<p>Ada</p>");
    new Memory(root, { id: "shape", remember: false }).destroy();
    MutationObserver.prototype.observe = observe;
    expect(observed).toBe(0);
  });
});

describe("saving what's on screen", () => {
  const TABLE = `<table style="width: 100%">${[
    ["Ada Lovelace", "ada@example.com", "Owner"],
    ["Grace Hopper", "grace.hopper@navy.example.com", "Admin"],
    ["Katherine Johnson", "katherine@example.com", "Member"],
  ]
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("")}</table>`;
  const writes = () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    return () => set.mock.calls.filter(([key]) => key === KEY).length;
  };
  beforeEach(() => {
    css(`body { font: 16px/24px sans-serif } td { padding: 8px }`);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("happens again at a new width, once it has settled there", async () => {
    const root = place(812);
    const reveal = new Reveal(root, { id: "shape" });
    reveal.show(fragment(TABLE));
    await vi.waitFor(() => expect(recallStored("shape")).not.toBeNull(), 8000);

    const written = writes();
    for (let width = 800; width >= 358; width -= 26) {
      root.style.width = `${width}px`;
      await painted();
    }
    expect(written()).toBe(0);
    await vi.waitFor(() => expect(written()).toBe(1), 8000);
    const height = root.offsetHeight;
    // As a page closed here leaves it
    const left = whole();
    reveal.destroy();
    root.remove();
    forgetShapes({ persisted: false });
    localStorage.setItem(KEY, left);
    expect(comeBack(358).pane.offsetHeight).toBe(height);
  });

  it("happens once while nothing about it changes", async () => {
    const serialized = vi.spyOn(Document.prototype, "importNode");
    const written = writes();
    const reveal = new Reveal(place(), { id: "shape" });
    const content = fragment(TABLE);
    serialized.mockClear();
    reveal.show(content);
    await vi.waitFor(() => expect(written()).toBe(1), 8000);
    await wait(1200);
    expect(written()).toBe(1);
    const copies = serialized.mock.calls.length;
    expect(copies).toBe(2); // One for this visit, one to store
    reveal.destroy();
    expect(written()).toBe(1);
  });
});

describe("leaving", () => {
  const ROWS = Array.from({ length: 20 }, (_, i) => `<p>Person ${i}</p>`);

  it("early stores nothing, then or later, and spares an earlier shape", async () => {
    visit("<p>Earlier</p>");
    const before = raw();
    const root = place();
    const reveal = new Reveal(root, { id: "shape" });
    reveal.show(fragment(ROWS.join("")));

    const copies = vi.spyOn(Document.prototype, "importNode");
    const widths = vi.spyOn(CanvasRenderingContext2D.prototype, "measureText");
    const writes = vi.spyOn(Storage.prototype, "setItem");
    reveal.destroy();
    expect(copies).toHaveBeenCalledTimes(1); // For this visit, and none to store
    expect(recallShape("shape")).toMatch(/(<p>X\w+ 00?<\/p>){20}/);
    // Still on the page, as a pane fading out is
    await wait(2500);
    expect(copies).toHaveBeenCalledTimes(1);
    expect(widths).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(raw()).toBe(before);
  });

  it("spares the save of what replaced it under the same key", async () => {
    const [old, next] = [place(), place()].map(
      (root) => new Reveal(root, { id: "shape" }),
    );
    old!.show(fragment("<p>Ada</p>"));
    next!.show(fragment(ROWS.join("")));
    old!.destroy();
    await vi.waitFor(() => expect(recallStored("shape")).not.toBeNull(), 8000);
    expect(recallStored("shape")!.match(/<p>/g)).toHaveLength(20);
    next!.destroy();
  });

  it("late finds its shape stored, though the page was never idle", async () => {
    let busy = true;
    const spin = () => {
      const start = performance.now();
      while (performance.now() - start < 30);
      if (busy) requestAnimationFrame(spin);
    };
    requestAnimationFrame(spin);
    const root = place();
    const reveal = new Reveal(root, { id: "shape" });
    reveal.show(fragment(ROWS.join("")));
    const ticks = setInterval(() => {
      root.querySelector("p")!.textContent = `Person at ${performance.now()}`;
    }, 100);
    await wait(3000);
    const left = raw();
    clearInterval(ticks);
    busy = false;
    reveal.destroy();
    expect(left).toContain("<p>");
    expect(recallStored("shape")).not.toBeNull();
  });
});

describe("a skeleton from an earlier visit", () => {
  it("is drawn once, wherever it was mounted, and again when resized", async () => {
    visit(`<p>${"Some words to wrap. ".repeat(8)}</p>`, 400);
    const root = place(400);
    const loading = root.appendChild(document.createElement("div"));
    const drawn = vi.spyOn(
      Ghost.prototype as unknown as { measure: () => void },
      "measure",
    );
    const ghost = new Ghost(loading, { id: "shape", settle: true });
    expect(drawn).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(drawn).toHaveBeenCalledTimes(1);
    const lines = bonesIn(loading).length;
    expect(lines).toBeGreaterThan(1);
    await wait(300);
    expect(drawn).toHaveBeenCalledTimes(1);

    root.style.width = "200px";
    await painted();
    await painted();
    expect(bonesIn(loading).length).toBeGreaterThan(lines);
    ghost.destroy();
    drawn.mockRestore();
  });
});

describe("the store", () => {
  it.each([
    `{"v":4}`,
    `{"v":4,"shapes":null}`,
    `{"v":4,"shapes":[]}`,
    `{"v":4,"shapes":{"KEY":5}}`,
    `{"v":4,"shapes":{"KEY":{}}}`,
  ])("survives %s", (corrupt) => {
    visit("<p>a</p>");
    const { shapes, ...rest } = JSON.parse(whole());
    const planted = JSON.parse(corrupt.replace("KEY", Object.keys(shapes)[0]!));
    localStorage.setItem(KEY, JSON.stringify({ ...rest, ...planted }));
    comeBack().reveal.destroy();
    visit("<p>a</p>");
    expect(recallStored("shape")).toContain("<p>");
  });

  it("keeps the last fifty", () => {
    for (let i = 0; i < 55; i++) visit(`<p>${i}</p>`, 400, `n${i}`);
    expect(Object.keys(JSON.parse(raw()).shapes)).toHaveLength(50);
    expect(recallStored("n4")).toBeNull();
    expect(recallStored("n5")).not.toBeNull();
  });

  it("keeps an earlier shape when the next can't be stored", () => {
    visit("<p>a</p>");
    const before = raw();
    visit("<p>a</p>".repeat(5000));
    expect(raw()).toBe(before);
  });

  it("saves many a few at a time", async () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    const rows = Array.from({ length: 40 }, (_, i) => `<p>Person ${i}</p>`);
    const reveals = Array.from({ length: 60 }, (_, i) => {
      const reveal = new Reveal(place(), { id: `m${i}` });
      reveal.show(fragment(rows.join("")));
      return reveal;
    });
    await vi.waitFor(() => expect(recallStored("m59")).not.toBeNull(), 12_000);
    const writes = write.mock.calls.filter(([key]) => key === KEY).length;
    write.mockRestore();
    reveals.forEach((reveal) => reveal.destroy());
    expect(writes).toBeGreaterThan(1);
    expect(Object.keys(JSON.parse(raw()).shapes)).toHaveLength(50);
  }, 15_000);

  it("draws nothing that loads from a planted shape", async () => {
    visit("<p>a</p>");
    const at = "https://planted.example/";
    const planted = `<svg width='9' height='9'><image href='${at}1'/><use href='${at}2#a'/></svg><div style='background:url(${at}3)'>1</div><style>@import '${at}4';</style><table background='${at}5'><tr><td>1</td></tr></table><p fill='url(${at}6)'>1</p>`;
    const store = JSON.parse(whole());
    store.shapes[Object.keys(store.shapes)[0]!] = planted;
    localStorage.setItem(KEY, JSON.stringify(store));
    const { shape } = comeBack();
    expect(shape.querySelector("td")).not.toBeNull();
    expect(shape.innerHTML).not.toContain("planted");
  });

  const plant = (markup: string) => {
    visit("<p>a</p>");
    const store = JSON.parse(whole());
    store.shapes[Object.keys(store.shapes)[0]!] = markup;
    localStorage.setItem(KEY, JSON.stringify(store));
    return comeBack().shape;
  };

  it("draws nothing that loads through an escape in a planted shape", () => {
    const url = String.raw`u\72l(https://planted.example/#a)`;
    const shape = plant(
      ["mask", "filter", "fill", "clip-path", "cursor", "marker-end"]
        .map((name) => `<svg width="9" height="9" ${name}="${url}"></svg>`)
        .join("") + `<p skullet-style="background: ${url}">1</p>`,
    );
    expect(shape.querySelectorAll("svg")).toHaveLength(6);
    expect(shape.innerHTML).not.toContain("planted");
  });

  it("creates none of the page's custom elements from a planted shape", () => {
    const ran = vi.fn();
    customElements.define(
      "x-planted",
      class extends HTMLElement {
        connectedCallback() {
          ran(this.getAttribute("html"));
        }
      },
    );
    class Planted extends HTMLButtonElement {
      connectedCallback() {
        ran(this.getAttribute("html"));
      }
    }
    customElements.define("x-planted-button", Planted, { extends: "button" });
    const shape = plant(
      `<x-planted class="box" html="a"><x-planted html="b">2</x-planted></x-planted><button is="x-planted-button" html="c">3</button><x-unknown>4</x-unknown>`,
    );
    expect(ran).not.toHaveBeenCalled();
    expect(shape.querySelector(".box > x-planted")).not.toBeNull();
    expect(shape.querySelector("button")).not.toBeNull();
    expect(shape.querySelector("[is]")).toBeNull();

    // Nor one the page has a class for only later
    expect(shape.querySelector("x-unknown")).not.toBeNull();
    customElements.define(
      "x-unknown",
      class extends HTMLElement {
        connectedCallback() {
          ran("late");
        }
      },
    );
    expect(ran).not.toHaveBeenCalled();
  });

  it("takes from a planted shape only what it could have stored", () => {
    css(
      `#main{color:red} [data-state="open"]{color:red} [x-cloak]{display:none}`,
    );
    const shape = plant(
      `<div x-init="alert(1)" hx-get="/a" data-controller="b" data-state="open" name="c" id="config">1</div>` +
        `<p id="main" colspan="2" width="calc(1px)" skullet-style="position: static; width: 50px; animation: spin 1s; --a: 1px; --b: evil">1</p>` +
        `<p style="animation: spin 1s">1</p><img name="config" alt="">`,
    );
    const attributes = Array.from(
      shape.querySelectorAll("div, p, img"),
      (each) =>
        each
          .getAttributeNames()
          .filter((name) => name !== "skullet-covered")
          .map((name) => `${name}=${each.getAttribute(name)}`)
          .join("|"),
    );
    expect(attributes).toEqual([
      "data-state=open",
      "id=main|colspan=2|style=position: static; width: 50px; --a: 1px;",
      "",
      "alt=",
    ]);
    expect("config" in window).toBe(false);
  });

  it("keeps the size of a custom tag, as CSS gives it", () => {
    const tag = "x-styled";
    css(
      `${tag}{display:block;padding:7px;margin:3px 0;width:50%} .in > ${tag}:first-child{height:33px} ${tag} b{display:block;height:9px}`,
    );
    const markup = `<div class="in"><${tag}><b></b></${tag}><${tag}>Ada</${tag}></div><${tag} style="width:90px;display:inline-block;height:20px"></${tag}>`;
    const live = real(markup);
    const sizes = (root: Element) =>
      [...root.querySelectorAll(`${tag}, .in, [style]`)].map((each) => {
        const { width, height } = each.getBoundingClientRect();
        return [width, height];
      });
    const expected = sizes(live);
    live.remove();
    visit(markup);
    const { shape } = comeBack();
    expect(shape.querySelector("[skullet-style]")).toBeNull();
    expect(sizes(shape)).toEqual(expected);
  });
});

describe("embedded pages", () => {
  const style = `width:200px;height:40px;margin:3px;background:#eee url(/users/zqalice.png);--who:'zqAlice Smith';font-family:zqFont`;

  it.each([
    ["iframe", `<iframe srcdoc="" title="zqAlice" style="${style}"></iframe>`],
    ["object", `<object style="${style};display:block"></object>`],
    [
      "embed",
      `<embed type="image/svg+xml" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" style="${style}">`,
    ],
  ])("stores only the box of an %s", async (tag, markup) => {
    const live = real(`<p>Text</p>${markup}`);
    const box = () => live.querySelector(tag)!.getBoundingClientRect();
    // Firefox gives an embed no box until it has loaded
    await vi.waitFor(() => expect(box().width).toBeGreaterThan(0));
    rememberShape("shape", live);
    storeShapes();
    forgetShapes({ persisted: false });
    expect(recallStored("shape")).toMatch(/width: 20[04]px; height: auto/);
    expect(raw()).not.toMatch(/zq|url|users|font-family|--who/);

    const { shape } = comeBack();
    const was = box();
    const now = shape.querySelector("p + span")!.getBoundingClientRect();
    expect([now.width, now.height]).toEqual([was.width, was.height]);
    const top = (box: DOMRect, of: Element) =>
      box.top - of.getBoundingClientRect().top;
    expect(top(now, shape)).toBeCloseTo(top(was, live), 1);
  });

  it("stores nothing a browser would write out as markup", () => {
    const root = place();
    const reveal = new Reveal(root, { id: "shape" });
    const content = document.createElement("div");
    content.append("Text");
    content.append(document.createProcessingInstruction("x", "zqAlice"));
    reveal.show(content);
    storeShapes();
    expect(recallStored("shape")).not.toBeNull();
    expect(raw()).not.toContain("zq");
    reveal.destroy();
  });
});

describe("long inline styles", () => {
  const took = (style: string) => {
    const root = real(`<p>a</p>`);
    root.querySelector("p")!.setAttribute("style", style);
    const start = performance.now();
    store(root);
    return performance.now() - start;
  };
  const props = (count: number) =>
    Array.from({ length: count }, (_, i) => `--x${i}:1px`).join(";");

  // Each took over half a second, and four times that at twice the length
  it.each([
    ["semicolons", `--x:"${";".repeat(80_000)}"`],
    ["custom properties", props(20_000)],
    ["a comment", `--x:var(/*${"var(".repeat(20_000)}*/--a)`],
    ["escapes", `--x:"${`\\"`.repeat(40_000)}"`],
    ["brackets", `--x:${"(".repeat(1000)};${")".repeat(1000)}`],
  ])("never hold the page up: %s", (_, style) => {
    took("color: red");
    expect(took(style)).toBeLessThan(400);
  });

  it("keep what they did", () => {
    css(`p { --known: 1px; --size: 2px }`);
    const url = `url("data:image/svg+xml;utf8,<svg fill='rgb(0,0,0)'>;${"a;".repeat(5000)}</svg>")`;
    const root = real("<p>a</p>");
    root
      .querySelector("p")!
      .setAttribute(
        "style",
        `color: red; background: ${url}; --known: 4px; --other: 5px; ${props(300)}; width: calc(1px + var(--size)); height: var(--gone); --size: "a;b"; padding: 3px !important; margin: var(--size, 4px); display: block`,
      );
    const stored = store(root)!;
    expect(stored).not.toMatch(/svg|--x|--other|--gone|a;|color: red/);
    for (const kept of [
      "--known: 4px",
      "width: calc(1px + var(--size))",
      "padding: 3px !important",
      "margin: var(--size, 4px)",
      "display: block",
    ]) {
      expect(stored).toContain(kept);
    }
  });

  it("store no comment", () => {
    css(`p { --size: 2px }`);
    const root = real("<p>a</p>");
    root
      .querySelector("p")!
      .setAttribute("style", "padding: calc(/* zqAlice */ var(--size))");
    expect(store(root) ?? "").not.toContain("zq");
  });
});
