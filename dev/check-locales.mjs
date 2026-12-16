// Run with Node from any directory. The web apps also have their own checks for page text.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../apps/library/", import.meta.url);

function definition(name) {
  const dir = new URL(name + "/", root);
  for (const file of ["app.json", "package/manifest.json"]) {
    const path = new URL(file, dir);
    if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  }
  const html = readFileSync(new URL("index.html", dir), "utf8");
  const block = html.match(/<script\b[^>]*\btype=["']application\/zapli\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(block, name + " is missing its manifest");
  return JSON.parse(block[1]);
}

// An argument can occur in more than one plural branch. The number of branches varies by language.
function parameters(text, label, czech) {
  const names = new Set();
  const stack = [];
  for (const token of text.matchAll(/[{}]/g)) {
    if (token[0] === "}") {
      const current = stack.pop();
      if (czech && current?.type === "plural") {
        for (const category of ["one", "few", "many", "other"]) {
          assert.ok(current.branches.has(category), label + " needs " + category + " for " + current.name);
        }
      }
      continue;
    }
    const parent = stack.at(-1);
    if (parent?.branches) {
      // A branch such as "=0 {none}" contains plain text. Its braces do not denote a parameter.
      const key = text.slice(0, token.index).match(/(=?\w+)\s*$/)?.[1];
      parent.branches.add(key);
      stack.push(null);
    } else {
      const match = text.slice(token.index).match(/^\{(\w+)\s*(?:\}|,\s*(\w+)\s*,)/);
      assert.ok(match, label + " has an unrecognized parameter");
      const [, name, type = "value"] = match;
      names.add(name + "/" + type);
      stack.push({ name, type, branches: type === "value" ? null : new Set() });
    }
  }
  return names;
}

// In a headerless deck, even one matching cell can turn a later card into a header
// and discard all earlier cards. Keep common vocabulary out of the header aliases.
function checkHeaderlessDeck(fields) {
  const cards = "strom\ttree\nOtázka\tdotaz\nPojem\tvýraz\nOdpověď\treakce\nDefinice\tvymezení\nmost\tbridge";
  const key = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const aliases = Object.values(fields).flatMap(({ from }) => from.filter((v) => typeof v === "string").map(key));
  const matches = cards.split(/[\t\n]/).filter((cell) => aliases.includes(key(cell)));
  assert.deepEqual(matches, [], "Flashcards must not treat a vocabulary card as a header");
  assert.ok(fields.front.from.includes(1) && fields.back.from.includes(2), "Flashcards needs both card positions");
}

// Each column should accept the same Czech header a user sees in the app.
const columns = {
  water: { at: "dateTime", type: "drink", amount: "amount", unit: "unit" },
  todo: {
    title: "title",
    notes: "notes",
    list: "list",
    importDueAt: "dueDate",
    dueTime: "time",
    importRepeat: "repeat",
    priority: "priority",
    done: "done",
  },
  flashcards: { front: "front", back: "back", hint: "hint", deck: "deck" },
  "blood-pressure": {
    at: "dateTime",
    systolic: "upperSystolic",
    diastolic: "lowerDiastolic",
    pulse: "pulse",
    arm: "arm",
    position: "position",
    irregular: "monitorShowedIrregularHeartbeat",
    tags: "context",
    note: "note",
  },
  notes: {
    title: "title",
    body: "text",
    kind: "kind",
    color: "colour",
    pinned: "pinned",
    archived: "archived",
    labels: "labels",
    created: "created",
    edited: "edited",
    remindAt: "remindAt",
    repeat: "repeat",
  },
  "loyalty-cards": {
    store: "store",
    number: "cardNumber",
    format: "barcodeType",
    holder: "nameCard",
    group: "kindShop",
    points: "pointsBalance",
    expires: "validUntil",
    note: "note",
    pinned: "favourite",
    archived: "archived",
    lastUsed: "lastShown",
    brand: "storeId",
    remind: "remind",
  },
  expenses: {
    date: "date",
    amount: "amount",
    srcType: "kind",
    category: "category",
    account: "account",
    toAccount: "toAccount",
    toAmount: "toAmount",
    currency: "currencyLabel",
    baseAmount: "baseAmount",
    rate: "rate",
    note: "note",
    payee: "payee",
    tags: "tags",
  },
};

let messages = 0,
  headers = 0,
  apps = 0;
for (const dir of readdirSync(root, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const name = dir.name;
  const { app, i18n, actions } = definition(name);
  const strings = i18n?.strings || {};
  if (app.kind !== "web") assert.ok(Object.keys(strings).length, name + " has no translations");
  for (const [key, { en, cs }] of Object.entries(strings)) {
    const label = name + " / " + key;
    assert.ok(en?.trim() && cs?.trim(), label + " needs English and Czech");
    assert.deepEqual(parameters(cs, label, true), parameters(en, label, false), label + " has different arguments");
    messages++;
  }
  if (columns[name]) {
    const steps = Object.values(actions).flatMap((a) => a.steps || []);
    const fields = steps.find((s) => s.args?.fields)?.args.fields;
    if (name === "flashcards") checkHeaderlessDeck(fields);
    for (const [field, key] of Object.entries(columns[name])) {
      const header = strings[key].cs;
      assert.ok(fields?.[field]?.from.includes(header), name + " must accept " + header + " for " + field);
      headers++;
    }
  }
  apps++;
}
console.log(
  "Checked " + apps + " app definitions, " + messages + " translated messages and " + headers + " Czech CSV headers.",
);
