---
"skullet": minor
---

#### Changed

- Remembered shapes last as long as the page by default: nothing is written to `localStorage` unless you call `persistShapes(true)`. A page someone else signs in on next keeps no trace of what was shown.
- `remember: false` starts no observers on shown content.
