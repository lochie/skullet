import { afterEach, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { Ghost } from "../ghost";
import { Memory } from "../memory";
import { forgetShapes } from "../shapes";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const frames = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};
// Past Memory's save delay, without waiting for idle to store it
const saved = async () => {
  await wait(350);
  forgetShapes({ persisted: false });
};

const mount = (html: string) => {
  const element = document.body.appendChild(document.createElement("div"));
  element.innerHTML = html;
  return element;
};

const CONTENT = `
  <p class="title">A title</p>
  <div skullet-block style="height: 40px"><span class="word">in a block</span></div>
  <div skullet-ignore><span class="word">ignored</span></div>
`;

// Everything a change can be, inside `hint`
const changeInside = (hint: Element) => {
  hint.querySelector(".word")!.firstChild!.nodeValue = "changed";
  hint.append(document.createElement("span"));
  hint.querySelector(".word")!.setAttribute("title", "changed");
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  forgetShapes();
});

it("measures a skeleton again for a change outside a block or an ignored element, not inside one", async () => {
  const root = mount(
    `<div skullet-loading><div skullet-ghost>${CONTENT}</div></div>`,
  ).firstElementChild as HTMLElement;
  const ghost = new Ghost(root);
  await document.fonts.ready;
  await frames();

  // Read once or more by every measure
  const measured = vi.spyOn(
    root.querySelector("[skullet-block]")!,
    "getBoundingClientRect",
  );

  changeInside(root.querySelector("[skullet-block]")!);
  changeInside(root.querySelector("[skullet-ignore]")!);
  await frames();
  expect(measured).not.toHaveBeenCalled();

  root.querySelector(".title")!.firstChild!.nodeValue = "Another title";
  await frames();
  expect(measured).toHaveBeenCalled();

  ghost.destroy();
});

it("measures a skeleton again when a hint itself changes", async () => {
  const root = mount(
    `<div skullet-loading><div skullet-ghost>${CONTENT}</div></div>`,
  ).firstElementChild as HTMLElement;
  const ghost = new Ghost(root);
  await frames();
  const block = root.querySelector<HTMLElement>("[skullet-block]")!;
  const heights = () =>
    bonesIn(root).map((bone) =>
      Math.round(bone.getBoundingClientRect().height),
    );
  expect(bonesIn(root)).toHaveLength(2);
  expect(heights()).toContain(40);

  block.style.height = "80px";
  await frames();
  expect(heights()).toContain(80);

  root.querySelector("[skullet-ignore]")!.removeAttribute("skullet-ignore");
  await frames();
  expect(bonesIn(root)).toHaveLength(3);

  ghost.destroy();
});

it("saves a shown shape again for a change outside a block or an ignored element, not inside one", async () => {
  const shown = mount(CONTENT);
  const memory = new Memory(shown, { id: "hints" });
  await saved();
  const save = vi.spyOn(Storage.prototype, "setItem");

  changeInside(shown.querySelector("[skullet-block]")!);
  changeInside(shown.querySelector("[skullet-ignore]")!);
  await saved();
  expect(save).not.toHaveBeenCalled();

  shown.querySelector(".title")!.firstChild!.nodeValue = "Another title";
  await saved();
  expect(save).toHaveBeenCalled();

  memory.destroy();
});

it("measures a skeleton again for a change in it, when it sits inside an ignored element itself", async () => {
  for (const hint of ["skullet-ignore", "skullet-block"]) {
    const root = mount(
      `<div ${hint}><div skullet-loading><div skullet-ghost><p>One</p></div></div></div>`,
    ).querySelector<HTMLElement>("[skullet-loading]")!;
    const ghost = new Ghost(root);
    await document.fonts.ready;
    await frames();
    expect(bonesIn(root)).toHaveLength(1);

    root
      .querySelector("[skullet-ghost]")!
      .append(...mount("<p>Two</p><p>Three</p>").children);
    await frames();
    expect(bonesIn(root)).toHaveLength(3);
    ghost.destroy();
  }
});

it("saves a shown shape again for a change in it, when it sits inside an ignored element itself", async () => {
  const shown = mount(`<div skullet-ignore><div><p>One</p></div></div>`)
    .firstElementChild!.firstElementChild as HTMLElement;
  const memory = new Memory(shown, { id: "hints" });
  await saved();
  const save = vi.spyOn(Storage.prototype, "setItem");
  shown.querySelector("p")!.firstChild!.nodeValue = "Another";
  await saved();
  expect(save).toHaveBeenCalled();
  memory.destroy();
});
