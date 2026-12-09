// The gallery's page (plan mU, task B1c, items 2 and 3; spec decision 7): `#/components`,
// every component in its states from fixture objects, laid out as the design file's
// Components page; and `#/components/shell`, the shell of three columns with fixture panels,
// which the layout and screenshot cases read. Only the gallery build loads this module
// (src/main.tsx); the production build holds none of it (gallery.test.ts).
import { createElement } from "preact";
import type { PageEntry } from "../pages/route-registry";
import { Gallery, ShellSample } from "./Gallery";
import "./gallery.css";

export const page: PageEntry = {
  name: "gallery",
  takes: (route) => route.name === "unknown" && (route.hash === "#/components" || route.hash === "#/components/shell"),
  view: ({ route }) => (route.name === "unknown" && route.hash === "#/components/shell" ? ShellSample() : { main: createElement(Gallery, null) }),
};
