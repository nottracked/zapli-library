// Checks one game's life without a browser (Node 22), in every rule set:
//  - Undo and Redo: with two players one move at a time, back to the start and forward again to the same positions;
//    against the computer, the player's move with the computer's answers, never the computer's opening move alone;
//    Redo kept when the same move is played again, dropped for another;
//  - a capture made square by square: each landing kept as the game's capture begun, a step back with Undo, the last
//    square finishing it, a tap on the final square playing it at once;
//  - saving and reading back at every move, mid-capture included, to the same position, Redo list and capture begun;
//  - damaged saves: unreadable ones refused, illegal moves cut off where they start, a capture begun that no longer
//    fits dropped, results kept or worked out again;
//  - resigning, a draw by agreement, the end of a game against the computer closing Undo.
// Run: node dev/check-game.mjs
import * as R from "../package/js/game/rules.mjs";
import * as M from "../package/js/game/match.mjs";
import { rng } from "../package/js/game/ai.mjs";

const problems = [];
let checks = 0;
const check = (cond, what) => {
  checks++;
  if (!cond) problems.push(what);
};
const key = (g) => R.positionKey(M.position(g));
const roundTrip = (g) => M.normGame(JSON.parse(JSON.stringify(M.snapshot(g))));
const pathOf = (m) => m.path.join(".");

for (const id of R.RULE_IDS) {
  const rules = R.ruleset(id);
  // ---- two players: undo to the start and redo to the end
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed * 101 + id.length);
    const g = M.createGame({ rules: id, mode: "duo" });
    const keys = [key(g)];
    for (let k = 0; k < 70 && !g.result; k++) {
      const legal = M.legal(g);
      M.play(g, legal[Math.floor(r() * legal.length)]);
      keys.push(key(g));
      const back = roundTrip(g);
      check(
        back && key(back) === key(g) && back.moves.length === g.moves.length,
        `${id}: a save after move ${k + 1} reads back`,
      );
    }
    const n = g.moves.length;
    let ok = true;
    for (let k = n; k > 0; k--) {
      if (!M.undo(g) || key(g) !== keys[k - 1]) ok = false;
    }
    check(ok && g.moves.length === 0 && !M.undo(g), `${id}: two-player Undo goes back move by move to the start`);
    const saved = roundTrip(g);
    check(saved.redo.length === n, `${id}: the moves taken back are saved for Redo`);
    for (let k = 1; k <= n; k++) {
      const played = M.redo(g);
      if (played.length !== 1 || key(g) !== keys[k]) ok = false;
    }
    check(ok && !M.canRedo(g), `${id}: two-player Redo plays every move again`);
  }

  // ---- against the computer: the pair comes back, the computer's opening move stays
  for (const human of [R.LIGHT, R.DARK]) {
    const r = rng(77 + human + id.length);
    const g = M.createGame({ rules: id, mode: "ai", human });
    if (M.actor(g) === "ai") {
      M.play(g, M.legal(g)[0]);
      check(!M.canUndo(g) && !M.undo(g), `${id}: the computer's opening move cannot be taken back alone`);
    }
    for (let k = 0; k < 30 && !g.result; k++) {
      const legal = M.legal(g);
      M.play(g, legal[Math.floor(r() * legal.length)]);
    }
    if (!g.result) {
      while (M.actor(g) !== "human" && !g.result) M.play(g, M.legal(g)[0]);
      const before = g.moves.length;
      const keyBefore = key(g);
      if (!g.result && M.undo(g)) {
        check(M.actor(g) === "human", `${id}: after Undo it is the player's turn`);
        check(
          before - g.moves.length >= 2 && M.moverAt(g, g.moves.length) === human,
          `${id}: Undo takes back the player's move and the answer`,
        );
        const played = M.redo(g);
        check(
          played.length === before - g.moves.length + played.length - 0 && key(g) === keyBefore,
          `${id}: Redo plays the pair again`,
        );
      }
    }
  }

  // ---- Redo kept for the same move, dropped for another
  {
    const g = M.createGame({ rules: id, mode: "duo" });
    const legal = M.legal(g);
    M.play(g, legal[0]);
    M.play(g, M.legal(g)[0]);
    M.undo(g);
    M.undo(g);
    M.play(g, legal[0]);
    check(g.redo.length === 1, `${id}: playing the move Redo holds keeps the rest of Redo`);
    M.undo(g);
    M.play(g, legal[1]);
    check(g.redo.length === 0, `${id}: another move drops Redo`);
  }

  // ---- a capture square by square, saved mid-way
  let multi = 0;
  for (let seed = 1; seed <= 60 && multi < 25; seed++) {
    const r = rng(seed * 7 + 3);
    const g = M.createGame({ rules: id, mode: "duo" });
    for (let k = 0; k < 120 && !g.result; k++) {
      const legal = M.legal(g);
      const long = legal.filter((m) => m.path.length >= 3);
      if (long.length) {
        multi++;
        const m = long[Math.floor(r() * long.length)];
        const keyBefore = key(g);
        let step = null;
        for (let i = 1; i < m.path.length; i++) {
          step = M.stepTo(g, m.path.slice(0, i + 1));
          if (i < m.path.length - 1) {
            check(step && step.more && g.pending.length === i + 1, `${id}: landing ${i} of a capture is kept`);
            const back = roundTrip(g);
            check(
              back && back.pending && back.pending.join() === g.pending.join() && key(back) === keyBefore,
              `${id}: a capture begun reads back`,
            );
          }
        }
        check(
          step && step.done && R.moveKey(step.done) === R.moveKey(m),
          `${id}: the last landing finishes the capture`,
        );
        // Undo steps back through a capture begun, then a tap on the final square plays it.
        M.stepTo(g, m.path.slice(0, 2));
        if (m.path.length > 2) M.stepTo(g, m.path.slice(0, 3));
        const depth = g.pending ? g.pending.length : 0;
        M.undo(g);
        check(!g.pending || g.pending.length === depth - 1, `${id}: Undo steps a capture begun back one square`);
        while (g.pending) M.undo(g);
        check(
          key(g) === keyBefore && g.moves.length >= 0,
          `${id}: Undo through a capture begun leaves the position as it was`,
        );
        const direct = M.stepTo(g, [m.from, m.to]);
        const same = legal.filter((x) => x.from === m.from && x.to === m.to);
        if (same.every((x) => R.moveKey(x) === R.moveKey(same[0])))
          check(direct && direct.done, `${id}: a tap on the final square plays the capture`);
        else g.pending = null;
        M.play(g, m);
      } else M.play(g, legal[Math.floor(r() * legal.length)]);
    }
  }
  check(multi >= 5, `${id}: enough captures of two or more jumps were tried (${multi})`);

  // ---- damaged saves
  {
    const g = M.createGame({ rules: id, mode: "duo" });
    for (let k = 0; k < 10; k++) M.play(g, M.legal(g)[0]);
    const s = M.snapshot(g);
    check(
      M.normGame(null) === null && M.normGame({ rules: "chess" }) === null && M.normGame("x") === null,
      `${id}: unreadable saves are refused`,
    );
    const broken = JSON.parse(JSON.stringify(s));
    broken.moves[5] = { path: [0, 1], caps: [] };
    const cut = M.normGame(broken);
    check(cut && cut.moves.length === 5, `${id}: moves after an illegal one are cut off (${cut && cut.moves.length})`);
    const odd = JSON.parse(JSON.stringify(s));
    odd.moves[3] = { path: "x" };
    odd.pending = [0, 99, 5];
    odd.level = 17;
    odd.mode = "online";
    const o = M.normGame(odd);
    check(
      o && o.moves.length === 3 && o.pending === null && o.level === 3 && o.mode === "ai",
      `${id}: odd values are dropped or kept in range`,
    );
    const res = JSON.parse(JSON.stringify(s));
    res.result = { winner: 1, why: "resign" };
    check(M.normGame(res).result.why === "resign", `${id}: a resignation is kept`);
    res.result = { winner: 1, why: "noMoves" };
    check(!M.normGame(res).result, `${id}: a natural result that does not hold is worked out again`);
  }

  // ---- resigning, a draw, the end closes Undo against the computer
  {
    const g = M.createGame({ rules: id, mode: "ai", human: R.LIGHT });
    while (M.actor(g) === "ai") M.play(g, M.legal(g)[0]);
    M.play(g, M.legal(g)[0]);
    M.resign(g, R.LIGHT);
    check(
      g.result && g.result.winner === R.DARK && g.result.why === "resign",
      `${id}: resigning gives the other side the win`,
    );
    check(!M.canUndo(g) && !M.undo(g), `${id}: a finished game against the computer cannot be taken back`);
    const d = M.createGame({ rules: id, mode: "duo" });
    M.play(d, M.legal(d)[0]);
    M.agreeDraw(d);
    check(
      d.result && d.result.winner === 0 && M.undo(d) && !d.result,
      `${id}: a draw by agreement; two players may take back after the end`,
    );
  }
}

// ---- a practice game keeps its start and its task
{
  const b = Array.from(
    R.boardFromText(
      ["........", "....b...", "........", "..b.....", ".w......", "........", "........", "........"].join("\n"),
      8,
    ),
  );
  const g = M.createGame({
    rules: "english",
    mode: "practice",
    human: R.LIGHT,
    start: { b, side: R.LIGHT },
    practice: { id: 3, goal: 2, depth: 5, start: 0 },
  });
  const back = roundTrip(g);
  check(
    back.mode === "practice" && back.practice.id === 3 && back.start.b.join() === b.join(),
    "a practice game reads back with its start and task",
  );
  check(M.legal(back).length > 0 && M.moveList(back).length === 0, "a practice game starts at its position");
}

if (problems.length) {
  console.error(problems.slice(0, 40).join("\n"));
  if (problems.length > 40) console.error(`… and ${problems.length - 40} more`);
  process.exit(1);
}
console.log(`game: ok (${checks} checks)`);
