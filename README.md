# Specter Automations website

A static site with no build step. Upload the contents of this folder to any web host. Every path is relative, so the site works at a domain root (`https://example.com/`) or in a subfolder (`https://example.com/site/`).

## Folder layout

```
index.html              markup only; links every file below
css/main.css            core styles (design system, sections, palettes)
css/footer.css          footer interactive layer
css/property.css        3D Property section, its real estate demo, and Property Enquiry Automation
css/immersive.css       "How an answer is made", 08 Method and 09 Start
js/perf-shim.js         loads first, in <head>, without defer
js/footer-interactive.js
js/vendor/              three.min.js, gsap.min.js, ScrollTrigger.min.js, lenis.min.js
js/step2.js  js/step3.js  js/hero-earth.js  js/app.js
js/earth-share.js  js/cursor.js  js/wk-page.js
js/property.js          depth walkthrough (WebGL), Look around, plan overlay + floor plate
js/rag-fx.js            "How an answer is made": pinned story, constellation, 3 sample questions
js/method-fx.js         08 Method: five-act scroll stage (tangle → running system)
js/start-fx.js          09 Start: live WhatsApp preview, copy buttons, background field
js/property-lab.js      real estate assistant demo inside 3D Property
js/failsafe.js
assets/fonts/           woff2 fonts
assets/img/             logo, favicon, Systems images, Work covers
assets/textures/        Earth textures (webp)
assets/property/renders/ property images (AI-assisted), plan render, depth maps; WebP in several sizes
.htaccess               optional MIME types for older Apache/cPanel servers
.nojekyll               lets GitHub Pages serve the folder as-is
```

Scripts at the end of `<body>` load with `defer`, in the same order as the original single-file build.

## Test it locally first

The site has to be served over `http://`. If you double-click `index.html` and open it as `file://`, the browser blocks the fonts and the Earth textures. Run one of these commands from this folder:

```
npx serve .
```

```
python3 -m http.server 8000
```

Then open the address the command prints (for the Python command, `http://localhost:8000`).

## Upload

### cPanel / shared hosting
1. Open **File Manager** and go to `public_html` (or a subfolder if the site should live at `/something/`).
2. Upload the ZIP, then use **Extract**. Make sure `index.html` ends up directly inside the target folder, not inside an extra nested folder.
3. Keep `.htaccess`. If File Manager hides dotfiles, turn on *Show Hidden Files* in Settings.
4. Open the domain and hard-refresh the page.

### Netlify
- Drag and drop: open *Sites → Add new site → Deploy manually* and drop this folder (or the ZIP).
- Git: push the folder to a repository, connect it in Netlify, leave *Build command* empty and set *Publish directory* to the folder that holds `index.html`.

### Vercel
1. *Add New → Project*, then import the repository (or run `npx vercel` in this folder).
2. Framework preset: **Other**. Leave the build command empty. Output directory: `.` (the folder that holds `index.html`).

### GitHub Pages
1. Push this folder's contents to a repository. Put `index.html` at the repository root, or inside `/docs`.
2. *Settings → Pages → Build and deployment → Deploy from a branch*, then pick the branch and `/ (root)` or `/docs`.
3. The site appears at `https://<user>.github.io/<repo>/`. Because every path is relative, the subfolder works without changes.

## Notes
- The Earth first tries the sharper 4K textures from the jsDelivr CDN. If the CDN can't be reached, it falls back to the local files in `assets/textures/`, which is the same behaviour as before.
- To change the WhatsApp number used by the new sections, search for `919513578910` in `index.html`, `js/step2.js`, `js/step3.js` and `js/property.js`. The Start preview builds the same text as `body()` in `js/step3.js`; if you change one wording, change the other (`bodyHTML()` in `js/start-fx.js`).
- The sample questions in "How an answer is made" are `PRESETS` in `js/rag-fx.js` (synthetic NovaSmile data).
- The 3D Property section and the Real Estate scenario use placeholder data: units, areas and the project name are illustrative. Edit `UNITS` and `SPOTS` in `js/property.js`, `PRESETS` in `js/property-lab.js` and `D_*` in `js/step2.js`. The renders were made offline with a small path tracer; swap them for your own project's renders by keeping the same file names and sizes. "Velora Residences" is an invented sample project.

### 3D Property walkthrough
- The walkthrough moves a camera through the AI images in `assets/property/renders/` in this order: tower at dusk, cut-away, living room, dining & kitchen, kitchen, floor plan, master bedroom, balcony. The route (`SHOTS`) and the Look-around hotspots (`LOOK_SPOTS`, positions as fractions of the living-room image) are at the top of the walkthrough block in `js/property.js`.
- Each image has a hand-made depth map, `depth-<image>.webp` (white = near, black = far). If you replace an image with a different composition, replace its depth map too, or delete it and the image will move flat.
- **Full 360°:** make a 2:1 equirectangular panorama of the living room (for example in Gemini), save it as `assets/property/renders/pano-4096.webp` plus a 2048 px copy `pano-2048.webp`, then set `PANO_360 = true` in `js/property.js`. "Look around" then turns all the way round.
