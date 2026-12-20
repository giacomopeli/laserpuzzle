# Puzzlaser

Vector puzzle generator for laser cutting. Pick a shape, size and tab style, check the result in the live preview, and export an SVG or DXF file in real millimetres.

It runs in the browser with no installation, no connection and no external libraries: the whole application is a single HTML file. All calculations happen on your device and nothing is uploaded.

### [Open Puzzlaser online](https://giacomopeli.github.io/puzzlaser/)

### [Download Puzzlaser-1.4.0.exe for Windows](https://github.com/giacomopeli/puzzlaser/releases/download/v1.4.0/Puzzlaser-1.4.0.exe)

To keep an offline copy for any system: [Puzzlaser-1.4.0.html](https://github.com/giacomopeli/puzzlaser/releases/download/v1.4.0/Puzzlaser-1.4.0.html). Earlier versions: [all releases](https://github.com/giacomopeli/puzzlaser/releases).

![Classic puzzle with numbered pieces](docs/images/classic.png)

## Features

**Five puzzle types**

| Type | Description |
|---|---|
| Classic | Rectangular grid with traditional tabs |
| Hexagons | Straight or honeycomb edge |
| Circle | Concentric rings, centre disc and optional hole for clocks |
| Celtic | Interlaced bands passing alternately over and under |
| Voronoi | Organic pieces with adjustable uniformity |

**Tabs.** Classic, dovetail, arrow or straight cut, with adjustable size and irregularity. Tabs that come too close to another cut are reduced automatically to preserve the minimum material thickness.

**Frame.** Adjustable thickness, concentric inner and outer corner radii, and an optional backing board.

**Starter tabs.** Optional tabs on the puzzle outline, one to four sides, pointing outwards or inwards. With a frame, the pieces that carry them lock into it and show where to start.

**Puzzles from an image.** Load a black and white drawing (PNG, JPG, WebP or SVG) and use it as the outline of the puzzle, engrave it, or both. The margin around the figure is adjustable, small offcuts are merged into the next piece, and the frame can follow the figure or be rectangular. Images never leave your computer.

**Projects.** Save your work to a `.puzzlaser` file, image included, and reopen it later.

**Best variant.** One button tries many variants and keeps the one with the best checks.

**Kerf compensation.** Two methods:

- *Single line*: one pass between adjacent pieces, with the outer edges corrected.
- *Separate pieces*: each piece is spaced apart and enlarged by half the kerf, with a configurable clearance.

**Numbering.** Single-stroke engraved numbers on their own layer, placed clear of the cuts.

**Automatic checks.** Every calculation looks for double lines, crossings and unclosed pieces, and compares tab grip with the kerf.

**Languages.** Interface, guide and layer names in English or Italian, selectable from the top bar.

![Celtic knot, piece view](docs/images/celtic.png)

## Usage

1. Open the [online version](https://giacomopeli.github.io/puzzlaser/), or download the Windows executable or the HTML page.
2. Choose the puzzle type and adjust the settings.
3. Check the panel on the right, which reports any problems before cutting.
4. Export to SVG or DXF.

| Key | Action |
|---|---|
| `R` | Recalculate |
| `N` | New variant |
| `M` | Find the best variant |
| `Ctrl+S` / `Ctrl+O` | Save / open a project |
| `F` | Fit the preview to the window |

The same seed with the same settings always produces the same puzzle.

## Exported layers

| Colour | Layer | Italian name | Operation |
|---|---|---|---|
| Orange `#FF8000` | `DRAWING` | `DISEGNO` | Image engraving, in fill mode (only when an image is used) |
| Black `#000000` | `ENGRAVING` | `INCISIONE` | Decorative lines |
| Green `#00E000` | `NUMBERS` | `NUMERAZIONE` | Piece numbers |
| Red `#FF0000` | `INNER_CUT` | `TAGLIO_INTERNO` | Piece outlines |
| Blue `#0000FF` | `OUTER_CUT` | `TAGLIO_ESTERNO` | Puzzle border, frame and backing board |

Layer names follow the interface language. Run the operations in this order. In **LightBurn**, the SVG colours become separate layers; for DXF files, the import unit must be set to millimetres. In **Inkscape**, the layers appear with their own names.

Before cutting, check that the imported size matches the one shown under "Sheet", and run a test on a scrap of the same material.

## Windows executable

The executable needs no installation and opens the application in a dedicated window, using Chrome or Edge. It is not digitally signed, so Windows may show a warning on first launch: choose *More info*, then *Run anyway*.

To build it from source, run `windows/crea-exe.cmd`, which uses the compiler included in Windows.

## Development

Requires [Node.js](https://nodejs.org); there are no dependencies to install.

```bash
npm run build   # rebuilds Puzzlaser.html
npm test        # geometry engine and browser tests
```

| Path | Contents |
|---|---|
| `src/core.js` | Geometry engine, checks and export |
| `src/interfaccia.html` | Interface and preview |
| `scripts/build.js` | Merges the sources into a single file |
| `tests/motore.js` | 161 setting combinations, several variants each |
| `tests/tasselli.js` | Starter tabs: over 1,200 combinations |
| `tests/immagini.js` | Puzzles from images: about 400 combinations |
| `tests/browser.js` | SVG and DXF comparison, interface tests |
| `sito/` | Website pages and search engine tags |
| `windows/` | Executable source and icon |

Every puzzle is a planar graph in which each shared edge exists only once. Preview, SVG, DXF and checks all derive from that same model, so adjacent pieces cannot produce overlapping lines.

## Credits

The classic tab curve comes from [Draradech's jigsaw puzzle generator](https://github.com/Draradech/jigsaw), released under CC0.

## License

Copyright 2026 Giacomo Peli. Puzzlaser is free and open source software released under the [Apache License 2.0](LICENSE): you may use, modify and redistribute it, including commercially.

**Attribution is required.** If you redistribute Puzzlaser or a modified version of it, you must:

- keep the copyright and license notices;
- include the attribution contained in the [NOTICE](NOTICE) file;
- state clearly which files you changed.

Puzzles made with the program belong to whoever makes them and require no attribution.
