// Saved examples in the page registry (plan mU, task B9b; frame D3b.1): `#/examples`, one
// column, and a link in the top bar's ⋯ menu.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { ExamplesPage } from "./ExamplesPage";
import "./examples.css";

export const page: PageEntry = {
  name: "examples",
  takes: (route) => route.name === "examples",
  link: { label: COPY.examples.menu, href: "#/examples", place: "menu", order: 40 },
  view: ({ client, hello }) => ({ main: createElement(ExamplesPage, { client, hello }) }),
};
