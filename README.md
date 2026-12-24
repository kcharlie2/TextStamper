# Clay text stamps

Turns text into a 3D-printable stamp for clay (STL, in mm).

- **stamp**: the text stands up from a plate, backwards, so it presses the right way round. The same text stands out on the back inside a border, readable, so you can see where you are stamping.
- **letters only**: just the letters, for signs and shelf lettering.

Either one can have **balloon** letters: rounded like a foil balloon cut in half, widest at the bottom. On a stamp the rounded tops sit on straight sides, up to the letter depth.

## Website

A page to type the text, choose a font, set everything with sliders, see the stamp at its finished size and download the STL. **One stamp per line** makes a whole list at once and downloads a zip. Nothing is sent anywhere.

Fonts: 15 come with the site, a TTF, OTF or WOFF file can be uploaded or dropped on the page, and Chrome and Edge on a computer can list the installed ones.

```sh
npm install
npm run dev      # open the address it prints
npm test
npm run build    # writes the finished site to dist/
```

`.github/workflows/website.yml` tests and builds every pull request, and publishes `main` to GitHub Pages. This needs **Settings > Pages > Source: GitHub Actions**, once.

## Settings

| | Stamp | Letters only |
| --- | --- | --- |
| Letter height (span of all the capitals) | 10 mm | 80 mm |
| Line spacing (in heights of a capital M) | 1.2 | 1.2 |
| Letter depth (not for balloon letters on their own) | 6 mm | 6.3 mm |
| Puffiness (balloon style; 100% is half a circle across a stroke) | 100% | 100% |
| Plate thickness | 2 mm | |
| Space around the text | 2 mm | |
| Height of the text on the back | 1 mm | |
| Back border width | 1 mm | |
| Mirrored | yes | no |

They are all in `src/options.js`. From code:

```js
import { readFont, makeStamp, toStl } from './src/index.js';
const model = makeStamp(readFont(arrayBuffer), 'thyme', { letterSize: 12 });
const bytes = toStl(model.positions);   // model.notes holds any warnings
```

## Code

| File | Job |
| --- | --- |
| `src/options.js` | Every setting, its default and its smallest value. |
| `src/text.js` | Reads a font and lays out text as outlines. |
| `src/geometry.js` | Outlines to a closed solid, and warnings about thin strokes and gaps. |
| `src/balloon.js` | The rounded surface of balloon letters. |
| `src/stl.js` | Writes the STL. |
| `web/app.js` | The page: state, updating and downloading. |
| `web/font-list.js`, `web/fonts.js` | The font picker, and the fonts that come with the site. |
| `web/drawing.js`, `web/model.js` | The flat preview and the 3D view. |
| `web/guide.js`, `web/popup.js` | The picture that explains each input. |
| `web/controls.js` | How the settings are laid out. |
| `web/worker.js` | Builds models off the main thread. |

The fonts are open source, from the [Fontsource](https://fontsource.org) packages.
