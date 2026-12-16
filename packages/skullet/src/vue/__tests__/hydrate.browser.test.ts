import { createSSRApp, h, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, expect, it, vi } from "vitest";
import { Skeleton, SkeletonBox } from "../Skeleton";

let app: App | null = null;

afterEach(() => {
  app?.unmount();
  app = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const create = () =>
  createSSRApp({
    render: () =>
      h(
        Skeleton,
        { data: null, sample: { name: "Ada Lovelace" } },
        {
          default: ({ data }: { data: { name: string } }) =>
            h("p", { style: "margin: 0" }, data.name),
        },
      ),
  });

it("hydrates a server-rendered skeleton without a mismatch", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = await renderToString(create());
  const ghost = container.querySelector("[skullet-ghost]");

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error");
  app = create();
  app.mount(container);

  const mismatches = warn.mock.calls.filter((call) =>
    String(call[0]).includes("Hydration"),
  );
  expect(mismatches).toEqual([]);
  expect(error).not.toHaveBeenCalled();
  expect(container.querySelector("[skullet-ghost]")).toBe(ghost);
  await Promise.resolve(); // Measured a microtask on
  expect(bonesIn(container)).toHaveLength(1);
});

it("hydrates the label beside a skeleton of your own without a mismatch", async () => {
  const custom = () =>
    createSSRApp({
      render: () =>
        h(
          Skeleton,
          { loading: true, label: "Loading profile" },
          {
            default: () => h("p", "Ada Lovelace"),
            skeleton: () => h("p", "Drawn by hand"),
          },
        ),
    });
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = await renderToString(custom());
  const status = container.querySelector("[skullet-status]");
  expect(status?.textContent).toBe("Loading profile");

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error");
  app = custom();
  app.mount(container);

  expect(warn).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  expect(container.querySelector("[skullet-status]")).toBe(status);
});

it("hydrates a server-rendered box without a mismatch, then lights it", async () => {
  const box = () =>
    createSSRApp({ render: () => h(SkeletonBox, { width: 80 }) });
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = await renderToString(box());
  const served = container.querySelector("[skullet-bar]")!;

  const warn = vi.spyOn(console, "warn");
  const error = vi.spyOn(console, "error");
  app = box();
  app.mount(container);
  await expect.poll(() => served.shadowRoot?.querySelector("div")).toBeTruthy();

  expect(container.querySelector("[skullet-bar]")).toBe(served);
  expect(warn).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});
