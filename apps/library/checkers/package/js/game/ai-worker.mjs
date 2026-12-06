// Runs the computer opponent off the page's thread, so the board stays smooth while it thinks. The page sends
// { id, kind, req } and gets { id, result } back: kind "move" for the computer's move or a hint, "defend" for a
// practice position's answer.
import { answer, defend } from "./ai.mjs";

self.onmessage = (e) => {
  const { id, kind, req } = e.data || {};
  let result;
  try {
    result = kind === "defend" ? defend(req) : answer(req);
  } catch (err) {
    result = { error: String((err && err.message) || err) };
  }
  self.postMessage({ id, result });
};
