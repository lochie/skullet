---
"skullet": patch
---

Fixes content staying hidden where a server-rendered skeleton used to be.

#### Fixed

- Content that replaces a server-rendered skeleton before it hydrates, such as after a client-side navigation, no longer stays invisible.
