import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  onMounted,
  resolveComponent,
  shallowRef,
} from "vue";
import { Skeleton, SkeletonBox, SkulletProvider } from "../../vue";
import { SAMPLE, type App, type Options, type User } from "./app";

const user = shallowRef<User | null>(null);

const Card = defineComponent({
  props: { user: { type: Object, required: true } },
  setup(props) {
    onMounted(() => (document.body.dataset.mounted = "yes"));
    return () =>
      h("div", { class: "card" }, [
        h(
          resolveComponent("SiteLink"),
          { to: `/${props.user.name}` },
          () => "All",
        ),
        h("img", { src: `/${props.user.name}.png`, alt: "" }),
        h("p", props.user.name),
      ]);
  },
});

const SiteLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

export const create = (
  make: typeof createApp,
  options: Options,
  sample: boolean,
) => make(page(options, sample)).component("SiteLink", SiteLink);

const page = ({ nonce, theme, box, bare }: Options, sample: boolean) =>
  defineComponent(
    () => () =>
      h(SkulletProvider, { nonce, theme }, () => [
        h(
          Skeleton,
          { id: "user", data: user.value, sample: sample ? SAMPLE : undefined },
          {
            default: ({ data }: { data: User }) =>
              bare
                ? h(Card, { user: data })
                : h("div", { class: "card" }, [
                    h(
                      "p",
                      sample
                        ? {}
                        : { style: { width: "120px", height: "30px" } },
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
    create(
      hydrate ? createSSRApp : createApp,
      options,
      hydrate && !options.bare,
    ).mount(root);
    return (next) => (user.value = next);
  },
};
