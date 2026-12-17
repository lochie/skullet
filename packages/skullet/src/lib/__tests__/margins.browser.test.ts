import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { forgetShapes, Reveal } from "..";
import { Skeleton as ReactSkeleton } from "../../react";
import Custom from "../../svelte/__tests__/Custom.svelte";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const frames = async (count = 3) => {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

const section = () => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.width = "320px";
  return element;
};

const nodes = (html: string) => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
};

const topOf = (element: Element) => element.getBoundingClientRect().top;

/** Where the leaving pane, and what's in it, stands before and after `swap`. */
async function leaving(
  container: Element,
  inside: () => Element,
  swap: () => unknown,
) {
  await frames();
  const pane = container.querySelector("[skullet-pane]")!;
  const element = inside();
  const read = () => {
    const { top, height } = pane.getBoundingClientRect();
    return { inside: topOf(element), top, height };
  };
  const before = read();
  await swap();
  expect(pane.hasAttribute("skullet-exiting")).toBe(true);
  return { before, after: read() };
}

function expectStill({ before, after }: Awaited<ReturnType<typeof leaving>>) {
  expect(after.inside).toBeCloseTo(before.inside, 1);
  expect(after.top).toBeCloseTo(before.top, 1);
  expect(after.height).toBeCloseTo(before.height, 1);
}

afterEach(() => {
  forgetShapes();
  document.body.replaceChildren();
});

const LINE = "A line of text";
const CASES: [string, string][] = [
  ["a first child's margin", `<p style="margin: 30px 0 0">${LINE}</p>`],
  ["a last child's margin", `<p style="margin: 0 0 30px">${LINE}</p>`],
  [
    "margins meeting through nested boxes",
    `<div style="margin-top: 10px"><section style="margin-top: 24px"><p style="margin: 16px 0">${LINE}</p></section></div>`,
  ],
  [
    "a margin pulling up inside one pushing down",
    `<div style="margin-top: 30px"><p style="margin: -10px 0 0">${LINE}</p></div>`,
  ],
  ["a margin pulling up", `<p style="margin: -12px 0 0">${LINE}</p>`],
  [
    "an empty box's margins before it",
    `<div style="margin: 8px 0 26px"></div><p style="margin: 12px 0">${LINE}</p>`,
  ],
  [
    "one after what's out of flow",
    `<i style="position: absolute; margin-top: 50px">x</i><b style="display: none; margin-top: 60px"></b> <p style="margin: 20px 0">${LINE}</p>`,
  ],
  [
    "a margin held in by padding",
    `<div style="padding: 1px"><p style="margin: 30px 0">${LINE}</p></div>`,
  ],
  [
    "a margin held in by a flex box",
    `<div style="display: flex; margin-top: 14px"><p style="margin: 30px 0">${LINE}</p></div>`,
  ],
  [
    "a margin through display: contents",
    `<div style="display: contents"><p style="margin: 22px 0">${LINE}</p></div>`,
  ],
  [
    "a margin under a line of text",
    `${LINE}<p style="margin: 30px 0">${LINE}</p>`,
  ],
  [
    "an inline box's margin, which takes no space",
    `<span style="margin-top: 30px">${LINE}</span>`,
  ],
  [
    "a table",
    `<table style="margin: 18px 0"><tr><td>${LINE}</td></tr></table>`,
  ],
];

describe("a leaving pane stays where it stood", () => {
  it.each(CASES)("with %s", async (_, html) => {
    const container = section();
    const reveal = new Reveal(container, { reveal: "together" });
    reveal.load(nodes(html));
    const bone = () => bonesIn(container).at(-1)!;
    expectStill(await leaving(container, bone, () => reveal.show(nodes(html))));

    // And the content in its turn, when it's loading again
    await expect
      .poll(() => container.querySelectorAll("[skullet-pane]").length)
      .toBe(1);
    const content = () =>
      [...container.querySelectorAll("p, span, td")].at(-1)!;
    expectStill(
      await leaving(container, content, () => reveal.load(nodes(html))),
    );
    reveal.destroy();
  });

  it("in React", async () => {
    const container = section();
    const root = createRoot(container);
    const ui = (name: string | null) =>
      createElement(ReactSkeleton<string>, {
        data: name,
        sample: "Ada",
        children: (value: string) =>
          createElement("p", { style: { margin: "30px 0" } }, value),
      });
    act(() => root.render(ui(null)));
    const bone = () => bonesIn(container)[0]!;
    expectStill(
      await leaving(container, bone, () => {
        act(() => root.render(ui("Ada")));
      }),
    );
    act(() => root.unmount());
  });

  it("in Vue", async () => {
    const container = section();
    const name = ref<string | null>(null);
    const app = createApp({
      render: () =>
        h(
          VueSkeleton,
          { data: name.value, sample: "Ada" },
          {
            default: ({ data }: { data: string }) =>
              h("p", { style: "margin: 30px 0" }, data),
          },
        ),
    });
    app.mount(container);
    const bone = () => bonesIn(container)[0]!;
    expectStill(
      await leaving(container, bone, () => {
        name.value = "Ada";
        return nextTick();
      }),
    );
    app.unmount();
  });

  it("in Svelte", async () => {
    const container = section();
    const app = mount(Custom, { target: container, props: {} });
    flushSync();
    const drawn = () => container.querySelector("a")!;
    expectStill(
      await leaving(container, drawn, () => {
        (app as { set: (name: string) => void }).set("Ada");
        flushSync();
      }),
    );
    unmount(app);
  });
});

it("keeps what's below the generic lines from jumping up as content lands", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const container = section();
  const below = document.body.appendChild(document.createElement("p"));
  below.style.margin = "0";
  const reveal = new Reveal(container, { reveal: "together", remember: false });
  reveal.load();
  await frames();
  expect(bonesIn(container)).toHaveLength(3);
  const tops = [topOf(below)];
  reveal.show(nodes(`<p style="margin: 0; height: 200px">${LINE}</p>`));
  for (let i = 0; i < 30; i++) {
    await frames(1);
    tops.push(topOf(below));
  }
  expect(tops.at(-1)).toBeGreaterThan(tops[0]!);
  tops.slice(1).forEach((top, i) => {
    expect(top).toBeGreaterThanOrEqual(tops[i]! - 0.1);
  });
  reveal.destroy();
  vi.restoreAllMocks();
});
