// HarfBuzz, the shaper browsers use, fetched only when a font one already has is opened: it tells which glyphs the font itself draws for each letter.
// A plain script with its wasm inside, so it loads from a folder on the computer too, where modules and fetch are refused.
import * as hb from 'harfbuzzjs';
window.yadawiHB = hb.ready.then(() => hb);
