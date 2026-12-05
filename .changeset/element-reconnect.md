---
"skullet": patch
---

Fixes `<skullet-reveal>` stopping after it's taken out of the page and put back.

#### Fixed

- `<skullet-reveal>` picks up where it was when it's put back after a removal, as a Solid `Errored` boundary does after a retry.
- `show()` and `load()` on a `<skullet-reveal>` that's out of the page keep their content for when it's back.
