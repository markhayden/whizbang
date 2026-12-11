// The task form's place in the page registry (plan mU, task B2a): `#/k/<kit>/<task>`, three
// columns with the form in the left panel and the picture in the main column (frame 01);
// the top bar names the kit and the task.
import { createElement } from "preact";
import { kitTone } from "../../components/kitTone";
import type { PageEntry } from "../route-registry";
import { taskOf } from "./form";
import { TaskForm, TaskMain } from "./TaskForm";
import "./task.css";

export const page: PageEntry = {
  name: "task",
  takes: (route) => route.name === "kit" && route.task !== undefined,
  view: ({ route, client, hello }) => {
    const kit = route.name === "kit" ? route.kit : "";
    const name = route.name === "kit" ? (route.task ?? "") : "";
    const task = taskOf(hello, kit, name);
    const title = task?.title ?? name;
    const index = (hello?.kits ?? []).findIndex((one) => one.id === kit);
    const found = index >= 0 ? hello?.kits?.[index] : undefined;
    return {
      main: createElement(TaskMain, { client }),
      left: { title, content: createElement(TaskForm, { hello, client, kit, task: name }), rail: createElement("span", { class: "task-rail" }, title) },
      where: { ...(found ? { kit: { name: found.name ?? found.id, tone: kitTone(index) } } : {}), task: title },
    };
  },
};
