import {
  KeepAlive,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
} from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bonesIn, settle as settled } from "@skullet/test-cases";
import { Skeleton, SkeletonBox } from "../Skeleton";
import { FADE_DURATION, forgetShapes } from "../../lib";
import "../../element";

type User = { name: string; bio: string };

const ADA: User = {
  name: "Ada Lovelace",
  bio: "Wrote the first algorithm meant to be carried out by a machine.",
};

const card = (user?: User | null) =>
  h("div", { style: "padding: 16px; border: 1px solid #ccc" }, [
    h("h3", { style: "margin: 0" }, user?.name),
    h("p", { style: "margin: 4px 0 0" }, user?.bio),
  ]);

let app: App | null = null;

// KeepAlive moves a hidden view's DOM out of the page and back, keeping its component
function mountKept(view: ReturnType<typeof defineComponent>) {
  const shown = ref(true);
  const Other = defineComponent(() => () => h("p", "Elsewhere"));
  const container = document.body.appendChild(document.createElement("div"));
  container.style.width = "320px";
  app = createApp({
    render: () => h(KeepAlive, null, [shown.value ? h(view) : h(Other)]),
  });
  app.mount(container);
  const toggle = async (value: boolean) => {
    shown.value = value;
    await nextTick();
    await settle();
  };
  return { container, toggle };
}

const settle = () => settled(FADE_DURATION + 50);

afterEach(() => {
  app?.unmount();
  app = null;
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

describe("Vue KeepAlive", () => {
  it("reveals a Skeleton's content once it's back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = ref<User | null>(null);
    const View = defineComponent(
      () => () =>
        h(
          Skeleton,
          { data: user.value, sample: ADA },
          { default: ({ data }: { data: User }) => card(data) },
        ),
    );
    const { container, toggle } = mountKept(View);
    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(container).length).toBeGreaterThan(1);

    await toggle(false);
    await toggle(true);
    expect(bonesIn(container).length).toBeGreaterThan(1);

    user.value = ADA;
    await nextTick();
    await settle();
    expect(container.querySelectorAll("[skullet-pane]")).toHaveLength(1);
    expect(bonesIn(container)).toHaveLength(0);
    expect(container.textContent).toContain("Ada Lovelace");
  });

  it("draws a Skeleton again when it loads after coming back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const loading = ref(false);
    const View = defineComponent(
      () => () =>
        h(
          Skeleton,
          { data: ADA, loading: loading.value },
          { default: ({ data }: { data: User }) => card(data) },
        ),
    );
    const { container, toggle } = mountKept(View);
    await settle();

    await toggle(false);
    await toggle(true);
    expect(container.textContent).toContain("Ada Lovelace");

    loading.value = true;
    await nextTick();
    expect(bonesIn(container).length).toBeGreaterThan(1);

    loading.value = false;
    await nextTick();
    await settle();
    expect(bonesIn(container)).toHaveLength(0);
    expect(container.textContent).toContain("Ada Lovelace");
  });

  it("shimmers a SkeletonBox again once it's back", async () => {
    const { container, toggle } = mountKept(
      defineComponent(() => () => h(SkeletonBox)),
    );
    const box = container.querySelector("[skullet-bar]")!;
    const lights = () => box.shadowRoot?.getAnimations?.() ?? [];
    await expect.poll(() => lights().length).toBe(1);
    const [loop] = lights();

    await toggle(false);
    await expect.poll(() => loop!.playState, { timeout: 3000 }).toBe("idle");

    await toggle(true);
    expect(box.isConnected).toBe(true);
    await expect.poll(() => lights().map((a) => a.startTime)).toEqual([0]);
  });

  it("keeps a <skullet-reveal> working once it's back", async () => {
    let reveal!: HTMLElement & { show(content: string): void; load(): void };
    const View = defineComponent(
      () => () =>
        h(
          "skullet-reveal",
          {
            id: "kept",
            loading: "",
            ref: (el: unknown) => el && (reveal = el as typeof reveal),
          },
          [h("p", "Hello there, a line of text")],
        ),
    );
    const { container, toggle } = mountKept(View);
    await Promise.resolve();
    expect(bonesIn(container).length).toBeGreaterThan(0);

    await toggle(false);
    await toggle(true);
    expect(bonesIn(container).length).toBeGreaterThan(0);

    reveal.show(`<p>General Kenobi</p>`);
    await settle();
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    expect(container.textContent).toContain("General Kenobi");

    await toggle(false);
    await toggle(true);
    reveal.load();
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    await Promise.resolve();
    expect(bonesIn(container).length).toBeGreaterThan(0);
  });
});
