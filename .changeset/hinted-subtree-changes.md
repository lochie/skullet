---
"skullet": patch
---

Fixes a page slowing down while content changes inside a `skullet-block` or `skullet-ignore` element.

#### Fixed

- Changes inside a `skullet-block` or `skullet-ignore` element, such as a viewer laying out its text, no longer measure the skeleton or save its shape again.
