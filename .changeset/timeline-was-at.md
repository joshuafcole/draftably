---
'@draftably/editor': patch
'@draftably/runtime': patch
---

`check` refuses `was-at=` and `was-size=` on a timeline row and `was-at=` on a band: dates place them, so there is no old place to draw. A read-only session no longer opens the code editor or takes a pasted table.
