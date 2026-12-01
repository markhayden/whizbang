# tiles

The record of the detail `tiles` (`SPEC.md` section 8; plan m3, task U1, item 3). It is no
action of its own: `check` cuts the candidate with `view` before the judge's first turn. The
example images are written by `scripts/tool-record.sh tiles`; the fast tests fail when they
stop being what `check` cuts (`crates/whizbang-squint/tests/it/tiles_record.rs`).

## What it does

Hands the judge, before its first turn, the candidate cut into four overlapping tiles at full
resolution, each labelled with its place (`top-left`, `top-right`, `bottom-left`,
`bottom-right`) and its box in fractions of the candidate.

- **Use it** for a job with one image (`reality-checks`; `brief-compliance` with no
  reference), which gets nothing from `details = first` otherwise: there is no pair for
  `align` to measure. A judge shown a large picture whole sees it scaled down; a tile shows
  hands, faces, text, edges and contacts at the picture's own pixels.
- **Do not use it** for a job that relates a pair: `check` and `squint check` refuse it,
  naming the use case, and a matrix that names it for such a use case is refused before
  anything runs. Measure the pair with `align`.
- **Kind.** A detail measured first, made of four calls of `view`, each a step of the run and
  kept as its evidence.

Named by `squint check --details first --detail tiles`, by `check`'s argument `detail = tiles` with
`details = first`, and by a matrix arm's setting
`details = [{ detail = "tiles", use_cases = ["reality-checks"] }]`.

The action that measures details first, `details`, has a command of its own (since
2026-11-30), a root run of the action, which runs `align` and the comparisons on a pair as
well as the tiles of one image:

```
whizbang squint details --images <identity> --use-case reality-checks --job '<job/1 as JSON>' --details first --detail tiles --store <dir>
```

| Flag | Meaning |
|---|---|
| `images` (input) | The job's images, in its order: `--images` once for each |
| `use_case` | The use case of the table whose pairs are measured |
| `job` | The job in the contract job/1, as JSON, as a stored run holds it: its images with their roles |
| `details` | `none`, which measures nothing and is the default, or `first` |
| `detail` | The details measured, separated by commas: `align`, `change_map`, `edge_similarity`; or `tiles`, for a job with one image |

It prints the run and each image the details made: here the four tiles, in their order.

**The method.** Each tile is a little over half of each side, `[0, 0.55]` and `[0.45, 1]`, so
neighbours overlap by a tenth of the picture and nothing on a seam is cut in two. `view` cuts
each box at the picture's pixels and scales a cut down only when its longer side passes 1,024
(`view::MAX_SIDE`): a candidate up to about 1,860 pixels a side is tiled at full resolution.
The opening says what the tiles are, that a location is submitted on `raw:candidate`, and each
tile's box, so a place on a tile maps back.

## Examples

### A scene, in four tiles

A scene of 512 by 384 and its four tiles, each 282 by 212: the overlap shows the same blobs
along each inner seam.

| The scene | Top left | Top right | Bottom left | Bottom right |
|---|---|---|---|---|
| ![The scene](tiles/scene.png) | ![Top left](tiles/scene-top-left.png) | ![Top right](tiles/scene-top-right.png) | ![Bottom left](tiles/scene-bottom-left.png) | ![Bottom right](tiles/scene-bottom-right.png) |

What to look for: every part of the scene is in at least one tile, and the middle in all four.

### One-pixel detail, which a look at the whole loses

The same size, flat but for lines one pixel wide in its lower right.

| The picture | Top left | Top right | Bottom left | Bottom right |
|---|---|---|---|---|
| ![The fine picture](tiles/fine.png) | ![Top left](tiles/fine-top-left.png) | ![Top right](tiles/fine-top-right.png) | ![Bottom left](tiles/fine-bottom-left.png) | ![Bottom right](tiles/fine-bottom-right.png) |

What to look for: the lines are whole in the bottom right tile, at the picture's pixels. A
judge's provider scales a large picture down before the model sees it; a tile is small enough
not to be.

### The inputs, in a store

`whizbang store record-inputs --store <dir>` writes the inputs of these examples into a store
that is there, as canonical artifacts made by the constructors this record's tests use, each
with what it depends on, and prints each one's identity (`crates/whizbang/src/record_inputs.rs`).
A walkthrough gives the same inputs to the command line and to the playground. These are the
inputs of `details` too, whose record this is. They are:

<!-- inputs: begin -->

| Example | Input | Type | Identity |
|---|---|---|---|
| scene | images | image | `sha256:9386792f9b1ad4ecd2057142dd207c50e66391aac7e68baa9c337b87974092d4` |
| fine | images | image | `sha256:bfcc8bba8e69d1e7d18cae96022474897d4688b52b7769061f6192de87ca3ca1` |

<!-- inputs: end -->

## Rung 2 results

None of its own: it measures nothing. What it does to a judge's verdicts is measured by the
screen of plan m3, task U1 (`matrices/unsure-screen.toml`), whose aggregates are in
`docs/results/m3-unsure.md`.

## Speed and cost

Four calls of `view`, each a crop and a PNG of at most 1,024 a side: milliseconds. The cost is
the judge's: four more pictures in the opening, which the screen's settled spend states.

## Alternatives

- `view`, called by the judge: the same crops, when the judge asks for them; in milestone 2's
  evaluation the judge left most `reality-checks` items held tentatively without looking
  closer.
- The second look (`check`'s `second_look = on`): crops of what the judge cited, after it
  submits, for the items it left tentative.

## Limits

- A candidate over about 1,860 pixels a side is tiled at less than full resolution.
- Four tiles, fixed: a very large picture is not cut finer.
- Only the candidate is tiled.

## Mark and history

**Experimental** (`SPEC.md` section 8): added by plan m3, task U1, with this record's two
worked examples as its rung 1. It becomes a default only through a gate on fresh data.

- 2026-11-25, plan mE task A0, item 3: the mark, the same, is written in bold to open this
  part, as every record's is, so that `whizbang describe` reads it and shows it.
