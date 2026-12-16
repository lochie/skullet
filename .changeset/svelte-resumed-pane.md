---
"skullet": patch
---

Fixes Svelte content staying invisible when it comes back quickly.

#### Fixed

- Svelte content or an error that returns while it's still fading out, as after a fast refetch or retry, shows again and can be clicked.
