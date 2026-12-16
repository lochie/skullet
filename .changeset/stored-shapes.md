---
"skullet": patch
---

Remembered shapes store no text, links or labels.

#### Improved

- Across visits, each text is stored as a rough width and a count of its line breaks.
- `forgetShapes()` reaches other open tabs and skeletons already mounted.
- Changing `remember` or `id` takes effect on content already showing.

#### Fixed

- Nothing on screen saves itself again after `forgetShapes()`.
- Fifty shapes are kept, not twenty-five.
