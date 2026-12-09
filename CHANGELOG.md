# Changes

What a release changes that a user of an earlier one would notice, newest first. The
release notes of each version say the same.

## Unreleased

- **Structured tool results on MCP and the engine API** (ADR 0054; plan mU, task B5a).
  Under MCP's revision 2025-06-18, `tools/list` gives each tool an `outputSchema`, and a
  result about a run that ended carries `structuredContent`, the run's `result/1`: its
  outcome and error, its outputs, what its tool measured, its verdict with its reasons and
  findings, `painted_share`, its cost, and its evidence picture's name. `GET /v1/runs/<run>`
  gains `result`, the same object. The text block is unchanged, byte for byte, and under
  the revisions 2025-03-26 and 2024-11-05 nothing changes. Undoing it (a revert of task
  B5a) takes `outputSchema`, `structuredContent` and `result` away again: results go back
  to text alone, which a release that does so says in its notes.
