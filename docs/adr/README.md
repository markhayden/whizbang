# Decision records

An ADR records one decision that is costly to reverse, so that a later reader knows what was
chosen, why, and what was turned down. The series starts at 0001. The old repos' ADRs are
reference only and are not continued here.

## When one is needed

- **A choice that is costly to reverse:** a file or wire format, a protocol, an identity
  scheme, a runtime, a dependency the design leans on.
- **A choice that contradicts or changes `SPEC.md`.** The spec is edited in the same pull
  request, so the two never disagree.
- **A detail the spec says is "decided at" a checkpoint.** What the spec already says binds
  the decision, and the ADR is merged before code depends on it.

Nothing else needs one. A choice that a later commit can undo cheaply belongs in the commit
message; work put off belongs on `docs/carry-over.md`.

## Rules

- One file per decision: `docs/adr/NNNN-short-title.md`, numbered in order from `0001`.
- When documents disagree, `SPEC.md` comes first, then the milestone plan, then an ADR.
- An accepted ADR is not rewritten. A new ADR supersedes it, and each names the other in its
  status line. One exception: until the milestone or checkpoint that introduced it closes,
  an accepted ADR may be amended in place, with a dated `Amended:` line in its header that
  says what changed. After that, only a new ADR changes a decision. An ADR whose
  checkpoint has closed may still be given a dated note in place that says what was
  built since, or corrects a sentence that has become untrue, with an `Amended:` line
  in its header, provided no decision changes.
- A later ADR that changes part of an accepted one, and does not replace it, says so in its
  own status line, and the earlier one gains `Changed by NNNN:` and what changed in its
  status line. Nothing else in the earlier one is edited.
- An ADR goes through the same pull request, review and scans as any change. It names no
  agent or model, and holds nothing private.

## The records

Every record, by its number and title. The number 0037 was never used. A new record adds
its line here in the same pull request.

| ADR | Decision |
|---|---|
| [0001](0001-identities.md) | Identities: two digests for an image, a space without content, a binding between images |
| [0002](0002-artifacts-and-the-mask-record.md) | Artifacts: six types, one canonical file each, and the mask record |
| [0003](0003-the-action-descriptor.md) | The action descriptor: checked when it is made, and the whole of the static description |
| [0004](0004-preparing-a-call.md) | Preparing a call: what a call may hold, what prepare sees, and what it is bound to |
| [0005](0005-the-run-record.md) | The run record: one fixed shape with every group, written one way |
| [0006](0006-capabilities.md) | Capabilities: an interface for each, declared features, and resolution by choice, then default |
| [0007](0007-request-ids-and-admission.md) | Request ids and admission: a run exists from the step that records its request |
| [0008](0008-executing-a-call.md) | Executing a call: one commit step for outputs and the completed status |
| [0009](0009-what-a-run-asks-of-a-judge.md) | What a run asks of its capabilities, and a judge held where its calls are dispatched |
| [0010](0010-what-a-backend-says-of-cost.md) | What a backend says of cost: a quote, what a request cost, and how far it got |
| [0011](0011-the-config-file.md) | The config file: one TOML file, named by a flag and read strictly |
| [0012](0012-the-ways-out.md) | The ways out: a recipient, four classes of data, and three interfaces |
| [0013](0013-run-3.md) | `run/3`: settings, paid requests, where data went, and what a record has lost |
| [0014](0014-what-redaction-finds.md) | What redaction finds: a secret is read out of its encodings, not matched against a list of them |
| [0015](0015-the-executors-interfaces.md) | The executor's interfaces: what a strand plugs into, one section for each |
| [0016](0016-the-ledger.md) | The ledger: books of names made once, folded, and never under |
| [0017](0017-the-models-directory.md) | The models directory: a catalogue, an installation and its identity, a pointer, and holds |
| [0018](0018-streamed-files-and-a-share-that-does-not-wait.md) | Streamed files and a share that does not wait, on the store's file-system interface |
| [0019](0019-the-gate.md) | The gate: a config's approvals as the executor's policy, and the check behind a send |
| [0020](0020-the-pack-protocol.md) | The pack protocol: `pack/1`, frames of a JSON header and raw payloads, every bound read before the bytes |
| [0021](0021-installing-the-pack.md) | Installing the pack: a locked `uv` install into the models directory |
| [0022](0022-the-first-runtime.md) | The first runtime: PyTorch through the `transformers` library, on the Apple GPU |
| [0023](0023-one-serde-json.md) | One serde_json: the tests build the JSON library the binary ships |
| [0024](0024-the-download-client.md) | The download client: `rustls`, its roots compiled in, and a narrow HTTP/1.1 of its own |
| [0025](0025-run-4.md) | `run/4`: the device that answered a request, and whether a cache did |
| [0026](0026-what-a-judge-of-a-service-may-cost.md) | What a judge of a service may cost: three ceilings, one row of prices, settled at usage |
| [0027](0027-the-mask-agreement-tolerance.md) | The mask-agreement tolerance |
| [0028](0028-the-job.md) | The job |
| [0029](0029-the-details-handed-to-the-judge-first.md) | The details handed to the judge first |
| [0030](0030-request-ids-and-paid-runs-in-volume.md) | Request ids and paid runs in volume |
| [0031](0031-the-stdio-server-and-the-decision-cache.md) | The stdio server and the decision cache |
| [0032](0032-tool-files.md) | Tool files and the tool worker |
| [0033](0033-recipes.md) | Recipes: the format, the runner, `run/5` |
| [0034](0034-the-baseline-replay-is-a-feature.md) | The baseline replay is a feature the shipped binary leaves out |
| [0035](0035-results-beside-artifacts-and-the-use-cases-as-recipes.md) | Results beside artifacts, and the use cases as recipes |
| [0036](0036-the-writer-removes-older-generations-as-it-publishes.md) | The writer removes older generations as it publishes |
| [0038](0038-the-lab-files-and-the-shared-harness.md) | The lab's files, and the shared harness |
| [0039](0039-the-loop-remove-check-retry.md) | The loop: remove, check, retry |
| [0040](0040-kits-tasks-and-tools.md) | Kits, tasks and tools: the words people see |
| [0041](0041-the-playground-host.md) | The playground host |
| [0042](0042-submission-v2.md) | Submission v2 |
| [0043](0043-the-playgrounds-interface.md) | The playground's interface: Preact and Vite, built and committed |
| [0044](0044-the-default-judge.md) | The default judge |
| [0045](0045-the-engine-api.md) | The engine API |
| [0046](0046-the-remote-worker.md) | The remote worker: a front that speaks `pack/1` over HTTP and supervises the worker beside a card |
| [0047](0047-the-generation-in-buckets.md) | The generation in buckets |
| [0048](0048-invocation-bundles.md) | Invocation bundles |
| [0049](0049-replay.md) | Replay |
| [0050](0050-the-set-builder.md) | The set builder |
| [0051](0051-the-perspective-view.md) | The perspective view: a square view into a panorama, a mapping of `binding/1` |
| [0052](0052-gates-of-milestone-e.md) | Gates of milestone E |
| [0053](0053-the-fixed-class-segmenter.md) | The fixed-class segmenter: EoMT on ADE20K as a catalogue entry, the feature `labels`, and a model named by a tool |
| [0054](0054-structured-tool-results.md) | Structured tool results: `result/1` beside the text, on MCP and the engine API |

## Template

```markdown
# NNNN. Title, as the decision in a few words

Status: proposed | accepted | accepted, changed by NNNN: what | superseded by NNNN
Date: YYYY-MM-DD
Spec: the sections of SPEC.md this touches

## Context

What forces the choice: the constraint in the spec, the measurement, the problem. Facts
only, with where each can be checked.

## Decision

What is chosen, stated so that code and tests can be held to it.

## Consequences

What becomes easier, what becomes harder, what it costs to reverse, and what must change
with it (spec sections, tests, the carry-over list).

## Alternatives

Each option that was turned down, and the reason in a line or two.
```
