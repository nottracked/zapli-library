import assert from "node:assert/strict";
import { gameModules } from "./page.mjs";

const window = gameModules();
const { ids, question, choose } = window.PipStoryMode;
let scenes = 0;
for (const id of ids) {
  const story = window.PipStories[id],
    n = story.steps.length;
  const branches = new Set();
  for (const language of ["en", "sk", "cs"])
    for (let level = 1; level <= 6; level++)
      for (let seed = 1; seed <= 7; seed++) {
        const baseline = [];
        for (const path of [0, 1, 2, 3]) {
          const run = { language, level, seed: Math.imul(seed, 0x4595bb) >>> 0, history: [], pending: false };
          const s = { plays: 0, best: 0, run, level };
          for (let i = 0; i < n; i++) {
            const q = question(id, run);
            const label = [id, language, seed, level, path, i].join(" ");
            assert.ok(q.body && q.prompt && q.why, label);
            assert.doesNotMatch(
              [q.why, q.body, q.context, q.prompt, ...q.choices, ...q.impact].join(" "),
              /undefined|NaN|\[object Object\]/,
              label,
            );
            assert.equal(new Set(q.choices).size, q.choices.length, label);
            assert.equal(q.choices.length, q.impact.length, label);
            assert.ok(q.choices[q.answer] && Number.isInteger(q.answer), label);
            assert.deepEqual(JSON.stringify(q), JSON.stringify(question(id, structuredClone(run))), label);
            if (!path) baseline.push(JSON.stringify(q));
            else if (baseline[i] !== JSON.stringify(q)) branches.add(i);
            const ok = path === 0 || (path !== 1 && (i + seed + path) % 2 === 0);
            const pick = ok ? q.answer : (q.answer + 1 + (seed % (q.choices.length - 1))) % q.choices.length;
            assert.equal(choose(id, s, pick), ok, label);
            assert.equal(choose(id, s, pick), undefined, label);
            assert.equal(run.history.length, i + 1, label);
            run.pending = false;
            assert.equal(JSON.stringify(question(id, run, i)), JSON.stringify(q), label);
            scenes++;
          }
          assert.equal(s.plays, 1);
          assert.equal(s.best, run.history.filter((row) => row.ok).length);
          if (path === 0) assert.equal(s.level, Math.min(6, level + 1));
          if (path === 1) assert.equal(s.level, Math.max(1, level - 1));
        }
      }
  assert.ok(branches.size >= 2, id + " needs consequential decisions");
  console.log(id, branches.size, "scenes changed");
}
console.log("Passed", scenes, "story decisions, deterministic replay, scoring and branching.");
