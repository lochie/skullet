import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

it("keeps a server-rendered skeleton's shape, but recalls one made on the client", async () => {
  const markup = `<div skullet-loading><div skullet-ghost><p>From the server</p></div></div>`;
  const server = document.body.appendChild(document.createElement("div"));
  server.innerHTML = markup;

  // Evaluated now, as it would be after the server's HTML has been parsed
  vi.resetModules();
  const { Ghost, Memory } = await import("..");

  const shown = document.body.appendChild(document.createElement("div"));
  shown.innerHTML = `<p>A remembered shape</p><p>two lines of it</p>`;
  new Memory(shown, { id: "served" }).destroy();

  const client = document.body.appendChild(document.createElement("div"));
  client.innerHTML = markup;

  const fromServer = server.firstElementChild as HTMLElement;
  const fromClient = client.firstElementChild as HTMLElement;
  new Ghost(fromServer, { id: "served" });
  new Ghost(fromClient, { id: "served" });

  expect(
    fromServer
      .querySelector("[skullet-ghost]")!
      .hasAttribute("skullet-inactive"),
  ).toBe(false);
  expect(
    fromClient
      .querySelector("[skullet-ghost]")!
      .hasAttribute("skullet-inactive"),
  ).toBe(true);
});

const frames = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );

it("hides a painted chip's own colour from the first paint, without touching its markup", async () => {
  const { addStyles, Ghost, INLINE_SCRIPT } = await import("..");
  addStyles();
  const host = document.body.appendChild(document.createElement("div"));
  host.innerHTML = `<div skullet-loading><div skullet-ghost><span class="chip" style="display: inline-block; padding: 4px 8px; background: rgb(47 111 237)"><span>On</span></span></div><div skullet-layer></div></div>`;
  const root = host.firstElementChild as HTMLElement;
  const script = document.createElement("script");
  script.textContent = INLINE_SCRIPT;
  root.after(script);

  const chip = host.querySelector(".chip")!;
  // Read where the first paint would: right after skullet's own observer, in the same rendering step
  const firstPaint = await new Promise<string>((resolve) => {
    const after = new ResizeObserver(() => {
      after.disconnect();
      resolve(getComputedStyle(chip).visibility);
    });
    after.observe(root);
  });
  expect(firstPaint).toBe("hidden");
  expect(chip.hasAttribute("skullet-covered")).toBe(false);

  new Ghost(root);
  expect(chip.hasAttribute("skullet-covered")).toBe(true);
  await Promise.resolve();
  expect(chip.getAnimations()).toHaveLength(0);
});

it("covers every server-rendered skeleton, and each until Ghost takes it over", async () => {
  const { addStyles, Ghost, INLINE_SCRIPT } = await import("..");
  addStyles();
  const roots = [1, 2, 3].map(() => {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = `<div skullet-loading><div skullet-ghost><div style="background: teal"><span>On</span></div></div><div skullet-layer></div></div>`;
    // The whole script each time, as without a provider
    const script = document.createElement("script");
    script.textContent = INLINE_SCRIPT;
    host.append(script);
    return host.firstElementChild as HTMLElement;
  });
  const chips = roots.map((root) => root.querySelector("[style]")!);
  const hidden = () =>
    chips.map((chip) => getComputedStyle(chip).visibility === "hidden");
  const held = () => chips.map((chip) => chip.getAnimations().length);
  await vi.waitFor(() => expect(hidden()).toEqual([true, true, true]));
  expect(held()).toEqual([1, 1, 1]);

  const ghost = new Ghost(roots[0]!);
  await Promise.resolve();
  expect(hidden()).toEqual([true, true, true]);
  expect(held()).toEqual([0, 1, 1]);
  ghost.destroy();
  for (const root of roots) new Ghost(root).destroy();
  await Promise.resolve();
  expect(held()).toEqual([0, 0, 0]);
});

it("lets go of a server-rendered skeleton's cover when the skeleton leaves before Ghost takes over", async () => {
  const { addStyles, INLINE_SCRIPT } = await import("..");
  addStyles();
  const host = document.body.appendChild(document.createElement("div"));
  host.innerHTML = `<div skullet-loading><div skullet-ghost><span class="chip" style="display: inline-block; padding: 4px 8px; background: rgb(47 111 237)"><span>On</span></span></div><div skullet-layer></div></div>`;
  const root = host.firstElementChild as HTMLElement;
  const script = document.createElement("script");
  script.textContent = INLINE_SCRIPT;
  root.after(script);
  await new Promise<void>((resolve) => {
    const after = new ResizeObserver(() => {
      after.disconnect();
      resolve();
    });
    after.observe(root);
  });
  expect(getComputedStyle(host.querySelector(".chip")!).visibility).toBe(
    "hidden",
  );

  // The framework puts other content where the skeleton was (a client render, a navigation): no Ghost ever adopts it
  host.innerHTML = `<div><div><span>Content in the same place</span></div></div>`;
  const content = host.querySelector("span")!;
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );

  expect(getComputedStyle(content).visibility).toBe("visible");
});

it("lets go of the cover while the skeleton is hidden, as nothing says when it leaves", async () => {
  const { addStyles, INLINE_SCRIPT } = await import("..");
  addStyles();
  const host = document.body.appendChild(document.createElement("div"));
  host.innerHTML = `<div skullet-loading><div skullet-ghost><span class="chip" style="display: inline-block; padding: 4px 8px; background: rgb(47 111 237)"><span>On</span></span></div><div skullet-layer></div></div>`;
  const script = document.createElement("script");
  script.textContent = INLINE_SCRIPT;
  host.firstElementChild!.after(script);
  await frames();
  const visibility = () =>
    getComputedStyle(host.querySelector("span")!).visibility;
  expect(visibility()).toBe("hidden");

  host.style.display = "none";
  await frames();
  host.innerHTML = `<div><div><span>Content in the same place</span></div></div>`;
  host.style.display = "";
  await frames();
  expect(visibility()).toBe("visible");
});

it("covers a skeleton again when it's shown after being hidden", async () => {
  const { addStyles, INLINE_SCRIPT } = await import("..");
  addStyles();
  const host = document.body.appendChild(document.createElement("div"));
  host.innerHTML = `<div skullet-loading><div skullet-ghost><span class="chip" style="display: inline-block; padding: 4px 8px; background: rgb(47 111 237)"><span>On</span></span></div><div skullet-layer></div></div>`;
  const script = document.createElement("script");
  script.textContent = INLINE_SCRIPT;
  host.firstElementChild!.after(script);
  await frames();
  host.style.display = "none";
  await frames();
  host.style.display = "";
  await frames();
  expect(getComputedStyle(host.querySelector(".chip")!).visibility).toBe(
    "hidden",
  );
});

const CHIP = "display: inline-block; padding: 4px 8px; background: teal";

/** Puts markup on the page as a server would send it, and waits for where its first paint would be. */
async function serve(stage: HTMLElement, ghosts: string[]) {
  const { addStyles, INLINE_SCRIPT, INLINE_STUB } = await import("..");
  addStyles();
  stage.innerHTML = ghosts
    .map(
      (ghost) =>
        `<div><div skullet-loading><div skullet-ghost>${ghost}</div><div skullet-layer></div></div></div>`,
    )
    .join("");
  const roots = [...stage.querySelectorAll<HTMLElement>("[skullet-loading]")];
  roots.forEach((root, i) => {
    const script = document.createElement("script");
    script.textContent = i ? INLINE_STUB : INLINE_SCRIPT;
    root.after(script);
  });
  await firstPaint(roots.at(-1)!);
  return roots;
}

const firstPaint = (root: Element) =>
  new Promise<void>((resolve) => {
    const after = new ResizeObserver(() => {
      after.disconnect();
      resolve();
    });
    after.observe(root);
  });

const shownIn = (stage: Element) =>
  [...stage.querySelectorAll(".chip")].filter(
    (chip) => getComputedStyle(chip).visibility !== "hidden",
  ).length;

it("covers nested, sibling and oddly named chips in many skeletons, then leaves them to Ghost's marks", async () => {
  const { Ghost } = await import("..");
  const stage = document.body.appendChild(document.createElement("div"));
  const chip = (tag: string, inner = "<b>On</b>") =>
    `<${tag} class="chip" style="${CHIP}">${inner}</${tag}>`;
  const ghost = `<ul><li><p>Ada</p>${chip("span")}${chip("button")}</li><li><section><div>${chip("x-chip")}</div></section></li></ul><p>Text</p>${chip(
    "span",
    `<svg width="20" height="20"><defs><linearGradient id="g"></linearGradient></defs><foreignObject width="20" height="20"></foreignObject></svg>On`,
  )}`;
  const before = document.adoptedStyleSheets.length;
  const roots = await serve(stage, Array<string>(8).fill(ghost));
  const chips = [...stage.querySelectorAll(".chip")];
  expect(chips).toHaveLength(32);
  expect(shownIn(stage)).toBe(0);
  expect(stage.querySelectorAll("[skullet-covered]")).toHaveLength(0);
  expect(document.adoptedStyleSheets).toHaveLength(before);

  const ghosts = roots.map((root) => new Ghost(root, { settle: true }));
  await Promise.resolve();
  await Promise.resolve();
  expect(shownIn(stage)).toBe(0);
  expect(stage.querySelectorAll("[skullet-covered]")).toHaveLength(32);
  for (const each of ghosts) each.destroy();

  // Nothing but the mark holds them now
  for (const each of chips) each.removeAttribute("skullet-covered");
  expect(shownIn(stage)).toBe(32);
});

it("keeps to its chips as rows come and go around them before hydration", async () => {
  const stage = document.body.appendChild(document.createElement("div"));
  const row = `<div class="row"><p>Ada</p><span class="chip" style="${CHIP}"><b>On</b></span></div>`;
  const [root] = await serve(stage, [row.repeat(3)]);
  const rows = [...root!.querySelectorAll(".row")];
  const chips = rows.map((each) => each.querySelector(".chip")!);
  const extra = document.createElement("div");
  extra.innerHTML = `<p>Grace</p><div class="beside"><b>Not a chip</b></div>`;
  rows[0]!.before(extra);
  rows[1]!.remove();
  for (const chip of [chips[0]!, chips[2]!]) {
    expect(getComputedStyle(chip).visibility).toBe("hidden");
  }
  expect(getComputedStyle(extra.querySelector(".beside")!).visibility).toBe(
    "visible",
  );
});

it("covers a streamed skeleton the frame it's moved into the page", async () => {
  const stage = document.body.appendChild(document.createElement("div"));
  stage.hidden = true;
  const chip = `<span class="chip" style="${CHIP}"><b>On</b></span>`;
  const [root] = await serve(stage, [chip]);
  const shown = document.body.appendChild(document.createElement("div"));
  shown.append(...stage.childNodes);
  await firstPaint(root!);
  expect(shown.querySelectorAll(".chip")).toHaveLength(1);
  expect(shownIn(shown)).toBe(0);
});

it.each(["transition: all 200ms", "visibility: visible !important"])(
  "never shows a chip with `%s`, from the first paint to after Ghost takes over",
  async (css) => {
    const { Ghost } = await import("..");
    const stage = document.body.appendChild(document.createElement("div"));
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = `.chip { ${css} }`;
    const [root] = await serve(stage, [
      `<span class="chip" style="${CHIP}"><b>On</b></span>`,
    ]);
    const chip = stage.querySelector(".chip")!;
    const unseen = () => {
      const { visibility, opacity } = getComputedStyle(chip);
      return visibility === "hidden" || opacity === "0";
    };
    expect(unseen()).toBe(true);
    await frames();
    expect(unseen()).toBe(true);

    const ghost = new Ghost(root!);
    await Promise.resolve();
    expect(unseen()).toBe(true);
    await frames();
    expect(unseen()).toBe(true);
    ghost.destroy();
    style.remove();
  },
);

it("adds no selectors as chips are added, and one animation for each however often it's drawn", async () => {
  const stage = document.body.appendChild(document.createElement("div"));
  const replace = vi.spyOn(CSSStyleSheet.prototype, "replaceSync");
  const insert = vi.spyOn(CSSStyleSheet.prototype, "insertRule");
  const sheets = document.styleSheets.length;
  const adopted = document.adoptedStyleSheets.length;
  const chip = `<span class="chip" style="${CHIP}"><b>On</b></span>`;
  await serve(stage, [`<div>${chip.repeat(3)}</div>`.repeat(40)]);
  stage.style.width = "90px";
  await frames();

  expect(shownIn(stage)).toBe(0);
  for (const each of stage.querySelectorAll(".chip")) {
    expect(each.getAnimations()).toHaveLength(1);
  }
  expect(replace).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
  expect(document.styleSheets.length).toBeLessThanOrEqual(sheets + 1); // skullet's own
  expect(document.adoptedStyleSheets).toHaveLength(adopted);
  vi.restoreAllMocks();
});
