# Still Places

Open `index.html` in a browser with WebGL 2 to explore the five walks. Touch the lower left of the scene to walk and drag on the right to look around. The map button returns to the gallery. The sliders open viewpoints and settings. The gallery offers Exit in a host that supports it.

The page contains the application manifest, styles, gallery, settings and JavaScript. At the start of the scene script, `embedded` contains the material images, shader sources and baked lighting for each building. Mesh construction and the walking controller follow. The scene and lighting counts must match. The preferences for footstep volume and camera sway use Zapli's key-value store and browser storage when the host store is absent.

## Provenance

The geometry, lighting, synthesized audio and controls belong to the five walks. The menu pictures show the scenes as drawn by the program. The soundscape combines procedurally generated noise and oscillators for rain, flowing water, wind and footsteps. No external sound clips or remote resources are used. [Image sources and architectural references](SOURCES.md) identify the stone maps, panorama and two frescoes.

## Checks

From this app's folder run `node --test dev/check-*.mjs`. These checks exercise the walking and collision model, settings storage, language coverage, missing graphics and confirmed Exit without a GPU. To see the lighting, open each place, walk, switch viewpoints and return to the gallery. In a browser without WebGL 2, selecting a place should leave the gallery usable and show the graphics requirement.
