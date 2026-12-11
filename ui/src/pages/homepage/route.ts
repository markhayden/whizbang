// Home's place in the page registry (plan mU, task B6): `#/`, and `#/?picture=<identity>`
// with a picture picked. One column; the top bar names no kit. Its folder is `homepage`, not
// `home`, since a path through a folder named home reads to the secrets scan as a private path.
import { createElement } from "preact";
import type { PageEntry } from "../route-registry";
import { Home } from "./Home";
import "./home.css";

export const page: PageEntry = {
  name: "homepage",
  takes: (route) => route.name === "home",
  view: ({ route, client, hello }) => ({ main: createElement(Home, { hello, client, picture: route.name === "home" ? route.picture : undefined }) }),
};
