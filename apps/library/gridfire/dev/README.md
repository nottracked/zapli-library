# Litadlo

## Provenance

The eight sectors are defined in the game's own `SECTORS` table in `index.html`. The round generator uses
each sector's settings and a seed to make its six waves. The game draws the pond, plants, pilot and creatures
from shapes, and synthesizes its music and effects at run time. It ships no recorded songs or level packs.

## Checks

Run `node dev/check-rules.mjs` for the rules and `node dev/check-saves.mjs` for save selection, recovery
and Exit. The browser checks in `dev/check-back.mjs` also exercise play and navigation.
