import { afterEach, describe, expect, it, vi } from "vitest";
import { Reveal } from "../reveal";
import {
  flushShapes,
  forgetShape,
  forgetShapes,
  recallStored,
  rememberShape,
  storeShapes,
} from "../shapes";
import { autoKey, hash } from "../snapshot";

const SHAPES = "skullet:shapes";
const ERA = "skullet:era";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  forgetShapes();
});

const mount = (html = "") => {
  const element = document.body.appendChild(document.createElement("div"));
  element.innerHTML = html;
  return element;
};

// As an earlier visit would have left them
const seed = (...keys: string[]) => {
  for (const key of keys) rememberShape(key, mount(`<p>Ada</p>`));
  forgetShapes({ persisted: false });
};

// As a skeleton does
const recall = (key: string) => {
  flushShapes(key);
  return recallStored(key);
};

const names = () =>
  Object.keys(JSON.parse(localStorage.getItem(SHAPES) ?? "{}").shapes ?? {});

const sample = () =>
  document.createRange().createContextualFragment("<p>Sample</p>");

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe("reading stored shapes", () => {
  it("parses them once for every skeleton mounting in a task", async () => {
    seed("profile");
    await tick();
    const parse = vi.spyOn(JSON, "parse");
    const reveals = Array.from({ length: 100 }, (_, i) => {
      const reveal = new Reveal(mount(), { id: `new-${i}` });
      reveal.load(sample());
      return reveal;
    });
    expect(parse).toHaveBeenCalledTimes(1);

    await tick();
    recall("profile");
    expect(parse).toHaveBeenCalledTimes(2);
    for (const reveal of reveals) reveal.destroy();
  });

  it.each<[string, () => void]>([
    ["forgetShapes", () => forgetShapes()],
    ["forgetShape", () => forgetShape("profile")],
    [
      "a skeleton with remember: false",
      () =>
        new Reveal(mount(), { id: "profile", remember: false }).load(sample()),
    ],
    ["another tab's forget", () => localStorage.setItem(ERA, "another")],
    [
      "another tab's forget, by its event alone",
      () => {
        localStorage.setItem(ERA, "another");
        dispatchEvent(new StorageEvent("storage", { key: ERA }));
      },
    ],
    ["localStorage.clear", () => localStorage.clear()],
    ["the store being removed", () => localStorage.removeItem(SHAPES)],
  ])("recalls nothing straight after %s", (_, forget) => {
    seed("profile");
    expect(recall("profile")).not.toBeNull();
    forget();
    expect(recall("profile")).toBeNull();
  });

  it("has what this tab or another wrote since", () => {
    seed("profile");
    expect(recall("inbox")).toBeNull();
    rememberShape("inbox", mount(`<p>Messages</p>`));
    storeShapes();
    expect(recall("inbox")).not.toBeNull();

    const store = JSON.parse(localStorage.getItem(SHAPES)!);
    store.shapes[hash("team")] = "<p>4</p>";
    localStorage.setItem(SHAPES, JSON.stringify(store));
    expect(recall("team")).toBe("<p>4</p>");
  });

  it("isn't changed by a forget that couldn't be written", () => {
    seed("profile", "inbox");
    recall("profile");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    forgetShape("profile");
    expect(names()).toContain(hash("profile"));
    expect(recall("profile")).not.toBeNull();
  });
});

describe("remember: false", () => {
  it.each([
    ["its id", "profile"],
    ["its page and markup", undefined],
  ])("leaves nothing stored under %s", (_, id) => {
    const key = id ?? autoKey(mount(`<p>Ada</p>`))!;
    seed(key, "inbox");
    expect(names()).toHaveLength(2);

    const reveal = new Reveal(mount(), { id, remember: false });
    reveal.show("");
    reveal.load(document.createRange().createContextualFragment("<p>x</p>"));
    reveal.show(document.createRange().createContextualFragment("<p>Ada</p>"));
    storeShapes();
    reveal.destroy();
    storeShapes();
    expect(names()).toEqual([hash("inbox")]);
  });
});
