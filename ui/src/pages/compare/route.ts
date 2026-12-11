// Compare two saved runs in the page registry (plan mU, task B9b; frame D3.7):
// `#/compare/<baseline>` and `#/compare/<baseline>/<attempt>`, three columns: the two runs in
// the left panel, their pictures in the main column, what differs in the right.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { CompareDiffers, CompareMain, CompareRuns } from "./ComparePage";
import "./compare.css";

export const page: PageEntry = {
  name: "compare",
  takes: (route) => route.name === "compare",
  view: ({ route, client }) => {
    const baseline = route.name === "compare" ? route.baseline : "";
    const attempt = route.name === "compare" ? route.attempt : undefined;
    const props = { client, baseline, attempt, key: `${baseline}/${attempt ?? ""}` };
    return {
      main: createElement(CompareMain, props),
      left: { title: COPY.compare.title, content: createElement(CompareRuns, props), rail: createElement("span", { class: "task-rail" }, COPY.compare.title) },
      right: { title: COPY.compare.differs, content: createElement(CompareDiffers, props), rail: createElement("span", { class: "task-rail" }, COPY.compare.differs) },
    };
  },
};
