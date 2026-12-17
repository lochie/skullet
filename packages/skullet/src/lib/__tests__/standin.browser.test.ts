import { afterEach, expect, it, vi } from "vitest";
import {
  cleanClass,
  cleanText,
  isMarked,
  makeReader,
  makeStandIn,
  MARK,
} from "..";

afterEach(() => document.body.replaceChildren());

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const place = () => ({ row: null, texts: 0 });

const FONT = new URL(
  "../../../../../site/src/fonts/OpenRunde-Bold.woff2",
  import.meta.url,
).href;

it("reads as something that takes no room and adds no height, whether or not the font has it", async () => {
  const faces = [
    new FontFace("Runde", `url("${FONT}")`),
    // Asked for ASCII alone, so the characters must come from elsewhere
    new FontFace("Ascii", `url("${FONT}")`, { unicodeRange: "U+20-7E" }),
  ];
  for (const face of faces) document.fonts.add(await face.load());
  const size = (text: string, font: string) => {
    const span = document.createElement("span");
    span.textContent = text;
    const block = document.createElement("div");
    block.style.font = font;
    block.append(span);
    document.body.append(block);
    return [
      span.getBoundingClientRect().width,
      block.getBoundingClientRect().height,
    ];
  };
  const added: Record<string, number[]> = {};
  for (const family of [
    "serif",
    "sans-serif",
    "monospace",
    "system-ui",
    "Georgia",
    "Runde",
    "Ascii",
    "Ascii, serif",
  ]) {
    for (const style of ["16px", "700 40px", "italic 13px/1"]) {
      const font = `${style} ${family}`;
      for (const [made, plain] of [
        [`Ada${MARK}`, "Ada"],
        [`${MARK}Ada`, "Ada"],
        [`Ada ${MARK}`, "Ada"],
        [`Ada${MARK} Lovelace`, "Ada Lovelace"],
        [`Ada${MARK.slice(0, 1)}`, "Ada"],
      ] as const) {
        const [width, height] = size(made, font);
        const [w, h] = size(plain, font);
        // A space before it no longer ends the line, so it counts
        const space = made.includes(` ${MARK}`)
          ? size("a a", font)[0]! - size("aa", font)[0]!
          : 0;
        const more = [width! - w! - space, height! - h!];
        if (more.some((each) => Math.abs(each) > 0.1)) {
          added[`${font}: ${encodeURI(made)}`] = more;
        }
      }
    }
  }
  for (const face of faces) document.fonts.delete(face);
  expect(added).toEqual({});
});

it("is found however it's been changed, and takes nothing else for its own", () => {
  const { value } = makeStandIn();
  const name = String(value);
  for (const text of [
    name,
    ` ${name.trim()} `,
    name.toUpperCase(),
    name.normalize("NFKC"),
    name.slice(0, 2),
    name[0]!,
    `/users/${encodeURIComponent(name)}`,
    new URL(`/${name}.png`, location.href).href.toLowerCase(),
    [...name].reverse().join(""),
  ]) {
    expect(isMarked(text), encodeURI(text)).toBe(true);
    expect(cleanText(text, place()).text).not.toMatch(/[⁫⁭]|%E2/i);
  }
  // Emoji, soft hyphens, bidi marks, joiners, and the ones maths is written with
  for (const text of [
    "👩‍💻 ❤️",
    "co­op",
    "‎‏​​‍﻿",
    "f⁡(x)⁢⁣⁣⁤",
    "می‌خواهم",
    "x⁫y",
    "%E2%80%8B%E2%80%8B",
  ]) {
    expect(isMarked(text), text).toBe(false);
    expect(cleanText(text, place()).text).toBe(text);
  }
  expect(cleanClass(`card is-${name} wide`)).toBe("card wide");
});

it("reads as an address that asks for nothing, where a field is named for one", () => {
  const { value } = makeStandIn({ addresses: true });
  const user = value as Any;
  for (const address of [
    user.photo,
    user.avatarUrl,
    user.images[0],
    user.photo.trim(),
    [...user.photos][1],
  ]) {
    expect(`${address}`).toBe(`data:,${MARK}`);
    for (const text of [`${address}`, encodeURIComponent(`${address}`)]) {
      expect(cleanText(`By ${text}`, place()).text).not.toMatch(/data/);
    }
  }
  for (const text of [user.name, user.photo.alt, user.tags[0]]) {
    expect(`${text}`).toBe(MARK);
  }
  expect(isMarked("data:,Hello")).toBe(false);
});

it("puts the page's title back, unless the page set its own", () => {
  document.title = "Team";
  const first = makeStandIn();
  document.title = `${first.value} - Site`;
  first.close();
  expect(document.title).toBe("Team");
  const second = makeStandIn();
  document.title = "Other";
  second.close();
  expect(document.title).toBe("Other");
});

it("lets what it wraps be read and not written to", () => {
  const made = `${makeStandIn().value}`;
  class Cart {
    #items = ["Tea"];
    name = "Mine";
    get first() {
      return this.#items[0];
    }
    has(item: string) {
      return this.#items.includes(item);
    }
    keep(item: unknown) {
      this.#items.push(item as string);
    }
    get size() {
      return this.#items.length;
    }
  }
  const source = {
    theme: Object.freeze({ deep: { name: "dark" } }),
    list: [{ id: 1 }, { id: 2 }],
    map: new Map([["a", { on: true }]]),
    cart: new Cart(),
    t: (key: string, options?: object) => `${key}${options ? "!" : ""}`,
    setName(name: string) {
      source.cart.name = name;
    },
  };
  const refuse = vi.fn();
  const seen = makeReader(refuse)(source);

  expect(seen.theme.deep.name).toBe("dark");
  expect(seen.list.map(({ id }) => id)).toEqual([1, 2]);
  expect([...seen.list, ...seen.map.keys()]).toHaveLength(3);
  expect(Array.isArray(seen.list)).toBe(true);
  expect(seen.list[0]).toBe(seen.list[0]);
  expect(seen.map.get("a")!.on).toBe(true);
  expect(seen.cart).toBeInstanceOf(Cart);
  expect(seen.cart.first).toBe("Tea");
  expect(seen.cart.has("Tea")).toBe(true);
  expect(seen.t("Hello", { count: 1 })).toBe("Hello!");
  expect(Object.keys(seen)).toEqual(Object.keys(source));
  expect({ ...seen.theme.deep }).toEqual({ name: "dark" });
  expect(JSON.stringify(seen.list)).toBe('[{"id":1},{"id":2}]');
  expect(refuse).not.toHaveBeenCalled();

  const writes: (() => unknown)[] = [
    () => (seen.theme.deep.name = made),
    () => seen.list.push({ id: 3 }),
    () => seen.list.forEach((item) => (item.id = 9)),
    () => seen.map.set("b", { on: false }),
    () => (seen.map.get("a")!.on = false),
    () => (seen.cart.name = "Yours"),
    () => seen.cart.keep(made),
    () => seen.cart.keep({ deep: [made] }),
    () => seen.cart.keep(makeStandIn().value),
    () => seen.setName("Clean"),
    () => delete (seen as Partial<typeof source>).cart,
    () => Object.assign(seen.theme.deep, { name: "light" }),
  ];
  for (const write of writes) {
    refuse.mockClear();
    write();
    expect(refuse, `${write}`).toHaveBeenCalled();
  }
  expect(source.theme.deep.name).toBe("dark");
  expect(source.list).toEqual([{ id: 1 }, { id: 2 }]);
  expect([...source.map]).toEqual([["a", { on: true }]]);
  expect([source.cart.name, source.cart.size]).toEqual(["Mine", 1]);
});
