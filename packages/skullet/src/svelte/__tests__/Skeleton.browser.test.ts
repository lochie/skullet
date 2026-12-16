import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bonesIn, settle as settled } from "@skullet/test-cases";
import Custom from "./Custom.svelte";
import Flipping from "./Flipping.svelte";
import Harness from "./Harness.svelte";
import Provided from "./Provided.svelte";
import Promised from "./Promised.svelte";
import Remembering from "./Remembering.svelte";
import Unremembered from "./Unremembered.svelte";
import {
  CASCADE_SPREAD,
  FADE_DURATION,
  forgetShapes,
  instant,
  recallStored,
  SKELETON_DELAY,
  type RevealMode,
} from "../../lib";

const ADA = {
  name: "Ada Lovelace",
  bio: "Wrote the first algorithm meant to be carried out by a machine.",
};

let app: ReturnType<typeof mount> | null = null;

// Svelte holds an outgoing pane for the longest a smart reveal without images might take
const settle = () =>
  settled(SKELETON_DELAY + CASCADE_SPREAD + FADE_DURATION + 50);

afterEach(() => {
  if (app) unmount(app);
  app = null;
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

describe("Svelte Skeleton", () => {
  it("stores nothing once it's turned off, and follows its id", async () => {
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Remembering, { target });
    const { set } = app as {
      set: (next: {
        user?: { name: string };
        remember?: boolean;
        id?: string;
      }) => void;
    };
    await vi.waitFor(
      () => expect(recallStored("profile")).not.toBeNull(),
      4000,
    );
    const first = recallStored("profile");
    set({ id: "second", user: { name: "Grace Hopper, at some length" } });
    flushSync();
    await vi.waitFor(() => expect(recallStored("second")).not.toBeNull(), 4000);
    expect(recallStored("profile")).toBe(first);

    set({ remember: false, user: { name: "Alan" } });
    flushSync();
    expect(recallStored("second")).toBeNull();
    await settled(900);
    unmount(app);
    app = null;
    expect(recallStored("second")).toBeNull();
  });

  it("crossfades from a measured skeleton to content without moving", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Harness, { target, props: { sample: ADA } });
    flushSync();

    const reveal = target.querySelector<HTMLElement>("[skullet-reveal]")!;
    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(target).length).toBeGreaterThan(1);
    const before = reveal.offsetHeight;

    (app as { set: (user: typeof ADA) => void }).set(ADA);
    flushSync();
    expect(reveal.offsetHeight).toBe(before);

    await settle();
    expect(target.querySelectorAll("[skullet-pane]")).toHaveLength(1);
    expect(target.textContent).toContain("Ada Lovelace");
  });

  it("draws a reload from the data it last showed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Harness, { target, props: {} });
    const harness = app as { set: (user: typeof ADA | null) => void };
    harness.set(ADA);
    flushSync();
    await settle();

    harness.set(null);
    flushSync();
    expect(target.querySelector("[skullet-ghost]")?.textContent).toContain(
      "Ada Lovelace",
    );
  });

  it("drops the last data once shapes are forgotten", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Harness, { target, props: {} });
    const harness = app as { set: (user: typeof ADA | null) => void };
    harness.set(ADA);
    flushSync();
    await settle();

    forgetShapes();
    harness.set(null);
    flushSync();
    const ghost = target.querySelector("[skullet-loading]")!;
    expect(ghost.textContent).not.toContain("Ada");
  });

  it("takes its theme, reveal and label from SkulletProvider", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Provided, { target, props: {} });
    flushSync();

    const reveal = target.querySelector<HTMLElement>("[skullet-reveal]")!;
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    expect(target.querySelector("[skullet-status]")?.textContent).toBe(
      "Loading profile",
    );
    await Promise.resolve(); // Measured a microtask on
    expect(getComputedStyle(bonesIn(target)[0]!).backgroundColor).toBe(
      "rgb(10, 20, 30)",
    );

    (app as { set: (user: { name: string }) => void }).set({
      name: "Ada Lovelace",
    });
    flushSync();
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const incoming = target.querySelector(
      "[skullet-pane]:not([skullet-exiting]) p",
    )!;
    expect(incoming.getAnimations().length).toBeGreaterThan(0); // cascading in
  });
});

describe("Svelte label", () => {
  it("is read once beside a skeleton of your own, taking no space", async () => {
    const bare = document.body.appendChild(document.createElement("div"));
    const unlabelled = mount(Custom, { target: bare, props: {} });
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Custom, { target, props: { label: "Loading profile" } });
    flushSync();

    const reveal = target.querySelector<HTMLElement>("[skullet-reveal]")!;
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    const statuses = target.querySelectorAll("[skullet-status]");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]!.textContent).toBe("Loading profile");
    expect(statuses[0]!.closest("[aria-hidden]")).toBeNull();
    expect(bare.querySelector("[skullet-status]")).toBeNull();
    expect(target.getBoundingClientRect().height).toBe(
      bare.getBoundingClientRect().height,
    );
    unmount(unlabelled);

    (app as { set: (name: string) => void }).set("Ada Lovelace");
    flushSync();
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    await settle();
    expect(target.querySelector("[skullet-status]")).toBeNull();
  });
});

it("keeps the keyboard out of a skeleton of your own in Svelte", () => {
  const target = document.body.appendChild(document.createElement("div"));
  app = mount(Custom, { target, props: {} });
  flushSync();
  const link = target.querySelector("a")!;
  link.focus();
  expect(document.activeElement).not.toBe(link);
});

describe("Svelte Skeleton with a promise", () => {
  it("stores nothing inside a provider set to remember nothing", async () => {
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Unremembered, { target, props: {} });
    await settle();
    expect(localStorage.getItem("skullet:shapes")).toBeNull();
  });

  it("loads while it's pending, then shows its value and calls onreveal", async () => {
    let resolve!: (user: typeof ADA) => void;
    const data = new Promise<typeof ADA>((done) => (resolve = done));
    const onreveal = vi.fn();
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Promised, { target, props: { data, sample: ADA, onreveal } });
    flushSync();
    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(target).length).toBeGreaterThan(1);

    resolve(ADA);
    await data;
    flushSync();
    expect(target.textContent).toContain("Ada Lovelace");

    await settle();
    expect(onreveal).toHaveBeenCalledTimes(1);
  });

  it("shows the error a promise rejects with", async () => {
    const data = Promise.reject(new Error("offline"));
    data.catch(() => {});
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Promised, { target, props: { data, sample: ADA } });
    flushSync();
    await data.catch(() => {});
    flushSync();
    expect(target.textContent).toContain("Couldn’t load: Error: offline");
  });
});

describe("a Svelte pane needed again before it has left", () => {
  type State = { data?: typeof ADA | null; error?: string; loading?: boolean };
  const CONTENT: State = { data: ADA };
  const FAILED: State = { error: "down" };
  const LOADING: State = {};
  const MODES: [string, RevealMode][] = [
    ["smart", "smart"],
    ["together", "together"],
    ["sequence", "sequence"],
    ["sweep", "sweep"],
    ["instant", instant],
  ];
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  // Past the longest any of the modes keeps a pane, a custom one's cap included
  const done = () => settled(2300);

  async function start(reveal: RevealMode, initial: State) {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const onreveal = vi.fn();
    const target = document.body.appendChild(document.createElement("div"));
    app = mount(Flipping, { target, props: { reveal, initial, onreveal } });
    flushSync();
    await settled(50);
    const set = (next: State) => {
      (app as { set: (next: State) => void }).set(next);
      flushSync();
    };
    return { target, set, onreveal };
  }

  function expectShown(target: HTMLElement, text: string) {
    const panes = target.querySelectorAll<HTMLElement>("[skullet-pane]");
    expect(panes).toHaveLength(1);
    const pane = panes[0]!;
    expect(pane.textContent).toContain(text);
    expect(pane.hasAttribute("skullet-exiting")).toBe(false);
    expect(pane.inert).toBe(false);
    const style = getComputedStyle(pane);
    expect(style.opacity).toBe("1");
    expect(style.position).not.toBe("absolute");
    expect(style.maskImage).toBe("none");
    const button = pane.querySelector("button")!;
    const { left, top, width, height } = button.getBoundingClientRect();
    expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(
      button,
    );
  }

  function expectLoading(target: HTMLElement) {
    const panes = target.querySelectorAll<HTMLElement>("[skullet-pane]");
    expect(panes).toHaveLength(1);
    expect(panes[0]!.hasAttribute("skullet-exiting")).toBe(false);
    expect(getComputedStyle(panes[0]!).opacity).toBe("1");
    expect(getComputedStyle(panes[0]!).position).not.toBe("absolute");
    const bones = bonesIn(target);
    expect(bones.length).toBeGreaterThan(1);
    for (const bone of bones) {
      expect(getComputedStyle(bone).opacity).toBe("1");
    }
  }

  describe.each(MODES)("%s", (_, reveal) => {
    it.each([20, 180])("shows content after a %dms refetch", async (ms) => {
      const { target, set, onreveal } = await start(reveal, CONTENT);
      set({ ...CONTENT, loading: true });
      await wait(ms);
      set(CONTENT);
      await done();
      expectShown(target, "Ada Lovelace");
      expect(onreveal).toHaveBeenCalledTimes(1);
    });

    it("shows an error that comes straight back", async () => {
      const { target, set, onreveal } = await start(reveal, FAILED);
      set(LOADING);
      await wait(30);
      set(FAILED);
      await done();
      expectShown(target, "Could not load");
      expect(onreveal).not.toHaveBeenCalled();
    });

    it("shows a skeleton that comes straight back", async () => {
      const { target, set } = await start(reveal, LOADING);
      await wait(200);
      set(CONTENT);
      await wait(30);
      set(LOADING);
      await done();
      expectLoading(target);
      set(CONTENT);
      await done();
      expectShown(target, "Ada Lovelace");
    });

    it("settles after many quick flips, in either state", async () => {
      const { target, set } = await start(reveal, CONTENT);
      for (let i = 0; i < 6; i++) {
        set(LOADING);
        await wait(25);
        set(CONTENT);
        await wait(25);
      }
      await done();
      expectShown(target, "Ada Lovelace");

      for (let i = 0; i < 6; i++) {
        set(LOADING);
        await wait(25);
        set(CONTENT);
        await wait(25);
      }
      set(LOADING);
      await done();
      expectLoading(target);
    });
  });

  it("keeps showing the content, and moves nothing, through a refetch answered at once", async () => {
    const { target, set } = await start("smart", CONTENT);
    const reveal = target.querySelector("[skullet-reveal]")!;
    const below = [...target.querySelectorAll("p")].at(-1)!;
    const { height } = reveal.getBoundingClientRect();
    const { top } = below.getBoundingClientRect();
    const frames: number[] = [];
    let moved = 0;
    let running = true;
    const watch = () => {
      const shown = [...target.querySelectorAll("[skullet-pane]")]
        .filter((pane) => pane.querySelector("button"))
        .map((pane) => parseFloat(getComputedStyle(pane).opacity));
      frames.push(Math.max(0, ...shown));
      moved = Math.max(
        moved,
        Math.abs(reveal.getBoundingClientRect().height - height),
        Math.abs(below.getBoundingClientRect().top - top),
      );
      if (running) requestAnimationFrame(watch);
    };
    watch();
    set({ ...CONTENT, loading: true });
    await wait(20);
    set(CONTENT);
    await wait(600);
    running = false;
    expect(Math.min(...frames)).toBeGreaterThan(0.95);
    expect(moved).toBeLessThan(0.5);
  });

  it("remembers the content now showing, not the pane still leaving", async () => {
    const { target, set } = await start("smart", CONTENT);
    set(LOADING);
    await wait(20);
    const long = Array(12).fill("A much longer biography.").join(" ");
    set({ data: { name: "Grace", bio: long } });
    await done();
    const height =
      target.querySelector<HTMLElement>("[skullet-reveal]")!.offsetHeight;
    unmount(app!);
    app = mount(Flipping, { target, props: {} });
    flushSync();
    expect(
      target.querySelector<HTMLElement>("[skullet-reveal]")!.offsetHeight,
    ).toBe(height);
  });
});
