# How ScrollPatch compares screenshots

## Why align rows?

A new full-width notice changes the y coordinate of every item below it. A top-aligned comparison answers “which screen positions changed?” A row-aligned comparison asks “which rows were added, removed or edited?” Both views are useful, especially when the exact position is part of the specification.

GitHub Desktop [issue 19385](https://github.com/desktop/desktop/issues/19385) describes the difficulty of reviewing snapshots of different sizes. GitHub Community [discussion 167800](https://github.com/orgs/community/discussions/167800) asks how to review screenshots outside Git history. For a Python/Rust library with related row alignment capabilities, see [PixelHog](https://github.com/PostHog/pixelhog). ScrollPatch implements the following browser-side algorithm independently.

## Matching

1. Decode both images to RGBA. Reject unequal widths. Compute a row fingerprint, then compare the full candidate row before treating it as identical. An ambiguous collision can cost an anchor. It cannot mark different pixels equal.
2. Take the common prefix and suffix. Collapse consecutive equal rows in the middle into runs. Identify unique runs and repeated runs with unique neighboring contexts. A lone matching scanline in a large image is weak evidence.
3. Keep an ordered chain of matches using a longest increasing subsequence of the candidate positions. No match crosses another.
4. Inside each gap, pair equal-height sections directly. For different heights, try each placement of one contiguous insertion or deletion of the net height. A running cost counts how many pixels would disagree, with ties favoring top alignment. If the pair has no anchors, use a top-aligned comparison and warn the reviewer.
5. Count the exact differences within each paired row. Group edited areas across gaps of at most 12 unchanged rows. Distinct insertions and deletions separated by unchanged rows stay separate. Folding only affects display.

For P total input pixels and H total rows, the expected work is O(P + H log H), with O(H) alignment bookkeeping in addition to the images for normally aligned input buffers. The highlight overlay can allocate another image. No full matrix of height-by-height comparisons is built.

## Coordinate contract

All ranges are zero-based and exclude the end. Each segment carries its original before and after starts, `a` and `b`. A change consumes `n` rows on both sides. An insertion advances only the after coordinate, a deletion only the before coordinate. A gap has zero length on its missing side.

| Field | Meaning |
| --- | --- |
| `matched` | Number of paired rows that are exactly equal |
| `shifted` | Subset of matched rows whose y positions differ |
| `changed` | Paired rows with at least one different pixel |
| `changedPixels` | Different pixels in edited row pairs |
| `rawPixels` | Differences at equal y positions plus the extra height times width |
| `flaggedPixels` | Edited pixels plus width times the sum of inserted and removed rows |

A moved element may occupy one deleted and one inserted area. The aligned count can exceed the top-aligned count. The algorithm is a review aid and cannot prove semantic equivalence. In particular, unrelated repeated sections can yield a plausible but incorrect alignment. The CLI check uses the raw count, so an apparent shift never silently passes an exact comparison.

## Reproduce the example

Open the sample and export it, or inspect the saved [PNG](report.png), [Markdown](report.md) and [JSON](report.json). The artwork is drawn locally by [demo.js](../src/demo.js). A review should show an insertion at y 96 of height 72, then two independent edits. Exact glyph bounds depend on the browser and available fonts.
