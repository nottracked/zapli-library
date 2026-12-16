# Music Player checks

Run each `check-*.mjs` with Node. The page check runs the inline script with a small stand-in for the music
library, the permission prompts and the page. It checks access changes, a delayed catalog read, the silent
demo and the Exit control. The other checks cover the player’s routes, translations and idle animations.

## Provenance

The player draws its illustrations and icons with inline SVG. The demo uses fictional album and song names,
procedural cover patterns and a silent timer. No audio files or album pictures ship with the player.
