// The UNVERIFIED and EXPERIMENTAL marks a task's form shows (C1.0, 1; O1-32). Hello does not
// carry them, so they are the description's `marks` (docs/reference/description.json),
// copied here; marks.test.ts fails when the two differ, so a mark the engine gives or takes
// away is changed here in the same pull request. A task this list does not name has none.
export type Mark = "unverified" | "experimental";

export const MARKS: Readonly<Record<string, Mark>> = {
  remove_prompt: "experimental",
  remove: "experimental",
  repair_area: "experimental",
  repair: "experimental",
  seam: "experimental",
  "source-fidelity": "unverified",
  "reference-consistency": "unverified",
  "reality-checks": "unverified",
  "brief-compliance": "unverified",
  "product-fidelity": "unverified",
  remove_checked: "experimental",
  change_map: "unverified",
  edge_similarity: "unverified",
  resize: "experimental",
  segment: "experimental",
  labels: "experimental",
  // Quoted, so the word is read as a name and not as a style.
  "fill": "experimental",
  per_subject: "experimental",
  outline: "experimental",
  regions: "experimental",
  classes: "experimental",
  tiles: "experimental",
};

export function markOf(task: string): Mark | undefined {
  return Object.prototype.hasOwnProperty.call(MARKS, task) ? MARKS[task] : undefined;
}
