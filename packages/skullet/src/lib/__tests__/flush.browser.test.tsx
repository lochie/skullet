import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Skeleton } from "../../react";
import { Skeleton as VueSkeleton } from "../../vue/Skeleton";
import { Memory } from "../memory";
import { Reveal } from "../reveal";
import {
  flushShapes,
  forgetShape,
  forgetShapes,
  recallShape,
  recallStored,
  storeShapes,
} from "../shapes";
import { mask } from "../visit";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  forgetShapes();
});

// Each text here is a length of its own, as that's all a mask keeps of one
const masked = (text: string) => `>${mask(text)}<`;
const card = (i: number) => `Card ${"o".repeat(i + 1)}`;

const stage = () =>
  document.body.appendChild(document.createElement("section"));

const fragment = (html: string) =>
  document.createRange().createContextualFragment(html);

const show = (text: string, id = "card", parent: Element = document.body) => {
  const element = parent.appendChild(document.createElement("div"));
  element.innerHTML = `<p>${text}</p>`;
  const memory = new Memory(element, { id });
  return { element, memory, text: element.querySelector("p")!.firstChild! };
};

const recall = (key = "card") => {
  flushShapes(key);
  return recallShape(key);
};

// Every save copies its content into a document of its own
const countSaves = () => {
  const copies = vi.spyOn(Document.prototype, "importNode");
  return () =>
    copies.mock.contexts.filter((context) => context !== document).length;
};

// Each shows `count` alike cards and returns how to put them all back to loading
const LISTS: Record<
  string,
  (count: number) => Promise<() => void | Promise<void>>
> = {
  async React(count) {
    const root = createRoot(stage());
    cleanups.push(() => root.unmount());
    const render = (loading: boolean) =>
      flushSync(() =>
        root.render(
          Array.from({ length: count }, (_, i) => (
            <Skeleton key={i} loading={loading}>
              <p>{card(i)}</p>
            </Skeleton>
          )),
        ),
      );
    render(false);
    return () => render(true);
  },
  async Vue(count) {
    const loading = ref(false);
    const app = createApp({
      render: () =>
        Array.from({ length: count }, (_, i) =>
          h(
            VueSkeleton,
            { key: i, loading: loading.value },
            { default: () => h("p", card(i)) },
          ),
        ),
    });
    app.mount(stage());
    cleanups.push(() => app.unmount());
    return () => {
      loading.value = true;
      return nextTick();
    };
  },
  async vanilla(count) {
    const reveals = Array.from({ length: count }, (_, i) => {
      const reveal = new Reveal(stage());
      reveal.show(fragment(`<p>${card(i)}</p>`));
      return reveal;
    });
    cleanups.push(() => reveals.forEach((reveal) => reveal.destroy()));
    return () => {
      for (const reveal of reveals) reveal.load(fragment(`<p>Sample</p>`));
    };
  },
};

describe("alike skeletons sharing a key", () => {
  it.each(Object.keys(LISTS))(
    "save in step with how many reload, not its square, in %s",
    async (name) => {
      const savesFor = async (count: number) => {
        const reload = await LISTS[name]!(count);
        await Promise.resolve();
        const saves = countSaves();
        await reload();
        const total = saves();
        vi.restoreAllMocks();
        expect(document.querySelectorAll("[skullet-loading]")).toHaveLength(
          count,
        );
        for (const snapshot of document.querySelectorAll(
          "[skullet-snapshot]",
        )) {
          expect(snapshot.textContent).toBe(mask(card(count - 1)));
        }
        for (const cleanup of cleanups.splice(0)) cleanup();
        document.body.replaceChildren();
        forgetShapes();
        return total;
      };
      expect(await savesFor(4)).toBeGreaterThan(0);
      // One each as it leaves, and the last shown again if its own fade touched it
      expect(await savesFor(24)).toBeLessThanOrEqual(24 + 2);
    },
  );
});

describe("recalled twice in a task", () => {
  it("saves once while nothing changes", () => {
    show("Earliest");
    show("Last");
    const saves = countSaves();
    expect(recall()).toContain(masked("Last"));
    expect(recall()).toContain(masked("Last"));
    expect(saves()).toBe(1);
  });

  it.each<[string, (shown: ReturnType<typeof show>) => void, string]>([
    ["text", ({ text }) => (text.nodeValue = "Newer"), masked("Newer")],
    [
      "an element",
      ({ element }) => element.append(fragment("<b>Newer</b>")),
      masked("Newer"),
    ],
    [
      "an attribute",
      ({ element }) => (element.firstElementChild!.className = "newer"),
      'class="newer"',
    ],
  ])("has %s changed in between", (_, change, found) => {
    show("Earliest");
    const last = show("Last");
    recall();
    change(last);
    expect(recall()).toContain(found);
  });

  it("has a change another microtask sees before this one's are over", async () => {
    const last = show("Last");
    await Promise.resolve();
    let seen: string | null = null;
    // Memory watches it, so the observers' microtask is queued ahead of those below
    last.text.nodeValue = "Newish";
    queueMicrotask(() => (seen = recall()));
    recall();
    last.text.nodeValue = "Newer";
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toContain(masked("Newer"));
  });

  it("takes content shown in between, and goes back when it leaves", () => {
    show("Earliest");
    recall();
    const { element, memory } = show("Added");
    expect(recall()).toContain(masked("Added"));
    memory.destroy();
    element.remove();
    expect(recall()).toContain(masked("Earliest"));
  });

  it("keeps to the last shown when another leaves or saves in between", () => {
    const first = show("Earliest");
    const second = show("Second");
    show("Last");
    recall();
    first.memory.destroy();
    expect(recall()).toContain(masked("Last"));
    second.memory.save();
    expect(recall()).toContain(masked("Last"));
    storeShapes();
    expect(recallStored("card")).not.toBeNull();
  });

  it("takes the one before a last that's hidden", () => {
    show("Earliest");
    const last = show("Last");
    recall();
    last.element.style.display = "none";
    expect(recall()).toContain(masked("Earliest"));
  });

  it("has a skeleton's content change inside another's", () => {
    const outer = show("Outermost", "outer");
    const inner = show("Innards", "inner", outer.element);
    recall("outer");
    recall("inner");
    inner.text.nodeValue = "Newer";
    expect(recall("outer")).toContain(masked("Newer"));
    expect(recall("inner")).toContain(masked("Newer"));
  });

  it("has what React committed in between", () => {
    const root = createRoot(stage());
    cleanups.push(() => root.unmount());
    const render = (text: string, ...loading: boolean[]) =>
      flushSync(() =>
        root.render(
          loading.map((is, i) => (
            <Skeleton key={i} loading={is}>
              <p>{i === loading.length - 1 ? text : "Another one"}</p>
            </Skeleton>
          )),
        ),
      );
    const drawn = () =>
      [...document.querySelectorAll("[skullet-snapshot]")].map(
        (snapshot) => snapshot.textContent,
      );
    render("Old", false, false, false);
    render("Old", true, false, false);
    expect(drawn()).toEqual([mask("Old")]);
    render("Newer", true, false, false);
    render("Newer", true, true, false);
    expect(drawn()).toEqual([mask("Old"), mask("Newer")]);
  });
});

describe("forgotten after a recall in the same task", () => {
  it.each<[string, () => void]>([
    ["every shape", () => forgetShapes()],
    ["the one shape", () => forgetShape("card")],
    [
      "every shape, in another tab",
      () => localStorage.setItem("skullet:era", "another"),
    ],
    [
      "by content that isn't to be remembered",
      () => {
        const element = stage();
        element.innerHTML = "<p>Private</p>";
        new Memory(element, { id: "card", remember: false });
      },
    ],
  ])("stays forgotten: %s", (_, forget) => {
    show("Earliest");
    const { text } = show("Last");
    expect(recall()).toContain(masked("Last"));
    forget();
    expect(recall()).toBeNull();
    text.nodeValue = "Newer";
    expect(recall()).toBeNull();
    storeShapes();
    expect(recallStored("card")).toBeNull();
  });

  it("remembers what's shown after", () => {
    show("Before");
    recall();
    forgetShapes();
    show("After");
    expect(recall()).toContain(masked("After"));
  });
});
