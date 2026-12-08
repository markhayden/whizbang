// The new playground interface (plan mU, task B1b): the launch token taken from the address
// and kept for this tab, the host asked who it is, and the skeleton's frame. The routes are
// read and nothing is acted on from the address but the token; pages come with B1c on.
import { render } from "preact";
import { createClient, type ApiError } from "./api/client";
import { Shell, type Reach } from "./shell/Shell";
import { takeToken } from "./shell/token";
import "./tokens.css";
import "./base.css";
import "./shell/shell.css";

const root = document.getElementById("app");
const take = () => takeToken(window.location, window.sessionStorage, (url) => window.history.replaceState(null, "", url));
const draw = (reach: Reach) => {
  if (root) render(<Shell reach={reach} />, root);
};

let refused: ApiError | null = null;
const client = createClient({
  token: take().token,
  onUnauthorized: (error) => {
    refused = error;
    draw({ state: "refused", error });
  },
});

const ask = () => {
  draw({ state: "asking" });
  client.hello().then(
    (hello) => draw({ state: "ready", version: hello.version }),
    (error: ApiError) => {
      if (error !== refused) draw({ state: "refused", error });
    },
  );
};

// A token a later hash brings is taken, and the host asked again with it.
window.addEventListener("hashchange", () => {
  const taken = take();
  if (taken.fresh) {
    client.setToken(taken.token);
    ask();
  }
});
ask();
