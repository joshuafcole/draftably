---
'@draftably/editor': patch
'@draftably/runtime': patch
---

A line with no clear route no longer takes the facing sides through a box flush against its end when another way crosses none: with neighbours a few pixels off every side, it runs down the middle of the gap beside the box instead. A line on a box's border counts as through it, so the router never hides one there.
