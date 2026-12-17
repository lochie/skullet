// @vitest-environment node
import { createElement, type ReactNode } from "react";
import { renderToString as renderReact } from "react-dom/server";
import { createSSRApp, defineComponent, h, watch, type VNodeChild } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeAll, expect, it } from "vitest";
import { cleanHTML } from "../lib";
import { Skeleton as ReactSkeleton } from "../react";
import { Skeleton } from "../vue";
import { svelteServer } from "./policy/serve.mjs";

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let svelte: (markup: string) => string;
beforeAll(async () => {
  const render = await svelteServer("../../svelte/__tests__/Rich.svelte");
  svelte = (markup) => render({ markup });
});

const vue = (slot: (data: Any) => VNodeChild) =>
  renderToString(
    createSSRApp({
      render: () =>
        h(Skeleton, { data: null }, { default: ({ data }: Any) => slot(data) }),
    }),
  );

/** What was drawn, without its own filler's names. */
const drawn = (html: string) =>
  html
    .split(/<div skullet-standin(?:="")?>/)[1]!
    .split(/<\/div>(?:<!--.*?-->)*\s*<div skullet-snapshot/)[0]!
    .replace(/<\/div>$/, "")
    .replace(/ skullet-dummy="[^"]*"/g, "")
    .replace(/>\s+</g, "><")
    .trim();

const ATTACK = `<p title='" ><script>alert(1);<!--="</script "" '>hello</p>`;

it("gives up on markup a browser reads differently, so nothing in an attribute becomes a tag", async () => {
  const inVue = await vue((user) => [
    h("h2", user.name),
    h("div", { innerHTML: ATTACK }),
  ]);
  for (const html of [inVue, svelte(ATTACK)]) {
    expect(html).toContain("<div skullet-standin></div>");
    expect(html).not.toContain("alert(1)");
  }
});

it.each([
  ATTACK,
  `<p title='a'>x</p>`,
  `<p title=a>x</p>`,
  `<p title="a"b>x</p>`,
  `<p "a">x</p>`,
  `<a href="#" href="javascript:alert(1)">x</a>`,
  `<a href="#" HREF="javascript:alert(1)">x</a>`,
  `<!--><p title="--><iframe></iframe>">x</p>`,
  `<!---><p title="--><iframe></iframe>">x</p>`,
  `<!--a--!><p title="--><iframe></iframe>">x</p>`,
  `<svg><style><a title="</style><iframe></iframe>"></a></style></svg>`,
  `<style></style <p title="</style><iframe></iframe>">x</p>`,
  `<script><!--<script></script><iframe></iframe>--></script>`,
  `<xmp><p title="</xmp><iframe></iframe>">x</p>`,
  `<plaintext>x`,
  `<div/>x`,
  `<p>a < b</p>`,
  `<p>x`,
  `x</p>`,
  `<![CDATA[x]]>`,
])("gives up on %s", (html) => {
  expect(() => cleanHTML(html)).toThrow();
});

it("reads all that Svelte's server writes", () => {
  expect(drawn(svelte(`<ul><li class="a">One<br>two</li></ul><hr/>`))).toBe(
    `<h2 class="name"></h2><input type="checkbox" checked="" disabled=""><br><img width="40" height="30" alt="">` +
      `<svg viewBox="0 0 8 8"><path d="M0 0h8v8z"></path><linearGradient id="fade"></linearGradient></svg>` +
      `<p title="&quot;a&quot; &lt;b> &amp; 'c'" style="color: red; font-family: &quot;A;B&quot;">Fixed &amp; &lt;b></p>` +
      `<textarea rows="2">Typed &lt;i></textarea><ul><li class="a">One<br>two</li></ul><hr>`,
  );
});

it("reads all that Vue's server writes", async () => {
  const html = await vue((user) => [
    h("h2", { hidden: false, class: "name" }, user.name),
    h("input", { type: "checkbox", checked: true, disabled: true }),
    h("br"),
    h("img", { src: "/logo.png", width: 40, height: 30, alt: "Logo" }),
    h("svg", { viewBox: "0 0 8 8" }, [
      h("title", "Icon"),
      h("path", { d: "M0 0h8v8z" }),
      h("linearGradient", { id: "fade" }),
    ]),
    h("p", { title: `"a" <b> & 'c'`, style: { color: "red" } }, "Fixed & <b>"),
    h("textarea", { rows: 2, value: "Typed <i>" }),
    [h("i", "In a fragment"), null],
    h("div", { innerHTML: `<ul><li class="a">One<br>two</li></ul><hr>` }),
    h("iframe", { src: "/map", title: "Map" }),
  ]);
  expect(drawn(html)).toBe(
    `<h2 class="name"></h2><input type="checkbox" checked="" disabled=""><br><img width="40" height="30" alt="">` +
      `<svg viewBox="0 0 8 8"><path d="M0 0h8v8z"></path><linearGradient id="fade"></linearGradient></svg>` +
      `<p title="&quot;a&quot; &lt;b&gt; &amp; &#39;c&#39;" style="color:red;">Fixed &amp; &lt;b&gt;</p>` +
      `<textarea rows="2">Typed &lt;i&gt;</textarea><i>In a fragment</i>` +
      `<div><ul><li class="a">One<br>two</li></ul><hr></div><iframe title="Map"></iframe>`,
  );
});

it.each([
  ["tags that never end", "<a"],
  ["comments that never end", "<!--"],
  ["spaces", `<a${" ".repeat(20)}`],
  ["quotes", `<a x="`],
  ["styles", "<style>"],
  ["comments", "<!---->"],
])("reads %s in time with their length", (_, piece) => {
  const html = `<p>${piece.repeat(200_000 / piece.length)}</p>`;
  const start = performance.now();
  try {
    cleanHTML(html);
  } catch {
    // Giving up is fine, if it's soon
  }
  expect(performance.now() - start).toBeLessThan(1000);
});

it("never calls a listener of the page's with made-up data, in Vue on the server", async () => {
  const heard: unknown[] = [];
  const Picker = defineComponent({
    props: ["user"],
    emits: ["pick"],
    setup(props, { emit, slots }) {
      watch(
        () => props.user.id,
        (id) => emit("pick", id),
        { immediate: true },
      );
      return () => h("b", [props.user.name, slots.default?.()]);
    },
  });
  const picker = (user: Any, slot?: () => VNodeChild) =>
    h(Picker, { user, onPick: (id: unknown) => heard.push(id) }, slot);
  const html = await vue((user) => [
    h("p", [picker(user)]),
    picker(user, () => picker(user)),
  ]);
  expect(drawn(html)).toMatch(/^<p><b>.*<\/b><\/p><b>.*<b>.*<\/b><\/b>$/);
  expect(heard).toEqual([]);

  await renderToString(
    createSSRApp({
      render: () =>
        h(
          Skeleton,
          { data: null, sample: { id: 1 } },
          { default: ({ data }: Any) => picker(data) },
        ),
    }),
  );
  expect(heard).toEqual([1]);
});

// As a hash of made-up data is, which nothing can tell from a real one
const hashed = (value: unknown) =>
  `/avatar/${[...String(value)].reduce((sum, each) => sum * 31 + each.charCodeAt(0), 7)}.png`;

it("leaves out what media loads, even where nothing shows it was made up", async () => {
  const react = renderReact(
    createElement(ReactSkeleton as Any, {
      data: null,
      children: (user: Any): ReactNode => [
        createElement("img", {
          key: 1,
          src: hashed(user.email),
          srcSet: hashed(user.id),
          width: 40,
        }),
        createElement("video", { key: 2, poster: hashed(user.id) }),
        createElement("iframe", { key: 3, srcDoc: hashed(user.id) }),
        createElement("object", { key: 4, data: hashed(user.id) }, "None"),
      ],
    }),
  );
  const inVue = await vue((user) => [
    h("img", {
      src: hashed(user.email),
      srcset: hashed(user.id),
      width: 40,
    }),
    h("video", { poster: hashed(user.id) }),
    h("iframe", { srcdoc: hashed(user.id) }),
    h("object", { data: hashed(user.id) }, "None"),
  ]);
  for (const html of [react, inVue]) {
    expect(html).not.toContain("/avatar/");
    expect(drawn(html).replaceAll("/>", ">")).toBe(
      `<img width="40" alt=""><video></video><iframe></iframe><video></video>`,
    );
  }
});
