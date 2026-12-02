---
"skullet": patch
---

#### Fixed

- A remembered shape keeps only the attributes that lay it out (`class`, `style`, sizes, `type`, `role` and a few more), so no link, label, id, data attribute, placeholder or date from the page is stored, and its storage key no longer holds the page's path.
