// Motion that ends and stops, read from the source (no browser):
// - every CSS animation and transition is switched off for people who ask for less motion, and the only endless
//   animation (the ring round the stick while the first-run card is up) ends with that card;
// - the 2D ambience behind the calm screen is still under reduced motion and stops while the page is hidden;
// - the scene's loop stops while the page is hidden and on Zapli's pause, and starts again when it is visible.
//   node dev/check-motion.mjs

import { page, report } from "./page.mjs";

const { css, script } = page();
const problems = [];
let checks = 0;
const expect = (ok, what) => {
  checks++;
  if (!ok) problems.push(what);
};

const reduce = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
expect(reduce.length > 0, "no reduced-motion block in the style sheet");
const animated = [...css.matchAll(/([^{}\n]+)\{[^}]*\banimation:\s*(\w+)/g)].map((m) => ({
  sel: m[1].trim(),
  name: m[2],
}));
for (const { sel, name } of animated) {
  if (sel.startsWith("@") || name === "none") continue;
  expect(reduce.includes(sel), `the animation "${name}" on "${sel}" is not switched off for reduced motion`);
}
for (const m of css.matchAll(/([^{}\n]+)\{[^}]*\banimation:[^;}]*\binfinite\b/g)) {
  const sel = m[1].trim();
  expect(sel.startsWith(".tipon "), `"${sel}" animates for ever outside the first-run card`);
}
expect(
  /function tipOff\(\)[^\n]*body\.classList\.remove\('tipon'\)/.test(script),
  "the first-run card does not end its ring animation",
);
expect(/addEventListener\('pointerdown', tipOff/.test(script), "a touch does not close the first-run card");

// the 2D ambience of the calm screen
expect(
  /const still = matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/.test(script),
  "the ambience ignores reduced motion",
);
expect(
  /const onShow = \(\) => \{ cancelAnimationFrame\(id\); id = 0; if \(!document\.hidden && !still\)/.test(script) &&
    /document\.addEventListener\('visibilitychange', onShow\)/.test(script),
  "the ambience does not stop while hidden",
);
// it also shows while the GPU is asked again, so it must end, with its listeners, when the scene takes over
expect(
  /ambEnd = \(\) => \{ cancelAnimationFrame\(id\); id = 0; removeEventListener\('resize', onSize\); document\.removeEventListener\('visibilitychange', onShow\);/.test(
    script,
  ),
  "the ambience cannot be stopped",
);
expect(
  /if \(d\) \{ adapter = a; device = d;[^\n]*ambEnd\?\.\(\)/.test(script),
  "the ambience goes on drawing once the scene has its GPU",
);

// the scene's loop
expect(
  /visibilitychange', \(\) => \(document\.hidden \? stopLoop\(\) : runLoop\(\)\)\)/.test(script),
  "the scene's loop does not stop while hidden",
);
expect(/zapli\?\.app\?\.on\?\.\('pause', stopLoop\)/.test(script), "the scene's loop does not stop on Zapli's pause");
expect(/AC\.suspend\(\)/.test(script), "the sound does not pause while hidden");

report("check-motion", problems, `${checks} checks, ${animated.length} animated rules`);
