// The run page's place in the page registry (plan mU, task B3): `#/run/<id>`, three columns
// with the run's inputs and its dock in the left panel, where it is or how it ended over the
// picture in the main column, and what it spent and its steps in the right (frames 02–04).
// The top bar names the run's kit and task once the run says its action.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { RunInputs, RunMain, RunSide } from "./Run";
import "../task/task.css";
import "./run.css";
import "../result/result.css";

export const page: PageEntry = {
  name: "run",
  takes: (route) => route.name === "run",
  view: ({ route, client, hello }) => {
    const id = route.name === "run" ? route.id : "";
    const props = { id, client, hello, key: id };
    return {
      main: createElement(RunMain, props),
      left: { title: COPY.run.inputs, content: createElement(RunInputs, props), rail: createElement("span", { class: "task-rail" }, COPY.run.title) },
      right: { title: COPY.run.stepsLabel, content: createElement(RunSide, props), rail: createElement("span", { class: "task-rail" }, COPY.run.stepsLabel) },
    };
  },
};
