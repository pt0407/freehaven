// What a Georgia farmer has put in a field: the map workers paint the ground with
// it and plant the orchards, forge/place.js stands the rows up. `sort` is the slow
// noise every field of the giga map comes from (tile.js), `low` the plain below
// the fall line, where the cotton is.
const roll = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

export const TILLED = 0.36;      // below this a roadside is somebody's field
export const DRAINED = 6, drained = (low) => (low === 'FL' ? 2.4 : DRAINED);        // and nothing is grown lower than this above the sea: that is marsh
// Florida's: cane on the black earth south of Okeechobee, oranges and berries on the sand of
// the ridge, tomatoes nobody sees (they are under plastic) and cattle everywhere
function sunny(x, z, side, sort) {
  const kx = x / 1000, kz = z / 1000, r = roll(Math.floor(x / 760), Math.floor(z / 760), 77 + side);
  if (kz > 1222 && kz < 1282 && kx > -420 && kx < -349) return r < 0.86 ? 'cane' : 'strawberry';
  if (kz < 990) return sort > 0.12 ? 'pasture' : r < 0.26 ? 'peanuts' : r < 0.42 && kx < -590 ? 'cotton' : r < 0.6 ? 'hay' : r < 0.72 ? 'corn' : r < 0.8 ? 'pecan' : 'pasture';
  return sort > 0.17 ? 'pasture' : r < (kz < 1245 ? 0.56 : 0.34) ? 'citrus' : r < (kz < 1245 ? 0.68 : 0.62) ? 'strawberry' : r < 0.76 ? 'hay' : 'pasture';
}
// `low` is the plain below the fall line, or 'FL'
export function crop(x, z, side, sort, low) {
  if (low === 'FL') return sunny(x, z, side, sort);
  if (sort > (low ? 0.2 : 0.02)) return 'pasture';
  const r = roll(Math.floor(x / 760), Math.floor(z / 760), 77 + side);
  if (low) return r < 0.32 ? 'cotton' : r < 0.52 ? 'peanuts' : r < 0.7 ? 'pecan' : r < 0.77 ? 'peach' : r < 0.87 ? 'corn' : 'hay';
  return r < 0.55 ? 'hay' : r < 0.68 ? 'corn' : r < 0.78 ? 'peach' : r < 0.86 ? 'cotton' : 'pasture';
}
// the ground under it, and how far back from the road it goes
export const TILTH = { hay: ['rgba(158,146,88,.75)', 52], corn: ['rgba(104,92,56,.9)', 23], cotton: ['rgba(150,104,72,.92)', 52], peanuts: ['rgba(104,104,56,.9)', 52], pecan: ['rgba(112,116,66,.8)', 62], peach: ['rgba(150,112,74,.8)', 56], citrus: ['rgba(188,176,136,.85)', 62], cane: ['rgba(58,50,40,.92)', 52], strawberry: ['rgba(176,164,130,.9)', 52] };
// orchards: how far apart, how tall, and which tree of woods.js
export const ORCHARD = { pecan: [13, 13.5, 3], peach: [6.4, 3.9, 0], citrus: [5.9, 3.9, 13] };
