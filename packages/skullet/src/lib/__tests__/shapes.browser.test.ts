// Real localStorage: under Node 25, happy-dom's is shadowed by Node's own
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, server } from "vitest/browser";
import { bonesIn } from "@skullet/test-cases";
import { Reveal } from "../reveal";
import {
  forgetShapes,
  recallShape,
  recallStored,
  rememberShape,
  storeShapes,
} from "../shapes";
import { restore } from "../snapshot";

declare module "vitest/browser" {
  interface BrowserCommands {
    liveNodes: () => Promise<number>;
  }
}

const PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

const mount = (html: string) => {
  const element = document.body.appendChild(document.createElement("div"));
  element.innerHTML = html;
  return element;
};

afterEach(() => {
  document.body.replaceChildren();
  forgetShapes();
});

const html = (markup: string) => {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content;
};

describe("remember: false", () => {
  it("stores nothing", () => {
    const reveal = new Reveal(mount(""), { id: "profile", remember: false });
    reveal.load(html(`<p>Sample</p>`));
    reveal.show(html(`<p>Ada</p>`));
    reveal.destroy();

    expect(recallShape("profile")).toBeNull();
    expect(localStorage.getItem("skullet:shapes")).toBeNull();
  });

  it("forgets the shape stored before it was turned off, and no other", () => {
    rememberShape("profile", mount(`<p>Earlier</p>`));
    rememberShape("inbox", mount(`<p>Messages</p>`));
    const reveal = new Reveal(mount(""), { id: "profile", remember: false });
    reveal.load(html(`<p>Sample</p>`));
    reveal.destroy();

    forgetShapes({ persisted: false });
    expect(recallStored("profile")).toBeNull();
    expect(recallStored("inbox")).not.toBeNull();
  });

  it("draws from no remembered shape", async () => {
    rememberShape("profile", mount(`<p>Earlier</p>`));
    const root = mount("");
    const reveal = new Reveal(root, { id: "profile", remember: false });
    reveal.load(html(`<p>Mine</p><p>Mine</p>`));
    await Promise.resolve();
    expect(bonesIn(root)).toHaveLength(2);
    reveal.destroy();
  });
});

describe("shapes", () => {
  it.runIf(server.browser === "chromium").each([
    ["in memory", () => {}],
    ["in storage", () => forgetShapes({ persisted: false })],
  ])(
    "keeps no copy of the images it remembers %s alive",
    async (where, store) => {
      const remember = async () => {
        const element = mount(
          `<img src="${PIXEL}" width="20" height="20">`.repeat(10),
        );
        await Promise.all(
          [...element.querySelectorAll("img")].map((image) => image.decode()),
        );
        rememberShape("gallery", element);
        store();
        element.remove();
      };

      await remember();
      expect(recallStored("gallery") !== null).toBe(where === "in storage");
      const before = await commands.liveNodes();
      for (let i = 0; i < 20; i++) await remember();

      expect((await commands.liveNodes()) - before).toBeLessThan(200);
    },
  );

  it("measures no text of a shape too long to keep across visits", () => {
    const measure = vi.spyOn(CanvasRenderingContext2D.prototype, "measureText");
    rememberShape("profile", mount(`<p>Ada Lovelace</p>`));
    expect(measure).not.toHaveBeenCalled();
    storeShapes();
    expect(measure).toHaveBeenCalled();
    measure.mockClear();

    rememberShape("feed", mount(`<p>Ada Lovelace</p>`.repeat(4000)));
    storeShapes();
    expect(measure).not.toHaveBeenCalled();
    expect(recallShape("feed")).toContain("<p>X");
    expect(recallStored("feed")).toBeNull();
    measure.mockRestore();
  });

  it("stores what's short once its drawings and breaks are dropped", () => {
    const icon = `<svg width="9" height="9">${"<path d='M0 0h9'/>".repeat(4000)}</svg>`;
    rememberShape("chart", mount(`${icon}<p>${"Ada<br>".repeat(80)}</p>`));
    storeShapes();
    expect(recallStored("chart")).not.toBeNull();
  });

  it("stores long text in few elements, breaks and all", () => {
    rememberShape("post", mount(`<p>${"Ada Lovelace<br>".repeat(80)}</p>`));
    storeShapes();
    expect(recallStored("post")).not.toBeNull();
  });

  it("recalls a mask of the text within a visit and only a width across visits", () => {
    rememberShape("profile", mount(`<p>Ada Lovelace</p>`));
    expect(recallShape("profile")).toMatch(/^<p>X[chstu]{2} X[chstu]{7}<\/p>$/);

    forgetShapes({ persisted: false });
    expect(recallShape("profile")).toBeNull();
    expect(recallStored("profile")).toMatch(/^<p>\d+(\.5)?<\/p>$/);
  });

  it("keeps an image's proportions, so a shape restored narrower scales it down", async () => {
    const shown = mount(
      `<img src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"/>')}" style="display: block; width: 100%">`,
    );
    shown.style.width = "400px";
    await shown.querySelector("img")!.decode();
    rememberShape("photo", shown);

    const narrow = mount("");
    narrow.style.width = "200px";
    narrow.append(restore(recallShape("photo")!));
    const box = narrow.querySelector("img")!.getBoundingClientRect();
    expect(box.width).toBeCloseTo(200, 0);
    expect(box.height).toBeCloseTo(100, 0);
  });

  it("forgets everything", () => {
    rememberShape("profile", mount(`<p>Ada</p>`));
    forgetShapes();
    expect(recallShape("profile")).toBeNull();
    expect(recallStored("profile")).toBeNull();
  });

  it("keeps the 50 most recent", () => {
    const element = mount(`<p>x</p>`);
    for (let i = 0; i < 55; i++) rememberShape(`shape-${i}`, element);
    forgetShapes({ persisted: false });

    expect(recallStored("shape-0")).toBeNull();
    expect(recallStored("shape-54")).not.toBeNull();
  });
});
