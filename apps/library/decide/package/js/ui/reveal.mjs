// Short reveals made of page elements: numbers whose digits roll into place like an odometer's wheels, and names
// dealt like cards from a deck. Both are already the result when they start (drawn before), both end within about
// a second, a tap ends them at once, and with less motion asked for they only fade in.

function later(fn, ms) {
  return window.setTimeout(fn, ms);
}

/**
 * Shows `texts` (numbers as written) in `el`, each digit on a reel that turns and stops in turn from left to
 * right; then the plain text. Returns { done (a promise), skip() }. `onStop()` sounds as each reel stops.
 */
export function rollDigits(el, texts, { calm = false, onStop = null, rnd = Math.random, ms = 900 } = {}) {
  const finalText = texts.join("  ");
  const timers = [];
  let finished = false;
  let resolve;
  const done = new Promise((r) => (resolve = r));
  function finish() {
    if (finished) return;
    finished = true;
    timers.forEach((t) => window.clearTimeout(t));
    el.textContent = finalText;
    el.classList.remove("rolling");
    resolve();
  }
  if (calm) {
    finish();
    fadeIn(el);
    return { done, skip() {} };
  }
  el.textContent = "";
  el.classList.add("rolling");
  const strips = [];
  let reels = 0;
  for (const t of texts) for (const ch of Array.from(t)) if (ch >= "0" && ch <= "9") reels++;
  const spread = (ms * 0.38) / Math.max(1, reels - 1);
  const turn = ms * 0.62;
  let j = 0;
  texts.forEach((t, n) => {
    const num = document.createElement("span");
    num.className = "odo";
    num.setAttribute("aria-hidden", "true");
    for (const ch of Array.from(t)) {
      if (ch < "0" || ch > "9") {
        const sep = document.createElement("span");
        sep.className = "odo-sep";
        sep.textContent = ch;
        num.appendChild(sep);
        continue;
      }
      const target = Number(ch);
      const start = Math.floor(rnd() * 10);
      const steps = 10 * (1 + (j % 2)) + ((target - start + 10) % 10);
      const digits = [];
      for (let i = 0; i <= steps; i++) digits.push(String((start + i) % 10));
      const reel = document.createElement("span");
      reel.className = "reel";
      const strip = document.createElement("span");
      strip.className = "strip";
      strip.textContent = digits.join("\n");
      const delay = Math.round(j * spread);
      strip.style.setProperty("--to", String(-steps));
      strip.style.setProperty("--turn", `${Math.round(turn)}ms`);
      strip.style.setProperty("--delay", `${delay}ms`);
      reel.appendChild(strip);
      num.appendChild(reel);
      strips.push(strip);
      if (onStop) timers.push(later(onStop, delay + turn * 0.9));
      j++;
    }
    if (n < texts.length - 1) {
      const gap = document.createElement("span");
      gap.className = "odo-gap";
      gap.textContent = "  ";
      num.appendChild(gap);
    }
    el.appendChild(num);
  });
  // Start the reels on the next frame, once they stand at their first digit.
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      for (const s of strips) s.classList.add("go");
    });
  });
  timers.push(later(finish, ms + 80));
  return { done, skip: finish };
}

/** A short fade for the calm version of a reveal (kept when less motion is asked for). */
export function fadeIn(el) {
  el.classList.remove("calm-in");
  void el.offsetWidth;
  el.classList.add("calm-in");
  later(() => el.classList.remove("calm-in"), 450);
}

/**
 * Deals `cards` (elements already in their places inside `box`) from a deck at the top of `box`: each flies to its
 * place with a turn, one after another in the order given, within about a second. Returns { skip() }.
 */
export function dealCards(box, cards, { calm = false, rnd = Math.random } = {}) {
  if (calm || !cards.length) {
    fadeIn(box);
    return { skip() {}, step: 0 };
  }
  const deck = box.getBoundingClientRect();
  const fromX = deck.left + deck.width / 2;
  const fromY = deck.top + 28;
  const step = Math.min(70, 640 / cards.length);
  cards.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty("--dx", `${Math.round(fromX - (r.left + r.width / 2))}px`);
    el.style.setProperty("--dy", `${Math.round(fromY - (r.top + r.height / 2))}px`);
    el.style.setProperty("--rot", `${Math.round((rnd() - 0.5) * 36)}deg`);
    el.style.setProperty("--d", `${Math.round(260 + i * step)}ms`);
    el.classList.add("dealt");
  });
  box.classList.add("dealing");
  let timer = 0;
  const end = () => {
    window.clearTimeout(timer);
    box.classList.remove("dealing");
    for (const el of cards) el.classList.remove("dealt");
  };
  timer = later(end, 260 + cards.length * step + 480);
  return { skip: end, step };
}
