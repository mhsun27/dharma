# Minghao's meditation hub

Plain HTML, CSS and JavaScript. No build step, so it runs as-is on GitHub Pages.

## Pages
- `index.html` — home
- `meditation.html` — guided meditation + timer (recordings list lives in `assets/js/meditation.js`, audio files in `audio/`)
- `writing.html` — essay list (hidden: not in the nav, not indexed); copy `writing/example.html` for each new essay
- `fun-dharma.html` — Fun Dharma: the list of interactive episodes
- `lamrim.html` — Episode 01, the Lam Rim Simulation (all text lives in `assets/js/lamrim-data.js`)
- `about.html` — introduction, social links, booking (collapsed)

## Preview locally
    python3 -m http.server 4321
then open http://localhost:4321

## Publish on GitHub Pages
1. Create a public repo named `mhsun27.github.io`.
2. Push these files to its `main` branch.
3. Repo Settings → Pages → Deploy from branch → `main` / root.
The site appears at https://mhsun27.github.io
