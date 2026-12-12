# Milestone U note

Milestone U, "the playground redesign", ends with task N1 of `mU-build.md`. N1's pull
request wrote this note from its branch, with `main` at 58d48f31, the merge of #378, which
raised the test-time limits after the switch-over. The same pull request ticks the plan's
boxes for B8 and S, which had merged with their boxes open. N1's own box closes when this
note merges. Task P1 (#377) brought back five features of the first interface that S
dropped. It merged as 2cece813 while this note was open, and the note's branch merged
`main` at that commit before its last push. The tag
`mU` belongs to the orchestrator, made on S's merge (the plan's "Commit strategy"). Of the
slice tags, `mU-b0` (9837355d, the merge of #363) and `mU-b1` (6e06d0b4, the merge of #354)
were made. The others, `mU-b2` to `mU-b9`, were not.

## What whizbang can do at the end of milestone U

Beyond milestone 7, the playground has a new interface, built whole beside the first one
under `ui-next/` and swapped in by one pull request. Its host and routes are still the ones
milestones 5 and 7 built, plus the engine items below.

- **The new interface.** It has Home with a library of every door, kit pages, and search.
  The task form has readiness, the bound cost and drafts. Inputs can be picked by place,
  from the library, by binding, as lists, as 360° panoramas, or as carry's crop. The run
  page shows live states, stop, reconnect and continue. Each family has its own result
  frames: the mask view, places, measures, charts, seam bands, checks and the loop. Also
  new or rebuilt: History and Report with export, Models, "Where pictures go", Use it ›
  In your app, bundles, replay, chain replay, compare, saved examples, tool pages and Quit.
  It is served from the binary under hashed names. `index.html` is served `no-cache` and
  the hashed files `immutable` (ADR 0043, amended by S).
- **Approving where pictures go.** A recipient is approved or revoked from the interface
  and saved to the config, through a serialized writer that never loses another program's
  edit (B0b, ADR 0041). Preparation reads the dispatch policy, so a choice that would be
  refused at a send reads as not ready before Run (B0a). Admission asks the same question
  (B0g).
- **Continue a run.** A run that stopped, failed or was cancelled continues from a step,
  and only the steps from there run. The record is `run/9`, which adds `continued` and
  `job_of` (B0c, ADR 0005).
- **What the answers quote.** `labels` names the classes it does not know, with the closest
  ones it does. `select` and `tighten` give their counts, a mask its areas, and
  `edge_similarity` both edge maps. A model's download gives its bytes done (B0f).
- **The artifact data routes.** A band profile, a series, a plan and the mask's three
  planes are served as bounded data (H1). Pictures are stored with their projection, and a
  mask is imported onto a stored picture (H2).
- **Structured tool results.** MCP and the engine API carry `result/1` beside the text (B5a,
  ADR 0054). The run's call sequence is given in five forms for an app (B5b).
- **The chain's count guard.** A link whose recorded and new counts of outputs differ stops
  the chain, naming both counts (B9a).

## What shipped

| Pull requests | Task | What |
|---|---|---|
| #343, #345 | Spec, plan | Milestone U's spec, and its build plan after five rounds of outside review |
| #347 | B1a | The page-dir switch: debug builds only, and checked absent from release builds |
| #346 | B0d | ADR 0054, the spec's milestone row, and the eight carry-over rows of appendix C |
| #349 | B0a | Preparation reads the dispatch policy (O1-64) |
| #348 | B1b | The `ui-next/` skeleton, with both trees in the wrappers and the tiers |
| #351, #355 | B0b, B0b-fix | Approve and revoke a recipient, saved to the config; then the review's findings on the writer and the routes |
| #350, #352, #354 | B1c-1, B1c-2, B1c-3 | The shell, its D4 states and the gallery |
| #353 | B0c | Continue a run from a stop, a failure or a cancel (D-02), with `run/9` |
| #356 | B5a | Structured tool results on MCP and the engine API (D-03) |
| #357 | T1 | The macOS part `fast` back under budget |
| #358 | B0e | The loop's title, the attempt line, offline replay's handles, and `until` planning its stretch |
| #359 | B6 | Home, kit pages and search |
| #360 | B0f | What the answers quote, with B0e's follow-ups |
| #361 | H1 | The artifact data routes, with B0f's follow-ups |
| #363 | H2 | Pictures with their projection, and a mask dropped onto a stored picture |
| #362 | C1 | Lighter checks during initial development (the owner's decisions of 2026-12-09) |
| #365 | B0g | Admission asks the dispatch policy |
| #364 | B2a | The task form |
| #366 | B8 | Models, and where pictures go |
| #368 | F1 | Review follow-ups, batch 1 |
| #367 | B2b | Picking inputs |
| #369 | B3 | The run page |
| #371, #372 | B4a, B4b | Results I and II |
| #370 | B5b | Use it › In your app (D-05) |
| #373 | B7 | History and Report |
| #375 | B9a | Bundles and replay |
| #374 | B9b | Compare, examples, tool pages, Quit |
| #376 | S | The switch-over, merged as 075c1139 from one commit, 80209724 |
| #378 | (after S) | The test-time limits raised and made warnings, by the owner's decision |
| #377 | P1 | Make a chain, the replays filter, Compare last step, Export run, and the task form's record link, merged as 2cece813 |
| This one | N1 | This note and the plan's boxes |

## The acceptance clauses, each with its evidence

These are the clauses of the plan's "Acceptance for the milestone", taken from the spec's
section 1. Tests are named by module and function, and Chrome cases by file and title.
`scripts/tests/test-notes.sh` fails when one named here no longer exists. Every Chrome case
named here passed on both runners in CI run 48728370887, the first run on `main` after S, at
075c1139, against the page the fixture host embeds. That run went red on time alone (see
"Timing"). No clause needs a live call, and none was made.

| Clause | Task | Shown by |
|---|---|---|
| The new interface replaces `ui/` in one pull request | S (#376, 075c1139) | One commit moved `ui-next/` to `ui/` and removed the old tree, its tests, `scripts/e2e-retired/` and the tree argument of `scripts/ui.sh`, `scripts/e2e.sh` and `scripts/timing.sh`. The embedded page under hashed names: `play_guard::a_hashed_file_of_the_page_is_kept_and_the_page_and_the_others_are_not`, `home.spec.ts: the page loads with the token, removes it from the address and shows Home`, `home.spec.ts: the page loads nothing from any origin but its host`. The switch for the dev loop, debug builds only: `play_page_dir::serves_index_and_assets_with_the_embedded_pages_headers`, `play_page_dir::refuses_a_symlink_at_any_depth_inside_or_leaving_the_directory`, `play_page_dir::a_directory_swapped_for_a_symlink_between_requests_is_never_followed`, `play_page_dir::a_foreign_origin_and_an_api_call_without_the_token_are_still_refused`, and `scripts/tests/test-release-absent.sh` on the packaged binary (B1a, #347) |
| Every kept playground item of `SPEC.md` section 7 passes its Chrome case on it | B1b–B9b, S | One row each, in section 7's order. Run both tools: `run.spec.ts: a rascal task from a picture and words to a result`, `run.spec.ts: a squint task from two pictures and a brief to a verdict`, `run.spec.ts: each of the five use cases runs from its form`, `inputs.spec.ts: a list port takes, orders and removes within its count`, `inputs.spec.ts: an artifact port binds from the library and from a drop, each type read from the host`, `inputs.spec.ts: box and stroke become the location the prepared call holds; click and drag become segment's query`, `readiness.spec.ts: a paid run shows each need's bound and the total before Run`, `run.spec.ts: progress shows each step start and end`, `run.spec.ts: stop ends cancelled and commits nothing`, `reconnect.spec.ts: a reloaded page follows the running run`. Closing the tab: `reconnect.spec.ts: a run from a closed tab ends completed and a new tab finds it in Continue`. Before and after: `compare.spec.ts: side by side, swipe and difference at one zoom`, `canvas.spec.ts: tall and wide pictures keep their shape at fit`. Send, rerun and hand over: `send.spec.ts: run again opens a draft that does not touch the result`, `send.spec.ts: send to check opens it with the source, the edit and the words`, `send.spec.ts: a result's mask sent to another rascal task binds as its mask with the sender's identity`. Models: `models.spec.ts: get installs a model with its progress in bytes, and a second get attaches to the same install`, `models.spec.ts: cancel leaves the earlier install in place`, `models.spec.ts: remove of a model in use answers busy and the model stays`. History and evidence: `history.spec.ts: listed after a restart with result, cost and time`, `history.spec.ts: a finished run's evidence is the same after a restart`. Reports: `report.spec.ts: a rascal result: steps, masks and cost in place, pictures decoded, styles applied`, `report.spec.ts: a squint result: verdict, findings and places on the picture`, `report.spec.ts: both read the same after a restart`, `report.spec.ts: squint's export is one offline document with its pictures`. A usable command: `command.spec.ts: a check sent from a removal carries its whole job`, and `command-copy.spec.ts: copy command makes the same call in a shell`. A snapshot of the inputs: `run.spec.ts: a picture changed on disk after sending leaves the run's input and result, after a reload too`. Quit: `quit.spec.ts: quit cancels the run, records cancelled, leaves no open reservation and frees the store`, `quit.spec.ts: a terminal interrupt does the same`. Milestone 7's row: `compare-saved.spec.ts: a pinned baseline and an attempt side by side, the pin surviving a reload`, `examples.spec.ts: a saved example opens as a draft after a restart and after its run was deleted`, `send-bundle.spec.ts: bundle this run imports into another playground`, `chain.spec.ts: removal and check replay a step at a time and bind the new output`, `chain.spec.ts: stop leaves the chain and a reopened tab finds its runs`, `replay.spec.ts: reproduced, and a changed one shows where it differs` |
| Every old browser case and unit group has its replacement | B1b–B9b, S, P1 | The parity section of S's description (#376) lists each old Chrome spec file with the new cases that hold it. By the owner's decision of 2026-12-10 that section replaced the retirement ledger: it did not gate the merge, `scripts/e2e-retired/` was not rebuilt, and `--old-all` was not run. Three parts of two old files were not carried at S: Make a chain and Compare last step (the old `chain.spec.ts`), and Export run (the old `report.spec.ts`). P1 (#377, 2cece813) brought them back. Of the old unit groups, three tests of "the workspace" (a task's earlier runs on its form) went with the old tree; a carry-over row holds the question |
| Every O1 finding closed or carried | B0d, B1–B9, S, N1 | Appendix C's rows are each closed or carried in S's description. The eight carried rows are in `docs/carry-over.md` (B0d, #346). O1-35 and O1-67 (assets kept across a rebuild) are closed by S's hashed names. The five rows marked "—" are closed in the section below |
| The engine items the frames need | B0a–B0g, H1, H2, B5a, B5b, B9a, S | Preparation and admission (B0a, B0g): `contract::prepare::a_keyed_backend_whose_recipient_is_not_approved_is_not_ready_naming_the_classes`, `contract::prepare::a_local_backend_and_an_offline_replay_ask_nothing`, `play::prepare_shows_a_choice_not_approved_and_nothing_passes_the_dispatch_guard`, `egress::gate::a_run_that_would_be_refused_at_a_send_is_refused_at_admission_in_preparations_words_before_a_step_runs_or_anything_is_reserved`, `egress::gate::a_call_from_inside_a_run_is_refused_at_its_admission_and_the_run_that_made_it_goes_on`. Approve and revoke (B0b): `play_egress::approve_writes_only_the_reviewed_recipients_classes_and_keeps_every_other_byte`, `play_egress::two_accounts_sharing_their_first_four_characters_are_approved_and_revoked_apart`, `play_egress::a_config_changed_while_the_dialog_is_open_is_refused_409`, `play_egress::a_run_admitted_before_a_revoke_finishes_under_its_own_snapshot`, `play_egress::a_review_id_is_served_once_expires_and_cannot_be_made_from_page_text`, `config::edit::two_writers_at_once_one_approve_one_revoke_both_land_or_one_is_refused_and_none_is_lost`, `config::edit::a_file_created_at_the_path_after_the_move_is_never_overwritten_and_all_three_are_named`, `config::edit::no_outcome_deletes_a_recovery_file`, `egress.spec.ts: approve makes the choice ready and revoke makes it not ready again`. Continue (B0c): `play_resume::a_continue_runs_only_the_steps_from_there_and_reserves_only_for_them`, `play_resume::a_continue_whose_inputs_are_not_what_the_run_made_is_refused_409`, `play_resume::a_run_failed_at_fill_continues_from_fill_with_every_crossing_output_bound`, `play_resume::provenance_survives_a_reopen_and_says_gone_once_the_source_is_deleted`, `record::run_9_reads_and_writes_continued_and_job_of_and_run_8_still_reads`, `recipe::a_recipe_that_fails_at_fill_keeps_the_outputs_that_cross_the_boundary_until_it_is_deleted`, `resume.spec.ts: a run stopped at fill continues from fill and runs only the rest`. Wording and the seam (B0e): `describe::remove_checked_is_titled_remove_and_check`, `replay::an_offline_replay_of_remove_checked_with_its_judge_reproduces_with_no_backend_configured`, `recipe::a_seam_until_ramp_needs_no_filler_and_reserves_nothing_for_one`. What the answers quote (B0f): `labels::unknown_names_are_measured_with_their_closest_classes_and_known_ones_still_label`, `labels::a_segmenter_without_a_class_list_is_asked_as_before`, `select::measures_masks_given_and_kept_and_its_core`, `tighten::measures_the_strokes_area_against_the_masks`, `models::an_install_reports_bytes_done_of_bytes`, `play_result::edge_similarity_keeps_both_edge_maps_as_diagnostics_served_by_name`, `play_result::labels_known_and_unknown_with_closest_read_through_the_record_after_a_reopen`, `results.spec.ts: labels names the classes it does not know with the closest ones`. Data routes (H1): `play_data::a_band_profile_a_series_and_a_plan_read_as_bounded_json`, `play_data::a_masks_three_planes_read_as_png_and_another_name_is_404`, `play_data::a_series_over_its_bound_is_refused_413_naming_it`, `play_data::names_in_an_artifact_are_escaped`, `play_data::without_the_token_or_from_another_origin_nothing_is_read`. Pictures and masks (H2): `play_pictures::a_picture_uploaded_as_equirectangular_is_stored_with_its_projection_and_wrapping_edges_after_a_reopen`, `play_pictures::a_picture_not_two_to_one_is_refused_as_a_panorama_naming_why`, `play_masks::a_mask_dropped_onto_a_stored_picture_is_a_mask_bound_to_it_and_binds_in_a_draft`, `play_masks::a_mask_of_another_size_an_unknown_onto_and_a_body_that_is_not_a_picture_are_refused`. Structured results (B5a): `serve::mcp_a_tool_result_carries_structured_content_by_result_1`, `serve::mcp_each_tool_lists_an_output_schema_from_its_descriptor`, `serve_http::a_runs_result_is_result_1_with_outputs_measurements_and_verdict`, `structured::a_result_goes_without_structured_content_only_when_it_is_an_error`. The call sequence (B5b): `play_calls::a_runs_sequence_follows_its_recorded_links_in_order`, `play_calls::an_identity_made_by_two_runs_is_a_placeholder_not_a_guess`, `play_calls::each_form_holds_no_path_key_or_token_and_the_cli_form_makes_the_same_call_in_a_shell`. The chain's guard (B9a): `play_bundles::a_link_whose_counts_differ_stops_the_chain_naming_both_counts`, `chain.spec.ts: a link whose output count changed stops the chain and says why`. The replay handle tied to its run (S): `play_replay::a_live_replay_refuses_the_cost_shown_for_another_run` |
| Appendix A matches the build | B0f, S | `scripts/tests/test-action-shapes.sh` |

Beside the clauses, the security cases kept from the first interface:
`security.spec.ts: a fetch of the api without the token from another origin is refused`,
`security.spec.ts: a fetch with the token from another origin is refused and the page cannot read the answer`,
`security.spec.ts: a request to the host under another name that resolves to loopback is refused`,
`report.spec.ts: model and tool text with markup shows as text`,
`report.spec.ts: the report frame cannot read the page`, and
`security-bundles.spec.ts: bundle words with markup show as text`.

## Appendix C's five "—" rows

- **O1-20** (`edge_similarity` cannot run from a recipe file): closed. It runs from its own
  command, `whizbang squint edge-similarity`, which prints what it measured (0900560a,
  `tool_commands::the_comparisons_commands_print_what_their_runs_measured`). Running it from
  a recipe file stays a limit, since a recipe hands back at least one output and it has none
  (plan mE).
- **O1-21** (`whizbang try` printed a literal "\n" and exited 0 on a refusal): closed by
  0900560a. A refusal prints the runs made and then the reason, each on its own line, and
  exits 1 (`cli::try_runs_one_tool_on_a_pair_with_no_judge`).
- **O1-56** (`profile` works): closed. It was a positive finding, so there is nothing to do.
- **O1-65** (Bria on fal failed to connect, with no way to diagnose it): closed by fc114aca,
  with the key replaced. An answer that arrives while the request is still being written is
  now read, and a connection that breaks mid-body says so
  (`net::tests::sender::an_answer_that_comes_while_the_body_is_still_being_written_is_read`,
  `net::tests::sender::a_connection_that_breaks_while_the_body_is_written_says_so_and_how`).
- **O1-70** (`unwindow` failed on an output the store already held): closed by fa66a2b0
  (`unwindow::a_window_unwound_onto_a_picture_another_action_made_completes`,
  `outputs::two_actions_that_make_the_same_image_both_complete_and_each_run_keeps_its_own_file`).

## Timing

All numbers are test time in seconds as each job's log prints it ("test time Ns"), with
compilation left out. The wall times are each job's start to end. The budget in `SPEC.md`
section 13 for pull-request CI is under 10 minutes.

- **Before S** is run 48710813472 at 184cd158, the merge of #373, the last `main` before S.
- **After S** is run 48728370887 at 075c1139, the merge of S. It is the first run on `main`
  with one tree.
- **S's own run** is 48727020302, on its pull request's head 80209724. It was green and is
  shown for the spread.

**The fast tier, by job**

| Job | Runner | Before S | After S | S's own run | Wall, after S |
|---|---|---|---|---|---|
| `check` (part `fast`, with the interface's unit tests) | `macos-15` | 249.1 | **308.9** | 203.9 | 11 min 37 s |
| `check` (part `fast`) | `ubuntu-22.04` | 151.3 | 113.0 | 78.3 | 6 min 27 s |
| `sweeps` | `macos-15` | 225.4 | 226.8 | 238.1 | 7 min 6 s |
| `sweeps` | `ubuntu-22.04` | 79.0 | 99.5 | 103.9 | 4 min 16 s |

The limit for each part was 300 s on all three runs. Before S, `check` ran 3,515 Rust tests
and both trees' unit tests. The old tree ran 72 of its 249, with the rest retired, in 5.9 s
on macOS. `ui-next/` ran 392 in 11.8 s. After S, `check` ran 3,517 Rust tests and the one
tree's 392 unit tests, in 10.6 s on macOS and 9.6 s on Linux, against a limit of 20 s.

**The fast tier, by suite.** For each suite, its tests' own seconds are added up. They run
side by side, so the sum is more than the test time. All runs are on `main`.

| Suite | Tests | `check` macOS, before / after S | `check` Linux, before / after S | Sweeps | Sweeps macOS, before / after S | Sweeps Linux, before / after S |
|---|---|---|---|---|---|---|
| `whizbang::it` | 880 | 368.5 / 495.5 | 269.1 / 212.0 | 45 | 58.8 / 47.1 | 53.2 / 65.3 |
| `whizbang-core::it` | 1,489 | 119.2 / 159.0 | 95.2 / 70.5 | 29 | 180.9 / 214.5 | 69.4 / 82.9 |
| `whizbang-backends::it` | 361 | 83.4 / 101.4 | 57.1 / 48.6 | 308 | 223.1 / 198.6 | 58.1 / 79.6 |
| `whizbang-squint::it` | 200 | 41.2 / 52.9 | 53.0 / 36.8 | 8 | 21.1 / 18.5 | 21.0 / 27.7 |
| `whizbang-rascal::it` | 150 | 32.8 / 33.6 | 13.9 / 14.5 | 19 | 18.9 / 15.6 | 8.1 / 10.5 |
| `whizbang::bin/whizbang` | 31 | 16.3 / 16.7 | 9.2 / 5.6 | | | |
| `whizbang-backends` | 74 | 9.4 / 11.1 | 11.4 / 7.5 | | | |
| `whizbang-eval::it` | 87 | 9.6 / 9.1 | 10.5 / 8.8 | | | |
| `whizbang-serve::it` | 51 | 8.5 / 8.7 | 6.0 / 6.1 | | | |
| `whizbang-testkit::it` | 104 | 2.3 / 3.0 | 1.0 / 0.9 | 48 | 26.5 / 24.4 | 22.6 / 32.9 |
| The other four (`whizbang`, `whizbang-core`, `whizbang-serve`, `whizbang-testkit`) | 90 | 2.3 / 3.3 | 1.6 / 1.3 | | | |

Before S, `whizbang::it` held 879 tests and `whizbang-serve::it` 50. S added one of each.

**The Chrome tier, by job and by tree**

| Job | Before S: old tree | Before S: new tree | Before S: shard | After S: one tree | Wall, after S |
|---|---|---|---|---|---|
| `e2e (macos-15, shard 1)` | 40.4 (10 cases) | not run | 40.4 | **132.8** (45 cases) | 4 min 35 s |
| `e2e (macos-15, shard 2)` | 32.3 (10 cases) | not run | 32.3 | **143.7** (44 cases) | 4 min 56 s |
| `e2e (ubuntu-22.04, shard 1)` | 24.0 (10 cases) | 91.3 (51 cases) | 115.3 | **123.2** (51 cases) | 3 min 46 s |
| `e2e (ubuntu-22.04, shard 2)` | 31.4 (10 cases) | 114.5 (51 cases) | 145.9 | 104.2 (51 cases) | 3 min 17 s |

Before S, C1 (#362) ran the new tree's Chrome cases on Linux alone and the old tree's on
both runners, except the 42 cases that `scripts/e2e-retired/` retired. Until S the limits
only warned: Linux shard 2 printed a warning at 145.9 s of 120. S's own run, with one tree
and the limits failing again, ran 116.2 and 91.9 on macOS and 117.6 and 112.1 on Linux, all
under 120. Each Linux shard runs the gallery's shell and screenshot cases as well as the
page's cases. The heaviest files after S on `macos-15` were `run.spec.ts` (27.9 s and 29.7
s, for 7 cases in each shard) and `send.spec.ts` (8.1 and 15.2).

**What happened after S.** The first run on `main` after S passed every test on both
runners: every Rust test, every unit test, and every Chrome case. It went red on time
alone. Three Chrome shards were over their 120 s limit: Linux shard 1 at 123.2, and macOS
at 132.8 and 143.7. The macOS part `fast` was at 308.9 s against 300. The description of
#378 gives 121 to 123 s for the shards, which matches only the Linux shard's log. The
numbers here are read from the logs. The owner raised the limits and made them warnings on
2026-12-10 (#378): the Chrome tier to 300 s a run and 150 s a shard, and each fast part to
360 s. The process review after milestone U decides them again. The carry-over row "The
test-time limits raised and made warnings" holds that. CI's run on #378's merge was still
queued when this was written.

**The secrets scan.** It read the whole tree once for each commit and timed out at 15
minutes on S's branch, so S was squashed into one commit. On S's merge it took 7 min 53 s.
Before S it took 2 min 29 s.

## Spend

None: 0 US dollars, against the plan's estimate of 0 and its cap of 0 without asking. No
task and no test made a paid or live call. Every Chrome case and every route test ran on the
fixture host's fakes. CI runs nothing live.

## What the owner decided

- **2026-12-07:** `rustix` for the page-dir switch, and what the config writer must
  guarantee (the plan's "What the owner decided").
- **2026-12-08:** task B0g, so that admission asks the dispatch policy as preparation does.
- **2026-12-09:** C1's lighter checks during initial development (#362).
- **2026-12-10, at S:** the parity table became a section of S's description in place of
  item 1. It did not gate the merge, `scripts/e2e-retired/` was not rebuilt, and `--old-all`
  was not run. The macOS Chrome cases came back. The other three lightened checks stay
  (`docs/carry-over.md`). The time limits fail again. A live replay's kept preparation
  handle is tied to its run.
- **2026-12-10, the process:** no full local check before a push, so builders run the tests
  of what they changed and CI is the gate. One review pass, with small fixes after it
  verified by the orchestrator (`AGENTS.md`, "Working with the owner"). No retirement
  ledger. Fewer, bigger tasks.
- **2026-12-10, after S:** the test-time limits raised and made warnings (#378).
- **Heavy jobs one at a time.** Three builders ran Chrome and Docker side by side and hung
  the owner's Mac. Since then, heavy jobs run one at a time, under `scripts/heavy.sh`'s
  lock.

## What a reader should not assume

- **The time limits do not hold.** Since #378, a Chrome shard or a fast part past its limit
  prints a warning and passes. The hosted macOS runner's part `fast` has measured anywhere
  from 175 to 320 s on unchanged tests (#378). 203.9 s and 308.9 s here are the same tests,
  ten minutes apart.
- **Not every frame is built as drawn.** B4a's and B4b's result frames, the top bar's
  Models link, In your app's guide link, and the shadows the token export cannot carry are
  rows in `docs/carry-over.md`, still open.
- **Parity was a table, not a gate.** No old case was rerun against the new tree at S. The
  parity section of S's description says which new cases hold each old file. Three old
  features stayed out from S until P1 (2cece813).
- **No live backend was tried through the new interface in CI.** Every case ran on the
  fixture host's fakes. A paid run through the new interface has not been made.
- **The new interface was built for 1280, 1440 and 1920 pixels** (`shell.spec.ts: the shell at 1280, 1440 and 1920 keeps its columns`).
  Its screenshots are held on Ubuntu at 1440 alone.
- **The tags are incomplete.** Only `mU-b0` and `mU-b1` of the slice tags exist. The state
  before S is the merge of #373, 184cd158, not a tag.

## The carry-over rows of milestone U

**Closed during U:**

- Plan m7's chain row (a link that binds by place when the counts differ) was closed by B9a
  (#375): `play_bundles::a_link_whose_counts_differ_stops_the_chain_naming_both_counts`.
- These rows were opened and closed within U. B1c-1's row of the shell's literal colours was
  folded into one row by B1c-2 and B1c-3. B1c's row of three old unit groups with no full
  replacement was closed by B1c-3 (#354). The old "workspace" unit group's row became the
  row "A task's earlier runs on its form" at S. C1's row "Turn the lightened checks back on"
  became "Accepted, and kept as this line" at S. The row "The test-time limits warn instead
  of failing" was closed at S, when the limits failed again. S's row of the three old
  features it dropped (Make a chain, Compare last step, Export run) was closed by P1 (#377,
  2cece813), which brought them back.

**Opened during U and open at this note**, as each stands in `docs/carry-over.md`:

- Appendix C's eight (B0d, #346): O1-09, O1-25, O1-41, O1-62, O1-77 and O1-83 are owned by
  E. O1-48 is owned by 8. O1-75, the engine's bundle estimate, is a milestone 7 follow-up.
- From the engine tasks: offline replay of a `labels` run that left names out (B0f, owner
  U). An offline replay of a loop that ran unchecked for want of a judge (B0e, owner U,
  B9a).
- From the interface tasks: the frames' literal colours and the missing shadow tokens
  (B1c-1 to B1c-3, "U, before S"). The top bar's Models link (B8, "U, B7"). In your app's
  guide link and reach menu (B5b, "U, before S"). What B4a's and B4b's result frames draw
  that the build does not ("U, before S").
- From S: three lightened checks kept, as an accepted line. A task's earlier runs on its
  form, for the owner to decide ("U, after S").
- From #378: the test-time limits raised and made warnings, owned by the process review
  after U.

Ten rows name milestone U as their owner. Six of them name a point that has passed:
"before S" (four), "B7" and "B9a". This note does not re-own them. The process review
after milestone U is where they are owned again or closed.

## What comes next

- **The process review after milestone U**: the test-time limits, the lightened checks, and
  the rows above still owned by U.
- **Milestone E** goes on beside U's close. Then milestone 8.

`main` at the end of milestone U serves one interface: the one milestone U designed and
built. Every kept playground item of `SPEC.md` section 7 is held by its Chrome cases on
both runners, and the engine and host carry what its frames need.
