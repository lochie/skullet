import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { bonesIn } from "@skullet/test-cases";
import { createApp, h } from "vue";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addStyles, forgetShapes, Ghost, Reveal } from "..";
import { INLINE_SCRIPT, INLINE_STUB } from "../inline.generated";
import { Skeleton as ReactSkeleton } from "../../react";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";
import Harness from "../../svelte/__tests__/Harness.svelte";
import "../../element";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const ADA = { name: "Ada Lovelace", bio: "Wrote the first algorithm." };
const MARKUP = `<p>${ADA.bio}</p><span style="background: #eee">A chip</span>`;

const restores: (() => void)[] = [];
afterEach(() => {
  for (const restore of restores.splice(0)) restore();
  forgetShapes();
  document.body.replaceChildren();
});

/** Counts layouts forced: reads of the page with a write since the one before. */
function countPasses() {
  let passes = 0;
  const writes = new MutationObserver(() => (written = true));
  let written = false;
  const watch = (node: Node) =>
    writes.observe(node, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  const patch = (on: object, name: string, kind: "value" | "get") => {
    const own = Object.getOwnPropertyDescriptor(on, name)!;
    const original = own[kind] as (...args: unknown[]) => unknown;
    Object.defineProperty(on, name, {
      ...own,
      [kind](this: unknown, ...args: unknown[]) {
        if (writes.takeRecords().length || written) passes++;
        written = false;
        return original.apply(this, args);
      },
    });
    restores.push(() => Object.defineProperty(on, name, own));
  };
  patch(Element.prototype, "getBoundingClientRect", "value");
  patch(Element.prototype, "getClientRects", "value");
  patch(Range.prototype, "getClientRects", "value");
  patch(HTMLElement.prototype, "offsetWidth", "get");
  patch(HTMLElement.prototype, "offsetHeight", "get");

  const { attachShadow } = Element.prototype;
  Element.prototype.attachShadow = function (init) {
    const root = attachShadow.call(this, init);
    watch(root);
    return root;
  };
  restores.push(() => {
    Element.prototype.attachShadow = attachShadow;
    writes.disconnect();
  });
  watch(document.body);
  return () => passes;
}

const run = (text: string) => {
  const script = document.createElement("script");
  script.textContent = text;
  return script;
};

// Each puts `count` skeletons in `stage`, and returns how to take them down
const MOUNTS: Record<
  string,
  (stage: HTMLElement, count: number) => () => void
> = {
  React(stage, count) {
    const root = createRoot(stage);
    const one = (_: unknown, key: number) =>
      createElement(ReactSkeleton<typeof ADA>, {
        key,
        data: null,
        sample: ADA,
        children: (user: typeof ADA) => createElement("p", null, user.bio),
      });
    act(() => root.render(Array.from({ length: count }, one)));
    return () => act(() => root.unmount());
  },
  Vue(stage, count) {
    const one = () =>
      h(
        VueSkeleton,
        { data: null, sample: ADA },
        { default: ({ data }: { data: typeof ADA }) => h("p", data.bio) },
      );
    const app = createApp({
      render: () => h("div", Array.from({ length: count }, one)),
    });
    app.mount(stage);
    return () => app.unmount();
  },
  Svelte(stage, count) {
    const apps = Array.from({ length: count }, () =>
      mount(Harness, { target: stage, props: { sample: ADA } }),
    );
    flushSync();
    return () => apps.forEach((app) => unmount(app));
  },
  "the custom element"(stage, count) {
    stage.innerHTML =
      `<skullet-reveal loading>${MARKUP}</skullet-reveal>`.repeat(count);
    return () => stage.replaceChildren();
  },
  vanilla(stage, count) {
    const reveals = Array.from({ length: count }, () => {
      const reveal = new Reveal(
        stage.appendChild(document.createElement("div")),
      );
      reveal.load(document.createRange().createContextualFragment(MARKUP));
      return reveal;
    });
    return () => reveals.forEach((reveal) => reveal.destroy());
  },
  "a server-rendered page"(stage, count) {
    addStyles();
    for (let i = 0; i < count; i++) {
      const host = stage.appendChild(document.createElement("div"));
      host.innerHTML = `<div skullet-loading><div skullet-ghost>${MARKUP}</div><div skullet-snapshot></div><div skullet-layer></div></div>`;
      host.append(run(i ? INLINE_STUB : INLINE_SCRIPT));
    }
    return () => {};
  },
};

describe("skeletons going up together lay the page out together", () => {
  it.each(Object.keys(MOUNTS))("in %s", async (name) => {
    await document.fonts.ready;
    const passesFor = async (count: number) => {
      const stage = document.body.appendChild(document.createElement("div"));
      stage.style.width = "300px";
      const passes = countPasses();
      const unmount = MOUNTS[name]!(stage, count);
      // Where the first paint would be: after its observers, in the same frame
      await frame();
      await new Promise((resolve) => setTimeout(resolve));
      const mounted = passes();
      for (const layer of stage.querySelectorAll("[skullet-layer]")) {
        expect(bonesIn(layer.parentElement!).length).toBeGreaterThan(0);
      }
      expect(stage.querySelectorAll("[skullet-layer]")).toHaveLength(count);

      const before = passes();
      stage.style.width = "60px";
      stage.style.marginTop = "10px";
      dispatchEvent(new Event("resize"));
      await frame();
      await frame();
      await frame();
      const resized = passes() - before;
      unmount();
      stage.remove();
      for (const restore of restores.splice(0)) restore();
      return { mounted, resized };
    };
    const few = await passesFor(2);
    expect(few.mounted).toBeGreaterThan(0);
    expect(few.resized).toBeGreaterThan(0);
    const many = await passesFor(12);
    // One to spare, for a frame's work landing either side of another's
    expect(many.mounted).toBeLessThanOrEqual(few.mounted + 1);
    expect(many.resized).toBeLessThanOrEqual(few.resized + 1);
  });
});

it("draws a skeleton that leaves before the rest are measured, and the rest without it", async () => {
  const roots = [1, 2, 3].map(() => {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = `<div skullet-loading><div skullet-ghost>${MARKUP}</div></div>`;
    return host.firstElementChild as HTMLElement;
  });
  const ghosts = roots.map((root) => new Ghost(root, { settle: true }));
  ghosts[1]!.destroy();
  expect(roots.map((root) => bonesIn(root).length)).toEqual([0, 2, 0]);
  roots[1]!.remove();
  await Promise.resolve();
  expect(roots.map((root) => bonesIn(root).length)).toEqual([2, 2, 2]);
  ghosts[0]!.destroy();
  ghosts[2]!.destroy();
});

const fail = () => {
  throw new Error("broken");
};

it("draws and follows the rest when one can't be read, written or animated", async () => {
  await document.fonts.ready;
  const reported = vi.spyOn(window, "reportError").mockImplementation(() => {});
  restores.push(() => vi.restoreAllMocks());
  const roots = [1, 2, 3, 4].map(() => {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = `<div skullet-loading><div skullet-ghost>${MARKUP}</div></div>`;
    return host.firstElementChild as HTMLElement;
  });
  const bones = () => roots.map((root) => bonesIn(root).length);
  const [unread, unwritten] = roots.map((root) => root.querySelector("span")!);
  unread!.getBoundingClientRect = fail;
  unwritten!.setAttribute = fail;
  // The first started is the third's
  vi.spyOn(Element.prototype, "animate").mockImplementationOnce(fail);

  const ghosts = roots.map((root) => new Ghost(root, { settle: true }));
  await Promise.resolve();
  expect(bones()).toEqual([0, 0, 2, 2]);
  expect(reported).toHaveBeenCalledTimes(3);

  delete (unread as Partial<Element>).getBoundingClientRect;
  delete (unwritten as Partial<Element>).setAttribute;
  for (const root of roots) {
    root.querySelector("p")!.after("More text");
  }
  await frame();
  await frame();
  expect(bones()).toEqual([3, 3, 3, 3]);
  for (const ghost of ghosts) ghost.destroy();
});

it("draws the rest of a server-rendered page when one can't be read, and hides nothing it didn't draw", async () => {
  const reported = vi.spyOn(window, "reportError").mockImplementation(() => {});
  restores.push(() => vi.restoreAllMocks());
  const sheets = document.adoptedStyleSheets.length;
  const stage = document.body.appendChild(document.createElement("div"));
  MOUNTS["a server-rendered page"]!(stage, 3);
  const roots = [...stage.querySelectorAll<HTMLElement>("[skullet-loading]")];
  const chips = roots.map((root) => root.querySelector("span")!);
  chips[0]!.getBoundingClientRect = fail;
  await frame();
  await new Promise((resolve) => setTimeout(resolve));
  expect(roots.map((root) => bonesIn(root).length)).toEqual([0, 2, 2]);
  expect(reported).toHaveBeenCalled();

  const covered = () =>
    [...document.adoptedStyleSheets]
      .slice(sheets)
      .flatMap((sheet) => [...sheet.cssRules])
      .map((rule) =>
        chips.map((chip) => chip.matches((rule as CSSStyleRule).selectorText)),
      );
  expect(covered()).toEqual([[false, true, true]]);

  // Taken over, one of them still failing: no cover is left on what replaces them
  for (const root of roots) new Ghost(root, { settle: true });
  await Promise.resolve();
  await Promise.resolve();
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
  // Or it's read again, and fails, after the test is over
  delete (chips[0] as Partial<Element>).getBoundingClientRect;
});
