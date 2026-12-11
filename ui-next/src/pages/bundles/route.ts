// The Bundles page's place in the page registry (plan mU, task B9a; frame D3.6):
// `#/bundles` and `#/bundles/<digest>`, one column, linked from the top bar's ⋯.
import { createElement } from "preact";
import { COPY } from "../../copy/glossary";
import type { PageEntry } from "../route-registry";
import { Bundles } from "./Bundles";
import "./bundles.css";

export const page: PageEntry = {
  name: "bundles",
  takes: (route) => route.name === "bundles",
  link: { label: COPY.bundles.title, href: "#/bundles", place: "menu", order: 40 },
  view: ({ route, client }) => ({
    main: createElement(Bundles, { client, ...(route.name === "bundles" && route.digest ? { digest: route.digest } : {}) }),
  }),
};
