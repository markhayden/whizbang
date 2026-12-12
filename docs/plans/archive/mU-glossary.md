# Playground glossary · v2 · 2026-12-07 (v1 owner-approved 2026-12-06; v2 adds the D1–D4 terms)

One entry per term. The (i) tooltip shows the title and the text; the same words are used
everywhere the term appears. Title + 1–2 sentences, at most one link. Sources: the tool
records in docs/reference/tools/ and ADR 0040 (kits, tasks, tools).

## Words for the app itself

| Term | Tooltip |
|---|---|
| kit | A set of tasks and tools around one job: Rascal edits pictures, Squint checks them. |
| task | One thing you ask for in plain words, like "Remove at a place". A task runs tools for you, through a recipe or a loop. |
| tool | One small operation, like grow or fill. Tasks are made of tools; you can also run a tool on its own. |
| recipe | The fixed list of steps a task runs, in order. Each run records every step, so you can see what it did and replay it. |
| step | One tool inside a recipe. Each step's result is kept, so you can see it, and start again from it if a later step fails. |
| run | One time a task or tool ran: its inputs, every step, what it cost and what it made, kept in History. |
| family | Tools grouped by what goes in and what comes out, like Shaping masks (a mask in, a mask out). Tools of one family look and work the same. |
| draft | A form you've filled in but not run. Nothing runs, and nothing is spent, until you press Run. |
| example | A run's pictures and settings kept under a name. Opening one fills in the form as a draft. |
| experimental / unverified | Marks on a task or tool. Unverified: ported and measured, but its quality gate isn't cleared. Experimental: new, and may change. Neither is described as proven. |
| cancelled | A run that was stopped before it ended, by you or by Quit. It stays in History with what it spent. |

## Making the area to change

| Term | Tooltip |
|---|---|
| place | The spot you mark on the picture: a box, a shape, a line or a stroke. A task turns it into a mask. |
| mask | Which pixels a fill may change. White is changed, black is left alone, and soft grey in between blends. |
| grow | Makes the marked area a little bigger, so the fill covers the object's edges and, when asked, the shadow under it. |
| close | Fills thin cracks and bites along the mask's edge, so the outline is solid. |
| plug | Fills small holes inside the mask, like gaps between a bike's spokes, so the fill doesn't leave islands. |
| feather | Softens the mask's edge outward, so the fill fades into the picture instead of stopping at a hard line. |
| keep out | Something the fill must not touch, like a face or a sign beside what you're removing. It is protected, with a small margin. |
| found | What a finder returned for your words or point: one mask per thing. Pick any number of them; the rest stay as faint outlines. |
| class | One of the fixed names a labeller knows, like "swimming pool" or "chair". It finds only those names. |
| crop | A window cut around the mask so a tool can work on it closely; what changed is put back into the whole picture. |
| view | A flat picture looking into a panorama in one direction, like a camera. The outline on the panorama shows where it looks. |

## Painting

| Term | Tooltip |
|---|---|
| fill | A fill model paints over the masked area, inventing background that matches what's around it. Only the picture and the mask are sent to it. |
| repainted | The share of the picture the fill was allowed to change. Small is usual; a large share means the mask covered more than the object. |
| seam | Where the two ends of a 360° panorama meet. Healing it makes the wrap-around invisible. |
| band | The strip either side of a seam that a heal may change: wide where the surface is smooth, thin where it's detailed. |

## Checking

| Term | Tooltip |
|---|---|
| check | A judge compares an edit with the original and says whether it did what was asked, and nothing else. |
| judge | The model that looks at the pictures and the evidence and gives the verdict: held, not sure or failed. |
| use case | What kind of edit is being checked (a removal, a product shot, a seam…). It decides which questions the judge answers. |
| evidence | Pictures and numbers the tools measure before the judge looks, like where the edit changed things. The judge cites them; you can open them. |
| held / not sure / failed | Held: the judge is confident it's right. Not sure: it couldn't confirm. Failed: it found a problem. |
| measured | Numbers and pictures only. A measure never says pass or fail; the sentence says what the numbers show. |
| sure / fairly sure | How confident the judge is in one finding. A fairly sure finding on a question that matters can turn the whole check to "not sure"; the report shows which. |
| not checked | The edit was made but the judge couldn't look at it, for example because its key was refused. It isn't a verdict; you can check the same picture again without painting again. |
| attempt | One try at a task that checks itself: paint, then check. It tries again only while the check says the thing is still there. |
| change map | A grey picture of where two lined-up pictures differ in structure: bright is different. It doesn't see a change of colour alone. |

## Measuring a seam

| Term | Tooltip |
|---|---|
| continuity | How sharply the picture steps exactly at the seam line, compared with the row's usual step between neighbouring pixels. Around 1 is normal; big numbers mean a visible line. |
| tone step | The difference in brightness between the two sides of the seam, row by row. 0 means they match. Colour and hue steps sit under it. |
| edges | How much sharp detail there is inside the band compared with the rest of the row further out. Around 1 is normal; above 1, the band has edges the row doesn't. |
| texture | How busy the healed middle of the band is compared with the picture just beside the band. Around 1 matches; below 1 is smoother than its surroundings, above 1 is busier. |
| drift | How much the pixels changed from the before picture, in colour levels out of 255: in the healed middle, in the soft edge, and outside the band, where it should be 0. |
| × its usual | Each measure's size divided by its own reference on this picture: the 95th percentile of its sizes, or its largest when that is 0. Every measure shares one scale and spikes stand out. 1× is the reference, not a verdict; the raw numbers keep their sign. |

## Money and where pictures go

| Term | Tooltip |
|---|---|
| spend | What paid models have cost so far against your allowance. Every run says its cost before and after. |
| up to | The most a run can cost. It stops before spending more; the usual cost is shown beside it. |
| where pictures go | Which outside services may receive your pictures, and what of them. Nothing is sent to a service you haven't approved. |
| approved | A service you allowed to receive certain things: your pictures, pictures whizbang made, your words, the judge's evidence. You can revoke it. |
| allowance | The most this store may spend. A run starts only if its worst case fits in what's left. |
| counted | Everything against the allowance since it was set: what is charged plus what is held. |
| charged / held / unresolved | Charged: what settled calls cost, at the price their answer gave, or at their most when it gave none. Held: the rest of what is reserved: calls not settled yet, and runs a crashed process left, which stay held until the owner resets the allowance. Unresolved: calls that never answered, whether still waiting or already charged at their most, because what the service charged isn't known. It overlaps charged and held; it is not added to them. |

## Keeping and sharing runs

| Term | Tooltip |
|---|---|
| report | One run on one page: what was asked, the pictures, every step, what it cost and where pictures went. Export it as a file to read or send. |
| bundle | A run, or a chain of runs, with its pictures in one file. Another store can import it and replay it. It never holds keys or paths. |
| chain | Runs picked in the order they ran, where a later one used an earlier one's output. Replayed one step at a time, each waiting for you. |
| replay | Running a finished run again and comparing. Offline answers every model call from what the run recorded: free. Live calls them again and may spend. |
| reproduced | A replay made the same outputs as the run it came from. |
| compare | Two runs of the same task side by side, with only what differs highlighted. It never says which is better. |

## Decisions

- "whizbang" is always lowercase, like the wordmark; rephrase so no sentence starts with it.
- UI names map to code names: edges = `transition`, texture = `texture_match`,
  tone step = `tone_step` (dL shown; dchroma and dhue under it).
- Checked against the code 2026-12-06: measure (crates/whizbang-rascal/src/measure.rs)
  and repainted (`painted_share` in fill.rs: masked pixels over the whole picture).
- This file is the source of tooltip copy until build slice B1 writes it into
  `ui-next/src/copy/glossary.ts`; from then on that file is the only source.
- v2 (2026-12-07): the loop task is titled "Remove and check" (owner); the engine's title
  "Remove, checked" is renamed in the build. Badge words: DONE (tools), MEASURED (measures),
  HELD / NOT SURE / FAILED (checks), NOT CHECKED (a check that couldn't run), ERROR,
  STOPPED BEFORE SENDING, RUNNING, CANCELLED.
