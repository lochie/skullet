import { afterEach, describe, expect, it } from "vitest";
import {
  forgetShapes,
  recallShape,
  rememberShape,
  storeShapes,
} from "../shapes";
import { mask } from "../visit";

const PROSE = `The bakery on the corner opens at six and sells out of rye by nine. We moved the meeting to Thursday because half the team was travelling. Your order has shipped and should arrive within three working days. He learned to cook from his grandmother, who never wrote anything down. The committee voted to keep the library open late, and most of the visitors stayed for the tea. Please make sure the windows are locked before you leave the building. A small change in temperature can make a large difference to the dough. Anyone with the link can view this document, but only editors can change it. The old theatre will be turned into flats, shops and a small cinema.`;

const mount = (html: string, style = "") => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.cssText = style;
  element.innerHTML = html;
  return element;
};
const keep = (html: string) => {
  rememberShape("shape", mount(html));
  return recallShape("shape")!;
};

afterEach(() => {
  document.body.replaceChildren();
  forgetShapes();
});

describe("a shape kept for this visit", () => {
  const TEXTS = [
    ["Latin", "Ada Lovelace paid 4417 on Đường Trần Phú near Zürich"],
    [
      "Cyrillic",
      "\u0410\u0434\u0430 \u041b\u0430\u0432\u043b\u0435\u0439\u0441 \u0437\u0430\u043f\u043b\u0430\u0442\u0438\u043b\u0430 \u0437\u0430 \u043a\u0432\u0430\u0440\u0442\u0438\u0440\u0443 \u0432\u0447\u0435\u0440\u0430",
    ],
    [
      "Japanese",
      "\u671d\u306e\u96fb\u8eca\u306f\u8ab0\u3082\u6c17\u3065\u304b\u306a\u3044\u3046\u3061\u306b\u3001\u30ad\u30c3\u30c1\u30f3\u3092\u51fa\u305f",
    ],
    [
      "Arabic",
      "\u063a\u0627\u062f\u0631 \u0642\u0637\u0627\u0631 \u0627\u0644\u0635\u0628\u0627\u062d \u0642\u0628\u0644 \u0623\u0646 \u064a\u0644\u0627\u062d\u0638 \u0623\u062d\u062f",
    ],
    [
      "Khmer",
      "\u179a\u1790\u1797\u17d2\u179b\u17be\u1784\u1796\u17c1\u179b\u1796\u17d2\u179a\u17b9\u1780",
    ],
    [
      "Bengali",
      "\u09b8\u0995\u09be\u09b2\u09c7\u09b0 \u099f\u09cd\u09b0\u09c7\u09a8",
    ],
    [
      "emoji",
      "\u{1f389}\u{1f44d}\u{1f3fd}\u2764\ufe0f\u{1f469}\u200d\u{1f4bb}\u{1f1e6}\u{1f1fa}",
    ],
  ] as const;

  it.each(TEXTS)("holds none of its %s text", (_, text) => {
    const kept = keep(`<p>${text}</p>`);
    for (const word of text.match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? []) {
      expect(kept).not.toContain(word);
    }
    // At most the one letter each script is masked by
    const own = new Set(kept.match(/[^\0-\x7f]/gu));
    const real = new Set(text.match(/[^\0-\x7f]/gu));
    expect([...own].filter((c) => real.has(c)).length).toBeLessThan(4);
  });

  // Without one, every letter is the same box, as wide as no real text
  const hasKhmerFont = () => {
    const context = document.createElement("canvas").getContext("2d")!;
    context.font = "16px sans-serif";
    const [narrow, wide] = ["\u179a", "\u1783"].map(
      (letter) => context.measureText(letter).width,
    );
    return narrow !== wide;
  };

  it.for(TEXTS)(
    "wraps its %s text within a line or so",
    ([name, text], { skip }) => {
      skip(name === "Khmer" && !hasKhmerFont(), "no Khmer font here");
      const long = `${text} `.repeat(6);
      for (const width of [240, 420]) {
        const style = `width: ${width}px; font: 16px/24px sans-serif`;
        const real = mount(long, style).offsetHeight;
        rememberShape("shape", mount(long, style));
        const { offsetHeight } = mount(recallShape("shape")!, style);
        const off = Math.abs(offsetHeight - real) / 24;
        expect(off).toBeLessThanOrEqual(Math.max(1, real / 24 / 3));
      }
    },
  );

  it.each([
    `<input placeholder="Zqsecret">`,
    `<input name="zqsecret" value="zqsecret">`,
    `<b title="zqsecret" aria-label="zqsecret">x</b>`,
    `<img alt="zqsecret" src="data:,zqsecret">`,
    `<a href="/u/zqsecret">x</a>`,
    `<b data-user="zqsecret">x</b>`,
    `<b data-zqsecret="1">x</b>`,
    `<p>x<!-- zqsecret --></p>`,
    `<textarea>zqsecret</textarea>`,
    `<select><option value="zqsecret">zqsecret</option></select>`,
    `<p style="background: url('zqsecret.png')">x</p>`,
    `<p style="--said: 'zqsecret'">x</p>`,
    `<p style="width:9px;said:zqsecret">x</p>`,
    `<svg aria-label="zqsecret"><title>zqsecret</title><text>zqsecret</text></svg>`,
    `<iframe title="zqsecret" srcdoc="zqsecret"></iframe>`,
  ])("holds no content of %s", (markup) => {
    expect(keep(markup)).not.toMatch(/zqsecret/i);
  });

  it("masks what the CSS draws from an attribute", () => {
    mount(`<style>.tip::after { content: attr(data-tip) }</style>`);
    keep(`<b class="tip" data-tip="Zqsecret">x</b>`);
    storeShapes(); // Reads the stylesheets
    expect(keep(`<b class="tip" data-tip="Zqsecret">x</b>`)).toMatch(
      /data-tip="X[chstu]{7}"/,
    );
  });

  it("keeps the names and states the CSS selects by", () => {
    mount(`<style>[data-state="open"] { padding: 9px }</style>`);
    const markup = `<b id="one" class="row" data-state="open" data-other="y">x</b>`;
    expect(keep(markup)).toContain(`id="one" class="row"`);
    storeShapes();
    const kept = keep(markup);
    expect(kept).toContain(`data-state="open"`);
    expect(kept).not.toContain("data-other");
  });

  it("holds nothing spelled in symbols", () => {
    expect(mask("\u2813\u2811\u2807\u2807\u2815")).toBe("\u283f".repeat(5));
    expect(mask("\u24bd\u24d4\u24db\u249e\u{1f130}")).toBe("\u24e7".repeat(5));
    expect(mask("\u{1f1e6}\u200b\u{1f1e7}")).toBe("\u2b1c\u200b\u2b1c");
  });

  it("is as long as the text it covers, over a page of it", () => {
    for (const font of ["sans-serif", "serif", "system-ui"]) {
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = `16px ${font}`;
      const real = context.measureText(PROSE).width;
      const masked = context.measureText(mask(PROSE)).width;
      expect(Math.abs(masked / real - 1), font).toBeLessThan(0.025);
    }
  });

  it("is the same each time, and for any text as long", () => {
    const kept = keep(`<p>Ada Lovelace, 36</p>`);
    expect(keep(`<p>Ada Lovelace, 36</p>`)).toBe(kept);
    expect(keep(`<p>Bob Millikan, 71</p>`)).toBe(kept);
  });

  it("keeps typed breaks, white space and whole words", () => {
    const text = keep(`<pre>  Ada\n\n\tLovelace</pre>`);
    expect(text).toMatch(/^<pre> {2}X..\n\n\tX.{7}<\/pre>$/);
    const word = keep(`<p>${"analytical".repeat(50)}</p>`);
    expect(word).toMatch(/^<p>[a-z]{500}<\/p>$/);
  });

  it("masks text in pieces, and leaves what it's copied from alone", () => {
    const element = mount(
      [..."Ada"].map((letter) => `<span>${letter}</span>`).join(""),
    );
    element.append("Love", "lace");
    rememberShape("shape", element);
    expect(recallShape("shape")).not.toMatch(/>d<|Love|lace/);
    expect(element.textContent).toBe("AdaLovelace");
  });
});
