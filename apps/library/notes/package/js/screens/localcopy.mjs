// The ids in the earlier copy belong only to that copy. Never look them up in the current notes or photo store.
import { h, t, button, sheet } from "../ui.mjs";
import { photoIds } from "../model.mjs";

const text = (value) => (typeof value === "string" ? value : "");

function photo(kv, id) {
  // Both image sizes come from the page's JPEG encoder. A local value cannot choose a URL or another media type.
  for (const prefix of ["photo:", "thumb:"]) {
    const value = kv[prefix + id];
    const data = text(value?.b64);
    if (value?.type !== "image/jpeg" || !/^\/9j[A-Za-z0-9+/]+=*$/.test(data)) continue;
    return h("img", { loading: "lazy", alt: t("photo"), src: "data:image/jpeg;base64," + data });
  }
  return h("p", { class: "help", text: t("missingLocalPhoto") });
}

function row(note, copy, draft = false) {
  const details = [
    draft && t("draft"),
    note.trashedAt ? t("navTrash") : note.archived && t("navArchive"),
    note.pinned && t("pinnedSection"),
    text(note.labels),
    text(note.edited || note.created),
    text(note.remindAt),
    text(note.repeat),
  ].filter(Boolean);
  return h(
    "article",
    { class: "local-note" },
    h("h3", { text: text(note.title) || t("untitled") }),
    details.length ? h("p", { class: "help", text: details.join(" · ") }) : null,
    h("p", { text: text(note.body) }),
    photoIds(text(note.photos)).map((id) => photo(copy.kv, id)),
  );
}

export function viewLocalCopy(copy) {
  return sheet(
    t("localCopy"),
    (close) => [
      h("p", { class: "help", text: t("localCopyInfo") }),
      copy.damaged ? h("p", { role: "status", text: t("unreadableCopy") }) : null,
      copy.labels.length ? h("p", { text: t("labels") + " · " + copy.labels.join(", ") }) : null,
      copy.drafts.map((draft) => row(draft, copy, true)),
      copy.notes.map((note) => row(note, copy)),
      h(
        "div",
        { class: "dialog-actions" },
        button(t("close"), () => close(), "tonal"),
      ),
    ],
    { className: "local-copy" },
  );
}
