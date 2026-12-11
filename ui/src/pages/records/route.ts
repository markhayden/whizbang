// A tool's or task's page in the page registry (plan mU, task B9b; frame D3b.2):
// `#/record/<name>`, one column, with the kit's chip in the top bar for a kit's task.
import { createElement } from "preact";
import { tasksOf } from "../../api/types";
import { kitTone } from "../../components/kitTone";
import type { PageEntry } from "../route-registry";
import { ToolPage } from "./ToolPage";
import "./records.css";

export const page: PageEntry = {
  name: "records",
  takes: (route) => route.name === "record",
  view: ({ route, client, hello }) => {
    const name = route.name === "record" ? route.record : "";
    const task = tasksOf(hello).find((one) => one.name === name);
    const index = (hello?.kits ?? []).findIndex((kit) => kit.id === task?.kit);
    const kit = index >= 0 && task?.kind !== "primitive" ? hello!.kits![index]! : null;
    return {
      main: createElement(ToolPage, { client, hello, name, key: name }),
      where: kit ? { kit: { name: kit.name ?? kit.id, tone: kitTone(index) }, task: task?.title ?? name } : undefined,
    };
  },
};
