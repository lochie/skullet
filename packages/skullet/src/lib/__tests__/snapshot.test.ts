// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { autoKey, fill, restore, serialize } from "../snapshot";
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
      false,
    );

    expect(html).not.toMatch(/script|onerror|javascript:|src=|srcset|iframe/);
  });

  it("replaces text with filler when asked", () => {
    const html = serialize(mount(`<p>Ada Lovelace, 1815</p>`), true);
    expect(html).toContain("Xxx Xxxxxxxx, 0000");
    expect(html).not.toContain("Ada");
  });

  it("keeps real text otherwise", () => {
    expect(serialize(mount(`<p>Ada</p>`), false)).toContain("Ada");
  });

  it("drops form values", () => {
    const html = serialize(mount(`<input value="secret">`), false);
    expect(html).not.toContain("secret");
  });

  it("keeps layout only, not who was signed in", () => {
    const html = serialize(
      mount(
        `<a id="profile-link" href="https://instagram.com/alice" aria-label="Open @alice" title="alice" data-user-id="42" class="card">alice</a>`,
      ),
      true,
    );
    expect(html).not.toContain("instagram.com");
    expect(html).not.toContain("alice");
    expect(html).not.toContain("profile-link");
    expect(html).not.toContain("42");
    expect(html).toContain('class="card"');
  });

  it("keeps only attributes that lay it out", () => {
    const html = serialize(
      mount(
        `<input placeholder="Search alice's files" name="q" type="text"><time datetime="2026-12-02">x</time><table><tr><td colspan="2" lang="en" cite="alice" style="width: 10px">x</td></tr></table>`,
      ),
      true,
    );
    expect(html).not.toMatch(
      /alice|placeholder|datetime|2026|name=|lang=|cite=/,
    );
    expect(html).toContain('type="text"');
    expect(html).toContain('colspan="2"');
    expect(html).toContain("width: 10px");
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

  it("doesn't keep the page's path, which can name what was open", () => {
    history.replaceState(null, "", "/projects/alice-roadmap");
    const key = autoKey(mount(`<div class="card"><span></span></div>`));
    expect(key).not.toContain("alice");
    expect(key).not.toContain("projects");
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
