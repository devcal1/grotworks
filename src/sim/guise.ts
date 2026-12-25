/**
 * What a goblin looks like, as its player chose it: a handful of whole numbers, one for each of `PARTS`,
 * each an index into that part's list. The server keeps skins apart, so nobody is mistaken for anybody.
 */
export type Guise = number[];

/** A skin is three inks, and the colour of its player's name. */
export interface Skin { name: string; called: string; base: string; light: string; flush: string; ink: string }
export const SKINS: Skin[] = [
  { name: 'Bog green', called: 'The green one', base: '#5d932a', light: '#b4c65a', flush: '#b8482c', ink: '#b9e08a' },
  { name: 'Verdigris', called: 'The teal one', base: '#2f8f7a', light: '#8cc4a0', flush: '#b8586a', ink: '#8fe3cf' },
  { name: 'Old mustard', called: 'The yellow one', base: '#b9b43a', light: '#e2dc94', flush: '#c23f34', ink: '#f6d873' },
  { name: 'Plum', called: 'The purple one', base: '#80598f', light: '#bd96b4', flush: '#c4506a', ink: '#d6b0f2' },
  { name: 'Boiled crab', called: 'The red one', base: '#b04a30', light: '#e2a07a', flush: '#7e1f2c', ink: '#ff9d7e' },
  { name: 'Drowned blue', called: 'The blue one', base: '#3d64a6', light: '#92b2da', flush: '#a84a78', ink: '#9cc0ff' },
  { name: 'Candle wax', called: 'The pale one', base: '#c4b094', light: '#eee2cc', flush: '#cc5a50', ink: '#fff0d8' },
  { name: 'Barnacle grey', called: 'The grey one', base: '#6b7274', light: '#aab2ac', flush: '#94525a', ink: '#c3ccd0' },
];

/** The model, how broad and tall it is drawn, and how steeply its ears rise, in radians. */
export const FACES = [
  { name: 'The bosun', wide: 1, tall: 1, ears: 0.62 },
  { name: 'The stoker', wide: 0.95, tall: 1.06, ears: 0.12 },
  { name: 'The cook', wide: 1.06, tall: 0.94, ears: -0.42 },
  { name: 'The diver', wide: 0.97, tall: 0.99, ears: 1.35 },
];

export const EARS = [
  { name: 'As born', size: 1, lift: 0 },
  { name: 'Magnificent', size: 1.4, lift: 0 },
  { name: 'Stubs', size: 0.55, lift: 0 },
  { name: 'Drooping', size: 1.1, lift: -0.75 },
  { name: 'Pricked', size: 1.1, lift: 0.75 },
];

/** By the names of their meshes in goblin-heads.glb. A `hat` flattens the ears under it, and will not go in a helmet. */
export const TOPS: { name: string; mesh: string; hat?: boolean }[] = [
  { name: 'Topknot', mesh: 'topknot' }, { name: 'Crest', mesh: 'crest' }, { name: 'Great moustache', mesh: 'moustache' }, { name: 'Shock and goggles', mesh: 'shock' },
  { name: 'Plaits', mesh: 'braids' }, { name: 'Bandana', mesh: 'bandana' }, { name: 'Cooking pot', mesh: 'pot', hat: true }, { name: 'Good hat', mesh: 'hat', hat: true }, { name: 'Bald as an egg', mesh: '' },
];

export const HAIRS = [
  { name: 'Bilge plum', ink: '#4b3a5e' }, { name: 'Ember', ink: '#d2541c' }, { name: 'Salt white', ink: '#d9cfc0' }, { name: 'Pitch', ink: '#26222c' },
  { name: 'Rope brown', ink: '#6e4426' }, { name: 'Brass', ink: '#c79a3a' }, { name: 'Weed green', ink: '#3f6b3a' }, { name: 'Anemone', ink: '#b84a7a' },
];

export const CLOTHS = [
  { name: 'Red', ink: '#a5302a' }, { name: 'Ochre', ink: '#c98a22' }, { name: 'Blue', ink: '#2f5f96' }, { name: 'Green', ink: '#4c7a35' },
  { name: 'Purple', ink: '#6a3d78' }, { name: 'Tarred', ink: '#3a3640' }, { name: 'Sailcloth', ink: '#b9a684' }, { name: 'Sea green', ink: '#2a7a78' },
];

/** The same ink twice is a plain one. */
export const SHIRTS = [
  { name: 'Linen', ink: '#c9b493', stripe: '#c9b493' }, { name: 'Navy stripes', ink: '#cfc3a6', stripe: '#2c4a63' }, { name: 'Dishwater', ink: '#b8a58c', stripe: '#b8a58c' }, { name: 'Rust', ink: '#a86a44', stripe: '#a86a44' },
  { name: 'Red stripes', ink: '#cfc3a6', stripe: '#9c3228' }, { name: 'Soot', ink: '#4a454c', stripe: '#4a454c' }, { name: 'Wasp', ink: '#c79a3a', stripe: '#33291f' },
];

/** In the order a guise lists them, which is also the order the mirror does. */
export const PARTS = [
  { key: 'face', words: 'Face', list: FACES }, { key: 'skin', words: 'Skin', list: SKINS }, { key: 'ears', words: 'Ears', list: EARS }, { key: 'top', words: 'On top', list: TOPS },
  { key: 'hair', words: 'Hair', list: HAIRS }, { key: 'cloth', words: 'Overalls', list: CLOTHS }, { key: 'shirt', words: 'Shirt', list: SHIRTS },
] as const;
const [FACE, SKIN, EAR, TOP, HAIR, CLOTH, SHIRT] = [0, 1, 2, 3, 4, 5, 6] as const;
export const SKIN_PART = SKIN;

/** What the four seats of a crew wear until their players choose. */
export const CLASSIC: Guise[] = [[0, 0, 0, 0, 0, 0, 0], [1, 1, 0, 1, 1, 1, 1], [2, 2, 0, 2, 2, 2, 2], [3, 3, 0, 3, 3, 3, 3]];

/** Everything about a guise, looked up. */
export const worn = (g: Guise) => ({
  face: g[FACE]!, build: FACES[g[FACE]!]!, skin: SKINS[g[SKIN]!]!, ears: EARS[g[EAR]!]!, top: TOPS[g[TOP]!]!, hair: HAIRS[g[HAIR]!]!, cloth: CLOTHS[g[CLOTH]!]!, shirt: SHIRTS[g[SHIRT]!]!,
});

/** A guise from outside, if it is one. */
export function cleanGuise(from: unknown): Guise | undefined {
  if (!Array.isArray(from) || from.length !== PARTS.length) return undefined;
  return PARTS.every(({ list }, i) => Number.isInteger(from[i]) && from[i] >= 0 && from[i] < list.length) ? [...from] : undefined;
}

/** The next choice for one part, `way` 1 or -1, passing over skins that others have. */
export function changed(g: Guise, part: number, way: number, others: Guise[]): Guise {
  const next = [...g];
  const many = PARTS[part]!.list.length;
  const taken = part === SKIN ? new Set(others.map((o) => o[SKIN])) : null;
  do next[part] = (next[part]! + way + many) % many;
  while (taken?.has(next[part]!) && next[part] !== g[part]);
  return next;
}

/** The same guise, in the nearest skin that none of the others has. */
export const apart = (g: Guise, others: Guise[]): Guise => (others.some((o) => o[SKIN] === g[SKIN]) ? changed(g, SKIN, 1, others) : [...g]);
