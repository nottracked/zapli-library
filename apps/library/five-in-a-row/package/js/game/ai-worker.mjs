// Runs the computer opponent off the page's thread, so the board stays smooth while it thinks. The page sends
// { id, req } and gets { id, result } back.
import { answer } from "./ai.mjs";

self.onmessage = (e) => {
  const { id, req } = e.data || {};
  let result;
  try {
    result = answer(req);
  } catch (err) {
    result = { error: String((err && err.message) || err) };
  }
  self.postMessage({ id, result });
};
