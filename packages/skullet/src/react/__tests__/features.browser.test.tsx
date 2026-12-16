import { act, Suspense, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkulletProvider } from "../config";
import { Skeleton, SkeletonBox } from "../Skeleton";
import { SkeletonSuspense } from "../Suspense";
import { forgetShapes, recallStored, setDebug } from "../../lib";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement;

function render(ui: ReactNode) {
  if (!root) {
    container = document.body.appendChild(document.createElement("div"));
    container.style.width = "320px";
    root = createRoot(container);
  }
  act(() => root!.render(ui));
}

const wait = (ms: number) =>
  act(() => new Promise((resolve) => setTimeout(resolve, ms)));

// Short act()s rather than one long one, which would hold React's updates until it ended
async function until(check: () => void, timeout = 2000) {
  const start = performance.now();
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (performance.now() - start > timeout) throw error;
      await wait(16);
    }
  }
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  setDebug(false);
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("skullet-xray");
  document.documentElement.style.colorScheme = "";
});

type User = { name: string; bio: string };
const ADA: User = {
  name: "Ada Lovelace",
  bio: "Wrote the first algorithm meant to be carried out by a machine.",
};

const Card = ({ user }: { user: User }) => (
  <div style={{ padding: 16 }}>
    <h3 style={{ margin: 0 }}>{user.name}</h3>
    <p style={{ margin: "4px 0 0" }}>{user.bio}</p>
  </div>
);

const reveal = () => container.querySelector<HTMLElement>("[skullet-reveal]")!;

describe("remember", () => {
  const stored = () => localStorage.getItem("skullet:shapes");
  const ui = (provided: boolean, own?: boolean) => (
    <SkulletProvider remember={provided}>
      <Skeleton id="profile" data={ADA} remember={own}>
        {(u) => <Card user={u} />}
      </Skeleton>
    </SkulletProvider>
  );

  it("stores nothing inside a provider that turns it off", () => {
    render(ui(false));
    expect(stored()).toBeNull();
  });

  it("clears what was stored before it was turned off", () => {
    render(ui(true));
    forgetShapes({ persisted: false });
    expect(recallStored("profile")).not.toBeNull();

    act(() => root!.render(null));
    render(ui(false));
    expect(recallStored("profile")).toBeNull();
  });

  it.each(["Skeleton", "SkeletonSuspense"])(
    "stores nothing once %s turns it off, and follows its id",
    async (kind) => {
      const ui = (name: string, id: string, remember?: boolean) =>
        kind === "Skeleton" ? (
          <Skeleton id={id} data={{ name }} remember={remember}>
            {(u) => <p>{u.name}</p>}
          </Skeleton>
        ) : (
          <SkeletonSuspense id={id} remember={remember}>
            <p>{name}</p>
          </SkeletonSuspense>
        );
      render(ui("Ada", "profile"));
      await until(() => expect(recallStored("profile")).not.toBeNull());
      render(ui("Grace Hopper", "profile", false));
      expect(recallStored("profile")).toBeNull();
      await wait(900);
      act(() => root!.render(null));
      expect(recallStored("profile")).toBeNull();

      render(ui("Ada", "first"));
      await until(() => expect(recallStored("first")).not.toBeNull());
      const first = recallStored("first");
      render(ui("Grace Hopper, at some length", "second"));
      await until(() => expect(recallStored("second")).not.toBeNull());
      expect(recallStored("first")).toBe(first);
    },
  );

  it("lets a skeleton overrule its provider", () => {
    render(ui(false, true));
    forgetShapes({ persisted: false });
    expect(stored()).not.toBeNull();
  });
});

describe("accessibility", () => {
  it("is busy while loading, with its label read in the skeleton's place", async () => {
    const ui = (user: User | null) => (
      <Skeleton data={user} sample={ADA} label="Loading profile">
        {(u) => <Card user={u} />}
      </Skeleton>
    );
    render(ui(null));

    expect(reveal().getAttribute("aria-busy")).toBe("true");
    const status = container.querySelector("[skullet-status]")!;
    expect(status.textContent).toBe("Loading profile");
    expect(status.closest("[aria-hidden]")).toBeNull();
    expect(
      container.querySelector("[skullet-loading]")!.hasAttribute("inert"),
    ).toBe(true);

    render(ui(ADA));
    expect(reveal().hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the keyboard out of a skeleton of your own, its motion and the clicks around it as they were", () => {
    const opened = vi.fn();
    render(
      <section onClick={opened}>
        <style>{`@keyframes blink { to { opacity: 0.5 } }`}</style>
        <Skeleton
          loading
          skeleton={
            <a href="#profile" style={{ display: "block" }}>
              <b style={{ animation: "blink 1s infinite" }}>Drawn by hand</b>
            </a>
          }
        >
          <Card user={ADA} />
        </Skeleton>
        <button>Retry</button>
      </section>,
    );
    const link = container.querySelector("a")!;
    link.focus();
    expect(document.activeElement).not.toBe(link);
    const retry = container.querySelector("button")!;
    retry.focus();
    expect(document.activeElement).toBe(retry);

    const [blink] = container.querySelector("b")!.getAnimations();
    expect(blink!.playState).toBe("running");
    const { left, top } = link.getBoundingClientRect();
    const under = document.elementFromPoint(left + 5, top + 5) as HTMLElement;
    expect(link.contains(under)).toBe(false);
    under.click();
    retry.click();
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it("reads its label once beside a skeleton of your own, taking no space", async () => {
    const ui = (user: User | null, label?: string) => (
      <Skeleton
        data={user}
        label={label}
        skeleton={<p style={{ margin: "8px 0" }}>Drawn by hand</p>}
      >
        {(u) => <Card user={u} />}
      </Skeleton>
    );
    render(ui(null));
    expect(container.querySelector("[skullet-status]")).toBeNull();
    const { height } = reveal().getBoundingClientRect();

    render(ui(null, "Loading profile"));
    expect(reveal().getAttribute("aria-busy")).toBe("true");
    const statuses = container.querySelectorAll("[skullet-status]");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]!.textContent).toBe("Loading profile");
    expect(statuses[0]!.closest("[aria-hidden]")).toBeNull();
    expect(reveal().getBoundingClientRect().height).toBe(height);

    render(ui(ADA, "Loading profile"));
    expect(reveal().hasAttribute("aria-busy")).toBe(false);
    await until(() =>
      expect(container.querySelector("[skullet-status]")).toBeNull(),
    );
  });

  it("draws no bone for the label of a skeleton inside another", async () => {
    const ui = (label?: string) => (
      <Skeleton loading>
        <p>Outer</p>
        <Skeleton loading label={label} skeleton={<p>Drawn by hand</p>}>
          <p>Inner</p>
        </Skeleton>
      </Skeleton>
    );
    render(ui("Loading profile"));
    expect(container.querySelectorAll("[skullet-status]")).toHaveLength(1);
    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(container)).toHaveLength(1);
  });
});

describe("sequence", () => {
  it("brings content in top to bottom as the bones go", async () => {
    const ui = (user: User | null) => (
      <SkulletProvider reveal="sequence">
        <Skeleton data={user} sample={ADA}>
          {(u) => <Card user={u} />}
        </Skeleton>
      </SkulletProvider>
    );
    render(ui(null));
    await Promise.resolve(); // Measured a microtask on
    const bones = bonesIn(container);
    render(ui(ADA));
    await wait(0);

    const delays = (elements: Element[]) =>
      elements.map((element) => {
        // Not the shimmer, which loops forever
        const timing = element
          .getAnimations()
          .map((animation) => animation.effect?.getTiming())
          .find((t) => t && t.iterations !== Infinity);
        return Number(timing?.delay ?? -1);
      });

    const incoming = container.querySelector(
      "[skullet-pane]:not([skullet-exiting])",
    )!;
    const content = [...incoming.querySelectorAll("h3, p")];
    const [title, body] = delays(content);
    expect(title).toBeGreaterThanOrEqual(0);
    expect(body).toBeGreaterThan(title!);

    const boneDelays = delays(bones);
    expect(boneDelays.every((delay) => delay >= 0)).toBe(true);
    expect(Math.max(...boneDelays)).toBeGreaterThan(Math.min(...boneDelays));

    await until(() =>
      expect(container.querySelectorAll("[skullet-pane]")).toHaveLength(1),
    );
  });
});

describe("theme", () => {
  it("colours bones from the provider, through their shadow root", async () => {
    render(
      <SkulletProvider
        mode="dark"
        theme={{
          light: { base: "rgb(1, 2, 3)", highlight: "white" },
          dark: { base: "rgb(10, 20, 30)", highlight: "white" },
        }}
      >
        <Skeleton loading>
          <Card user={ADA} />
        </Skeleton>
      </SkulletProvider>,
    );

    await Promise.resolve(); // Measured a microtask on
    const bone = bonesIn(container)[0]!;
    expect(getComputedStyle(bone).backgroundColor).toBe("rgb(10, 20, 30)");
  });
});

describe("color-scheme", () => {
  const theme = {
    light: { base: "rgb(1, 2, 3)", highlight: "white" },
    dark: { base: "rgb(10, 20, 30)", highlight: "white" },
  };
  const base = (bone: Element) => getComputedStyle(bone).backgroundColor;

  it("follows the page's color-scheme as it switches, as a class-based theme sets it", async () => {
    render(
      <SkulletProvider theme={theme}>
        <Skeleton loading>
          <Card user={ADA} />
        </Skeleton>
      </SkulletProvider>,
    );
    await Promise.resolve(); // Measured a microtask on
    const bone = bonesIn(container)[0]!;
    document.documentElement.style.colorScheme = "light";
    expect(base(bone)).toBe("rgb(1, 2, 3)");
    document.documentElement.style.colorScheme = "dark";
    expect(base(bone)).toBe("rgb(10, 20, 30)");
  });

  it("warns in an OS dark mode when the page sets no color-scheme to follow", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
    } as MediaQueryList);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ui = (
      <SkulletProvider theme={theme}>
        <Skeleton loading>
          <Card user={ADA} />
        </Skeleton>
      </SkulletProvider>
    );
    const warned = () =>
      warn.mock.calls.some(([message]) =>
        String(message).includes("color-scheme"),
      );

    document.documentElement.style.colorScheme = "dark";
    render(ui);
    expect(warned()).toBe(false);
    act(() => root?.unmount());
    root = null;

    document.documentElement.style.colorScheme = "";
    render(ui);
    expect(warned()).toBe(true);
  });

  it("follows a section's own color-scheme, dark in light and light in dark", async () => {
    document.documentElement.style.colorScheme = "light";
    render(
      <SkulletProvider theme={theme}>
        <section style={{ colorScheme: "dark" }}>
          <Skeleton loading>
            <Card user={ADA} />
          </Skeleton>
          <div style={{ colorScheme: "light" }}>
            <Skeleton loading>
              <Card user={ADA} />
            </Skeleton>
          </div>
        </section>
      </SkulletProvider>,
    );
    await Promise.resolve(); // Measured a microtask on
    const [outer, inner] = [...container.querySelectorAll("[skullet-loading]")];
    expect(base(bonesIn(outer!)[0]!)).toBe("rgb(10, 20, 30)");
    expect(base(bonesIn(inner!)[0]!)).toBe("rgb(1, 2, 3)");
  });
});

describe("debug", () => {
  it("outlines a reveal with its source, then whether it moved", async () => {
    setDebug(true);
    const ui = (user: User | null) => (
      <Skeleton data={user} sample={ADA}>
        {(u) => <Card user={u} />}
      </Skeleton>
    );
    render(ui(null));

    const overlay = () =>
      [...document.body.children].find((element) =>
        element.shadowRoot?.querySelector(".boxes"),
      );
    const label = () =>
      overlay()?.shadowRoot!.querySelector(".label")?.textContent;
    await until(() => expect(label()).toBe("skeleton · sample"));

    render(ui(ADA));
    await until(() => expect(label()).toBe("✓ no movement · sample"));

    overlay()!.shadowRoot!.querySelector<HTMLInputElement>(".xray")!.click();
    expect(document.documentElement.hasAttribute("skullet-xray")).toBe(true);
  });
});

describe("SkeletonSuspense", () => {
  it("measures its fallback, then crossfades into the content without moving", async () => {
    let resolve!: () => void;
    let ready = false;
    const promise = new Promise<void>((done) => {
      resolve = () => {
        ready = true;
        done();
      };
    });
    const Profile = () => {
      if (!ready) throw promise;
      return <Card user={ADA} />;
    };

    // Crossfaded, to see the copy it leaves — smart would swap this fast load instantly
    render(
      <SkulletProvider reveal="together">
        <SkeletonSuspense
          skeleton={<Card user={ADA} />}
          label="Loading profile"
        >
          <Profile />
        </SkeletonSuspense>
      </SkulletProvider>,
    );
    await Promise.resolve(); // Measured a microtask on
    expect(bonesIn(container).length).toBeGreaterThan(1);
    expect(reveal().getAttribute("aria-busy")).toBe("true");
    const height = reveal().offsetHeight;

    await act(async () => {
      resolve();
      await promise;
    });

    expect(container.textContent).toContain("Ada Lovelace");
    expect(reveal().hasAttribute("aria-busy")).toBe(false);
    expect(reveal().offsetHeight).toBe(height);
    expect(container.querySelectorAll("[skullet-exiting]")).toHaveLength(1);

    await until(() =>
      expect(container.querySelectorAll("[skullet-exiting]")).toHaveLength(0),
    );
  });

  it("keeps a box lit in the copy that fades out, in step with where it was", async () => {
    let resolve!: () => void;
    let ready = false;
    const promise = new Promise<void>((done) => {
      resolve = () => {
        ready = true;
        done();
      };
    });
    const Profile = () => {
      if (!ready) throw promise;
      return <Card user={ADA} />;
    };
    render(
      <SkulletProvider reveal={{ order: "together", duration: 1000 }}>
        <SkeletonSuspense
          skeleton={
            <div {...{ "skullet-own": "" }}>
              <SkeletonBox width={80} height={20} />
            </div>
          }
        >
          <Profile />
        </SkeletonSuspense>
      </SkulletProvider>,
    );
    const light = (pane: string) =>
      container
        .querySelector(`${pane} [skullet-bar]`)
        ?.shadowRoot?.querySelector<HTMLElement>("div > div");
    await expect.poll(() => light("[skullet-pane]")).toBeTruthy();
    const { left } = light("[skullet-pane]")!.style;

    await act(async () => {
      resolve();
      await promise;
    });
    await expect.poll(() => light("[skullet-exiting]")).toBeTruthy();
    const copy = light("[skullet-exiting]")!;
    expect(copy.style.left).toBe(left);
    expect(copy.getAnimations()[0]!.startTime).toBe(0);
  });

  it("works inside an app's own Suspense too", () => {
    render(
      <Suspense fallback="outer">
        <SkeletonSuspense skeleton={<Card user={ADA} />}>
          <Card user={ADA} />
        </SkeletonSuspense>
      </Suspense>,
    );
    expect(container.textContent).toContain("Ada Lovelace");
  });
});
