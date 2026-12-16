// Shared pieces of the screens: building elements, buttons, the message bar with Undo, and sheets and questions as
// modal <dialog>s (the phone's Back closes an open dialog first; a dialog scrolls by itself and stays inside the
// safe area).

import { icon } from "./icons.mjs";

/** What every screen reads: the language, the number locale, the store, navigation. Filled in by app.mjs at start. */
export const ctx = {
  lang: "en",
  locale: "en",
  numberLocale: "en",
  t: (key) => key,
  store: null,
  go: () => {},
  back: () => {},
  zapli: null,
  version: "",
};

export function exitButton(save) {
  const z = ctx.zapli;
  if (!z?.supports?.("app.close") || typeof z.app?.close !== "function") return null;
  let waiting = false;
  const leave = button(
    t("exit"),
    async () => {
      if (waiting || leave.disabled) return;
      waiting = true;
      try {
        // Finish the final save before the question so Exit always uses a fresh tap.
        const saved = await save?.();
        if (document.hidden || leave.isConnected === false) return;
        if (saved === false) return snack(t("saveFailed"));
        if (!(await window.confirmToolExit()) || leave.isConnected === false) return;
        leave.disabled = true;
        await z.app.close();
      } catch {
        leave.disabled = false;
        snack(t("exitFailed"));
      } finally {
        waiting = false;
      }
    },
    "icon",
    { iconName: "exit" },
  );
  leave.setAttribute("data-zapli-exit", "");
  return leave;
}

export const t = (key, values) => ctx.t(key, values);

/**
 * An element: h("button", {class: "x", onClick: fn, "aria-label": "…"}, child, …). `text` sets the text; attributes
 * with null, undefined or false are left out; children may be strings, nodes, arrays or null.
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "text") el.textContent = value;
    else if (key === "class") el.className = value;
    else if (key.startsWith("on") && typeof value === "function")
      el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "value") el.value = value;
    else if (key === "checked") el.checked = Boolean(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
}

/** A button with an optional icon; `kind` is filled, tonal, outlined, text or icon (an icon-only button gets `label`). */
export function button(label, onClick, kind = "filled", { iconName, id, disabled, extraClass, pressed } = {}) {
  const iconOnly = kind === "icon";
  return h(
    "button",
    {
      type: "button",
      id,
      class: `btn ${kind}${extraClass ? " " + extraClass : ""}`,
      onClick,
      disabled,
      "aria-label": iconOnly ? label : null,
      "aria-pressed": pressed === undefined ? null : String(Boolean(pressed)),
      title: iconOnly ? label : null,
    },
    iconName ? icon(iconName) : null,
    iconOnly ? null : h("span", { class: "btn-label", text: label }),
  );
}

/** A chip that is on or off (tip buttons, split ways); `label` names it for screen readers when its text is short. */
export function chip(text, on, onClick, { label, extraClass } = {}) {
  return h("button", {
    type: "button",
    class: "chip" + (on ? " on" : "") + (extraClass ? " " + extraClass : ""),
    "aria-pressed": String(Boolean(on)),
    "aria-label": label || null,
    onClick,
    text,
  });
}

// ---------------------------------------------------------------- message bar

/** The bar lives in the top open dialog while there is one, so it is never hidden under the dialog. */
function placeSnack(bar) {
  const open = document.querySelectorAll("dialog[open]");
  const host = open.length ? open[open.length - 1] : document.body;
  if (bar.parentElement !== host) host.appendChild(bar);
}

// What ends a message: a tap, a key or typing anywhere but on the message's own buttons. Tab and the modifier keys
// pass, so the keyboard can still reach Undo.
const NEXT_ACTION = ["pointerdown", "mousedown", "keydown", "input"];
const PASSING_KEYS = new Set(["Tab", "Shift", "Control", "Alt", "Meta"]);

function endOnNextAction(event) {
  const bar = document.getElementById("snackbar");
  if (bar && event.target instanceof Node && bar.contains(event.target)) return;
  if (event.type === "keydown" && PASSING_KEYS.has(event.key)) return;
  hideSnack();
}

/**
 * A message at the bottom of the screen, with an optional button (Undo). It ends at the next action (a tap, a key
 * or typing anywhere else, the next message, its own button), so it never stays over what the user is working
 * with; a tap on the message's text reaches what lies under it. Never an empty bar.
 */
export function snack(text, action) {
  const bar = document.getElementById("snackbar");
  if (!bar || !text) return;
  placeSnack(bar);
  bar.textContent = "";
  bar.appendChild(h("span", { class: "snack-text", text }));
  if (action) {
    bar.appendChild(
      h("button", {
        type: "button",
        class: "snack-action",
        text: action.label,
        onClick: () => {
          hideSnack();
          action.run();
        },
      }),
    );
  }
  bar.appendChild(
    h(
      "button",
      {
        type: "button",
        class: "snack-close",
        "aria-label": t("closeMessage"),
        title: t("closeMessage"),
        onClick: hideSnack,
      },
      icon("close"),
    ),
  );
  bar.classList.add("on");
  for (const type of NEXT_ACTION) document.addEventListener(type, endOnNextAction, true);
}

export function hideSnack() {
  for (const type of NEXT_ACTION) document.removeEventListener(type, endOnNextAction, true);
  const bar = document.getElementById("snackbar");
  if (!bar) return;
  bar.classList.remove("on");
  bar.textContent = "";
}

// ---------------------------------------------------------------- dialogs

/**
 * A modal dialog: `build(close)` returns its content. `sheet` rises from the bottom. Returns a promise of the value
 * `close` was called with (undefined when Back or the scrim closed it).
 */
export function dialog(build, { sheet = false, label = "", extraClass = "" } = {}) {
  return new Promise((resolve) => {
    const el = h("dialog", {
      class: "dialog" + (sheet ? " sheet" : "") + (extraClass ? " " + extraClass : ""),
      "aria-label": label || null,
    });
    let result;
    const close = (value) => {
      result = value;
      if (el.open) el.close();
    };
    const body = h("div", { class: "dialog-body" });
    el.appendChild(body);
    append(body, [build(close)]);
    el.addEventListener("close", () => {
      const bar = document.getElementById("snackbar");
      if (bar && el.contains(bar)) {
        el.removeChild(bar);
        document.body.appendChild(bar);
      }
      el.remove();
      resolve(result);
    });
    el.addEventListener("click", (e) => {
      if (e.target === el) close();
    });
    document.body.appendChild(el);
    el.showModal();
    const focus = el.querySelector("[autofocus]");
    if (focus) focus.focus();
  });
}

/** A yes/no question; resolves true for the confirming button. */
export function confirmDialog({ title, body, yes, no, danger = false }) {
  return dialog(
    (close) =>
      h(
        "div",
        { class: "ask" },
        h("h2", { class: "ask-title", text: title }),
        body ? h("p", { class: "ask-body", text: body }) : null,
        h(
          "div",
          { class: "ask-buttons" },
          button(no || t("cancel"), () => close(false), "text"),
          button(yes, () => close(true), danger ? "filled danger" : "filled"),
        ),
      ),
    { label: title },
  ).then(Boolean);
}

/** A screen's header: Back, the title, and buttons at the end. */
export function topBar({ title, onBack, actions = [], titleClass = "" }) {
  return h(
    "header",
    { class: "topbar" },
    onBack ? button(t("back"), onBack, "icon", { iconName: "back" }) : null,
    h("h1", { class: "topbar-title" + (titleClass ? " " + titleClass : ""), text: title }),
    h("div", { class: "topbar-actions" }, actions),
  );
}

/** A section heading with an optional line under it. */
export function section(title, ...children) {
  return h("section", { class: "section" }, h("h2", { class: "section-title", text: title }), children);
}

/**
 * A settings row that is one switch: the whole row is the control (a large target), and the title and help it shows
 * are what a screen reader says. `id` keeps the focus on it when the screen is drawn again.
 */
export function switchRow(label, checked, onChange, help, id) {
  const row = h(
    "button",
    {
      type: "button",
      id,
      role: "switch",
      class: "row switch-row",
      "aria-checked": String(Boolean(checked)),
      onClick: () => {
        const on = row.getAttribute("aria-checked") !== "true";
        row.setAttribute("aria-checked", String(on));
        onChange(on);
      },
    },
    h(
      "span",
      { class: "row-text" },
      h("span", { class: "row-title", text: label }),
      help ? h("span", { class: "row-help", text: help }) : null,
    ),
    h("span", { class: "switch", "aria-hidden": "true" }),
  );
  return row;
}
