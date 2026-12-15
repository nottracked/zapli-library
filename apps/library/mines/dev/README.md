# Mines

Run `node --test dev/check-page.mjs` with Node 22 or newer. A small stand-in for the page drives the game's own
controls, dialog events, host callbacks and storage. The clock moves in exact steps so a pause partway through a
second is checked on both sides of the pause.

For a manual check, start a field, let the clock run, then tap **New field**. The clock should stay still while
you choose. Tap **Keep playing** to continue, or start a fresh field and check that its clock waits for your first
move. When Zapli offers **Exit**, the arrow at the right of the toolbar leaves the game. Open Mines again to continue
the same field.

## Provenance

The board, contour lines and controls use CSS and inline SVG. The exit symbol is drawn from a doorway and a right
arrow. The game places the mines itself. The sample field uses a fixed random seed.
