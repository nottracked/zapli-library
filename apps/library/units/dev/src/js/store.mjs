// The app's data. Inside Zapli the favourite pairs and the recent conversions are the app's own records (`favorite`
// and `recent`), so Zapli's backups keep them and the user's AI can read them; the settings and what is on each
// category's screen are in zapli.data.kv. In a plain browser (a preview) the same calls run on this browser's
// storage, which starts with a few made-up favourites, and on memory when the browser keeps nothing.

import { sampleFavorites, sampleRecents } from "./sample.mjs";
import { systemOf } from "./regions.mjs";

const PREVIEW_KEY = "units-v1";
export const MAX_RECENTS = 12;
export const MAX_FAVORITES = 40;

/** Settings the user has not touched yet. */
export const DEFAULT_SETTINGS = {
  lang: "auto",
  numberStyle: "auto",
  sig: 6,
  sci: true,
  system: "auto",
  vibration: true,
  sound: false,
};

/** The everyday system for quick pairs: the user's choice, else the phone's region. */
export function systemFor(settings, phone) {
  return settings.system && settings.system !== "auto" ? settings.system : systemOf(phone);
}

const samePair = (r, cat, from, to) => r.category === cat && r.fromUnit === from && r.toUnit === to;

export class Store {
  constructor() {
    this.live = false;
    this.zapli = null;
    this.storage = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.state = { cat: "", pairs: {}, text: {}, carried: {} };
    this.favorites = [];
    this.recents = [];
    this.listeners = new Set();
    this.preview = null;
    this.earlier = null;
    this.scheduled = false;
  }

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tells the screens once per frame that something changed. */
  changed() {
    if (this.scheduled) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      for (const listener of this.listeners) listener();
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  /** Starts the store: inside Zapli on the app's records and key-value store, else on `storage` (or memory). */
  async open({ zapli = null, storage = null, sample = true } = {}) {
    if (zapli) {
      this.zapli = zapli;
      try {
        await zapli.ready;
        this.live = Boolean(zapli.data && zapli.supports && zapli.supports("data.entities"));
      } catch {
        this.live = false;
      }
    }
    if (!this.live) return this.openPreview(storage, sample);
    this.readEarlier(storage);
    let settings = null;
    let state = null;
    try {
      settings = await this.zapli.data.kv.get("settings");
      state = await this.zapli.data.kv.get("state");
    } catch {
      settings = null;
    }
    this.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    this.state = { ...this.state, ...(state || {}) };
    await Promise.all([
      this.watch("favorite", { sort: ["position"], limit: MAX_FAVORITES }, (items) => (this.favorites = items)),
      this.watch("recent", { sort: ["-usedAt"], limit: MAX_RECENTS * 2 }, (items) => (this.recents = items)),
    ]);
  }

  watch(entity, options, set) {
    return new Promise((resolve) => {
      let first = true;
      this.zapli.data.watch(entity, options, (items) => {
        set(items || []);
        this.changed();
        if (first) {
          first = false;
          resolve();
        }
      });
    });
  }

  // This copy can contain sample conversions. Never merge it into the current records automatically.
  readEarlier(storage) {
    this.earlier = null;
    try {
      const old = JSON.parse(storage?.getItem(PREVIEW_KEY) || "null");
      if (!old || !this.live) return;
      const rows = (items, max) =>
        Array.isArray(items)
          ? items
              .filter(
                (r) =>
                  r && typeof r.category === "string" && typeof r.fromUnit === "string" && typeof r.toUnit === "string",
              )
              .slice(0, max)
          : [];
      const favorites = rows(old.favorites, MAX_FAVORITES);
      const recents = rows(old.recents, MAX_RECENTS * 2);
      const inputs = rows(
        Object.entries(old.state?.pairs || {})
          .map(([category, pair]) => ({
            category,
            fromUnit: pair?.[0],
            toUnit: pair?.[1],
            input: old.state?.text?.[category],
          }))
          .filter((item) => typeof item.input === "string" && item.input.length),
        MAX_FAVORITES,
      );
      if (favorites.length || recents.length || inputs.length) this.earlier = { favorites, recents, inputs };
    } catch {
      // Unavailable storage must not stop live conversions.
    }
  }

  openPreview(storage, sample) {
    this.storage = storage;
    let saved = null;
    try {
      saved = storage ? JSON.parse(storage.getItem(PREVIEW_KEY) || "null") : null;
    } catch {
      saved = null;
    }
    const first = !saved;
    saved = saved || {};
    this.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
    this.state = { ...this.state, ...(saved.state || {}) };
    this.preview = {
      favorites: Array.isArray(saved.favorites) ? saved.favorites : first && sample ? sampleFavorites() : [],
      recents: Array.isArray(saved.recents) ? saved.recents : first && sample ? sampleRecents() : [],
      next: Number.isInteger(saved.next) ? saved.next : 100,
    };
    this.syncPreview();
  }

  syncPreview() {
    const p = this.preview;
    this.favorites = [...p.favorites].sort((a, b) => (a.position || 0) - (b.position || 0));
    this.recents = [...p.recents].sort((a, b) => (a.usedAt < b.usedAt ? 1 : a.usedAt > b.usedAt ? -1 : 0));
    if (this.storage) {
      try {
        this.storage.setItem(
          PREVIEW_KEY,
          JSON.stringify({
            settings: this.settings,
            state: this.state,
            favorites: p.favorites,
            recents: p.recents,
            next: p.next,
          }),
        );
      } catch {
        // A full or blocked storage: the preview keeps working from memory.
      }
    }
    this.changed();
  }

  previewId(prefix) {
    this.preview.next += 1;
    return prefix + this.preview.next;
  }

  // ---------------------------------------------------------------- settings and the screens' state

  async saveSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    if (this.live) await this.zapli.data.kv.set("settings", this.settings);
    else if (this.preview) this.syncPreview();
    this.changed();
  }

  /** Keeps what is on the screens (every change, so a rotation or a closed app finds it again). */
  async saveState(patch) {
    this.state = { ...this.state, ...patch };
    if (this.live) {
      try {
        await this.zapli.data.kv.set("state", this.state);
      } catch {
        // The next change tries again.
      }
    } else if (this.preview) this.syncPreview();
  }

  // ---------------------------------------------------------------- favourite pairs

  favorite(cat, from, to) {
    return this.favorites.find((r) => samePair(r, cat, from, to)) || null;
  }

  async addFavorite(cat, from, to) {
    if (this.favorite(cat, from, to) || this.favorites.length >= MAX_FAVORITES) return null;
    const position = this.favorites.reduce((m, r) => Math.max(m, r.position || 0), 0) + 1;
    const values = { category: cat, fromUnit: from, toUnit: to, position };
    if (this.live) {
      const added = await this.zapli.data.add("favorite", values);
      return typeof added === "string" ? added : added && added.id;
    }
    const id = this.previewId("f");
    this.preview.favorites.push({ id, ...values });
    this.syncPreview();
    return id;
  }

  /** Removes a favourite; resolves its values, so Undo can add it back in its place. */
  async removeFavorite(id) {
    const record = this.favorites.find((r) => r.id === id);
    if (!record) return null;
    const kept = {
      category: record.category,
      fromUnit: record.fromUnit,
      toUnit: record.toUnit,
      position: record.position,
    };
    if (this.live) await this.zapli.data.remove("favorite", id);
    else {
      this.preview.favorites = this.preview.favorites.filter((r) => r.id !== id);
      this.syncPreview();
    }
    return kept;
  }

  async restoreFavorite(values) {
    if (!values || this.favorite(values.category, values.fromUnit, values.toUnit)) return;
    if (this.live) await this.zapli.data.add("favorite", values);
    else {
      this.preview.favorites.push({ id: this.previewId("f"), ...values });
      this.syncPreview();
    }
  }

  // ---------------------------------------------------------------- recent conversions

  /** Keeps a conversion among the recent ones (the newest first, at most MAX_RECENTS). */
  async touchRecent(cat, from, to, input, usedAt) {
    const before = [...this.recents].sort((a, b) => (a.usedAt < b.usedAt ? 1 : -1));
    const known = this.recents.find((r) => samePair(r, cat, from, to));
    const values = { category: cat, fromUnit: from, toUnit: to, input: String(input || "").slice(0, 40), usedAt };
    if (known) {
      if (known.input === values.input && known.usedAt === usedAt) return;
      if (this.live) await this.zapli.data.update("recent", known.id, { input: values.input, usedAt });
      else Object.assign(this.preview.recents.find((r) => r.id === known.id) || {}, { input: values.input, usedAt });
    } else if (this.live) await this.zapli.data.add("recent", values);
    else this.preview.recents.push({ id: this.previewId("r"), ...values });
    if (!this.live) this.syncPreview();
    const extra = before.filter((r) => r !== known).slice(MAX_RECENTS - 1);
    for (const old of extra) await this.removeRecent(old.id);
  }

  async removeRecent(id) {
    const record = this.recents.find((r) => r.id === id);
    if (!record) return null;
    if (this.live) await this.zapli.data.remove("recent", id);
    else {
      this.preview.recents = this.preview.recents.filter((r) => r.id !== id);
      this.syncPreview();
    }
    const { id: _, ...values } = record;
    return values;
  }

  /** Clears the recent conversions; resolves their values for Undo. */
  async clearRecents() {
    const all = [];
    for (const record of [...this.recents]) all.push(await this.removeRecent(record.id));
    return all.filter(Boolean);
  }

  async restoreRecents(list) {
    for (const values of list) {
      if (this.live) await this.zapli.data.add("recent", values);
      else this.preview.recents.push({ id: this.previewId("r"), ...values });
    }
    if (!this.live) this.syncPreview();
  }
}

export const store = new Store();
