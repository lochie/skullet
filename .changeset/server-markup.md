---
"skullet": patch
---

Skeletons drawn without data load nothing and reach nothing of the page's.

#### Fixed

- In Vue and Svelte, `v-html` or `{@html}` with single-quoted attributes can't run a script in a server-rendered skeleton.
- Vue components drawn with made-up data no longer call the page's listeners.
- Images, frames and videos drawn with made-up data load nothing.
