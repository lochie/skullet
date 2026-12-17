// @vitest-environment node
import playwright, { type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, NONCE, THEME } from "./app";
import {
  FRAMEWORKS,
  underPolicy,
  type Framework,
  type Served,
} from "./serve.mjs";

const STRICT = `script-src 'nonce-${NONCE}'; style-src 'nonce-${NONCE}'`;
const SELF = `script-src 'self' 'nonce-${NONCE}'; style-src 'self'`;
const TRUSTED = "require-trusted-types-for 'script'";
// What Vue and Svelte name their own
const THEIRS = "vue svelte-trusted-html";

const names = Object.keys(FRAMEWORKS) as Framework[];
const rendered = names.slice(0, 4);

const nonced = { nonce: NONCE, theme: THEME, box: true };
const plain = { box: true };

type Case = [name: string, policy: string, setup: Partial<Served>];
const CASES: Case[] = [
  ["a nonce", STRICT, { options: nonced }],
  [
    "style-src 'self'",
    SELF,
    { options: { ...plain, styles: false }, css: true },
  ],
  ["Trusted Types", TRUSTED, { options: { ...plain, theme: THEME } }],
  [
    "Trusted Types by name, and a nonce",
    `${TRUSTED}; trusted-types skullet ${THEIRS}; ${STRICT}`,
    { options: nonced },
  ],
];

/** The bones drawn over the skeleton, and the boxes of the shape they're drawn from. */
const skeleton = (page: Page) =>
  page.evaluate(() => {
    const layer = document.querySelector("[skullet-layer]");
    const sizes = (elements: Iterable<Element> = []) =>
      Array.from(elements, (element) => {
        const { width, height } = element.getBoundingClientRect();
        return [Math.round(width), Math.round(height)];
      });
    return {
      bones: sizes(layer?.shadowRoot?.querySelectorAll("[skullet-rect]")),
      styled: !!layer && getComputedStyle(layer).position === "absolute",
      lines: sizes(
        document.querySelectorAll(
          "[skullet-snapshot]:not([skullet-inactive]) > div > [skullet-block]",
        ),
      ),
      shape: sizes(
        document.querySelectorAll(
          ":is([skullet-ghost], [skullet-snapshot]):not([skullet-inactive]) p",
        ),
      ),
      box: sizes(document.querySelectorAll("[skullet-bar]"))[0],
      base: getComputedStyle(document.documentElement)
        .getPropertyValue("--skullet-base")
        .trim(),
    };
  });

const reveal = async (page: Page, name: string) => {
  await page.evaluate((name) => window.set({ name }), name);
  await page.waitForFunction((name) => {
    const panes = document.querySelectorAll("[skullet-pane]");
    return (
      panes.length === 1 &&
      panes[0]!.textContent!.includes(name) &&
      getComputedStyle(panes[0]!).opacity === "1" &&
      !document.querySelector("[skullet-loading]")
    );
  }, name);
};

const drawn = (page: Page) =>
  page.waitForFunction(() =>
    document
      .querySelector("[skullet-layer]")
      ?.shadowRoot?.querySelector("[skullet-rect]"),
  );

const load = async (page: Page) => {
  await page.evaluate(() => window.set(null));
  await drawn(page);
};

describe.concurrent.each(["chromium", "webkit"] as const)("%s", (name) => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await playwright[name].launch();
  });
  afterAll(() => browser?.close());

  const visit = <T>(served: Served, drive: (page: Page) => Promise<T>) =>
    underPolicy(browser, served, drive);

  describe.each(CASES)("under %s", (_, policy, setup) => {
    it.each(names)(
      "%s draws, reveals, remembers and recalls",
      async (framework) => {
        const served = { framework, policy, ...setup } as Served;
        const start = (page: Page) =>
          page.evaluate((options) => {
            window.lib.setDebug(true);
            window.start(options, false);
          }, served.options);

        const { result, violations, errors } = await visit(
          served,
          async (page) => {
            await start(page);
            await page.waitForTimeout(100);
            const first = await skeleton(page);
            const panel = await page.evaluate(() => {
              for (const { shadowRoot } of document.body.children) {
                const panel = shadowRoot?.querySelector(".panel");
                if (panel) return getComputedStyle(panel).position;
              }
            });
            await reveal(page, "Ada");
            await load(page);
            const again = await skeleton(page);
            await reveal(page, "Grace");
            await page.waitForFunction(() => localStorage["skullet:shapes"]);

            const before = await page.evaluate(() => window.violations);
            await page.reload();
            await start(page);
            await page.waitForTimeout(100);
            const later = await skeleton(page);
            await reveal(page, "Joan");
            return { first, panel, again, later, before };
          },
        );

        expect([...result.before, ...violations]).toEqual([]);
        expect(errors).toEqual([]);
        const { first, again, later, panel } = result;
        expect(first.styled).toBe(true);
        expect(first.box).toEqual([80, 20]);
        expect(first.base).toContain(served.options.theme ? BASE : "");
        if (rendered.includes(framework)) {
          // Its own markup, drawn without data
          expect(first.shape).toEqual([[120, 30]]);
        } else {
          expect(first.lines).toHaveLength(3);
          expect(first.bones).toHaveLength(3);
          for (const [width, height] of first.lines) {
            expect(width).toBeGreaterThan(300);
            expect(height).toBe(12);
          }
        }
        expect(panel).toBe("fixed");
        // Sized by inline styles alone
        expect(again.shape).toEqual([[120, 30]]);
        expect(again.bones).toHaveLength(1);
        expect(later.shape).toEqual([[120, 30]]);
        expect(later.bones).toHaveLength(1);
      },
      30_000,
    );

    it.each(rendered)(
      "%s draws server HTML before its script, then hydrates",
      async (framework) => {
        const served = {
          framework,
          policy,
          server: true,
          ...setup,
          // React 19 renders the stylesheet; its box is in a test of its own
          css: setup.css || framework !== "react 19",
          // Server HTML has an inline script, which needs the nonce whatever the stylesheet does
          options: { ...setup.options, nonce: NONCE, box: false },
        } as Served;
        const { result, violations, errors } = await visit(
          served,
          async (page) => {
            await page.waitForTimeout(100);
            const before = await skeleton(page);
            await page.evaluate(
              (options) => window.start(options, true),
              served.options,
            );
            await page.waitForTimeout(100);
            const after = await skeleton(page);
            await reveal(page, "Ada");
            return { before, after };
          },
        );
        expect(violations).toEqual([]);
        expect(errors).toEqual([]);
        expect(result.before.styled).toBe(true);
        expect(result.before.bones).toHaveLength(1);
        expect(result.after.bones).toEqual(result.before.bones);
      },
      30_000,
    );
  });

  it.each(rendered)(
    "%s draws and hydrates content without a sample or a style attribute",
    async (framework) => {
      const options = { ...nonced, box: false, bare: true };
      const react = framework.startsWith("react");
      const { result, violations, errors, requests } = await visit(
        {
          framework,
          policy: `${TRUSTED}; trusted-types skullet ${THEIRS}; ${STRICT}; style-src-attr 'none'`,
          options,
          server: true,
          css: framework !== "react 19",
        },
        async (page) => {
          await drawn(page);
          const look = () =>
            page.evaluate(() => {
              const holder = document.querySelector("[skullet-standin]")!;
              return {
                display: getComputedStyle(holder).display,
                html: holder.innerHTML,
              };
            });
          const before = { ...(await look()), ...(await skeleton(page)) };
          await page.evaluate(
            (options) => window.start(options, true),
            options,
          );
          await page.waitForTimeout(100);
          const after = { ...(await look()), ...(await skeleton(page)) };
          const early = await page.evaluate(
            () => document.body.dataset.mounted,
          );
          await reveal(page, "Ada");
          return { before, after, early };
        },
      );
      // React's has an inline style of the page's own, blocked as it's parsed
      expect(violations).toHaveLength(react ? 1 : 0);
      for (const each of violations) expect(each).toMatch(/^style-src-attr/);
      expect(result.early).toBeUndefined();
      expect(requests.join()).not.toMatch(/%E2%81%A[BD]/i);
      expect(errors.filter((error) => !/style|404|png/i.test(error))).toEqual(
        [],
      );
      expect(result.before.display).toBe("contents");
      expect(result.before.html).toContain("skullet-dummy");
      if (framework === "vue") {
        expect(result.before.html).toContain("<a>All</a>");
      }
      expect(result.before.bones.length).toBeGreaterThan(0);
      expect(result.after).toEqual(result.before);
    },
    30_000,
  );

  it("keeps a stylesheet for what outlives a React 19 provider, or comes after it", async () => {
    const { result } = await visit(
      { framework: "react 19", policy: TRUSTED, options: nonced },
      (page) =>
        page.evaluate(async (options) => {
          const styled = () =>
            !!getComputedStyle(document.documentElement).getPropertyValue(
              "--skullet",
            );
          const settled = () => new Promise((done) => setTimeout(done, 100));
          const seen: boolean[] = [];
          window.start(options, false);
          await settled();
          window.stop();
          await settled();
          seen.push(styled());
          window.lib.addStyles();
          seen.push(styled());
          window.lib.removeStyles();

          window.start(options, false);
          await settled();
          window.lib.addStyles();
          window.stop();
          await settled();
          return [...seen, styled()];
        }, nonced),
    );
    expect(result).toEqual([false, true, true]);
  });

  it.each(rendered)(
    "%s sizes a served box its policy left flat, once hydrated",
    async (framework) => {
      const { result, violations } = await visit(
        { framework, policy: STRICT, options: nonced, server: true, css: true },
        async (page) => {
          const before = await skeleton(page);
          await page.evaluate((options) => window.start(options, true), nonced);
          await page.waitForTimeout(100);
          return { before, after: await skeleton(page) };
        },
      );
      expect(result.before.box![1]).toBe(0);
      expect(result.after.box).toEqual([80, 20]);
      // The parser's own, for the style attribute a nonce can't cover
      expect(violations).toHaveLength(1);
      expect(violations[0]).toMatch(/^style-src-attr/);
    },
  );

  it("gives a remembered shape no style its page was denied", async () => {
    const { result, requests, violations } = await visit(
      {
        framework: "vanilla",
        policy: `${STRICT}; img-src *`,
        options: nonced,
        body: `<div class="content"><p style="position: fixed; inset: 0; background: url(/leak.png)">One</p><p skullet-style="position: fixed; background: url(/leak.png)">Two</p><style>.content { color: red }</style></div>`,
      },
      async (page) => {
        const parsed = await page.evaluate(() => window.violations.length);
        const positions = await page.evaluate(async () => {
          const { Reveal } = window.lib;
          const root = document.getElementById("root")!;
          const content = document.querySelector(".content")!;
          const { nonce } = document.querySelector("script")!;
          const reveal = new Reveal(root, { id: "denied", nonce });
          reveal.show(content);
          reveal.load();
          await new Promise((done) => setTimeout(done, 300));
          return Array.from(
            root.querySelectorAll("[skullet-snapshot] p"),
            (p) => getComputedStyle(p).position,
          );
        });
        return { parsed, positions };
      },
    );
    expect(result.positions).toEqual(["static", "static"]);
    expect(requests).not.toContain("/leak.png");
    // The page's own: an attribute and a <style> as they're parsed, and the <style> again as it's moved
    expect(result.parsed).toBe(2);
    expect(violations).toHaveLength(3);
  });

  it("puts the stylesheet in for the first caller with a nonce", async () => {
    const { result, violations } = await visit(
      { framework: "vanilla", policy: STRICT, options: nonced },
      async (page) => {
        const sheets = await page.evaluate((nonce) => {
          const { addStyles } = window.lib;
          const sheets = () =>
            [...document.querySelectorAll<HTMLStyleElement>("style")].map(
              ({ sheet }) => !!sheet,
            );
          addStyles();
          const without = sheets();
          addStyles();
          addStyles(nonce);
          addStyles(nonce);
          return { without, after: sheets() };
        }, NONCE);
        // Reported a moment after it's blocked
        await page.waitForFunction(() => window.violations.length);
        return sheets;
      },
    );
    expect(result).toEqual({ without: [false], after: [true] });
    expect(violations).toHaveLength(1);
  });

  it.each(["react 18", "react 19"] as const)(
    "%s is styled again once everything has left the page and come back",
    async (framework) => {
      const { result, violations } = await visit(
        { framework, policy: STRICT, options: nonced },
        (page) =>
          page.evaluate(async (options) => {
            const styled = [];
            for (let i = 0; i < 3; i++) {
              window.start(options, false);
              await new Promise((done) => setTimeout(done, 100));
              const layer = document.querySelector("[skullet-layer]")!;
              styled.push(getComputedStyle(layer).position);
              window.stop();
              await new Promise((done) => setTimeout(done, 50));
            }
            return styled;
          }, nonced),
      );
      expect(result).toEqual(["absolute", "absolute", "absolute"]);
      expect(violations).toEqual([]);
    },
  );

  it("keeps a remembered shape's own stylesheet, by its nonce", async () => {
    const { result, violations } = await visit(
      {
        framework: "vanilla",
        policy: STRICT,
        options: nonced,
        body: `<div class="content"><style nonce="${NONCE}">.content { height: 77px }</style><p>One</p></div>`,
      },
      (page) =>
        page.evaluate(async (nonce) => {
          const { Reveal } = window.lib;
          const root = document.getElementById("root")!;
          const reveal = new Reveal(root, { id: "styled", nonce });
          reveal.show(document.querySelector(".content")!);
          reveal.load();
          await new Promise((done) => setTimeout(done, 1000));
          return root.querySelector<HTMLElement>("[skullet-snapshot] .content")!
            .offsetHeight;
        }, NONCE),
    );
    expect(result).toBe(77);
    expect(violations).toEqual([]);
  });

  it("goes without remembered shapes where the policy's name is taken", async () => {
    const policy = `${TRUSTED}; trusted-types skullet`;
    const { result, errors } = await visit(
      { framework: "vanilla", policy, options: plain },
      async (page) => {
        await page.evaluate((options) => {
          const { trustedTypes } = window as unknown as {
            trustedTypes: {
              createPolicy: (name: string, rules: object) => void;
            };
          };
          trustedTypes.createPolicy("skullet", {});
          window.start(options, false);
        }, plain);
        await reveal(page, "Ada");
        await load(page);
        const { bones } = await skeleton(page);
        await reveal(page, "Grace");
        return bones;
      },
    );
    expect(result).toHaveLength(3);
    for (const error of errors) expect(error).toMatch(/policy.*skullet/i);
  });

  it("lets nothing on the page reach its Trusted Types policy", async () => {
    const policy = `${TRUSTED}; trusted-types skullet`;
    const { result } = await visit(
      { framework: "vanilla", policy, options: plain },
      (page) =>
        page.evaluate(() => {
          window.start({}, false);
          return Object.entries(window.lib)
            .filter(([name]) => /pars|restore|polic|trust/i.test(name))
            .map(([name]) => name);
        }),
    );
    expect(result).toEqual([]);
  });

  const EVIL = [
    `0}</style><img src=x onerror="window.evil = 1"><style>:root{--evil:1`,
    "0; --evil: 1",
    "0} :root { --evil: 1",
    "calc(1px",
  ];
  it.each(
    rendered.flatMap((one) => [true, false].map((s) => [one, s] as const)),
  )(
    "%s keeps a theme's values in their own declarations, server-rendered: %s",
    async (framework, server) => {
      for (const evil of EVIL) {
        const options = {
          theme: {
            light: { base: evil, highlight: evil },
            dark: { base: evil, highlight: evil },
            radius: evil,
            text: { top: "x-height", bottom: "baseline" },
          },
        } as const;
        const { result } = await visit(
          { framework, policy: "", options, server },
          async (page) => {
            if (!server) {
              await page.evaluate((o) => window.start(o, false), options);
            }
            await page.waitForTimeout(50);
            return page.evaluate(() => {
              const style = getComputedStyle(document.documentElement);
              return {
                image: !!document.querySelector("img"),
                handler: "evil" in window,
                declared: style.getPropertyValue("--evil"),
                after: style.getPropertyValue("--skullet-text-bottom").trim(),
              };
            });
          },
        );
        expect(result).toEqual({
          image: false,
          handler: false,
          declared: "",
          after: "baseline",
        });
      }
    },
    30_000,
  );

  // Svelte can't start without a policy of its own
  it.each(names)(
    "%s goes without remembered shapes where Trusted Types leave skullet out",
    async (framework) => {
      const policy = `${TRUSTED}; trusted-types ${THEIRS}`;
      const { result, errors } = await visit(
        { framework, policy, options: plain },
        async (page) => {
          await page.evaluate((options) => window.start(options, false), plain);
          await page.waitForTimeout(100);
          const first = await skeleton(page);
          await reveal(page, "Ada");
          await load(page);
          const again = await skeleton(page);
          await reveal(page, "Grace");
          await page.waitForTimeout(1000);
          const stored = await page.evaluate(
            () => localStorage["skullet:shapes"] ?? null,
          );
          return { first, again, stored };
        },
      );
      // A wrapper's own markup in two lines, or the generic three
      expect(result.first.bones).toHaveLength(
        rendered.includes(framework) ? 2 : 3,
      );
      // A wrapper still has the last data to draw from
      expect(result.again.bones).toHaveLength(
        rendered.includes(framework) ? 1 : 3,
      );
      expect(result.stored).toBeNull();
      // The browser's own note of the refusal, never anything thrown
      for (const error of errors) expect(error).toMatch(/policy.*skullet/i);
    },
  );
});
