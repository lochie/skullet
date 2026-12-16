import { afterEach, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { ATTR_RECT } from "../constants";
import { Reveal } from "../reveal";

const list = (rows: number, src = "") =>
  document
    .createRange()
    .createContextualFragment(
      `<ul style="margin: 0; padding: 0">${`<li style="display: flex"><img width="40" height="40" ${src}><div><p>Name</p><p>Message</p></div></li>`.repeat(rows)}</ul>`,
    );

const pending = () => `src="/never-${crypto.randomUUID()}.png"`;

const reveals: Reveal[] = [];

afterEach(() => {
  for (const reveal of reveals.splice(0)) reveal.destroy();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

// What content landing over a skeleton of `rows` reads, up to its first frame
async function land(rows: number) {
  const root = document.body.appendChild(document.createElement("div"));
  root.style.position = "relative";
  const reveal = new Reveal(root, { reveal: "sequence", remember: false });
  reveals.push(reveal);
  const loading = reveal.load(list(rows));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(bonesIn(loading)).toHaveLength(rows * 3);

  const standIns = () => root.querySelectorAll(`:scope > [${ATTR_RECT}]`);
  let standing = 0;
  let layouts = 0;
  const measure = Element.prototype.getBoundingClientRect;
  const boxes = vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: Element) {
      // A read after more stand-ins went up lays the page out again
      const now = standIns().length;
      if (now !== standing) layouts++;
      standing = now;
      return measure.call(this);
    });
  const kinds = vi.spyOn(Element.prototype, "className", "get");
  const sides = vi.spyOn(DOMRectReadOnly.prototype, "left", "get");

  reveal.show(list(rows, pending()));
  for (let i = 0; i < 20; i++) await Promise.resolve();

  const counts = {
    boxes: boxes.mock.calls.length,
    kinds: kinds.mock.calls.length,
    sides: sides.mock.calls.length,
  };
  vi.restoreAllMocks();
  expect(standIns()).toHaveLength(rows);
  return { counts, layouts };
}

it("reads in step with the length of a list landing, not with its square", async () => {
  const short = await land(20);
  const long = await land(80);
  for (const key of ["boxes", "kinds", "sides"] as const) {
    expect(short.counts[key], key).toBeGreaterThan(0);
    expect(long.counts[key], key).toBeLessThan(short.counts[key] * 5);
  }
});

it("measures every loading image before any stand-in goes up", async () => {
  expect((await land(20)).layouts).toBeLessThanOrEqual(1);
});
