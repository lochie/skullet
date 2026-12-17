// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { autoKey, fill, restore } from "../snapshot";
import { serialize } from "../visit";
import { sampleFrom } from "../dev";

const mount = (html: string) => {
  const element = document.body.appendChild(document.createElement("div"));
  element.innerHTML = html;
  return element;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("serialize", () => {
  it("keeps nothing that runs or loads", () => {
    const html = serialize(
      mount(
        `<img src="/a.png" srcset="/b.png 2x" onerror="alert(1)"><a href="javascript:alert(1)">x</a><script>alert(1)</script><iframe src="/x"></iframe>`,
      ),
    );

    expect(html).not.toMatch(/script|onerror|javascript:|src=|srcset|iframe/);
  });

  it("masks the text", () => {
    expect(serialize(mount(`<p>Ada</p>`))).toBe("<p>Xhs</p>");
  });

  it("drops form values", () => {
    const html = serialize(mount(`<input value="secret">`));
    expect(html).not.toContain("secret");
  });
});

describe("restore", () => {
  it("sanitizes markup it didn't write", () => {
    const fragment = restore(
      `<img src=x onerror="alert(1)"><script>1</script>`,
    );
    const holder = document.createElement("div");
    holder.append(fragment);

    expect(holder.innerHTML).toBe(`<img alt="">`);
  });
});

it("gives every inline style back as it was written", () => {
  const html = `<p style="width:10px">c</p><p style="width: 10px;">c</p>`;
  const holder = document.createElement("div");
  holder.append(restore(serialize(mount(html))));
  expect(holder.innerHTML).toBe(html);
  expect(holder.querySelector("p")!.style.width).toBe("10px");
});

describe("autoKey", () => {
  it("matches markup with and without its data", () => {
    const loaded = mount(`<div class="card"><span>Ada</span><b>1</b></div>`);
    const empty = mount(`<div class="card"><span></span><b></b></div>`);
    expect(autoKey(loaded)).toBe(autoKey(empty));
  });

  it("tells different shapes apart", () => {
    const a = mount(`<div class="card"><span></span></div>`);
    const b = mount(`<div class="row"><span></span></div>`);
    expect(autoKey(a)).not.toBe(autoKey(b));
  });

  it("has nothing to key on an empty element", () => {
    expect(autoKey(mount(""))).toBeNull();
  });
});

describe("sampleFrom", () => {
  it("keeps keys and lengths, never values", () => {
    expect(
      sampleFrom({
        name: "Ada Lovelace",
        avatar: "https://example.com/ada.png",
        age: 36,
        tags: ["Maths"],
      }),
    ).toEqual({ name: "Xxx Xxxxxxxx", avatar: "", age: 36, tags: ["Xxxxx"] });
  });

  it("fills digits", () => {
    expect(fill("$12.50")).toBe("$00.00");
  });
});

describe("skulletCSS", () => {
  it("writes every token a theme sets", async () => {
    const { skulletCSS } = await import("../theme");
    expect(
      skulletCSS({
        theme: {
          radius: "4px",
          animation: "pulse",
          speed: "fast",
          text: { top: "x-height" },
        },
      }),
    ).toBe(
      ":root { --skullet-radius: 4px; --skullet-animation: pulse; --skullet-speed: fast; --skullet-text-top: x-height; }",
    );
  });

  it("follows the page's color-scheme in system mode, and the OS where light-dark() isn't known", async () => {
    const { skulletCSS } = await import("../theme");
    const css = skulletCSS({
      theme: {
        light: { base: "black", highlight: "white" },
        dark: { base: "white", highlight: "black" },
      },
    });
    expect(css).toContain(":root { --skullet-base: black;");
    expect(css).toContain(
      "@supports (color: light-dark(#000, #fff)) { :root { --skullet-base: light-dark(black, white); --skullet-highlight: light-dark(white, black); } }",
    );
    expect(css).toContain(
      "@supports not (color: light-dark(#000, #fff)) { @media (prefers-color-scheme: dark) { :root { --skullet-base: white;",
    );
  });

  it("leaves the page's colours alone when given none", async () => {
    const { skulletCSS } = await import("../theme");
    expect(skulletCSS({ theme: { radius: "2px" } })).not.toContain(
      "--skullet-base",
    );
  });
});
