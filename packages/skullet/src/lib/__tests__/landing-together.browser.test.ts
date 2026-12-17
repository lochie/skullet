import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h, nextTick, shallowRef } from "vue";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetShapes, Reveal, type RevealOptions } from "..";
import { Skeleton as ReactSkeleton } from "../../react";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";
import Harness from "../../svelte/__tests__/Harness.svelte";
import "../../element";
import { countPasses, restores } from "./passes";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SAMPLE = { name: "Ada Lovelace", bio: "Wrote the first algorithm." };
const ADA = { ...SAMPLE, bio: `${SAMPLE.bio} `.repeat(6) };

const fragment = (markup: string) =>
  document.createRange().createContextualFragment(markup);
const markupOf = ({ name, bio }: typeof ADA) =>
  `<h3>${name}</h3><p>${bio}</p><img width="40" height="40" src="/never-${name.length}.png">`;

type Landing = {
  land: (user: typeof ADA) => unknown;
  leave: () => void;
};

// Each puts `count` skeletons in `stage`, to land in one task
const WRAPPERS: Record<string, (stage: HTMLElement, count: number) => Landing> =
  {
    React(stage, count) {
      const root = createRoot(stage);
      const render = (data: typeof ADA | null) =>
        act(() =>
          root.render(
            Array.from({ length: count }, (_, key) =>
              createElement(ReactSkeleton<typeof ADA>, {
                key,
                data,
                sample: SAMPLE,
                children: ({ name, bio }: typeof ADA) => [
                  createElement("h3", { key: 0 }, name),
                  createElement("p", { key: 1 }, bio),
                ],
              }),
            ),
          ),
        );
      render(null);
      return { land: render, leave: () => act(() => root.unmount()) };
    },
    Vue(stage, count) {
      const user = shallowRef<typeof ADA | null>(null);
      const one = () =>
        h(
          VueSkeleton,
          { data: user.value, sample: SAMPLE },
          {
            default: ({ data }: { data: typeof ADA }) => [
              h("h3", data.name),
              h("p", data.bio),
            ],
          },
        );
      const app = createApp({
        render: () => h("div", Array.from({ length: count }, one)),
      });
      app.mount(stage);
      return {
        land(next) {
          user.value = next;
          return nextTick();
        },
        leave: () => app.unmount(),
      };
    },
    Svelte(stage, count) {
      const apps = Array.from({ length: count }, () =>
        mount(Harness, { target: stage, props: { sample: SAMPLE } }),
      ) as { set: (user: typeof ADA) => void }[];
      flushSync();
      return {
        land(user) {
          for (const app of apps) app.set(user);
          flushSync();
        },
        leave: () => apps.forEach((app) => void unmount(app)),
      };
    },
    "the custom element"(stage, count) {
      stage.innerHTML =
        `<skullet-reveal loading>${markupOf(SAMPLE)}</skullet-reveal>`.repeat(
          count,
        );
      const reveals = [...stage.querySelectorAll("skullet-reveal")];
      return {
        land: (user) =>
          reveals.forEach((reveal) => reveal.show(fragment(markupOf(user)))),
        leave: () => stage.replaceChildren(),
      };
    },
    vanilla(stage, count) {
      const reveals = Array.from({ length: count }, () => {
        const reveal = new Reveal(
          stage.appendChild(document.createElement("div")),
        );
        reveal.load(fragment(markupOf(SAMPLE)));
        return reveal;
      });
      return {
        land: (user) =>
          reveals.forEach((reveal) => reveal.show(fragment(markupOf(user)))),
        leave: () => reveals.forEach((reveal) => reveal.destroy()),
      };
    },
  };

const stageOf = () => {
  const stage = document.body.appendChild(document.createElement("div"));
  stage.style.width = "320px";
  return stage;
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  for (const restore of restores.splice(0)) restore();
  vi.restoreAllMocks();
  scrollTo(0, 0);
  forgetShapes();
  document.body.replaceChildren();
});

describe.each(Object.keys(WRAPPERS))("skeletons landing in %s", (name) => {
  it("lay the page out together", async () => {
    await document.fonts.ready;
    const passesFor = async (count: number) => {
      const stage = stageOf();
      const { land, leave } = WRAPPERS[name]!(stage, count);
      await wait(250);
      const passes = countPasses();
      await land(ADA);
      await Promise.resolve();
      await Promise.resolve();
      const landed = passes();
      expect(stage.querySelectorAll("[skullet-exiting]")).toHaveLength(count);
      leave();
      stage.remove();
      for (const restore of restores.splice(0)) restore();
      return landed;
    };
    const few = await passesFor(2);
    expect(few).toBeGreaterThan(0);
    expect(await passesFor(16)).toBeLessThanOrEqual(few + 1);
  });

  it("stay where they stood, and don't scroll the page", async () => {
    const stage = stageOf();
    const below = document.body.appendChild(document.createElement("div"));
    below.style.height = "4000px";
    below.textContent = "Below the reveals, where the browser anchors";
    const { land, leave } = WRAPPERS[name]!(stage, 24);
    await wait(250);
    scrollTo(0, stage.getBoundingClientRect().bottom + scrollY + 20);
    await frame();
    await frame();
    const before = scrollY;
    const panes = [...stage.querySelectorAll("[skullet-pane]")];
    const boxOf = (pane: Element) => {
      const { left, top, width, height } = pane.getBoundingClientRect();
      const reveal = pane.parentElement!.getBoundingClientRect();
      return [left - reveal.left, top - reveal.top, width, height];
    };
    const boxes = panes.map(boxOf);

    await land(SAMPLE);
    expect(panes.every((pane) => pane.matches("[skullet-exiting]"))).toBe(true);
    expect(panes.map(boxOf)).toEqual(boxes);
    await frame();
    await frame();
    expect(scrollY).toBe(before);
    leave();
  });
});

const reveals: Reveal[] = [];
afterEach(() => {
  for (const reveal of reveals.splice(0)) reveal.destroy();
});

const ROWS = "<p>One</p><p>Two</p><p>Three</p><p>Four</p>";

function loading(options: RevealOptions = {}, markup = ROWS) {
  const root = stageOf();
  const reveal = new Reveal(root, { remember: false, ...options });
  reveals.push(reveal);
  return { root, reveal, skeleton: reveal.load(fragment(markup)) };
}

const opacity = (element: Element) => +getComputedStyle(element).opacity;

it("never shows content replaced in the task it landed in", async () => {
  const onReveal = vi.fn();
  const { root, reveal, skeleton } = loading({ onReveal });
  const other = loading();
  await wait(200);
  const skipped = reveal.show(fragment(ROWS));
  const content = other.reveal.show(fragment(ROWS));
  const next = reveal.load(fragment(ROWS));
  for (let i = 0; i < 4; i++) {
    await frame();
    if (skipped.isConnected) expect(opacity(skipped)).toBe(0);
    // What was on screen stays until the next skeleton shows
    if (i === 0) expect(opacity(skeleton)).toBe(1);
  }
  await wait(900);
  expect([...root.children]).toEqual([next]);
  expect(opacity(next)).toBe(1);
  expect([...other.root.children]).toEqual([content]);
});

it("eases on from the heights reached when several reload and land mid-resize", async () => {
  const tall = `<div style="height: 200px"></div>`;
  const short = `<div style="height: 40px"></div>`;
  const all = [1, 2, 3].map(() => loading({ reveal: "together" }, short));
  for (const { reveal } of all) reveal.show(fragment(tall));
  await wait(60);
  const before = all.map(({ root }) => root.getBoundingClientRect().height);
  for (const { reveal } of all) reveal.show(fragment(short));
  await Promise.resolve();
  all.forEach(({ root }, i) => {
    expect(
      Math.abs(root.getBoundingClientRect().height - before[i]!),
    ).toBeLessThan(40);
  });
  await wait(700);
  for (const { root } of all) {
    expect(root.getBoundingClientRect().height).toBe(40);
    expect(root.style.overflow).toBe("");
  }
});

it("lands the rest when one is taken down first", async () => {
  const onReveal = vi.fn();
  const all = [1, 2, 3].map(() => loading({ onReveal }));
  await wait(200);
  const contents = all.map(({ reveal }) => reveal.show(fragment(ROWS)));
  all[1]!.reveal.destroy();
  all[1]!.root.remove();
  await wait(900);
  for (const i of [0, 2]) {
    expect([...all[i]!.root.children]).toEqual([contents[i]]);
  }
  expect(onReveal).toHaveBeenCalledTimes(3);
});

it("lands a reveal inside another's content along with it", async () => {
  const onReveal = vi.fn();
  const outer = loading({ onReveal });
  await wait(200);
  const inner = new Reveal(document.createElement("section"), {
    onReveal,
    remember: false,
  });
  reveals.push(inner);
  inner.load(fragment(ROWS));
  const host = document.createElement("div");
  outer.reveal.show(host);
  host.append((inner as unknown as { element: HTMLElement }).element);
  const content = inner.show(fragment(ROWS));
  await wait(900);
  expect(outer.root.querySelectorAll("[skullet-pane]")).toHaveLength(2);
  for (let at: Element = content; at !== outer.root; at = at.parentElement!) {
    expect(opacity(at)).toBe(1);
  }
  expect(onReveal).toHaveBeenCalledTimes(2);
});

const broken = () => {
  throw new Error("broken");
};

it.each<[string, (content: HTMLElement) => void, RevealOptions]>([
  ["planned", () => {}, { reveal: { choose: broken } }],
  [
    "started",
    (content) => {
      for (const row of content.children) row.animate = broken;
    },
    { reveal: "sequence" },
  ],
])("lands the rest when one can't be %s", async (_, spoil, options) => {
  const reported = vi.spyOn(window, "reportError").mockImplementation(() => {});
  const onReveal = vi.fn();
  const all = [{}, options, {}].map((own) => loading({ onReveal, ...own }));
  await wait(200);
  const contents = all.map(({ reveal }) => reveal.show(fragment(ROWS)));
  spoil(contents[1]!);
  await wait(1000);
  expect(reported).toHaveBeenCalledOnce();
  all.forEach(({ root }, i) => {
    expect([...root.children]).toEqual([contents[i]]);
    expect(opacity(contents[i]!)).toBe(1);
  });
  expect(onReveal).toHaveBeenCalledTimes(3);
});
