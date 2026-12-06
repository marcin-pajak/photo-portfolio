# The home quote's typeface

Fraunces Italic, weight 300, optical size 48: the italic of the site's heading
typeface. Used only at build time to draw the quote on the home page.

| File | What it is |
|---|---|
| `Fraunces-Italic-300.ttf` | The font, a fixed-weight file from Google Fonts. |
| `glyphData.json`, `glyphDataById.json` | Pen strokes for each letter: a Tegaki "bundle". |
| `OFL.txt` | The font's licence (SIL Open Font License 1.1). |

## How the bundle was made

In Tegaki Studio (https://tegaki.ink/studio/): Font → Upload font (the `.ttf`
here) → Pipeline → Characters: Latin Extended (330 letters, Polish included) →
Export → Download bundle (.zip). The two JSON files come from that zip; the
numbers in its `bundle.ts` (units per em, ascender, descender, features) are
written into `lib/tegaki.ts`.

To change the typeface or its weight, repeat those steps with another font file
and replace the three files. A font file of one fixed weight is needed: a
variable font is drawn at its default weight.
