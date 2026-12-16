// The page against its listing and the library's rules, read from the source (no browser):
// - the manifest and the listing name the same id and licence; no permission, no host, no mandatory WebGPU;
// - the original's MIT notice, its copyright line and the visible credit line are kept;
// - every element the script looks up exists; every button and the stick have a name in all languages;
// - touch targets of at least 48 px;
// - a phone on its side: the menu keeps 24 px above the title, the short-window sizes come after the rules they
//   replace (so they apply), closed panels take no room there, iOS does not enlarge text on its own, a panel opens at
//   its top, and the first-run card's foot line, the auto-dive hint and a toast keep clear of the controls.
//   node dev/check-page.mjs

import { page, report } from "./page.mjs";

const { manifest, listing, header, markup, script, css, TX } = page();
const problems = [];
let checks = 0;
const expect = (ok, what) => {
  checks++;
  if (!ok) problems.push(what);
};

// manifest and listing
const app = manifest.app;
expect(app.id === "library/abyssal-garden", `app.id is ${app.id}`);
expect(listing.id === app.id, `listing id ${listing.id} differs from app.id ${app.id}`);
expect(app.license === listing.license, `app.license ${app.license} differs from the listing's ${listing.license}`);
expect(app.name === listing.title, `app.name ${app.name} differs from the listing's title ${listing.title}`);
expect(/^\d+\.\d+\.\d+$/.test(app.version), `app.version ${app.version} is not a version`);
expect(!manifest.permissions || Object.keys(manifest.permissions).length === 0, "the manifest asks for permissions");
expect(!manifest.web?.needs?.length, "the light path needs no graphics capability declared");
expect(
  markup.includes("id=light") && script.includes("function lightReef()") && script.includes("function fullReef()"),
  "a renderer is missing",
);
expect(markup.includes("id=upgrade data-t=upgrade"), "no path from the light reef back to WebGPU");
expect(manifest.web?.orientation === "landscape", "web.orientation is not landscape");
expect(listing.summary.length <= 80, `the summary has ${listing.summary.length} characters`);
expect(
  !/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/.test(script),
  "the script calls a network API",
);

// the original's notice and credit, kept as the MIT licence asks
expect(
  header.includes("MIT License\n\nCopyright (c) 2026 Maksymilian Dendura\n"),
  "the MIT notice's copyright line is missing",
);
expect(
  header.includes(
    "The above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.",
  ),
  "the MIT permission notice is not intact",
);
expect(header.includes("https://github.com/Noniv/abyssal-garden"), "the header does not name the original's home");
expect(
  markup.includes("<p id=f>Abyssal Garden by Maksymilian Dendura · MIT licence · github.com/Noniv/abyssal-garden</p>"),
  "the credit line on the menu is missing or changed",
);
expect(listing.description.includes("Maksymilian Dendura"), "the listing does not credit the original author");
expect(
  listing.description.includes("github.com/Noniv/abyssal-garden"),
  "the listing does not name the original's home",
);

// every element the script looks up exists
const ids = new Set([...markup.matchAll(/\sid="?([\w-]+)"?/g)].map((m) => m[1]));
const looked = new Set([...script.matchAll(/(?:\$|getElementById)\('([\w-]+)'\)/g)].map((m) => m[1]));
for (const id of looked) expect(ids.has(id), `the script looks up #${id}, which the page does not have`);

// every button and the stick have a name, in all languages
const named = (attrs, inner) => {
  const a = attrs.match(/data-a=([A-Za-z_]+)/);
  if (a) return Object.values(TX).every((table) => a[1] in table) ? "" : `data-a=${a[1]} has no text`;
  const by = attrs.match(/aria-labelledby="([^"]+)"/);
  if (by) {
    const missing = by[1].split(/\s+/).filter((id) => !ids.has(id));
    return missing.length ? `aria-labelledby names missing #${missing.join(", #")}` : "";
  }
  if (/aria-label=/.test(attrs)) return "";
  const t = `${attrs} ${inner}`.match(/data-t=([A-Za-z_]+)/);
  if (t) return Object.values(TX).every((table) => t[1] in table) ? "" : `data-t=${t[1]} has no text`;
  return inner.replace(/<[^>]*>/g, "").trim() ? "" : "no name";
};
let buttons = 0;
for (const m of markup.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
  buttons++;
  const why = named(m[1], m[2]);
  expect(!why, `button <button${m[1]}>: ${why}`);
}
for (const m of markup.matchAll(/<(\w+)([^>]*role=img[^>]*)>/g)) {
  const why = named(m[2], "");
  expect(!why, `<${m[1]}${m[2]}> (an image role): ${why}`);
}
for (const m of markup.matchAll(/<button([^>]*data-l=(\w+)[^>]*)>/g)) {
  expect(new RegExp(`lang=${m[2]}\\b`).test(m[1]), `the ${m[2]} language button has no lang attribute`);
}

// the calm screen (no WebGPU or Canvas) is never a dead end: a Try again button of its own, named in all languages
expect(
  /<div id=fb[^>]*>(?:(?!<\/div>)[\s\S])*<button id=fr data-t=retry>/.test(markup),
  "the calm screen has no Try again button (#fr, data-t=retry)",
);

// a rule of the style sheet by its selector, and a px size in it
const rule = (selector) => {
  const at = css.indexOf(`\n${selector} {`);
  if (at < 0) return null;
  return css.slice(at, css.indexOf("}", at));
};
const px = (block, prop) => {
  const m = block && block.match(new RegExp(`(?:^|[;{\\s])${prop}:\\s*(\\d+)px`));
  return m ? Number(m[1]) : null;
};

// a phone on its side (a short window, or held upright with the page turned)
const SHORT = "@media (max-height: 30em), (orientation: portrait) and (pointer: coarse) and (max-width: 30em) {";
const sizesAt = css.indexOf(`${SHORT}\n  h1 { font-size: 2.6em; }`);
expect(sizesAt >= 0, "no short-window sizes for a phone on its side and for the turned page");
for (const sel of ["h1", "#m", "#g", "#d", "#h", "#fb"]) {
  const last = css.lastIndexOf(`\n${sel} {`);
  expect(
    last < 0 || last < sizesAt,
    `the short-window sizes come before the rule "${sel} {", which sets the same properties and wins`,
  );
}
expect(
  /\n#m \{[^}]*padding: calc\(env\(safe-area-inset-top\) \+ 24px\)/.test(css),
  "the menu does not keep 24 px above the title",
);
expect(
  css.includes(`${SHORT}\n  body:not([data-p=s]) #ps, body:not([data-p=l]) #pl { display: none; }`),
  "a closed panel still takes room in a short window",
);
expect(
  css.includes("@supports (-webkit-touch-callout: none) { html { -webkit-text-size-adjust: 100%; } }"),
  "iOS may enlarge the menu's text on its own (no -webkit-text-size-adjust: 100%)",
);
expect(/const panel = [^\n]*\$\('m'\)\.scrollTop = 0/.test(script), "a panel does not open at its top");
const CLEAR = "max(env(safe-area-inset-left) + 158px, env(safe-area-inset-right) + 184px)";
for (const sel of ["#tip #tpg", "#hint"]) {
  expect(rule(sel)?.includes(CLEAR), `${sel} does not keep between the stick and the hold buttons`);
}
expect(/max-width:[^;]*- 372px\)\)/.test(rule("#toast") || ""), "a toast does not keep clear of the round buttons");
expect(css.includes(".g:has(#toast.on) #ab { opacity: 0; }"), "the auto-dive badge does not step aside for a toast");

// touch targets: px sizes in the style sheet
const base = rule("button");
expect(px(base, "min-height") >= 48, `buttons are at least ${px(base, "min-height")} px high, not 48`);
for (const [sel, props] of [
  ["#t button", ["width", "height"]],
  ["#v button", ["width", "height"]],
  ["#stk", ["width", "height"]],
]) {
  const block = rule(sel);
  for (const p of props) expect(px(block, p) >= 48, `${sel} ${p} is ${px(block, p)} px, under 48`);
}

report("check-page", problems, `${checks} checks, ${buttons} buttons, ${looked.size} looked-up ids`);
