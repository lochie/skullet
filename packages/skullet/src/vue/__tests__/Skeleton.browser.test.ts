import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Ref,
} from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bonesIn, settle as settled } from "@skullet/test-cases";
import { SkulletProvider } from "../config";
import { Skeleton, SkeletonBox } from "../Skeleton";
import { SkeletonSuspense } from "../Suspense";
import { FADE_DURATION, forgetShapes, recallStored } from "../../lib";

type User = { name: string; bio: string };

const ADA: User = {
  name: "Ada Lovelace",
  bio: "Wrote the first algorithm meant to be carried out by a machine.",
};

let app: App | null = null;

const card = (user?: User | null) =>
  h("div", { style: "padding: 16px; border: 1px solid #ccc" }, [
    h("h3", { style: "margin: 0" }, user?.name),
    h("p", { style: "margin: 4px 0 0" }, user?.bio),
  ]);

function mount(render: () => ReturnType<typeof h>) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.width = "320px";
  app = createApp({ render });
  app.mount(container);
  return container;
}

const settle = () => settled(FADE_DURATION + 50);

afterEach(() => {
  app?.unmount();
  app = null;
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

describe("remember", () => {
  it.each(["Skeleton", "SkeletonSuspense"])(
    "stores nothing once %s turns it off, and follows its id",
    async (kind) => {
      const id = ref("profile");
      const name = ref("Ada");
      const remember = ref<boolean | undefined>();
      mount(() =>
        kind === "Skeleton"
          ? h(
              Skeleton,
              {
                id: id.value,
                data: { name: name.value },
                remember: remember.value,
              },
              {
                default: ({ data }: { data: { name: string } }) =>
                  h("p", data.name),
              },
            )
          : h(
              SkeletonSuspense,
              { id: id.value, remember: remember.value },
              { default: () => h("p", name.value) },
            ),
      );
      await vi.waitFor(
        () => expect(recallStored("profile")).not.toBeNull(),
        4000,
      );
      const first = recallStored("profile");
      id.value = "second";
      name.value = "Grace Hopper, at some length";
      await vi.waitFor(
        () => expect(recallStored("second")).not.toBeNull(),
        4000,
      );
      expect(recallStored("profile")).toBe(first);

      remember.value = false;
      name.value = "Alan";
      await nextTick();
      expect(recallStored("second")).toBeNull();
      await settled(900);
      app!.unmount();
      app = null;
      expect(recallStored("second")).toBeNull();
    },
  );

  it("stores nothing when turned off", () => {
    mount(() =>
      h(
        Skeleton,
        { id: "profile", data: { name: "Ada" }, remember: false },
        {
          default: ({ data }: { data: { name: string } }) => h("p", data.name),
        },
      ),
    );
    expect(localStorage.getItem("skullet:shapes")).toBeNull();
  });
});

describe("Vue Skeleton", () => {
  it.each([false, true])(
    "drops the last data once shapes are forgotten, rendered again since: %s",
    async (again) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const user: Ref<User | null> = ref(ADA);
      const label = ref("a");
      const container = mount(() =>
        h(
          Skeleton,
          { id: "profile", data: user.value, label: label.value },
          { default: ({ data }: { data: User }) => card(data) },
        ),
      );
      await settle();

      forgetShapes();
      if (again) label.value = "b";
      await nextTick();
      user.value = null;
      await nextTick();
      const ghost = container.querySelector("[skullet-loading]")!;
      expect(ghost.textContent).not.toContain("Ada");
    },
  );

  it("crossfades from a measured skeleton to content without moving", async () => {
    const user: Ref<User | null> = ref(null);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const container = mount(() =>
      h(
        Skeleton,
        { data: user.value, sample: ADA },
        { default: ({ data }: { data: User }) => card(data) },
      ),
    );
    const reveal = container.querySelector<HTMLElement>("[skullet-reveal]")!;

    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(container).length).toBeGreaterThan(1);
    const before = reveal.offsetHeight;

    user.value = ADA;
    await nextTick();
    expect(reveal.offsetHeight).toBe(before);

    await settle();
    expect(container.querySelectorAll("[skullet-pane]")).toHaveLength(1);
    expect(container.textContent).toContain("Ada Lovelace");
  });

  it("draws plain children while loading", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const loading = ref(true);
    const container = mount(() =>
      h(Skeleton, { loading: loading.value }, () => card(null)),
    );

    expect(container.querySelector("[skullet-loading]")).not.toBeNull();
    loading.value = false;
    await nextTick();
    await settle();
    expect(container.querySelector("[skullet-loading]")).toBeNull();
  });
});

describe("Vue label", () => {
  it("is read once beside a skeleton of your own, taking no space", async () => {
    const user: Ref<User | null> = ref(null);
    const label: Ref<string | undefined> = ref();
    const container = mount(() =>
      h(
        Skeleton,
        { data: user.value, label: label.value },
        {
          default: ({ data }: { data: User }) => card(data),
          skeleton: () => h("p", { style: "margin: 8px 0" }, "Drawn by hand"),
        },
      ),
    );
    const reveal = container.querySelector<HTMLElement>("[skullet-reveal]")!;
    expect(container.querySelector("[skullet-status]")).toBeNull();
    const { height } = reveal.getBoundingClientRect();

    label.value = "Loading profile";
    await nextTick();
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    const statuses = container.querySelectorAll("[skullet-status]");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]!.textContent).toBe("Loading profile");
    expect(statuses[0]!.closest("[aria-hidden]")).toBeNull();
    expect(reveal.getBoundingClientRect().height).toBe(height);

    user.value = ADA;
    await nextTick();
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    await settle();
    expect(container.querySelector("[skullet-status]")).toBeNull();
  });
});

it("keeps the keyboard out of a skeleton of your own in Vue", () => {
  const container = mount(() =>
    h(
      Skeleton,
      { loading: true },
      {
        default: () => card(ADA),
        skeleton: () => h("a", { href: "#profile" }, "Drawn by hand"),
      },
    ),
  );
  const link = container.querySelector("a")!;
  link.focus();
  expect(document.activeElement).not.toBe(link);
});

describe("Vue reveal event", () => {
  it("is emitted once content has come in over a skeleton", async () => {
    const user: Ref<User | null> = ref(null);
    const onReveal = vi.fn();
    mount(() =>
      h(
        Skeleton,
        { data: user.value, sample: ADA, onReveal },
        { default: ({ data }: { data: User }) => card(data) },
      ),
    );
    user.value = ADA;
    await nextTick();
    await settle();
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
});

describe("Vue SkeletonSuspense", () => {
  it("measures its fallback, then crossfades into the content without moving", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    let resolve!: () => void;
    const ready = new Promise<void>((done) => (resolve = done));
    const Loaded = defineComponent({
      async setup() {
        await ready;
        return () => card(ADA);
      },
    });
    const onReveal = vi.fn();
    const container = mount(() =>
      h(
        SkeletonSuspense,
        { label: "Loading profile", onReveal },
        { default: () => h(Loaded), skeleton: () => card(ADA) },
      ),
    );
    await nextTick();
    const reveal = container.querySelector<HTMLElement>("[skullet-reveal]")!;
    expect(bonesIn(container).length).toBeGreaterThan(1);
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    const before = reveal.offsetHeight;

    resolve();
    await ready;
    await nextTick();
    await nextTick();
    expect(container.textContent).toContain("Ada Lovelace");
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    expect(reveal.offsetHeight).toBe(before);

    await settle();
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("[skullet-pane]")).toHaveLength(1);
  });

  it("keeps a box lit in the copy that fades out, in step with where it was", async () => {
    let resolve!: () => void;
    const ready = new Promise<void>((done) => (resolve = done));
    const Loaded = defineComponent({
      async setup() {
        await ready;
        return () => card(ADA);
      },
    });
    const container = mount(() =>
      h(SkulletProvider, { reveal: "together" }, () =>
        h(SkeletonSuspense, null, {
          default: () => h(Loaded),
          skeleton: () =>
            h("div", { "skullet-own": "" }, [
              h(SkeletonBox, { width: 80, height: 20 }),
            ]),
        }),
      ),
    );
    const light = (pane: string) =>
      container
        .querySelector(`${pane} [skullet-bar]`)
        ?.shadowRoot?.querySelector<HTMLElement>("div > div");
    await expect.poll(() => light("[skullet-pane]")).toBeTruthy();
    const { left } = light("[skullet-pane]")!.style;

    resolve();
    await expect.poll(() => light("[skullet-exiting]")).toBeTruthy();
    const copy = light("[skullet-exiting]")!;
    expect(copy.style.left).toBe(left);
    expect(copy.getAnimations()[0]!.startTime).toBe(0);
  });
});
