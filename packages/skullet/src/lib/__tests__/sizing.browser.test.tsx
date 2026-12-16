import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { mount, unmount } from "svelte";
import { createApp, defineComponent, h, onMounted, ref } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { bonesIn } from "@skullet/test-cases";
import { Ghost } from "../ghost";
import { Skeleton as ReactSkeleton } from "../../react";
import { Skeleton as VueSkeleton } from "../../vue";
import Sizing from "../../svelte/__tests__/Sizing.svelte";

const stop: (() => void)[] = [];

afterEach(() => {
  for (const end of stop.splice(0)) end();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const half = (element: Element) => element.parentElement!.offsetWidth / 2;
const box = (width: number) => ({
  width: `${width}px`,
  height: "20px",
  background: "#eee",
});

// Each a sample that reads its parent's width once mounted, then renders again at half of it
const ReactSizing = () => {
  const element = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => setWidth(half(element.current!)), []);
  return <div ref={element} style={box(width)} />;
};
const VueSizing = defineComponent(() => {
  const element = ref<HTMLElement>();
  const width = ref(0);
  onMounted(() => (width.value = half(element.value!)));
  return () => h("div", { ref: element, style: box(width.value) });
});

const react = (wrap: (ui: React.ReactNode) => React.ReactNode) => {
  return (host: HTMLElement) => {
    const root = createRoot(host);
    stop.push(() => root.unmount());
    flushSync(() =>
      root.render(
        wrap(
          <ReactSkeleton loading>
            <ReactSizing />
          </ReactSkeleton>,
        ),
      ),
    );
  };
};

it.each<[string, number, (host: HTMLElement) => void]>([
  ["React", 1, react((ui) => ui)],
  // Its rehearsal's skeleton is measured too, as it goes
  [
    "React in StrictMode",
    2,
    react((ui) => <React.StrictMode>{ui}</React.StrictMode>),
  ],
  [
    "Vue",
    1,
    (host) => {
      const app = createApp(() =>
        h(VueSkeleton, { loading: true }, { default: () => h(VueSizing) }),
      );
      app.mount(host);
      stop.push(() => app.unmount());
    },
  ],
  [
    "Svelte",
    1,
    (host) => {
      const app = mount(Sizing, { target: host });
      stop.push(() => void unmount(app));
    },
  ],
])(
  "measures a sample that sizes itself as it mounts once, at that size: %s",
  async (_name, times, render) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await document.fonts.ready;
    const measure = vi.spyOn(
      Ghost.prototype as unknown as { measure(): void },
      "measure",
    );
    const host = document.body.appendChild(document.createElement("div"));
    host.style.width = "320px";
    render(host);
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    expect(measure).toHaveBeenCalledTimes(times);
    expect(
      bonesIn(host).map((bone) => bone.getBoundingClientRect().width),
    ).toEqual([160]);
  },
);
