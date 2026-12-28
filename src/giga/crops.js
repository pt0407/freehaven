// What a Georgia farmer has put in a field: the map workers paint the ground with
// it and plant the orchards, forge/place.js stands the rows up. `sort` is the slow
// noise every field of the giga map comes from (tile.js), `low` the plain below
// the fall line, where the cotton is.
const roll = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

export const TILLED = 0.36;      // below this a roadside is somebody's field
export const DRAINED = 6;        // and nothing is grown lower than this above the sea: that is marsh
export function crop(x, z, side, sort, low) {
  if (sort > (low ? 0.2 : 0.02)) return 'pasture';
  const r = roll(Math.floor(x / 760), Math.floor(z / 760), 77 + side);
  if (low) return r < 0.32 ? 'cotton' : r < 0.52 ? 'peanuts' : r < 0.7 ? 'pecan' : r < 0.77 ? 'peach' : r < 0.87 ? 'corn' : 'hay';
  return r < 0.55 ? 'hay' : r < 0.68 ? 'corn' : r < 0.78 ? 'peach' : r < 0.86 ? 'cotton' : 'pasture';
}
// the ground under it, and how far back from the road it goes
export const TILTH = { hay: ['rgba(158,146,88,.75)', 52], corn: ['rgba(104,92,56,.9)', 23], cotton: ['rgba(150,104,72,.92)', 52], peanuts: ['rgba(104,104,56,.9)', 52], pecan: ['rgba(112,116,66,.8)', 62], peach: ['rgba(150,112,74,.8)', 56] };
// orchards: how far apart, how tall, and which tree of woods.js
export const ORCHARD = { pecan: [13, 13.5, 3], peach: [6.4, 3.9, 0] };
