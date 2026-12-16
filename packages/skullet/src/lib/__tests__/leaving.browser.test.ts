import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync, mount, unmount } from "svelte";
import { createApp, h, nextTick, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetShapes } from "..";
import { Skeleton as ReactSkeleton, SkulletProvider } from "../../react";
import Flipping from "../../svelte/__tests__/Flipping.svelte";
import {
  Skeleton as VueSkeleton,
  SkulletProvider as VueProvider,
} from "../../vue";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type User = { name: string; bio: string };
type State = { data?: User | null; error?: string; loading?: boolean };
type Page = { set: (next: State) => unknown; leave: () => void };

const SAMPLE = { name: "Ada Lovelace", bio: "Wrote the first algorithm." };
const CONTENT = { data: { name: "Grace Hopper", bio: "Wrote a compiler." } };

const WRAPPERS: Record<string, (target: Element, initial: State) => Page> = {
  React: (target, initial) => {
    const root = createRoot(target);
    const set = ({ data = null, error, loading }: State) =>
      act(() =>
        root.render(
          createElement(SkulletProvider, {
            reveal: "together",
            children: createElement(ReactSkeleton<User>, {
              data,
              loading,
              sample: SAMPLE,
              error: error && createElement("p", null, error),
              children: (user: User) => createElement("p", null, user.name),
            }),
          }),
        ),
      );
    set(initial);
    return {
      set: (next) => void set(next),
      leave: () => act(() => root.unmount()),
    };
  },
  Vue: (target, initial) => {
    const state = shallowRef(initial);
    const app = createApp({
      render: () =>
        h(VueProvider, { reveal: "together" }, () =>
          h(
            VueSkeleton,
            { data: null, sample: SAMPLE, ...state.value },
            {
              default: ({ data }: { data: User }) => h("p", data.name),
              error: ({ error }: { error: string }) => h("p", error),
            },
          ),
        ),
    });
    app.mount(target);
    return {
      set: (next) => {
        state.value = next;
        return nextTick();
      },
      leave: () => app.unmount(),
    };
  },
  Svelte: (target, initial) => {
    const app = mount(Flipping, {
      target,
      props: { reveal: "together", initial },
    });
    flushSync();
    return {
      set: (next) => {
        (app as { set: (next: State) => void }).set(next);
        flushSync();
      },
      leave: () => void unmount(app),
    };
  },
};

const CHANGES: [string, State, State][] = [
  ["content for a reload", CONTENT, { ...CONTENT, loading: true }],
  ["content whose data has gone", CONTENT, {}],
  ["content for an error", CONTENT, { error: "Down" }],
  ["a skeleton for content", {}, CONTENT],
  ["a reload's skeleton", { ...CONTENT, loading: true }, CONTENT],
  ["a skeleton for an error", {}, { error: "Down" }],
  ["an error for a retry", { error: "Down" }, {}],
  ["an error for content", { error: "Down" }, CONTENT],
];

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

let page: Page;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  page.leave();
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

describe.each(Object.keys(WRAPPERS))("a leaving pane in %s", (wrapper) => {
  it.each(CHANGES)("keeps only what it showed: %s", async (_, from, to) => {
    const target = document.body.appendChild(document.createElement("div"));
    page = WRAPPERS[wrapper]!(target, from);
    await wait(50);
    const pane = target.querySelector<HTMLElement>("[skullet-pane]")!;
    const showing = () => ({
      text: pane.textContent,
      boxes: [...pane.children].map((box) => box.clientHeight).filter(Boolean),
    });
    const before = showing();

    await page.set(to);
    expect(pane.hasAttribute("skullet-exiting")).toBe(true);
    expect(showing()).toEqual(before);
    await wait(60);
    // Gone already where the swap is instant, as from content to an error
    if (pane.isConnected) expect(showing()).toEqual(before);
  });
});
