# Jimbolia Virtual Exhibition

An interactive virtual exhibition dedicated to the industrial, cultural and natural heritage of Jimbolia, Romania.

The website combines a 360° tour of the exhibition spaces with historical documents, photographs, interactive 3D mammoth bones and videos from the exhibition.

## Features

- 360° navigation powered by [Marzipano](https://www.marzipano.net/).
- Scene navigation through the exhibition rooms.
- Romanian, English and French interface options.
- Interactive document, photograph and object hotspots.
- Interactive mammoth-bone models in GLB format, displayed with [`<model-viewer>`](https://modelviewer.dev/).
- Exhibition video gallery with YouTube embeds.
- Fullscreen mode, autorotation and touch-friendly controls.
- Responsive layout for desktop, tablet and mobile devices.

## Requirements

- A modern browser with JavaScript enabled.
- A local HTTP server or a static hosting service.
- Internet access for the YouTube embeds and the `<model-viewer>` web component.

Opening `index.html` directly with a `file://` URL is not recommended because browsers may block local assets and JavaScript modules.

## Run locally

From the project directory, start a local server. For example, with Python:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in a browser.

No package installation or build step is required.

## Project structure

```text
.
├── index.html             # Main page and modal containers
├── index.js               # Viewer, hotspots, language switcher and galleries
├── data.js                # Scenes, viewpoints and exhibition metadata
├── style.css              # Layout, controls, modals and responsive styles
├── assets/items/          # Cut-out exhibition objects
├── assets/models/         # Mammoth-bone GLB models
├── pictures/              # Exhibition photographs
├── pdf/                   # Exhibition documents
├── tiles/                 # Marzipano panorama tiles
├── img/                   # UI icons
└── vendor/                # Local third-party browser libraries
```

## Adding or editing content

### Scenes and hotspots

Edit `data.js` to add or update scenes, panorama settings, navigation hotspots and exhibition content. Each scene references its panorama tiles under `tiles/<scene-id>/`.

Hotspot prefixes determine the interaction type:

- `T`: document/text hotspot, optionally linked to a PDF;
- `P`: photograph hotspot;
- `I`: object hotspot, including multi-view images and 3D models;
- `C`: bilingual content hotspot.

### 3D models

Place optimized `.glb` files in `assets/models/`. The mammoth-bone mappings are defined in `index.js` in `getItemModelPath()` and are connected to the corresponding object hotspots in `data.js`.

### Exhibition videos

The video gallery is defined by the `EXHIBITION_VIDEOS` array in `index.js`. Each entry contains a YouTube video ID and display title. Videos are embedded with YouTube's privacy-enhanced domain and loaded lazily.

## Deployment

This is a static website. Deploy the project directory to any static hosting provider such as GitHub Pages, Netlify, Vercel or an equivalent web server. Ensure that the following directories are included in the deployment:

- `assets/`
- `img/`
- `pictures/`
- `pdf/`
- `tiles/`
- `vendor/`

For production, serve the site over HTTPS so fullscreen, module loading and embedded content work consistently across browsers.

## Credits

- Virtual-tour framework: [Marzipano](https://www.marzipano.net/)
- 3D model component: [Google `<model-viewer>`](https://modelviewer.dev/)
- Video hosting: [YouTube](https://www.youtube.com/)

