// The report's place in the page registry (plan mU, task B7): `#/run/<id>/report`, one column.
import { createElement } from "preact";
import type { PageEntry } from "../route-registry";
import { Report } from "./Report";
import "./report.css";

export const page: PageEntry = {
  name: "report",
  takes: (route) => route.name === "report",
  view: ({ route, client, hello }) => {
    const id = route.name === "report" ? route.id : "";
    return { main: createElement(Report, { id, client, hello, key: id }) };
  },
};
