import { createApp, createSSRApp, defineComponent, h, shallowRef } from "vue";
import { Skeleton, SkeletonBox, SkulletProvider } from "../../vue";
import { SAMPLE, type App, type Options, type User } from "./app";

const user = shallowRef<User | null>(null);

export const page = ({ nonce, theme, box }: Options, sample: boolean) =>
  defineComponent(
    () => () =>
      h(SkulletProvider, { nonce, theme }, () => [
        h(
          Skeleton,
          { id: "user", data: user.value, sample: sample ? SAMPLE : undefined },
          {
            default: ({ data }: { data: User }) =>
              h("div", { class: "card" }, [
                h(
                  "p",
                  sample ? {} : { style: { width: "120px", height: "30px" } },
                  data.name,
                ),
              ]),
          },
        ),
        box ? h(SkeletonBox, { width: 80, height: 20 }) : null,
      ]),
  );

export const app: App = {
  mount(root, options, hydrate) {
    (hydrate ? createSSRApp : createApp)(page(options, hydrate)).mount(root);
    return (next) => (user.value = next);
  },
};
