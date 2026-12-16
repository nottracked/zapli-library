# Abyssal Garden: development notes

Abyssal Garden runs offline in `../index.html`. The detailed reef uses WebGPU. The light reef projects a
three-dimensional scene onto a Canvas 2D surface. Both use the same camera, tour, controls, sound, logbook and
settings. Graphics detail changes the light reef's draw distance, school size and pixel budget.

The page checks for the WebAssembly API before starting the expensive scene generator on a phone. It never loads
or compiles WebAssembly. A missing API, no WebGPU or three refused requests for an adapter lead to the light reef.
A stalled request has a bounded wait. A phone without Web Audio can dive silently. In the light reef, **Settings →
Try WebGPU** can switch to the detailed reef once the device offers an adapter. Phones without WebAssembly skip
that option. Only a browser that can start neither renderer shows a static explanation.

## Provenance and licences

- **The original work** is "Abyssal Garden" by Maksymilian Dendura, published at
  https://github.com/Noniv/abyssal-garden under the MIT licence. The detailed underwater world, its generator, the
  shaders, its plants and creatures, the light, the shared sound and the camera path come from this work.
  Its copyright line and licence notice stay at the top of `../index.html`, and the menu shows its credit line.
- **The changes for Zapli** include the manifest, phone GPU fixes, auto-dive, controls, settings, logbook, Slovak
  and Czech texts, Exit and the new light reef. Its projection, scenery, animals and animations are drawn from code written
  for this page. The changes and combined page are under the GNU General Public License, version 3 or later.
  The original parts remain available under the MIT licence.
- **No bundled data, pictures or sounds:** every picture and sound is computed on the device from code.
- **The icon** (`icons/svg/abyssal-garden.svg` in this repository) was drawn for the library from plain shapes: a
  manta ray gliding over seaweed under light from the surface, with a small fish.

## Checks

Run these checks with Node 22 from this app's folder. They use no third-party packages.

| Script                                            | Coverage                                                                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `node dev/check-i18n.mjs`                         | English, Slovak and Czech strings, all nine places, controls and graphics status                                         |
| `node dev/check-page.mjs`                         | Manifest, listing, credits, permissions, optional WebGPU, touch targets and layout                                |
| `node dev/check-motion.mjs`                       | Reduced motion, background playback and cleanup of the waiting screen                                             |
| `node dev/check-exit.mjs`                         | Stay, Exit, refused or unsupported close, saved state and bounded graphics retries                              |
| `node dev/browser-check.mjs <out folder>`         | Both renderers, touch, look, auto-dive, pause, logbook, translation, Exit and retry after a GPU becomes available |
| `node dev/browser-check.mjs <out folder> --light` | The same swimming controls without WebGPU or WebAssembly, six rendered viewpoints and saves after a reload        |

The browser checks use headless Chrome. Set `CHROME` to its path if needed. Each run saves screenshots and two
filmstrips before closing the temporary browser. Use `--shots` on a WebGPU run to capture listing pictures at High
detail in a 915 × 412 landscape viewport with a pixel ratio of 2.625.

## Testing by hand

Open `../index.html` from a local web server (`python3 -m http.server`). Add `?agtest` to the address to expose
`window.__ag` with the camera, auto-dive and viewpoints. Press `H` for statistics. In Zapli, tap **Menu → Exit**,
then **Stay** to keep diving or **Exit** to leave. A browser without a host close action hides Exit.
