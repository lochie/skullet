import { flushSync, mount, unmount } from "svelte";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, expect, it, vi } from "vitest";
import { forgetShapes } from "../../lib";
import People from "./People.svelte";

let app: ReturnType<typeof mount> | null = null;

afterEach(() => {
  if (app) unmount(app);
  app = null;
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

const show = (props: object) => {
  const ran: string[] = [];
  const target = document.body.appendChild(document.createElement("div"));
  app = mount(People, { target, props: { ran, ...props } });
  flushSync();
  return ran;
};
const ghost = () => document.querySelector("[skullet-ghost]")!;
const later = () => new Promise((done) => setTimeout(done, 100));
const asked = () =>
  performance
    .getEntriesByType("resource")
    .map(({ name }) => name)
    .filter((name) => /zzskullet/i.test(name));

it("draws the components a snippet gives its data to, running no effect of theirs", async () => {
  const error = vi.spyOn(console, "error");
  performance.clearResourceTimings();
  const ran = show({});
  const card = `<article class="card"><img alt=""><h3></h3><p></p><a>See all</a></article>`;
  const html = ghost()
    .innerHTML.replace(/ skullet-(dummy|covered)="[^"]*"/g, "")
    .replace(/\s+(?=<|$)/g, "");
  expect(html).toBe(`<ul>${`<li>${card}</li>`.repeat(3)}</ul>`);
  const names = [...ghost().querySelectorAll("h3")].map((each) =>
    each.getAttribute("skullet-dummy"),
  );
  expect(new Set(names).size).toBe(3);
  await later();
  expect(bonesIn(document.body).length).toBeGreaterThan(9);
  expect(ran).toEqual([]);
  expect(asked()).toEqual([]);
  expect(error).not.toHaveBeenCalled();

  (app as unknown as { set: (users: object[]) => void }).set([
    { id: 1, name: "Ada" },
  ]);
  flushSync();
  expect([...ran].sort()).toEqual(["effect", "mount"]);
});

it.each(["bad", "endless"])(
  "falls back when one is %s, asking for nothing made up",
  async (kind) => {
    const error = vi.spyOn(console, "error");
    performance.clearResourceTimings();
    const ran = show({ [kind]: true });
    await later();
    expect(ghost().childElementCount).toBe(0);
    expect(bonesIn(document.body)).toHaveLength(3);
    expect(ran).toEqual([]);
    expect(asked()).toEqual([]);
    expect(error).not.toHaveBeenCalled();
  },
);
