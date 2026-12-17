// @vitest-environment node
import {
  createSSRApp,
  defineComponent,
  getCurrentInstance,
  h,
  inject,
  provide,
  resolveComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, it, vi } from "vitest";
import { Skeleton } from "../Skeleton";

it("renders a loading skeleton on the server", async () => {
  const app = createSSRApp({
    render: () =>
      h(
        Skeleton,
        { data: null, sample: { name: "Ada" } },
        {
          default: ({ data }: { data: { name: string } }) => h("p", data.name),
        },
      ),
  });
  const html = await renderToString(app);
  expect(html).toContain("skullet-loading");
  expect(html).toContain("<p>Ada</p>");
});

it("sets the provider's nonce and theme on the server", async () => {
  const { SkulletProvider } = await import("../config");
  const app = createSSRApp({
    render: () =>
      h(SkulletProvider, { nonce: "abc123", mode: "dark" }, () =>
        h(Skeleton, { loading: true, label: "Loading" }, () => h("p", "Ada")),
      ),
  });
  const html = await renderToString(app);
  expect(html).toContain('<script nonce="abc123">');
  expect(html).toContain('<style nonce="abc123">');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain("inert");
  expect(html).toContain("skullet-status");
});

it("draws content without data from the app's components, keeping the rest of the app out of its reach", async () => {
  const error = vi.spyOn(console, "error");
  const warn = vi.spyOn(console, "warn");
  const wrote: string[] = [];
  const Name = defineComponent({
    props: ["user"],
    setup: (props) => () => h("p", props.user.name),
  });
  const Provided = defineComponent({
    props: ["user"],
    setup(props) {
      // As Pinia does: the provided one, or else a global
      const store = inject<string[] | null>("store", null) ?? wrote;
      store.push(`${props.user.name}`);
      return () => h("b", props.user.name);
    },
  });
  const OnApp = defineComponent({
    props: ["user"],
    setup(props) {
      // As Nuxt does
      const { app } = getCurrentInstance()!.appContext;
      const { $site = wrote } = app as { $site?: string[] };
      $site.push(`${props.user.name}`);
      return () => h("i", props.user.name);
    },
  });
  const user = { name: "Ada" };
  const render = () =>
    ["Name", "Provided", "OnApp"].flatMap((name) => [
      h(
        Skeleton,
        { data: null },
        {
          default: ({ data }: { data: object }) =>
            h(resolveComponent(name), { user: data }),
        },
      ),
      h(resolveComponent(name), { user }),
    ]);
  const app = createSSRApp({ render })
    .component("Name", Name)
    .component("Provided", Provided)
    .component("OnApp", OnApp)
    .provide("store", wrote);
  Object.defineProperty(app, "$site", { get: () => wrote });
  const html = await renderToString(app);
  const drawn = html.replace(/ skullet-dummy="[^"]*"/g, "");
  expect(drawn.match(/<div skullet-standin>.*?<\/div>/g)).toEqual([
    "<div skullet-standin><p></p></div>",
    "<div skullet-standin></div>",
    "<div skullet-standin></div>",
  ]);
  expect(html).toContain("<p>Ada</p>");
  expect(wrote).toEqual(["Ada", "Ada"]);
  expect(app.config.warnHandler).toBeUndefined();
  expect(app.config.errorHandler).toBeUndefined();
  expect(error).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
  error.mockRestore();
  warn.mockRestore();
});

it("leaves the generic lines to draw where a component needs what one around it provides", async () => {
  const error = vi.spyOn(console, "error");
  const Themed = defineComponent({
    setup() {
      const { color } = inject("theme", { color: "Grey" });
      return () => h("p", color);
    },
  });
  const Page = defineComponent({
    setup() {
      provide("theme", { color: "Red" });
      return () => [
        h(Skeleton, { data: null }, { default: () => h(Themed) }),
        h(Themed),
      ];
    },
  });
  const html = await renderToString(createSSRApp(Page));
  expect(html).toContain("<div skullet-standin></div>");
  expect(html).toContain("<p>Red</p>");
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});
