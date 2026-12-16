import { afterEach, describe, expect, it, vi } from "vitest";
import { bonesIn, settle as settled } from "@skullet/test-cases";
import { FADE_DURATION, forgetShapes } from "../../lib";
import "..";

const settle = () => settled(FADE_DURATION + 50);

const element = (markup: string, loading: boolean) => {
  const reveal = document.createElement("skullet-reveal");
  reveal.style.width = "300px";
  reveal.toggleAttribute("loading", loading);
  reveal.innerHTML = markup;
  return document.body.appendChild(reveal);
};

afterEach(() => {
  forgetShapes();
  document.body.replaceChildren();
});

describe("<skullet-reveal>", () => {
  it("starts as a skeleton of its children with loading, then reveals what it's shown", async () => {
    const reveal = element(`<p>Hello there, a line of text</p>`, true);
    const revealed = vi.fn();
    reveal.addEventListener("reveal", revealed);
    await Promise.resolve();
    expect(bonesIn(reveal).length).toBeGreaterThan(0);
    expect(reveal.getAttribute("aria-busy")).toBe("true");

    reveal.show(`<p>General Kenobi</p>`);
    expect(reveal.hasAttribute("loading")).toBe(false);
    await settle();
    expect(revealed).toHaveBeenCalledTimes(1);
    expect(reveal.textContent).toContain("General Kenobi");
    expect(reveal.querySelectorAll("[skullet-pane]")).toHaveLength(1);
  });

  it("shows its children as content without loading", () => {
    const reveal = element(`<p>Hello there</p>`, false);
    expect(bonesIn(reveal)).toHaveLength(0);
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    expect(reveal.textContent).toContain("Hello there");
  });

  it("comes back as it was when put back after a removal", async () => {
    const reveal = element(`<p>Hello there</p>`, true);
    reveal.id = "greeting";
    reveal.show(`<p>General Kenobi</p>`);
    await settle();

    reveal.remove();
    await settle();
    document.body.append(reveal);
    expect(reveal.textContent).toContain("General Kenobi");
    expect(reveal.querySelectorAll("[skullet-pane]")).toHaveLength(1);

    reveal.load();
    await Promise.resolve();
    expect(bonesIn(reveal).length).toBeGreaterThan(0);
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    reveal.show(`<p>You are a bold one</p>`);
    await settle();
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    expect(reveal.textContent).toContain("You are a bold one");
    expect(reveal.querySelectorAll("[skullet-pane]")).toHaveLength(1);
  });

  it("keeps a skeleton when put back while loading", async () => {
    const reveal = element(`<p>Hello there, a line of text</p>`, true);
    reveal.remove();
    await settle();
    document.body.append(reveal);
    await Promise.resolve();
    expect(bonesIn(reveal).length).toBeGreaterThan(0);
    expect(reveal.getAttribute("aria-busy")).toBe("true");
    expect(reveal.querySelectorAll("[skullet-pane]")).toHaveLength(1);
  });

  it("keeps what it's shown while out of the page", async () => {
    const reveal = element(`<p>Hello there</p>`, true);
    reveal.remove();
    await settle();
    reveal.show(`<p>General Kenobi</p>`);
    document.body.append(reveal);
    expect(reveal.hasAttribute("aria-busy")).toBe(false);
    expect(reveal.textContent).toContain("General Kenobi");
  });

  it("keeps its sample when load() is called before it's on the page", async () => {
    const reveal = document.createElement("skullet-reveal");
    reveal.style.width = "300px";
    reveal.innerHTML = `<p>Hello there, a line of text</p>`;
    reveal.load();
    document.body.append(reveal);
    expect(reveal.textContent).toContain("Hello there");
    await Promise.resolve();
    expect(bonesIn(reveal).length).toBeGreaterThan(0);
  });

  it('stores nothing with remember="false"', async () => {
    const reveal = document.createElement("skullet-reveal");
    reveal.setAttribute("remember", "false");
    reveal.innerHTML = `<p>Hello</p>`;
    document.body.append(reveal);
    await settle();
    expect(localStorage.getItem("skullet:shapes")).toBeNull();
  });
});
