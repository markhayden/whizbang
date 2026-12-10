// Models' place in the page registry (plan mU, task B8): `#/models`, one column, and the
// address's word on where to look (`?approve=`, `?backend=`, `?allowance`; src/shell/routes.ts).
import { createElement } from "preact";
import type { PageEntry } from "../route-registry";
import { Models } from "./Models";
import "./models.css";

export const page: PageEntry = {
  name: "models",
  takes: (route) => route.name === "models",
  view: ({ route, client }) => ({ main: createElement(Models, { client, focus: route.name === "models" ? route.focus : undefined }) }),
};
