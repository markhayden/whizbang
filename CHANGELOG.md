# Changes

What a release changes that a user of an earlier one would notice, newest first. The
release notes of each version say the same.

## Unreleased

- **A run that would send where the config does not approve is refused before it starts**
  (plan mU, task B0g). Starting a call, from the command line, MCP, the engine API or the
  playground, now asks the config's `egress` table the question preparation asks: when a
  backend the call would use names a recipient that is not approved, or not for every
  class of data that backend states it sends, the call is refused at once, as not ready,
  in the words preparation uses, before any step runs and before anything is reserved or
  charged. Before, such a run was admitted, could run and pay for its earlier steps, and
  was refused only when a later step tried to send. Each send is still checked as it
  leaves. Admission checks every class a backend states, so an approval that served
  before may now need more: `evidence` for a judge (a service judge always states it) or
  `source_images` for a segmenter. A call refused there leaves no run record, so
  `runs list` does not show it.
- **That refusal now reads as plain words.** Preparation (the playground's readiness)
  and admission say "https://fill.example.org isn't approved to receive your pictures
  and pictures whizbang made" where they said "Recipient(https://fill.example.org) is
  not approved to receive source_images, derived_images": the recipient by its origin,
  its account as it is shown in brackets, and the classes in the playground glossary's
  words. The machine-readable fields (`kind: "not_approved"`, `classes` as a config
  spells them, `recipient`) are unchanged.
- `store import --projection equirectangular` (or a file that declares itself
  equirectangular) now refuses a picture that isn't 2:1, naming its size; panoramas
  already stored still read.
- **Structured tool results on MCP and the engine API** (ADR 0054; plan mU, task B5a).
  Under MCP's revision 2025-06-18, `tools/list` gives each tool an `outputSchema`, and a
  result about a run that ended carries `structuredContent`, the run's `result/1`: its
  outcome and error, its outputs, what its tool measured, its verdict with its reasons and
  findings, `painted_share`, its cost, and its evidence picture's name. `GET /v1/runs/<run>`
  gains `result`, the same object. The text block is unchanged, byte for byte, and under
  the revisions 2025-03-26 and 2024-11-05 nothing changes. Undoing it (a revert of task
  B5a) takes `outputSchema`, `structuredContent` and `result` away again: results go back
  to text alone, which a release that does so says in its notes.
