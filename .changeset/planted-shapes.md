---
"skullet": patch
---

Shapes read back from storage are checked as strictly as they're stored.

#### Fixed

- A stored shape that's been tampered with can't carry attributes other scripts on the page act on.
- Custom elements defined late don't start up inside a skeleton from an earlier visit.
