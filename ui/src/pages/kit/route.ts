// A kit's page in the page registry (plan mU, task B6): `#/k/<kit>`, one column, with the
// kit's chip in the top bar. A task's own route (`#/k/<kit>/<task>`) is the task form's.
import { createElement } from "preact";
import { kitTone } from "../../components/kitTone";
import type { PageEntry } from "../route-registry";
import { Kit, kitOf } from "./Kit";
import "./kit.css";

export const page: PageEntry = {
  name: "kit",
  takes: (route) => route.name === "kit" && route.task === undefined,
  view: ({ route, client, hello }) => {
    const id = route.name === "kit" ? route.kit : "";
    const found = kitOf(hello, id);
    return {
      main: createElement(Kit, { hello, client, kit: id }),
      where: found ? { kit: { name: found.kit.name ?? found.kit.id, tone: kitTone(found.index) } } : undefined,
    };
  },
};
