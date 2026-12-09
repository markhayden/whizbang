// The new playground interface (plan mU, tasks B1b and B1c): the launch token taken from the
// address and kept for this tab, and the shell with the page the route chooses. The gallery
// (`#/components`) is added in the gallery build alone: `__GALLERY__` is false in the
// production build, so the branch and the module it loads are left out of it
// (src/gallery/gallery.test.ts reads the build for them).
import { render } from "preact";
import { createClient, type ApiError } from "./api/client";
import { PAGES, type PageEntry } from "./pages/route-registry";
import { App } from "./shell/App";
import { takeToken } from "./shell/token";
import "./tokens.css";
import "./base.css";
import "./components/components.css";
import "./components/board.css";
import "./components/kept.css";
import "./shell/shell.css";

const root = document.getElementById("app");
const take = () => takeToken(window.location, window.sessionStorage, (url) => window.history.replaceState(null, "", url));

let refused: ApiError | null = null;
let asked = 0;
const pages: PageEntry[] = [...PAGES];
let storage: Storage | null = null;
try {
  storage = window.localStorage;
} catch {
  // No storage: the panels are not remembered, and the page works the same.
}

const client = createClient({
  token: take().token,
  onUnauthorized: (error) => {
    refused = error;
    draw();
  },
});

function draw() {
  if (root) render(<App client={client} pages={pages} refused={refused} asked={asked} storage={storage} />, root);
}

// A token a later hash brings is taken, and the host asked again with it.
window.addEventListener("hashchange", () => {
  const taken = take();
  if (taken.fresh) {
    client.setToken(taken.token);
    refused = null;
    asked += 1;
    draw();
  }
});

if (__GALLERY__) {
  void import("./gallery/route").then((gallery) => {
    pages.unshift(gallery.page);
    draw();
  });
}
draw();
