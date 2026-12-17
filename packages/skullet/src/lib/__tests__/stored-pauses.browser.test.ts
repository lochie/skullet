import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reveal } from "../reveal";
import {
  abandonShape,
  forgetShape,
  forgetShapes,
  recallStored,
  rememberShape,
  storeShapes,
} from "../shapes";

const SHAPES = "skullet:shapes";
const ERA = "skullet:era";
const MOST = 500; // Pauses, far more than these take

// The first text only just fits its line, so its width takes a few rounds to settle
const CONTENT = `<h2 class="title">Ada Lovelace</h2><p style="--gap: 2px; margin: var(--gap)">Wrote the first program, for a machine never built</p>`;

const mount = (html = CONTENT) => {
  const element = document.body.appendChild(document.createElement("div"));
  element.style.width = "150px";
  element.innerHTML = html;
  return element;
};

let sheet = document.createElement("style");

/** A new sheet, as one read before isn't read again. */
const style = () => {
  sheet.remove();
  sheet = document.head.appendChild(document.createElement("style"));
  sheet.textContent = `.title { font: 20px/1.2 monospace } ${".a { --gap: 1px }".repeat(10)}`;
};

const pause = () => storeShapes(-1); // Out of time at once, so it stops at the next chance

/** Saves up to each of its pauses in turn, with what's there at the time. */
function atEachPause(act: (element: HTMLElement) => void) {
  for (let pauses = 1; pauses < MOST; pauses++) {
    forgetShapes();
    document.body.replaceChildren();
    style();
    const element = mount();
    rememberShape("profile", element);
    for (let i = 0; i < pauses; i++) pause();
    if (recallStored("profile")) return pauses;
    act(element);
  }
  throw new Error("never finished");
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.99); // Every width starts at its widest
  style();
});

afterEach(() => {
  vi.restoreAllMocks();
  sheet.remove();
  document.body.replaceChildren();
  forgetShapes();
});

describe("a save paused part way", () => {
  it("leaves nothing in the page, and stores what one in one go does", () => {
    let inserted = 0;
    const observer = new MutationObserver(() => {});
    observer.observe(document.body, { childList: true });
    const pauses = atEachPause(() => {
      inserted = 0;
      for (const { addedNodes } of observer.takeRecords())
        for (const node of addedNodes)
          if ((node as HTMLElement).inert) inserted++;
      expect(document.body.children).toHaveLength(1);
      expect(document.querySelector("[inert]")).toBeNull();
    });
    observer.disconnect();
    expect(pauses).toBeGreaterThan(10);
    expect(inserted).toBeGreaterThan(0); // Paused between rounds too

    const paused = recallStored("profile");
    forgetShapes();
    rememberShape("profile", mount());
    storeShapes();
    expect(recallStored("profile")).toBe(paused);
  });

  it.each<[string, () => void]>([
    ["forgetShapes", () => forgetShapes()],
    ["forgetShape", () => forgetShape("profile")],
    ["another tab's forget", () => localStorage.setItem(ERA, "another")],
  ])("stores nothing after %s", (_, forget) => {
    atEachPause(() => {
      forget();
      storeShapes();
      expect(localStorage.getItem(SHAPES) ?? "").not.toContain("<h2");
    });
  });

  it("stores nothing of content that has left", () => {
    atEachPause((element) => {
      element.remove();
      storeShapes();
      expect(recallStored("profile")).toBeNull();
    });
    atEachPause((element) => {
      abandonShape(element);
      storeShapes();
      expect(recallStored("profile")).toBeNull();
    });
  });

  it("keeps the shape stored before when its content unmounts", () => {
    rememberShape("profile", mount("<p>Earlier</p>"));
    storeShapes();
    const before = recallStored("profile");

    const reveal = new Reveal(mount(""), { id: "profile" });
    reveal.show(document.createRange().createContextualFragment(CONTENT));
    for (let i = 0; i < 5; i++) pause();
    reveal.destroy();
    storeShapes();
    expect(recallStored("profile")).toBe(before);
  });

  it("stores content that changed as it now is", () => {
    atEachPause((element) => {
      element.innerHTML = "<ul><li>Ada</li></ul>";
      while (!recallStored("profile")) pause();
      expect(recallStored("profile")).toMatch(/^<ul><li>[\d.]+<\/li><\/ul>$/);
    });
  });

  it("stores content at the width it changed to", () => {
    atEachPause((element) => {
      element.style.width = "600px";
      storeShapes();
      expect(recallStored("profile")).not.toBeNull();
    });
  });

  it("still stores content that never holds still", () => {
    const element = mount();
    rememberShape("profile", element);
    for (let i = 0; i < MOST && !recallStored("profile"); i++) {
      pause();
      element.querySelector("h2")!.textContent = `Ada ${i % 10}`;
    }
    expect(recallStored("profile")).toContain("<h2");
  });

  it("knows names from rules added meanwhile", () => {
    rememberShape("profile", mount(`<p class="late">Ada</p>`));
    pause();
    sheet.sheet!.insertRule(".late { color: red }", 0);
    storeShapes();
    expect(recallStored("profile")).toContain(`class="late"`);
  });

  it("isn't started again by saving the same content", () => {
    const element = mount();
    rememberShape("profile", element);
    let pauses = 0;
    for (; pauses < MOST && !recallStored("profile"); pauses++) {
      pause();
      rememberShape("profile", element);
    }
    expect(pauses).toBeLessThan(MOST);
  });
});
