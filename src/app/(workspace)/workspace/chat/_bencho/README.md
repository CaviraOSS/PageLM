# Bencho free block — Seek

`Seek.tsx` and `Seek.css` are copied from the free MIT block
[Seek](https://bencho.dev/blocks/seek) (`https://bencho.dev/r/seek.json`, registry file
`registry/bencho/seek/Seek.tsx`). MIT licence, Copyright (c) 2026 Lorenzo Cabra — see [LICENSE](LICENSE).

`bencho-tokens.css` is the registry's `bencho-tokens` file with its values mapped to PageLM's
AMOLED token set and scoped under `.pagelm-bencho`.

## PageLM changes

- Controlled value: added `value`, `onChange`, `placeholder`, `label`, `inputId` and `defaultOpen`
  props so the expanding field drives the Sessions history filter (`#historySearch`) instead of
  holding a demo query.
- A non-empty controlled value opens the field so a restored filter is visible.
- `inputMode="none"` was removed on touch screens: this is a real search field in PageLM and
  must raise the on-screen keyboard.
- The spring, width/radius geometry, press beat, magnet lean and clear-on-Escape behaviour are the
  original source.
