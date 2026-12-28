// The places everybody knows, where they really stand, under names that only
// nod to them. `at` is in surveyed metres (stretched by WIDE as they load),
// found from the two streets that meet there.
import { WIDE } from './scale.js';

// [id, name, under it, kind, x, z, [opens, shuts], colour, a line outside]
const LIST = [
  // malls
  ['columbus', 'COLUMBUS CIRCLE GALLERIA', 'SHOPS · DINING', 'mall', 350, -4376, [10, 21], 0x1d2433],
  ['hudson', 'HUDSON RAIL YARDS', 'THE SHOPS', 'mall', -1142, -2805, [10, 20], 0x2b3a4a],
  ['eastfield', 'EASTFIELD WORLD TRADE', 'THE CONCOURSE', 'mall', -2058, 1912, [10, 20], 0x3c4652],
  ['brookfeld', 'BROOKFELD PLACE', 'ON THE HUDSON', 'mall', -2355, 1661, [10, 20], 0x23423a],
  ['atlantic', 'ATLANTIC DEPOT MALL', 'BROOKLYN', 'mall', 727, 4972, [10, 21], 0x8a1f2b],
  ['kingscourt', 'KINGS COURT PLAZA', 'FLATBUSH', 'mall', 5360, 13235, [10, 21], 0x243f7a],
  ['queensway', 'QUEENSWAY CENTER', 'ELMHURST', 'mall', 9742, -520, [10, 21], 0x6a2f6e],
  ['bayplaza', 'BAY COURT PLAZA', 'CO-OP CITY', 'mall', 12983, -15608, [10, 21], 0x1f5a63],
  ['richmond', 'RICHMOND MALL', 'STATEN ISLAND', 'mall', -15353, 15536, [10, 21], 0x35502a],
  // the big stores
  ['stacys', 'STACY’S', 'HERALD SQUARE · SINCE 1858', 'store', -157, -2353, [10, 22], 0xb01224],
  ['bloomfields', 'BLOOMFIELD’S', 'LEXINGTON AVENUE', 'store', 1508, -3731, [10, 21], 0x111113],
  ['sax', 'SAX FIFTH AVENUE', 'NEW YORK', 'store', 748, -3320, [10, 20], 0x1b1b1f],
  ['pear', 'PEAR', 'FIFTH AVENUE · OPEN 24 HOURS', 'tech', 1101, -3959, [0, 24], 0xd9dde2],
  ['tiffin', 'TIFFIN & CO.', 'JEWELLERS', 'luxury', 1020, -3813, [10, 19], 0x6cc3bd],
  ['foa', 'F.O.A. SCHWARTZ', 'TOYS', 'toys', 604, -3308, [10, 20], 0xa4182c],
  ['cj', 'C&J PHOTO · VIDEO', 'THE PROFESSIONAL’S SOURCE', 'tech', -863, -2747, [9, 19], 0x1f5c2e],
  // eating
  ['kratz', 'KRATZ’S DELICATESSEN', 'SINCE 1888 · PASTRAMI', 'deli', -94, 704, [8, 3], 0x8e1b1b, true],
  ['ross', 'ROSS & DAUGHTERS', 'APPETIZING', 'deli', -155, 678, [8, 18], 0x1f4a6e, true],
  ['thrifty', 'THRIFTY CANDY', 'SINCE 1937', 'sweets', -124, 989, [10, 18], 0xc7322c],
  ['namwo', 'NAM WO TEA PARLOR', 'DOYERS STREET', 'diner', -1010, 1546, [11, 22], 0xb3261e],
  ['dipaolo', 'DI PAOLO’S', 'FINE FOODS', 'deli', -878, 1076, [9, 19], 0x2c5a3a],
  ['lombardo', 'LOMBARDO’S', 'COAL OVEN PIZZA', 'pizza', -793, 790, [11, 22], 0x1e5b38, true],
  ['jos', 'JO’S PIZZA', 'BY THE SLICE', 'pizza', -1383, -179, [10, 4], 0xb02a25, true],
  ['magnolian', 'MAGNOLIAN BAKERY', 'CUPCAKES', 'sweets', -1607, -807, [9, 23], 0x7fb59a, true],
  ['eatalia', 'EATALIA', 'FLATIRON', 'grocer', -296, -1428, [9, 23], 0x2e2e2e],
  ['chelsey', 'CHELSEY MARKET', 'FOOD HALL', 'grocer', -1591, -1443, [7, 23], 0x7a3b22],
  ['junies', 'JUNIE’S', 'CHEESECAKE · TIMES SQUARE', 'diner', 45, -3257, [7, 1], 0xd4621c],
  ['juniesbk', 'JUNIE’S', 'BROOKLYN · SINCE 1950', 'diner', 380, 4317, [7, 0], 0xd4621c],
  ['greys', 'GREY’S PAPAYA', 'FRANKS · OPEN 24 HOURS', 'pizza', 338, -5575, [0, 24], 0xe0a100, true],
  ['zabers', 'ZABER’S', 'UPPER WEST SIDE', 'grocer', 548, -6217, [8, 20], 0xd7681f],
  ['silvias', 'SILVIA’S', 'SOUL FOOD · HARLEM', 'diner', 3455, -8880, [8, 22], 0x6b1f55],
  ['halal', 'HALAL BROTHERS', '53RD & SIXTH', 'pizza', 591, -3680, [11, 4], 0xf2b21c, true],
  ['lugar', 'OTTO LUNGER', 'STEAK HOUSE · SINCE 1889', 'diner', 2006, 2092, [11, 22], 0x3a2416],
  ['nathaniel', 'NATHANIEL’S FAMOUS', 'CONEY ISLAND · 1916', 'pizza', 410, 17048, [10, 1], 0x1c7a3c, true],
  ['essex', 'ESSEX ROW MARKET', 'SINCE 1938', 'grocer', -184, 1141, [8, 20], 0x1d6b72],
  ['arthur', 'ARTHUR AVENUE ARCADE', 'THE BRONX', 'grocer', 8294, -14124, [8, 19], 0x2c5a3a],
  // books, shows and games
  ['stand', 'STAND BOOKS', '11 MILES OF BOOKS', 'books', -425, -501, [10, 22], 0xb0151c],
  ['comedy', 'COMEDY BASEMENT', 'LIVE TONIGHT', 'show', -1185, -191, [18, 2], 0x2a2140, true],
  ['bluetone', 'BLUE TONE', 'JAZZ CLUB', 'show', -1204, -222, [18, 2], 0x122a52],
  ['apolla', 'APOLLA THEATER', 'AMATEUR NIGHT', 'show', 2941, -9068, [12, 23], 0x8c1220],
  ['madison', 'MADISON CIRCLE GARDEN', 'TONIGHT: NEW YORK', 'arena', -463, -2337, [10, 23], 0x123a7a],
  ['bombers', 'BOMBERS STADIUM', 'HOME OF THE BRONX BOMBERS', 'arena', 5058, -11015, [11, 23], 0x14213d],
  ['barkley', 'BARKLEY CENTER', 'BROOKLYN', 'arena', 700, 5030, [11, 23], 0x1a1a1c],
];

export const SPOTS = LIST.map(([id, name, sub, kind, x, z, hours, colour, line], i) => ({ id, name, sub, kind, x: x * WIDE, z: z * WIDE, hours, colour, line: !!line, n: i }));
