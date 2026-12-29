// The places a city is known by. Every city on the giga map answers the same
// checklist, so that none is left without its stadium or its airport because
// nobody thought of it: tools/landmarks.mjs fails while a line is open. What the
// answers say is in states/<state>-sights.js.
//
// A sight stands on whole blocks of its city, counted from the middle as the
// street names are: [west, north, east, south]. No street runs through them,
// nothing else is built on them and the ground is level (towns.js, land.js).
export const CHECKLIST = {
  stadium: 'football or soccer stadium', ballpark: 'baseball park', arena: 'indoor arena', airport: 'airport', capitol: 'capitol, or the city hall or courthouse everyone knows', university: 'university campus',
  museum: 'museum or aquarium', park: 'the main park', towers: 'the towers people know by name', convention: 'convention centre', station: 'railway or metro station', mall: 'the big mall', more: 'whatever else it is famous for',
};
// what an answer can be besides a sight
export const NONE = 'none';                    // it really has none
export const bridge = (name) => ({ bridge: name });       // stands on an interstate: states/spans.js has it
export const later = (what) => ({ later: what });      // it has one, and it is still to be made

const EDGE = 14.5;           // from the middle of the street round it to its own ground

// where each stands, in metres on the giga map, from the city it belongs to
export function resolve(city, [bu, bv], list, id) {
  const cos = Math.cos(city.turn || 0), sin = Math.sin(city.turn || 0), out = [];
  for (const [line, answers] of Object.entries(list)) for (const s of Array.isArray(answers) ? answers : [answers]) {
    if (!s?.blocks) continue;
    const [i0, j0, i1, j1] = s.blocks, u = (i0 + i1) / 2 * bu, v = (j0 + j1) / 2 * bv;
    out.push({ ...s, line, state: id, city: city.name, x: +(city.x * 1000 + cos * u - sin * v).toFixed(2), z: +(city.z * 1000 + sin * u + cos * v).toFixed(2), turn: city.turn || 0, w: +((i1 - i0) * bu - EDGE * 2).toFixed(1), d: +((j1 - j0) * bv - EDGE * 2).toFixed(1) });
  }
  return out;
}

// what lies round it: level ground, then a slope down or up to the country
export const LEVEL = 42;
// is block (i, j) one of a sight's own? and how many blocks from it is a corner
export const holds = (s, i, j) => i >= s.blocks[0] && i < s.blocks[2] && j >= s.blocks[1] && j < s.blocks[3];
export const blocksOff = (s, i, j) => Math.max(s.blocks[0] - i, i - s.blocks[2], s.blocks[1] - j, j - s.blocks[3], 0);

// how far outside a sight's own ground a spot is, nought or less inside
export function outside(s, x, z) {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.turn), n = Math.sin(s.turn), u = Math.abs(dx * c + dz * n) - s.w / 2, v = Math.abs(dz * c - dx * n) - s.d / 2;
  return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
}
