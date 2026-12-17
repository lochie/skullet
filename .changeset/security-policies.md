---
"skullet": patch
---

Works under a strict Content Security Policy and Trusted Types.

#### New

- `nonce` for `Reveal`, `createSkeletonBox` and `<skullet-reveal>`, and `styles={false}` for a React 19 provider.

#### Fixed

- `nonce` covers every stylesheet skullet adds, and skeletons and remembered shapes keep their sizes under a strict `style-src`.
- Skeletons work under Trusted Types, with a policy named `skullet`.
- A theme's values can't add CSS or HTML of their own.
