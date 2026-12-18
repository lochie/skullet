---
"skullet": patch
---

Keep the skeleton engine out of bundles that only import the provider or theme helpers.

#### Improved

- Importing `SkulletProvider` or theme helpers from `skullet`, `skullet/react`, `skullet/vue` or `skullet/svelte` no longer pulls the skeleton engine into the entry bundle, so routes using `Skeleton` can code-split cleanly.
