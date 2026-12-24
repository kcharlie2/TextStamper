import { readFont, layout } from './text.js';
import { build } from './geometry.js';
import { normalize } from './options.js';
import { toStl } from './stl.js';

export { readFont, layout, build, normalize, toStl };
export { OPTIONS, TYPES, ALIGN, STYLES, applies, DEFAULT_TYPE, DEFAULT_MIRROR, defaultFor } from './options.js';

/** Text and an opened font to a solid: `{ positions, overall, text, notes }`, in mm. */
export function makeStamp(font, text, options) {
  const o = normalize(options);
  return build(layout(font, text, o).lines, o);
}
