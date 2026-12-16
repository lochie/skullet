import { afterEach, expect, it, vi } from "vitest";
import { measureSkeleton } from "../measure";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("reads a painted surface's text once, however much of it there is", () => {
  const reads = (rows: number) => {
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = `<div><div style="background: #eee">${"<p>Name</p>".repeat(rows)}</div></div><div></div>`;
    const [ghost, layer] = root.children as unknown as HTMLElement[];
    const top = vi.spyOn(DOMRectReadOnly.prototype, "top", "get");
    const bones = measureSkeleton(ghost!, layer!, { mark: false });
    const count = top.mock.calls.length;
    top.mockRestore();
    root.remove();
    expect(bones).toHaveLength(rows);
    return count;
  };
  expect(reads(200)).toBeLessThan(reads(50) * 5);
});
