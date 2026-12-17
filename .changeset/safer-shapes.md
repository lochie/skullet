---
"skullet": patch
---

Safer shapes, and forms that keep working behind a skeleton.

#### Fixed

- Remembered shapes are cleaned fully whatever the fields in a form are called, and nothing in an embedded page's, a comment's or a style's text is stored.
- A form with fields named like `children` or `attributes` no longer breaks its skeleton, and a skeleton that fails never holds back the content.
- Fields inside a skeleton aren't submitted or validated with the form around them, and don't clear a chosen radio button.
