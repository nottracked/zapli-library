// Small effects for the word games: letters that fly from where they were made to where they belong, a burst of
// light behind what they filled, and a short highlight. Nothing here blocks input or waits for the player: every
// element is out of the way of touches and removes itself when its animation ends. When the phone asks for reduced
// motion (or the browser cannot animate elements), nothing flies or bursts: each target is only lit for a moment.
// Everything moves by transform and opacity only, so a phone draws it without laying the page out again.

const NS = "http://www.w3.org/2000/svg";
// The side of the burst's rays canvas in pixels; the animation shows it at up to about 900 CSS pixels.
const RAYS_PX = 512;

export function createFx(layer) {
  const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const canAnimate = typeof Element !== "undefined" && typeof Element.prototype.animate === "function";

  /** Whether effects should stay still. */
  const still = () => !canAnimate || Boolean(motionQuery && motionQuery.matches);

  /** Lights an element for a moment (a class the style sheet draws without motion). */
  function flash(el, cls = "lit", ms = 650) {
    if (!el) return;
    el.classList.remove(cls);
    // Reading the size makes the browser apply the removal before the class comes back, so the effect restarts.
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), ms);
  }

  // Runs an animation on an element and removes the element when it ends (or soon after, in a page in the
  // background, which may never finish its animations).
  function play(el, frames, options) {
    const anim = el.animate(frames, { fill: "both", ...options });
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      el.remove();
    };
    anim.onfinish = end;
    anim.oncancel = end;
    window.setTimeout(end, (options.delay || 0) + options.duration + 400);
    return anim;
  }

  /**
   * Flies letters (their texts) from their boxes (`from`, one per letter) to a box each (`to` as a list) or all to
   * one box (`to` as one), one after another, and calls `land(i)` as letter i arrives (at once when still).
   * `light` makes a smaller, fading flight for lesser finds. Returns when the last one lands, in milliseconds.
   */
  function fly(letters, from, to, { land, light } = {}) {
    const arrive = (i) => {
      if (land) land(i);
    };
    if (!letters.length) return 0;
    if (still()) {
      letters.forEach((_, i) => arrive(i));
      return 0;
    }
    let last = 0;
    letters.forEach((text, i) => {
      const a = from[i] || from[from.length - 1];
      const b = Array.isArray(to) ? to[i] || to[to.length - 1] : to;
      if (!a || !b || !a.width || !b.width) {
        arrive(i);
        return;
      }
      const el = document.createElement("span");
      el.className = light ? "flyer light" : "flyer";
      el.textContent = text;
      el.style.left = `${a.left}px`;
      el.style.top = `${a.top}px`;
      el.style.width = `${a.width}px`;
      el.style.height = `${a.height}px`;
      // The phone's text size (--tz) would enlarge the letter beyond its box; the box sets the size.
      el.style.fontSize = `calc(${Math.round(a.height * 0.62)}px / var(--tz, 1))`;
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      // The comet's tail points back where the letter came from.
      el.style.setProperty("--tail", `${Math.round((Math.atan2(-dy, -dx) * 180) / Math.PI)}deg`);
      layer.appendChild(el);
      const end = light ? 0.35 : Math.max(0.4, Math.min(1.6, b.height / a.height));
      const delay = i * (light ? 40 : 60);
      const duration = light ? 420 : 520;
      // A lift and a turn on the way, as if tossed; it lands square.
      const tilt = i % 2 ? 9 : -9;
      const anim = el.animate(
        [
          { transform: "translate(0, 0) rotate(0deg) scale(1)", opacity: 1 },
          {
            transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 46}px) rotate(${tilt}deg) scale(${(1 + end) / 2 + 0.2})`,
            opacity: 1,
            offset: 0.45,
          },
          { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${end})`, opacity: light ? 0 : 1 },
        ],
        { duration, delay, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)", fill: "both" },
      );
      last = Math.max(last, delay + duration);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        el.remove();
        arrive(i);
      };
      anim.onfinish = finish;
      anim.oncancel = finish;
      // A page in the background may never finish its animations: land anyway.
      window.setTimeout(finish, delay + duration + 400);
    });
    return last;
  }

  /**
   * A burst of light behind a box (`rect`, in the page's coordinates) inside `host`: turning rays, a warm halo and
   * sparks thrown outward. `big` is the finish of a whole crossword. Drawn under `host`'s other content (css/app.css,
   * .burst), it takes no touch and is gone after about a second.
   */
  function burst(host, rect, { big = false } = {}) {
    if (still() || !host || !rect || !rect.width) return;
    const box = host.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 - box.left;
    const cy = rect.top + rect.height / 2 - box.top;
    const reach = Math.max(rect.width, rect.height) * (big ? 0.9 : 1.1) + (big ? 160 : 110);
    const wrap = document.createElement("span");
    wrap.className = big ? "burst big" : "burst";
    wrap.style.left = `${cx}px`;
    wrap.style.top = `${cy}px`;
    // The rays are drawn once on a small canvas, which the animation grows and turns: a canvas is not painted again
    // as it changes size, where rays drawn as shapes at their full size took a phone tens of milliseconds a find.
    const rays = document.createElement("canvas");
    rays.className = "rays";
    rays.width = rays.height = RAYS_PX;
    const g = typeof rays.getContext === "function" ? rays.getContext("2d") : null;
    if (g) {
      const count = big ? 20 : 16;
      const w = 0.07;
      g.translate(RAYS_PX / 2, RAYS_PX / 2);
      g.scale(RAYS_PX / 100, RAYS_PX / 100);
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 50);
      light.addColorStop(0.08, "rgba(255, 211, 107, 0)");
      light.addColorStop(0.24, "rgba(255, 200, 90, 0.55)");
      light.addColorStop(0.6, "rgba(255, 200, 90, 0.2)");
      light.addColorStop(1, "rgba(255, 200, 90, 0)");
      g.fillStyle = light;
      for (let k = 0; k < count; k++) {
        const a = (k / count) * 2 * Math.PI;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(50 * Math.cos(a - w), 50 * Math.sin(a - w));
        g.lineTo(50 * Math.cos(a + w), 50 * Math.sin(a + w));
        g.closePath();
        g.fill();
      }
    }
    rays.style.width = rays.style.height = `${reach * 2}px`;
    rays.style.left = rays.style.top = `${-reach}px`;
    const halo = document.createElement("span");
    halo.className = "halo";
    halo.style.width = `${rect.width + 56}px`;
    halo.style.height = `${rect.height + 56}px`;
    halo.style.left = `${-(rect.width + 56) / 2}px`;
    halo.style.top = `${-(rect.height + 56) / 2}px`;
    wrap.append(rays, halo);
    host.appendChild(wrap);
    const duration = big ? 1500 : 1100;
    rays.animate(
      [
        { transform: "scale(0.25) rotate(0deg)", opacity: 0 },
        { transform: "scale(0.85) rotate(8deg)", opacity: 1, offset: 0.3 },
        { transform: "scale(1.05) rotate(22deg)", opacity: 0 },
      ],
      { duration, easing: "ease-out", fill: "both" },
    );
    halo.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], {
      duration: duration * 0.85,
      easing: "ease-out",
      fill: "both",
    });
    play(wrap, [{ opacity: 1 }, { opacity: 1 }], { duration });
    // Sparks: thrown out from the box's edge on an even spread with a little chance in it, then they fade.
    const sparks = big ? 28 : 12;
    for (let k = 0; k < sparks; k++) {
      const s = document.createElementNS(NS, "svg");
      s.setAttribute("viewBox", "0 0 16 16");
      s.setAttribute("class", k % 3 ? "spark" : "spark warm");
      const use = document.createElementNS(NS, "use");
      use.setAttribute("href", "#i-spark");
      s.appendChild(use);
      s.style.left = `${cx}px`;
      s.style.top = `${cy}px`;
      host.appendChild(s);
      const ang = (k / sparks) * 2 * Math.PI + (Math.random() - 0.5) * 0.5;
      const start = Math.min(rect.width, rect.height) / 2 + Math.abs(Math.cos(ang)) * (rect.width - rect.height) / 2;
      const far = start + (big ? 70 : 40) + Math.random() * (big ? 120 : 50);
      const x0 = Math.cos(ang) * start;
      const y0 = Math.sin(ang) * start;
      const x1 = Math.cos(ang) * far;
      const y1 = Math.sin(ang) * far + (big ? 30 : 10);
      const size = 0.6 + Math.random() * (big ? 0.9 : 0.6);
      play(
        s,
        [
          { transform: `translate(${x0}px, ${y0}px) scale(0) rotate(0deg)`, opacity: 1 },
          { transform: `translate(${(x0 + x1) / 2}px, ${(y0 + y1) / 2 - 8}px) scale(${size}) rotate(45deg)`, opacity: 1, offset: 0.4 },
          { transform: `translate(${x1}px, ${y1}px) scale(0.2) rotate(110deg)`, opacity: 0 },
        ],
        { duration: (big ? 1100 : 800) + Math.random() * 300, delay: (big ? 0 : 80) + Math.random() * 120, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
      );
    }
  }

  return { fly, flash, burst, still };
}
