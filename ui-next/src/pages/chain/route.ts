// Chain replay's place in the page registry (plan mU, task B9a; frame D3.9): `#/chain/<digest>`,
// three columns: the current step's draft and its dock in the left panel, its picture in the
// main column, and the chain's steps in the right.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { ChainDraft, ChainMain, ChainSteps } from "./Chain";
import "../task/task.css";
import "../result/result.css";
import "../bundles/bundles.css";

export const page: PageEntry = {
  name: "chain",
  takes: (route) => route.name === "chain",
  view: ({ route, client, hello }) => {
    const digest = route.name === "chain" ? route.digest : "";
    const props = { client, hello, digest, key: digest };
    return {
      main: createElement(ChainMain, props),
      left: { title: COPY.chainReplay.step, content: createElement(ChainDraft, props), rail: createElement("span", { class: "task-rail" }, COPY.chainReplay.step) },
      right: { title: COPY.chainReplay.card.label, content: createElement(ChainSteps, props), rail: createElement("span", { class: "task-rail" }, COPY.chainReplay.card.label) },
    };
  },
};
