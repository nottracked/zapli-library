// The app's data. Inside Zapli the saved bills and the remembered names are the app's own records (`bill` and
// `person`), so Zapli's backups keep them and the user's AI can read them; the settings and the bill on the screen
// are in zapli.data.kv. In a plain browser (a preview) the same calls run on this browser's storage, which starts
// with a few made-up bills, and on memory when the browser keeps nothing.

import { newDraft, normalize, readBill } from "./draft.mjs";
import { currencyOfRegion, regionOf, tipDefaults } from "./regions.mjs";
import { sampleBills, samplePeople } from "./sample.mjs";

const PREVIEW_KEY = "split-the-bill-v1";
const MAX_PEOPLE_KEPT = 200;

/** Settings the user has not touched yet; `seed` fills the rest from the phone's region at the first start. */
export const DEFAULT_SETTINGS = {
  lang: "auto",
  numberStyle: "auto",
  remember: true,
  people: 2,
};

/** The first start's settings from the phone's language tag: currency, tip buttons, tip, rounding. */
export function seed(settings, phoneTag) {
  if (settings.seeded) return settings;
  const region = regionOf(phoneTag);
  const tips = tipDefaults(region);
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    seeded: true,
    region,
    currency: settings.currency || currencyOfRegion(region),
    presets: settings.presets || tips.presets,
    tip: settings.tip ?? tips.tip,
    tipOn: settings.tipOn || tips.tipOn,
    rounding: settings.rounding || tips.rounding.mode,
    step: settings.step || tips.rounding.step,
  };
}

/** A name worth remembering: typed, not empty, at most 40 characters. */
function cleanName(name) {
  const text = String(name || "")
    .replace(/\s+/g, " ")
    .trim();
  return text && text.length <= 40 ? text : "";
}

export class Store {
  constructor() {
    this.live = false;
    this.zapli = null;
    this.storage = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.draft = null;
    this.pendingWrite = Promise.resolve();
    this.billRecords = [];
    this.people = [];
    this.listeners = new Set();
    this.preview = null;
    this.earlier = null;
    this.scheduled = false;
    this.what = new Set();
    // The saved bills and remembered names arrive after the bill is on the screen.
    this.recordsLoaded = false;
    this.records = Promise.resolve();
  }

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Tells the screens once per frame that something changed, and what: "records" (saved bills or names) or "all".
   */
  changed(what = "all") {
    this.what.add(what);
    if (this.scheduled) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      const changes = this.what;
      this.what = new Set();
      for (const listener of this.listeners) listener(changes);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  /**
   * Starts the store: inside Zapli on the app's records and key-value store, else on `storage` (the browser's
   * localStorage, or memory). `phone` is the phone's language tag for the first start's settings. Resolves once the
   * settings and the bill on the screen are read; the saved bills and names follow (`records`, `recordsLoaded`).
   */
  async open({ zapli = null, storage = null, phone = "en", sample = true } = {}) {
    if (zapli) {
      this.zapli = zapli;
      try {
        await zapli.ready;
        this.live = Boolean(zapli.data && zapli.supports && zapli.supports("data.entities"));
      } catch {
        this.live = false;
      }
    }
    if (!this.live) return this.openPreview(storage, phone, sample);
    this.readEarlier(storage, phone);
    let settings = {};
    let draft = null;
    try {
      // Both at once: each is a trip to the phone and back.
      const [kept, bill] = await Promise.all([this.zapli.data.kv.get("settings"), this.zapli.data.kv.get("draft")]);
      settings = kept || {};
      draft = bill;
    } catch {
      settings = {};
      draft = null;
    }
    this.settings = seed(settings, phone);
    if (!settings.seeded) this.writeSettings().catch(() => {});
    this.draft = normalize(draft, this.settings);
    this.records = Promise.all([
      this.watch("bill", { sort: ["-date"], limit: 1000 }, (items) => (this.billRecords = items)),
      this.watch("person", { sort: ["-uses"], limit: MAX_PEOPLE_KEPT }, (items) => (this.people = items)),
    ]).then(() => {
      this.recordsLoaded = true;
      this.changed("records");
    });
  }

  watch(entity, options, set) {
    return new Promise((resolve) => {
      let first = true;
      this.zapli.data.watch(entity, options, (items) => {
        set(items || []);
        this.changed("records");
        if (first) {
          first = false;
          resolve();
        }
      });
    });
  }

  // This copy can contain sample bills. Only show it on request, separate from the current bill.
  readEarlier(storage, phone) {
    this.earlier = null;
    try {
      const old = JSON.parse(storage?.getItem(PREVIEW_KEY) || "null");
      if (!old || !this.live) return;
      const settings = seed({ ...DEFAULT_SETTINGS, ...old.settings }, phone);
      const draft = old.draft ? normalize(old.draft, settings) : null;
      const bills = [];
      if (Array.isArray(old.bills)) {
        for (const record of old.bills.slice(0, 1000)) {
          try {
            if (record && typeof record === "object") bills.push(readBill(record, settings));
          } catch {
            // Damage to a single bill must not hide the rest.
          }
        }
      }
      const people = Array.isArray(old.people)
        ? old.people.filter((p) => p && typeof p.name === "string").slice(0, MAX_PEOPLE_KEPT)
        : [];
      if (draft || bills.length || people.length) this.earlier = { draft, bills, people };
    } catch {
      // Unavailable storage must not stop live calculations.
    }
  }

  openPreview(storage, phone, sample) {
    this.storage = storage;
    this.recordsLoaded = true;
    let saved = null;
    try {
      saved = storage ? JSON.parse(storage.getItem(PREVIEW_KEY) || "null") : null;
    } catch {
      saved = null;
    }
    const first = !saved;
    saved = saved || {};
    this.settings = seed(saved.settings || {}, phone);
    this.draft = normalize(saved.draft, this.settings);
    this.preview = {
      bills: Array.isArray(saved.bills) ? saved.bills : first && sample ? sampleBills() : [],
      people: Array.isArray(saved.people) ? saved.people : first && sample ? samplePeople() : [],
      next: Number.isInteger(saved.next) ? saved.next : 100,
    };
    this.syncPreview();
  }

  syncPreview() {
    let saved = false;
    const p = this.preview;
    this.billRecords = [...p.bills].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    this.people = [...p.people].sort((a, b) => (b.uses || 0) - (a.uses || 0));
    if (this.storage) {
      try {
        this.storage.setItem(
          PREVIEW_KEY,
          JSON.stringify({
            settings: this.settings,
            draft: this.draft,
            bills: p.bills,
            people: p.people,
            next: p.next,
          }),
        );
        saved = true;
      } catch {
        // A full or blocked storage: the preview keeps working from memory.
      }
    }
    this.changed();
    return saved;
  }

  previewId(prefix) {
    this.preview.next += 1;
    return prefix + this.preview.next;
  }

  // ---------------------------------------------------------------- settings and the bill on the screen

  // Finish older writes first so a slow autosave cannot overwrite a more recent bill.
  write(key, value) {
    const next = this.pendingWrite.then(() => this.zapli.data.kv.set(key, value));
    this.pendingWrite = next.catch(() => {});
    return next;
  }

  async writeSettings() {
    if (this.live) await this.write("settings", this.settings);
    else if (this.preview) this.syncPreview();
  }

  async saveSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    await this.writeSettings();
    this.changed();
  }

  /** Keeps the bill on the screen (every change, so a rotation or a closed app finds it again). */
  async saveDraft(draft) {
    this.draft = draft;
    if (this.live) {
      try {
        await this.write("draft", draft);
        return true;
      } catch {
        return false;
      }
    }
    return this.preview ? this.syncPreview() : false;
  }

  /** A new, empty bill with the remembered settings; returns the old one for Undo. */
  async freshDraft() {
    const old = this.draft;
    await this.saveDraft(newDraft(this.settings));
    return old;
  }

  // ---------------------------------------------------------------- saved bills

  get bills() {
    return this.billRecords.map((r) => readBill(r, this.settings));
  }

  bill(id) {
    const record = this.billRecords.find((r) => r.id === id);
    return record ? readBill(record, this.settings) : null;
  }

  /** Saves a bill record's values; resolves its id. */
  async addBill(values) {
    if (this.live) {
      const added = await this.zapli.data.add("bill", values);
      return typeof added === "string" ? added : added && added.id;
    }
    const id = this.previewId("b");
    this.preview.bills.push({ id, ...values });
    this.syncPreview();
    return id;
  }

  async updateBill(id, values) {
    if (this.live) {
      await this.zapli.data.update("bill", id, values);
      return;
    }
    const at = this.preview.bills.findIndex((b) => b.id === id);
    if (at >= 0) this.preview.bills[at] = { ...this.preview.bills[at], ...values };
    this.syncPreview();
  }

  /** Deletes a saved bill; resolves its values, so Undo can save it again. */
  async removeBill(id) {
    const record = this.billRecords.find((r) => r.id === id);
    if (!record) return null;
    const { id: _, ...values } = record;
    const kept = {
      name: values.name,
      date: values.date,
      currency: values.currency,
      total: values.total,
      people: values.people,
      details: values.details,
    };
    if (this.live) await this.zapli.data.remove("bill", id);
    else {
      this.preview.bills = this.preview.bills.filter((b) => b.id !== id);
      this.syncPreview();
    }
    return kept;
  }

  /** Deletes every saved bill; resolves their values for Undo. */
  async clearBills() {
    const all = [];
    for (const record of [...this.billRecords]) all.push(await this.removeBill(record.id));
    return all.filter(Boolean);
  }

  // ---------------------------------------------------------------- remembered names

  /** Names typed in a bill, remembered for the next one (when the user keeps "Remember names" on). */
  async rememberPeople(names, today) {
    if (this.settings.remember === false) return;
    const seen = new Set();
    for (const raw of names) {
      const name = cleanName(raw);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      const known = this.people.find((p) => String(p.name).toLowerCase() === name.toLowerCase());
      if (known) {
        const patch = { uses: (known.uses || 0) + 1, lastUsed: today };
        if (this.live) await this.zapli.data.update("person", known.id, patch);
        else Object.assign(this.preview.people.find((p) => p.id === known.id) || {}, patch);
      } else if (this.people.length < MAX_PEOPLE_KEPT) {
        const values = { name, uses: 1, lastUsed: today };
        if (this.live) await this.zapli.data.add("person", values);
        else this.preview.people.push({ id: this.previewId("n"), ...values });
      }
    }
    if (!this.live && this.preview) this.syncPreview();
  }

  async forgetPerson(id) {
    if (this.live) await this.zapli.data.remove("person", id);
    else {
      this.preview.people = this.preview.people.filter((p) => p.id !== id);
      this.syncPreview();
    }
  }

  async forgetAllPeople() {
    for (const person of [...this.people]) await this.forgetPerson(person.id);
  }

  /** Remembered names, most used first, without those already in the bill. */
  suggestions(taken) {
    const used = new Set(taken.map((n) => String(n || "").toLowerCase()));
    return this.people.map((p) => String(p.name || "")).filter((n) => n && !used.has(n.toLowerCase()));
  }
}

export const store = new Store();
