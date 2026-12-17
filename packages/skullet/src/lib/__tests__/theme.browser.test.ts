import { bonesIn } from "@skullet/test-cases";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { page } from "vitest/browser";
import {
  addStyles,
  createSkeletonBox,
  DURATIONS,
  Ghost,
  removeStyles,
} from "..";
import { HIGHLIGHT } from "../constants";
import { PEAK, SLANT_TAN } from "../shimmer";

// Held for the file, as a mounted component would: each Ghost here is destroyed straight away
beforeAll(() => addStyles());
afterAll(removeStyles);

afterEach(() => {
  document.body.replaceChildren();
});

function skeleton(
  variables: string,
  html = `<p style="margin: 0">Some text</p>`,
) {
  const root = document.body.appendChild(document.createElement("div"));
  root.style.cssText = `width: 300px; padding-left: 40px; ${variables}`;
  root.innerHTML = `<div skullet-ghost>${html}</div>`;
  new Ghost(root, { exact: true }).destroy();
  return { root, bones: bonesIn(root) as HTMLElement[] };
}

// The light over a layer's bones, and what moves in it
const lightOf = (bone: Element) =>
  (bone.getRootNode() as ShadowRoot).querySelector<HTMLElement>(
    "[skullet-light]",
  )!;
const movingIn = (bone: Element) =>
  lightOf(bone).firstElementChild as HTMLElement;
const animation = (element: Element) => element.getAnimations()[0];

describe("animation", () => {
  it("pulses softly, every bone in one phase", () => {
    const { bones } = skeleton(
      "--skullet-animation: pulse; --skullet-speed: fast",
    );
    const pulse = animation(bones[0]!)!;
    const keyframes = (pulse.effect as KeyframeEffect).getKeyframes();

    expect(keyframes.map((frame) => Number(frame.opacity))).toEqual([
      1, 0.45, 1,
    ]);
    expect(pulse.effect!.getTiming().duration).toBe(DURATIONS.pulse.fast);
    expect(pulse.startTime).toBe(0);
  });

  it("holds still with none", () => {
    const { bones } = skeleton("--skullet-animation: none");
    expect(bones[0]!.getAnimations()).toHaveLength(0);
  });

  // Where the tile's left edge is at each keyframe, in the bone's own terms
  const sweep = (bone: HTMLElement) => {
    const moving = movingIn(bone);
    const frames = (animation(moving)!.effect as KeyframeEffect).getKeyframes();
    const light = lightOf(bone).getBoundingClientRect();
    const box = bone.getBoundingClientRect();
    const origin =
      parseFloat(moving.style.left) -
      (box.left - light.left) -
      (box.top - light.top) * SLANT_TAN;
    const at = (frame: ComputedKeyframe) =>
      origin + new DOMMatrix(String(frame.transform)).m41;
    const [from, to] = [at(frames[0]!), at(frames[1]!)];
    return { from, to, tile: to - from };
  };

  // Where along the stream a bone starts, wrapped into one period
  const phase = (bone: HTMLElement) => {
    const { from, tile } = sweep(bone);
    return ((-from % tile) + tile) % tile;
  };

  it("runs one stream across the page — a bone further right is further along it", () => {
    const { bones } = skeleton(
      "",
      `<p style="display: flex; gap: 100px; margin: 0"><span>Left</span><span>Right</span></p>`,
    );
    const [left, right] = bones as [HTMLElement, HTMLElement];
    const { tile } = sweep(left);
    const apart =
      right.getBoundingClientRect().left - left.getBoundingClientRect().left;
    // How far off one stream they are, either way round the period
    const off = (((phase(right) - phase(left) - apart) % tile) + tile) % tile;
    expect(Math.min(off, tile - off)).toBeCloseTo(0, 1);
  });

  it("runs each group's stream from its own corner with group-shimmer", () => {
    const { root, bones } = skeleton("--skullet-animation: group-shimmer");
    const layer = root
      .querySelector("[skullet-layer]")!
      .getBoundingClientRect();
    const bone = bones[0]!.getBoundingClientRect();
    const { tile } = sweep(bones[0]!);
    const along = bone.left - layer.left + (bone.top - layer.top) * SLANT_TAN;
    expect(phase(bones[0]!)).toBeCloseTo(((along % tile) + tile) % tile, 1);
  });

  it("draws a diagonal stream of scrimmed highlights, each peaking at PEAK", () => {
    const { bones } = skeleton("");
    const image = movingIn(bones[0]!).style.backgroundImage;
    expect(image).toMatch(/^repeating-linear-gradient\(110deg in srgb/);

    // Opacity at each stop: one band, then the end of the gap before the next
    const stops = [
      ...image.matchAll(/(\d+(?:\.\d+)?)%, transparent\) (\d+(?:\.\d+)?)px/g),
    ].map((match) => ({ alpha: Number(match[1]), at: Number(match[2]) }));
    const alphas = stops.slice(0, -1);
    expect(alphas.length).toBeGreaterThan(20);
    const peak = alphas.reduce((a, b) => (b.alpha > a.alpha ? b : a));
    const first = alphas[0]!.at;
    const last = alphas.at(-1)!.at;
    expect((peak.at - first) / (last - first)).toBeCloseTo(PEAK, 2);
    const period = stops.at(-1)!.at;
    expect(period).toBeGreaterThan(last);
    // Each loop moves the stream on by exactly one period, so it repeats seamlessly
    const { tile } = sweep(bones[0]!);
    expect(tile * Math.cos((20 * Math.PI) / 180)).toBeCloseTo(period, 0);
  });

  it("lags the band for bones lower down, so the sweep is one diagonal", () => {
    const { bones } = skeleton(
      "",
      `<p style="margin: 0">First line</p><p style="margin: 40px 0 0">Lower line</p>`,
    );
    const upper = sweep(bones[0]!);
    const lower = sweep(bones[1]!);
    // Same left edge, so a lower bone's tile starts further left at the same moment
    expect(lower.from).toBeLessThan(upper.from);
  });

  const ICONS = `<p style="margin: 0">Some text</p>${[24, 100]
    .map(
      (size) =>
        `<svg viewBox="0 0 24 24" style="display: block; width: ${size}px; height: ${size}px"><path d="M12 2l10 20H2z"/></svg>`,
    )
    .join("")}`;

  // ms between highlights, and px per s, for every light in a skeleton: text, icon and larger svg
  const passes = (variables: string) => {
    const { root } = skeleton(variables, ICONS);
    const { shadowRoot } = root.querySelector("[skullet-layer]")!;
    return [...shadowRoot!.querySelectorAll("*")]
      .flatMap((element) => element.getAnimations())
      .map(({ effect }) => {
        const time = Number(effect!.getTiming().duration);
        const [from, to] = (effect as KeyframeEffect)
          .getKeyframes()
          .map(
            ({ transform }) => transform && new DOMMatrix(String(transform)),
          );
        // An icon lights up whole, so it has no speed
        const speed = from && to ? ((to.m41 - from.m41) / time) * 1000 : null;
        return { time: Math.round(time), speed: speed && Math.round(speed) };
      });
  };
  const every = (time: number, speed: number) => [
    { time, speed: null },
    { time, speed },
    { time, speed },
  ];

  it.each([177, 375, 768, 1280, 1920])(
    "keeps one speed and one time between highlights on a page %ipx wide",
    async (width) => {
      const { innerWidth, innerHeight } = window;
      await page.viewport(width, 800);
      try {
        expect(passes("--skullet-speed: slow")).toEqual(every(1490, 571));
        expect(passes("--skullet-speed: fast")).toEqual(every(745, 1143));
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );

  it.each([48, 177, 375, 768, 1280, 1920])(
    "keeps them in a group %ipx wide too",
    (width) => {
      const group = `--skullet-animation: group-shimmer; width: ${width}px`;
      expect(passes(group)).toEqual(every(1490, 571));
      expect(passes(`${group}; --skullet-speed: fast`)).toEqual(
        every(745, 1143),
      );
    },
  );

  it("takes each animation's own slow and fast", () => {
    const loop = (variables: string) => {
      const { bones } = skeleton(variables);
      const [running] = [
        bones[0]!,
        lightOf(bones[0]!)?.firstElementChild,
      ].flatMap((element) => element?.getAnimations() ?? []);
      return Number(running!.effect!.getTiming().duration);
    };
    expect(loop("--skullet-animation: pulse")).toBe(DURATIONS.pulse.slow);
    expect(loop("--skullet-animation: pulse; --skullet-speed: fast")).toBe(
      DURATIONS.pulse.fast,
    );
    // A shimmer's loop is the time from one highlight to the next
    const slow = loop("--skullet-speed: slow");
    const fast = loop("--skullet-speed: fast");
    expect(slow / fast).toBeCloseTo(
      DURATIONS.shimmer.slow / DURATIONS.shimmer.fast,
      5,
    );
  });

  it("falls back to slow for a speed it doesn't know", () => {
    const { bones } = skeleton(
      "--skullet-animation: pulse; --skullet-speed: 900ms",
    );
    expect(animation(bones[0]!)!.effect!.getTiming().duration).toBe(
      DURATIONS.pulse.slow,
    );
  });
});

describe("radius", () => {
  it("rounds text bars and single bars, but leaves media its own corners", () => {
    const { bones } = skeleton(
      "--skullet-radius: 999px",
      `<p style="margin: 0">Some text</p><img width="40" height="40" style="display: block; border-radius: 4px">`,
    );
    const [image, text] = bones;
    expect(text!.style.borderRadius).toBe("999px");
    expect(image!.style.borderRadius).toBe("4px");

    document.body.style.setProperty("--skullet-radius", "6px");
    const bar = document.body.appendChild(createSkeletonBox());
    expect(getComputedStyle(bar).borderTopLeftRadius).toBe("6px");
    document.body.style.removeProperty("--skullet-radius");
  });
});

describe("default highlight", () => {
  it("follows color-scheme, and stays plain without light-dark()", async () => {
    const painted = (highlight: string, scheme: string) => {
      const element = document.body.appendChild(document.createElement("div"));
      element.style.cssText = `color-scheme: ${scheme}; background-color: ${highlight}`;
      return getComputedStyle(element).backgroundColor;
    };
    expect(painted(HIGHLIGHT, "light")).toBe("rgba(255, 255, 255, 0.4)");
    expect(painted(HIGHLIGHT, "dark")).toBe("rgba(255, 255, 255, 0.12)");

    const supports = vi.spyOn(CSS, "supports").mockReturnValue(false);
    // A query, so the module is evaluated again
    const url = new URL("../constants.ts?plain", import.meta.url).href;
    const plain = await import(/* @vite-ignore */ url);
    supports.mockRestore();
    expect(painted(plain.HIGHLIGHT, "light")).toBe("rgba(255, 255, 255, 0.12)");
  });
});
