// History's place in the page registry (plan mU, task B7): `#/history`, with the filter in its
// address (`?kit=`, `?result=`, `?words=`, `?task=`); one column, and its link in the top bar.
// Copy command's style (./command.tsx) is here too, for the run page and the report use it.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { History } from "./History";
import "./history.css";

export const page: PageEntry = {
  name: "history",
  takes: (route) => route.name === "history",
  link: { label: COPY.history, href: "#/history", place: "bar", order: 10 },
  view: ({ route, client, hello }) => ({ main: createElement(History, { hello, client, query: route.name === "history" ? route.query : new URLSearchParams() }) }),
};
