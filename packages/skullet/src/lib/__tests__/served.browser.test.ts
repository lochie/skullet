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

it("hides a painted chip's own colour from the first paint, without touching its markup", async () => {
  const { addStyles, Ghost, INLINE_SCRIPT } = await import("..");
  addStyles();
  const sheets = document.adoptedStyleSheets.length;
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
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
});

it("covers every server-rendered skeleton with one sheet, and each until Ghost takes it over", async () => {
  const { addStyles, Ghost, INLINE_SCRIPT } = await import("..");
  addStyles();
  const sheets = document.adoptedStyleSheets.length;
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
  await vi.waitFor(() => expect(hidden()).toEqual([true, true, true]));
  expect(document.adoptedStyleSheets).toHaveLength(sheets + 1);

  const ghost = new Ghost(roots[0]!);
  await Promise.resolve();
  expect(hidden()).toEqual([true, true, true]);
  expect(document.adoptedStyleSheets).toHaveLength(sheets + 1);
  ghost.destroy();
  for (const root of roots) new Ghost(root).destroy();
  await Promise.resolve();
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
});

it("lets go of a server-rendered skeleton's cover when the skeleton leaves before Ghost takes over", async () => {
  const { addStyles, INLINE_SCRIPT } = await import("..");
  addStyles();
  const sheets = document.adoptedStyleSheets.length;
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
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
});

it("lets go of the cover while the skeleton is hidden, as nothing says when it leaves", async () => {
  const { addStyles, INLINE_SCRIPT } = await import("..");
  addStyles();
  const frames = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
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
  const frames = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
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
