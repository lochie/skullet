import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { Skeleton, SkeletonBox } from "../Skeleton";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("hydrates a server-rendered skeleton without a mismatch, then measures it", async () => {
  const ui = (
    <Skeleton
      data={null as { name: string } | null}
      sample={{ name: "Ada Lovelace" }}
    >
      {(user) => <p style={{ margin: 0 }}>{user.name}</p>}
    </Skeleton>
  );
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(ui);
  const ghost = container.querySelector("[skullet-ghost]");
  const height = container.offsetHeight;

  const error = vi.spyOn(console, "error");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  act(() => {
    root = hydrateRoot(container, ui);
  });

  expect(error).not.toHaveBeenCalled();
  expect(container.querySelector("[skullet-ghost]")).toBe(ghost); // adopted, not re-rendered
  await Promise.resolve(); // Measured a microtask on
  expect(bonesIn(container)).toHaveLength(1);
  expect(container.offsetHeight).toBe(height);
});

it("hydrates the label beside a skeleton of your own without a mismatch", () => {
  const ui = (
    <Skeleton loading label="Loading profile" skeleton={<p>Drawn by hand</p>}>
      <p>Ada Lovelace</p>
    </Skeleton>
  );
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(ui);
  const status = container.querySelector("[skullet-status]");
  expect(status?.textContent).toBe("Loading profile");

  const error = vi.spyOn(console, "error");
  act(() => {
    root = hydrateRoot(container, ui);
  });

  expect(error).not.toHaveBeenCalled();
  expect(container.querySelector("[skullet-status]")).toBe(status);
});

it("hydrates a server-rendered box without a mismatch, then lights it", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(<SkeletonBox width={80} />);
  const box = container.querySelector("[skullet-bar]")!;

  const error = vi.spyOn(console, "error");
  const warn = vi.spyOn(console, "warn");
  act(() => {
    root = hydrateRoot(container, <SkeletonBox width={80} />);
  });
  await expect.poll(() => box.shadowRoot?.querySelector("div")).toBeTruthy();
  act(() => root!.render(<SkeletonBox width={120} />));

  expect(container.querySelector("[skullet-bar]")).toBe(box);
  expect(box.getBoundingClientRect().width).toBe(120);
  expect(error).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
});
