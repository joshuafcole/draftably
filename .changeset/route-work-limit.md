---
'@draftably/runtime': minor
'draftably': patch
'@draftably/editor': patch
---

Add a `maxRouteWork` limit to `renderSvg` and `validate`: routing counts its work and, past the limit, returns a rough or partial drawing with a `DRAFT_ROUTE_UNFINISHED` warning. Edge labels on large drawings are placed faster, with the same results.
