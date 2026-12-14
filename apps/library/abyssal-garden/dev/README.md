# Abyssal Garden: development notes

Abyssal Garden is one page, `../index.html`, with no other file and no network request. It draws the reef with
WebGPU and builds the seabed with WebAssembly; where either is missing it shows a calm explanation over a 2D sea
instead.

## Provenance and licences

- **The original work** is "Abyssal Garden" by Maksymilian Dendura, published at
  https://github.com/Noniv/abyssal-garden under the MIT licence. It made everything that is seen and heard: the
  underwater world and its generator, the shaders, the plants and creatures, the light, the sound and the camera path.
  Its copyright line and licence notice stay at the top of `../index.html`, and the menu shows its credit line.
- **The changes for Zapli** (listed at the top of `../index.html`: the manifest, a lighter load for phones, the fixes
  for phone GPUs, auto-dive, the touch, keyboard and gamepad controls, the settings, the logbook, the Slovak texts and
  the calm screen) are under the GNU General Public License, version 3 or later, like the library's other apps. The
  page as a whole is shared under that licence; the original parts remain available under the MIT licence.
- **No bundled data, pictures or sounds:** every picture and sound is computed on the device from code.
- **The icon** (`icons/svg/abyssal-garden.svg` in this repository) was drawn for the library from plain shapes: a
  manta ray gliding over seaweed under light from the surface, with a small fish.

## Checks

Each runs with Node 22 and no dependency, from this app's folder:

| Script              | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check-i18n.mjs`    | Every text in English and Slovak, none empty, every key the page names exists and is used, the name never translated, no plain space in a number group; the calm screen's Try again, the wait before it and the hint to reopen the app in both languages, the hint never speaking of computers or other phones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `check-page.mjs`    | The manifest and the listing agree (id, licence, name); no permission, host or network call; WebGPU named as a need; the MIT notice, its copyright line and the credit line kept; every element the script looks up exists; every button and the stick have a name in both languages; the calm screen has its Try again button; touch targets of at least 48 px.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `check-motion.mjs`  | Every CSS animation is switched off for reduced motion; the only endless one ends with the first-run card; the 2D ambience is still under reduced motion, stops while hidden and ends, with its listeners, once the scene has its GPU; the scene's loop stops while hidden and on Zapli's pause.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `browser-check.mjs` | In a headless Chrome with WebGPU, as a phone in landscape with touch: the scene loads, auto-dive glides, the stick takes over and swims, a drag on the right looks, a hold button rises, the logbook ticks a place, Back brings the menu, the panels open and close with Back, Slovak from the phone and from Settings, everything readable at double text size; a GPU that answers late (an adapter that is null twice, a device refused once: the scene loads with no touch, and the 2D ambience shown meanwhile stops); a request that never answers (a quiet Starting… over the ambience, then the calm screen within about 15 s, the loading bar hidden, and at double text size Try again from the calm screen scrolled to its end shows Starting… on the screen); the calm screen without an adapter and without WebGPU, each with Try again, which starts the scene once it is there, without a reload; and without WebAssembly, with no Try again. |

`node dev/browser-check.mjs <out folder> [--shots]` needs Chrome (set `CHROME` to its path when it is not in the usual
place); it saves a screenshot of each step and two filmstrips (the first seconds after Dive in, and swimming with the
stick), and with `--shots` the listing's pictures at High detail. It closes the browser and removes its profile when it
ends.

## Testing by hand

Open `../index.html` from a local web server (`python3 -m http.server`) in a browser with WebGPU. `?agtest` in the
address exposes `window.__ag` (the camera, auto-dive and the viewpoints) for tests; the key `H` shows a line of
statistics.
