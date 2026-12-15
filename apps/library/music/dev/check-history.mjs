import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const routeCode = html.slice(html.indexOf("function route()"), html.indexOf("let underlay ="));
const stack = [{ d: 0, hash: "#/albums" }];
const context = {
  tab: "albums",
  render() {},
  location: {
    get hash() {
      return stack.at(-1).hash;
    },
  },
  history: {
    get state() {
      return stack.at(-1);
    },
    pushState(state, title, hash) {
      stack.push({ ...state, hash });
    },
    replaceState(state, title, hash) {
      stack[stack.length - 1] = { ...state, hash };
    },
    back() {
      stack.pop();
    },
  },
};
const { route, go, back } = runInNewContext(routeCode + "\n({route, go, back})", context);
assert.equal(stack.length, 1);
go("album/night%20sky");
assert.equal(route().key, "night sky");
go("now");
go("queue");
for (const name of ["now", "album", "albums"]) {
  back();
  assert.equal(route().name, name);
}
back();
assert.equal(stack.length, 1);
assert.equal(route().name, "albums");
console.log("Music Player history checked");
