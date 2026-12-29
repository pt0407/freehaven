// The phone: O takes it out, the mouse or the number keys work it. Calls and
// messages, a cab to where he stands, maps of the real places, the news, the
// bank, food to the door, the weather, the camera and what he has done so far.
import { settings } from './settings.js';
import { TIERS } from './taxi.js';
import { CAST, STORY } from './story.js';
import * as THREE from 'three';
import { SKIES } from './weather.js';
import { YARD } from './shipyard.js';
import { SPOTS } from './spots.js';
import { isOpen } from './day.js';
import { BRANDS, FLEET, MODELS } from './cargen/index.js';
import { TRICKS, tricksOf } from './tricks.js';

// [page, icon, colour, name under the icon]
const APPS = [
  ['Phone', '📞', '#2fbf5b'], ['Messages', '💬', '#2f9bff'], ['Vrooma', 'V', '#101114'], ['Maps', '🗺️', '#3a7d5a'],
  ['Bank', '🏦', '#3452a5'], ['News', '📰', '#c2453a'], ['Camera', '📷', '#5a5f68'], ['Weather', '⛅', '#3f8fd1'],
  ['Food', '🍔', '#e0782a'], ['Heists', '💼', '#6b4aa8', 'Jobs'], ['Stats', '📊', '#2a8c8c'],
  ['Cars', '🚗', '#b0472e'], ['Cheats', '🎮', '#8a2f6b'],
];
// what a new one costs, by what kind of car it is
const PRICE = { supercar: 240000, 'electric hypercar': 310000, 'grand tourer': 165000, 'sports car': 118000, 'luxury saloon': 280000, 'luxury SUV': 104000, 'classic muscle': 72000, 'classic cruiser': 88000, 'executive saloon': 82000, 'off-roader': 58000, 'electric saloon': 49000, 'muscle car': 46000, roadster: 31000, estate: 47000, 'family SUV': 52000, pickup: 41000, 'compact SUV': 29000, 'people carrier': 34000, 'full-size saloon': 26000, saloon: 24000, hatchback: 19500, 'city car': 14500, 'delivery van': 33000, 'electric SUV': 71000, 'classic saloon': 27000 };
// what can be sent for: a kind of car, what the app calls it, and what it says about it
const priceOf = (kind) => MODELS[kind].price || PRICE[MODELS[kind].class] || 25000;
const titled = (words) => words.charAt(0) + words.slice(1).toLowerCase();
const carName = (kind) => { const m = MODELS[FLEET[kind]?.model || kind]; return `${titled(BRANDS[m.brand].name)} ${titled(m.name)}`; };
// the ones that stay on until turned off
const CHEATS = [
  ['guns', 'Guns anywhere'],
  ['health', 'Never hurt'],
  ['ammo', 'Endless ammo'],
  ['cars', 'Any car for free'],
  ['fly', 'Flight'],
];
const GROUPS = [
  ['Restaurants', ['restaurant', 'fastfood']], ['Coffee and bakeries', ['cafe', 'bakery']], ['Bars', ['bar']],
  ['Groceries and delis', ['grocery', 'deli']], ['Pharmacies', ['pharmacy']], ['Banks', ['bank']], ['Clinics', ['clinic']], ['Barbers', ['barber']],
];
const FAMOUS = [['Malls and big stores', ['mall', 'store', 'tech', 'luxury', 'toys']], ['Famous food', ['deli', 'diner', 'pizza', 'sweets', 'grocer']], ['Shows, books and arenas', ['books', 'show', 'arena']]];
const money = (n) => `${n < 0 ? '−' : '+'}$${Math.abs(n).toLocaleString('en-US')}`;

const STYLE = `
#phone { position: absolute; right: 24px; bottom: 30px; width: 300px; height: 600px; max-height: 84vh; box-sizing: border-box; border: 8px solid #08080a; border-radius: 44px; background: linear-gradient(160deg, #24365e, #1b1636 55%, #3a1d3c); color: #f2f4f8; font: 14px/1.4 system-ui, sans-serif; overflow: hidden; box-shadow: 0 0 0 2px #3a3d45, 0 18px 50px rgba(0,0,0,.6); z-index: 6; pointer-events: auto; display: flex; flex-direction: column; user-select: none; cursor: default; }
#phone[hidden] { display: none; }
#phone * { pointer-events: auto !important; }     /* the rest of the overlay lets clicks through */
#phone .status { display: flex; justify-content: space-between; align-items: center; padding: 9px 20px 4px; font-weight: 700; font-size: 13px; }
#phone .notch { width: 84px; height: 22px; background: #000; border-radius: 14px; }
#phone .head { display: flex; align-items: center; gap: 8px; padding: 6px 14px; font-weight: 700; font-size: 18px; }
#phone .back { cursor: pointer; opacity: .8; font-size: 22px; line-height: 1; padding: 0 4px; }
#phone .body { flex: 1; overflow-y: auto; padding: 2px 14px 10px; scrollbar-width: none; }
#phone .clock { text-align: center; margin: 2px 0 10px; }
#phone .clock b { display: block; font-size: 44px; font-weight: 300; line-height: 1.05; }
#phone .clock span { opacity: .75; }
#phone .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 6px; }
#phone .app { text-align: center; cursor: pointer; position: relative; font-size: 12px; }
#phone .app i { display: flex; align-items: center; justify-content: center; width: 50px; height: 50px; margin: 0 auto 2px; border-radius: 13px; font-size: 25px; font-style: normal; box-shadow: 0 3px 8px rgba(0,0,0,.35); }
#phone .app:hover i { filter: brightness(1.18); }
#phone .app em { position: absolute; top: -5px; right: 14px; background: #ff3b30; border-radius: 10px; min-width: 19px; font: 700 12px/19px system-ui; }
#phone .row { display: flex; justify-content: space-between; gap: 8px; padding: 9px 11px; margin: 5px 0; border-radius: 12px; background: rgba(255,255,255,.1); cursor: pointer; }
#phone .row:hover { background: rgba(255,255,255,.2); }
#phone .row span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#phone .row span:last-child { opacity: .65; white-space: nowrap; }
#phone .row small { display: block; opacity: .6; font-size: 11.5px; }
#phone .text { opacity: .88; margin: 4px 0 8px; }
#phone .msg { max-width: 82%; padding: 8px 12px; margin: 5px 0; border-radius: 16px; background: rgba(255,255,255,.14); }
#phone .msg.mine { margin-left: auto; background: #2f7fe0; }
#phone .msg small { display: block; opacity: .55; font-size: 10px; }
#phone .call { text-align: center; padding-top: 16px; }
#phone .call i { display: flex; align-items: center; justify-content: center; width: 96px; height: 96px; margin: 0 auto 10px; border-radius: 50%; background: #59607a; font: 600 40px system-ui; font-style: normal; }
#phone .call p { text-align: left; background: rgba(0,0,0,.35); border-radius: 12px; padding: 9px 12px; }
#phone .end { width: 64px; height: 64px; margin: 4px auto; border-radius: 50%; background: #e5372b; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 26px; }
#phone img { width: 48%; margin: 1%; border-radius: 8px; }
#phone .foot { text-align: center; opacity: .45; font-size: 11px; padding: 4px 0 2px; }
#phone .home { width: 110px; height: 5px; border-radius: 3px; background: #fff; opacity: .7; margin: 2px auto 8px; cursor: pointer; }
`;

export class Phone {
  constructor(game, saved = {}) {
    this.game = game;
    this.open = false;
    this.page = 'home';
    this.way = null;                // where the map is leading him
    this.book = saved.book || [];   // money in and out
    this.texts = saved.texts || [];     // { from, words, at, mine, unread, replies }
    this.sent = saved.sent || {};       // which of the story's texts have come
    this.cheats = { ...saved.cheats };
    this.stats = { walked: 0, driven: 0, dead: 0, blasts: 0, photos: 0, earned: 0, spent: 0, ...saved.stats };
    this.last = null;
    this.money = game.money;
    this.why = '';
    this.order = null;
    this.photos = [];
    this.call = null;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    const el = document.createElement('div');
    el.id = 'phone';
    el.hidden = true;
    // a click on the phone is not a punch
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('wheel', (e) => e.stopPropagation());
    document.getElementById('hud').append(el);
    this.el = el;
  }

  save() { return { book: this.book.slice(-40), stats: this.stats, texts: this.texts.slice(-40), sent: this.sent, cheats: this.cheats }; }

  toggle() {
    this.open = !this.open;
    this.el.hidden = !this.open;
    this.page = 'home';
    this.call = null;
    const canvas = this.game.renderer.domElement;
    // the pointer comes out to work it, and goes back after
    if (this.open) document.exitPointerLock?.();
    else canvas.requestPointerLock?.()?.catch?.(() => {});
    this.game.sound.tone(this.open ? 880 : 520, 0.06, 0.05);
    if (this.open) this.draw();
  }

  // places a car can be asked for, the map first
  // the places worth being driven to: New York has its own list, anywhere else it is
  // his own doors and the landmarks of the town he is in
  sights() {
    const { frames, state, town, sights, player: { at } } = this.game;
    if (frames.home) return SPOTS;
    const plain = (s) => s.toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase()).replace(/\b(Of|The|And|At)\b/g, (w, _, i) => (i ? w.toLowerCase() : w));
    return [...town.places, ...sights.sites.filter((e) => e.site.name && !e.site.wild).map(({ site }) => ({ x: site.x - state.fx, z: site.z - state.fz, name: plain(site.name), kind: 'sight' }))].filter((s) => Math.hypot(s.x - at.x, s.z - at.z) < 9000);
  }

  #spots(then) {
    const g = this.game, { at } = g.player, near = this.sights().map((s) => ({ s, d: Math.hypot(s.x - at.x, s.z - at.z) })).filter((q) => q.d > 120 && q.d < 6000).sort((a, b) => a.d - b.d).slice(0, g.frames.home ? 4 : 7);
    return [['Pick on the map', '›', () => this.#onMap(then)], ...(this.way ? [[this.way.name, 'your marker', () => then({ ...this.way })]] : []),
      ...near.map(({ s, d }) => [s.name, d > 950 ? `${(d / 1609).toFixed(1)} mi` : `${Math.round(d)} m`, () => then({ x: s.x, z: s.z, name: s.name })])];
  }

  // ---- messages ----

  text(from, words, replies = null, key = null) {
    if (key) {
      if (this.sent[key]) return;
      this.sent[key] = true;
    }
    this.texts.push({ from, words, at: this.game.clock.text(), unread: true, replies });
    if (this.texts.length > 40) this.texts.shift();
    this.game.sound.tone(1320, 0.07, 0.12, 1320);
    this.game.sound.tone(1760, 0.09, 0.1, 1760, 0.09);
    this.game.hud.toast(`💬 ${from}: ${words.length > 58 ? `${words.slice(0, 56)}…` : words}   (O)`);
    this.draw();
  }

  // with the story set aside its people are not in his messages, but stay in the save
  get inbox() { return STORY ? this.texts : this.texts.filter((t) => !CAST.includes(t.from)); }

  get unread() { return this.inbox.filter((t) => t.unread).length; }

  // what the people in his life send, as things happen
  #news() {
    const g = this.game, story = g.story;
    if (!STORY || story.inPrologue || story.busy) return;
    if (story.done === 0) {
      this.text('Marisol', 'You landed? Come straight to Seventh. Take a cab if you must.', [['On my way', 'Good. The door is the one by the alley.'], ['Busy', 'Busy people also eat. Come.']], 'landed');
    } else {
      this.text('Teo', 'You swung a bat at Crane?? You are out of your mind. Proud of you.', [['He started it', 'He always does. Watch the green vans.'], ['Need a car', 'Garage. I never said I had a good one.']], 'bat');
      this.text('Dee', 'New stock in. Tell them the lady on Seventh sent you.', null, 'stock');
    }
    if (g.clock.day > 0 && g.clock.hour >= 8 && g.clock.hour < 12) this.text('Marisol', 'Morning. There is coffee. Do not make me ask twice.', [['Coming', 'Good.'], ['Later', 'It will be cold later.']], `morning${g.clock.day}`);
  }

  // ---- calls ----

  #contacts() {
    const g = this.game, night = g.story.inPrologue, done = g.story.done;
    const go = (place, name) => () => {
      const at = place === 'walkup' ? g.story.spotAt('walkup', 0) : g.places[place];
      this.way = { x: at.x, z: at.z, name };
      g.hud.toast(`Guiding to ${name}`);
    };
    const others = [
      { name: 'Vrooma help', sub: '24 hours', lines: ['Thanks for calling Vrooma. It is quicker in the app.'], then: ['Open the app', () => this.go('Vrooma')] },
      { name: '911', sub: 'Emergency', lines: ['911, what is the address of your emergency?', 'Sir? Sir, this line is for emergencies.'] },
    ];
    if (!STORY) return [
      { name: 'The garage', sub: 'Repairs and parts', lines: ['Garage. Bring it round, we will have a look.'], then: ['Show me the way', go('garage', 'The garage')] },
      { name: 'Dee’s Pawn', sub: 'Avenue B', lines: ['Counter is open. Cash, no questions.'], then: ['Show me the way', go('pawn', 'Dee’s Pawn')] },
      ...others,
    ];
    return [
      { name: 'Marisol', sub: 'Aunt', lines: night ? ['It is late, Rafa.', 'Whatever Teo is paying you, it is not enough. Come home.']
        : done === 0 ? ['Rafa? Where are you? Dinner is going cold.', 'Seventh Street, same door as always.']
          : ['Eat something today.', 'The green vans were on the block again. Keep your eyes open.'], then: night ? null : ['Show me the way', go('walkup', 'Marisol’s')] },
      { name: 'Teo', sub: 'Old friend', lines: night ? ['I am right in front of you, man. Put the phone away.']
        : ['Yo. You need wheels, the garage still owes me.', 'Do not tell them I sent you. Actually do. It makes them nervous.'], then: night ? null : ['Show me the garage', go('garage', 'The garage')] },
      ...(done > 0 ? [{ name: 'Dee', sub: 'Pawn, Avenue B', lines: ['Counter is open. Cash, no questions.', 'And nothing that is still warm.'], then: ['Show me the shop', go('pawn', 'Dee’s')] }] : []),
      ...others,
    ];
  }

  ring(contact) {
    this.call = { ...contact, t: 0, said: 0 };
    this.go('call');
    for (let i = 0; i < 2; i++) this.game.sound.tone(440, 0.35, 0.08, 440, i * 0.6);
  }

  hang() {
    this.call = null;
    this.game.sound.tone(300, 0.15, 0.08, 220);
    this.go('Phone');
  }

  // ---- the screens ----

  // each is a title, some lines of text, and choices bound to number keys
  #screen() {
    const g = this.game, p = g.player;
    const dist = (at) => `${Math.round(Math.hypot(at.x - p.at.x, at.z - p.at.z))} m`;
    switch (this.page) {
      case 'Phone': return { title: 'Phone', choices: this.#contacts().map((c) => [c.name, c.sub, () => this.ring(c)]) };
      case 'call': return { title: '', call: this.call, choices: [...(this.call?.then && this.call.said >= this.call.lines.length ? [[this.call.then[0], '', () => { const act = this.call.then[1]; this.call = null; this.page = 'home'; act(); }]] : []), ['End call', '', () => this.hang()]] };
      case 'Messages': {
        const who = [...new Set(this.inbox.map((t) => t.from).reverse())];
        return { title: 'Messages', text: who.length ? [] : ['No messages yet.'], choices: who.map((name) => {
          const thread = this.texts.filter((t) => t.from === name), last = thread[thread.length - 1];
          return [`${thread.some((t) => t.unread) ? '● ' : ''}${name}: ${last.words}`, '', () => this.go('thread', name)];
        }) };
      }
      case 'thread': {
        const thread = this.texts.filter((t) => t.from === this.about);
        for (const t of thread) t.unread = false;
        const open = thread[thread.length - 1];
        return { title: this.about, messages: thread.slice(-8), choices: (open?.replies || []).map(([mine, back]) => [mine, 'send', () => {
          open.replies = null;
          this.texts.push({ from: this.about, words: mine, mine: true, at: g.clock.text() });
          this.texts.push({ from: this.about, words: back, at: g.clock.text() });
          this.draw();
        }]) };
      }
      case 'Vrooma': {
        const n = g.taxi.now;
        if (n) {
          const doing = { finding: 'Finding you a driver', coming: n.car?.auto ? 'Your car is coming' : `${n.who} is on the way`, parking: 'Pulling in', waiting: 'Waiting at the kerb', riding: 'On the way' }[n.state];
          return { title: n.meter ? 'City cab' : 'Vrooma', text: [doing, n.car && !n.meter ? `${g.taxi.looks(n.car)}${n.car.auto ? '' : `  ·  ★ ${n.stars}`}` : '', n.to ? `${n.to.name}  ·  $${n.fare}` : ''].filter(Boolean), choices: [
            ...(n.state === 'finding' ? [] : [['Change where to', 'map', () => this.#onMap((spot) => g.taxi.redirect(spot))]]),
            n.state === 'riding' ? ['Stop here and get out', '', () => { this.toggle(); g.taxi.use(); }] : ['Cancel the ride', '', () => { g.taxi.dismiss(); this.draw(); }],
          ] };
        }
        if (g.taxi.rate) {
          const { who, fare } = g.taxi.rate, tip = (k) => () => { g.taxi.rate = null; const t = Math.round(fare * k); if (t && g.money >= t) g.earn(-t, `Tip for ${who}`); this.draw(); };
          return { title: 'Vrooma', text: [`How was the ride with ${who}?`], choices: [['No tip', '', tip(0)], ['Tip 10%', `$${Math.round(fare * 0.1)}`, tip(0.1)], ['Tip 20%', `$${Math.round(fare * 0.2)}`, tip(0.2)]] };
        }
        const why = g.taxi.refusal();
        if (why) return { title: 'Vrooma', text: [why] };
        const surge = g.taxi.surge;
        return { title: 'Vrooma', text: ['Where to?', ...(surge > 1 ? [`Busy just now: prices are ${surge}×`] : [])], choices: this.#spots((spot) => this.go('ride', spot)) };
      }
      case 'ride': return { title: this.about.name, text: ['Choose a ride'], choices: TIERS.map((t) => [t.name, `$${g.taxi.fare(this.about, t)}`, () => { if (g.taxi.call(this.about, t)) { this.page = 'Vrooma'; this.draw(); } }, t.about]) };
      case 'where': return { title: 'Where to?', text: ['The driver is waiting'], choices: this.#spots((spot) => { if (g.taxi.redirect(spot) && this.open) this.toggle(); }) };
      case 'Maps': return { title: 'Maps', text: this.way ? [`Heading to ${this.way.name}`] : ['Real places near you'], choices: [
        ['📍 Pick on the map', '›', () => this.#onMap((spot) => { this.way = spot; g.hud.toast(`Guiding to ${spot.name}`); })],
        ...(g.frames.home ? FAMOUS : [['Landmarks', ['sight']]]).map(([name, kinds]) => [`★ ${name}`, '›', () => this.go('famous', { name, kinds })]),
        ...GROUPS.map(([name, kinds]) => [name, '', () => this.go('near', { name, kinds })]),
        ...(this.way ? [['Stop guiding', '', () => { this.way = null; this.draw(); }]] : []),
      ] };
      case 'famous': {
        const { name, kinds } = this.about;
        const found = this.sights().filter((s) => kinds.includes(s.kind)).map((s) => ({ s, d: Math.hypot(s.x - p.at.x, s.z - p.at.z) })).sort((a, b) => a.d - b.d);
        return { title: name, choices: found.map(({ s, d }) => [s.name, `${isOpen(s.hours, g.clock.hour) ? '' : 'shut · '}${d > 950 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`}`, () => {
          this.way = { x: s.x, z: s.z, name: s.name };
          g.hud.toast(`Guiding to ${s.name}`);
          this.go('Maps');
        }]) };
      }
      case 'near': {
        const { name, kinds } = this.about;
        const found = g.world.buildings.shops.filter((s) => kinds.includes(s.kind))
          .map((s) => ({ s, d: Math.hypot(s.x - p.at.x, s.z - p.at.z) })).sort((a, b) => a.d - b.d).slice(0, 8);
        return { title: name, choices: found.map(({ s, d }) => [s.name, `${Math.round(d)} m`, () => {
          this.way = { x: s.x + s.nx, z: s.z + s.nz, name: s.name };
          g.hud.toast(`Guiding to ${s.name}`);
          this.go('Maps');
        }]) };
      }
      case 'News': {
        const news = g.police.headlines;
        return { title: 'News', text: news.length ? news.map((n) => `${n.at}  ${n.words}${n.where ? `, ${n.where}` : ''}${n.about ? ` — police seek ${n.about}` : ''}`) : ['Nothing has happened in the East Village today.'] };
      }
      case 'Bank': return { title: `Balance  $${g.money.toLocaleString('en-US')}`, text: this.book.length ? this.book.slice(-12).reverse().map((e) => `${money(e.sum)}   ${e.why}   · ${e.at}`) : ['No transactions yet.'] };
      case 'Food': {
        const near = g.world.buildings.shops.filter((s) => s.kind === 'restaurant' || s.kind === 'fastfood')
          .sort((a, b) => Math.hypot(a.x - p.at.x, a.z - p.at.z) - Math.hypot(b.x - p.at.x, b.z - p.at.z)).slice(0, 6);
        return { title: 'Food delivery', text: this.order ? [`${this.order.name}: on its way, ${Math.ceil(this.order.left)} s`] : ['Brought to wherever you are.'],
          choices: this.order ? [] : near.map((s, i) => [s.name, `$${16 + i * 2}`, () => this.#food(s.name, 16 + i * 2)]) };
      }
      case 'Weather': return { title: 'Weather', text: [`Now: ${SKIES[g.weather.kind].name}`, '', ...g.weather.forecast().map((f) => `${String(f.hour).padStart(2, '0')}:00   ${f.name}`)] };
      case 'Heists': return { title: 'Jobs going', text: this.way ? [`Heading to ${this.way.name}`] : ['Pick one to be shown the door'], choices: g.ops.sites.map((s) => [s.name, dist(s), () => {
        this.way = { x: s.x + s.door.nx, z: s.z + s.door.nz, name: s.name };
        g.hud.toast(`Guiding to ${s.name}`);
        this.go('Heists');
      }]) };
      case 'Camera': return { title: 'Camera', text: [`${this.photos.length} photos this visit`], images: this.photos.slice(-4), choices: [['Take a photo', '', () => this.#photo()]] };
      case 'Stats': {
        const s = this.stats;
        return { title: 'So far', text: [`Days in the city   ${g.clock.day + 1}`, `Walked   ${(s.walked / 1000).toFixed(2)} km`, `Driven   ${(s.driven / 1000).toFixed(2)} km`,
          `Money made   $${s.earned.toLocaleString('en-US')}`, `Money spent   $${s.spent.toLocaleString('en-US')}`, `People dead around you   ${s.dead}`, `Cars blown up   ${s.blasts}`, `Photos   ${s.photos}`] };
      }
      case 'Cars': return { title: 'Cars', text: [`Your car: ${carName(g.ride.kind)}. P brings it to you.`], choices: [
        ...g.owned.filter((o) => o.kind !== g.ride.kind).map((o) => [carName(o.kind), 'Bring it', () => this.#bring(o.kind, o.config)]),
        ['Buy a car', '›', () => this.go('brands')],
      ] };
      case 'brands': return { title: 'Buy a car', choices: Object.entries(BRANDS).map(([id, b]) => [titled(b.name), `${b.about}  ›`, () => this.go('models', { brand: id })]) };
      case 'models': return { title: titled(BRANDS[this.about.brand].name), choices: Object.keys(MODELS).filter((k) => MODELS[k].brand === this.about.brand && k !== 'transit' && !MODELS[k].cabOnly).map((k) => [titled(MODELS[k].name), g.owned.some((o) => o.kind === k) ? 'yours' : `$${priceOf(k).toLocaleString('en-US')}`, () => this.go('model', { brand: this.about.brand, kind: k })]) };
      case 'model': {
        const { kind } = this.about, m = MODELS[kind], cost = priceOf(kind), mine = g.owned.some((o) => o.kind === kind) || g.ride.kind === kind, tricks = tricksOf({ kind }).map((t) => TRICKS[t].name);
        return { title: titled(m.name), text: [`${titled(m.class)}  ·  ${Math.round(m.drive.top * 2.237)} mph  ·  ${m.drive.wheels.toUpperCase()}${m.electric ? '  ·  electric' : ''}`, tricks.length ? `Features: ${tricks.join(', ')}` : ''].filter(Boolean),
          choices: mine ? [['Bring it to me', '', () => this.#bring(kind, g.owned.find((o) => o.kind === kind)?.config)]] : [['Buy it', `$${cost.toLocaleString('en-US')}`, () => this.#buyCar(kind, cost)], ...(this.cheats.cars ? [['Take it for free', 'cheat', () => this.#bring(kind)]] : [])] };
      }
      case 'Time': return { title: 'Time control', text: [`${settings.name('BracketLeft')}  slower     ${settings.name('BracketRight')}  faster     ${settings.name('Backslash')}  stop everyone else`], choices: g.cheats.rows() };
      case 'Cheats': return { title: 'Cheats', text: ['Tap to turn one on or off'], choices: [
        ...CHEATS.map(([id, name]) => [name, this.cheats[id] ? 'ON' : 'off', () => this.#cheat(id, name)]),
        ['Spectator mode', 'J', () => { this.cheats.spectate = true; g.keep(); g.cheats.leave(); }],
        ['Time control', '›', () => { this.cheats.time = true; g.keep(); this.go('Time'); }],
        ['Lose the police', '', () => { g.police.clear(); g.hud.toast('Nobody is looking for you'); }],
        ['$10,000', '', () => { this.why = 'Cheat'; g.money += 10000; g.sound.cash(); g.keep(); }],
      ] };
    }
    return { title: '' };
  }

  #buyCar(kind, cost) {
    const g = this.game;
    if (g.money < cost) { g.hud.toast(`You are $${(cost - g.money).toLocaleString('en-US')} short`); return; }
    g.earn(-cost, carName(kind));
    if (!g.owned.some((o) => o.kind === g.ride.kind)) g.owned.push({ ...g.ride });
    g.owned.push({ kind, config: undefined });
    this.#bring(kind);
  }

  // the one he picks becomes the one P brings
  #bring(kind, config) {
    const g = this.game;
    if (g.player.car) { g.hud.toast('Get out of this one first'); return; }
    if (g.story.inPrologue || g.town.room) { g.hud.toast('Not here'); return; }
    if (g.time - g.callAt < 6) { g.hud.toast('Give it a moment'); return; }
    if (!g.owned.some((o) => o.kind === g.ride.kind)) g.owned.push({ ...g.ride });
    g.ride = { kind, config };
    this.toggle();
    g.bringCar();
    g.keep();
  }

  #cheat(id, name) {
    const g = this.game, p = g.player;
    this.cheats[id] = !this.cheats[id];
    // what was only in his hand by leave of it is put away
    if (!this.cheats[id] && p.locked(p.weapon)) p.weapon = 0;
    if (id === 'health' && this.cheats[id]) { p.health = 100; p.bleeding = p.limp = p.armHurt = 0; }
    if (id === 'fly' && !this.cheats.fly && g.cheats.flying) g.cheats.drop();
    g.hud.toast(id === 'fly' && this.cheats.fly ? 'Flight: on. Press Space twice to take off' : `${name}: ${this.cheats[id] ? 'on' : 'off'}`);
    g.keep();
  }

  // the phone goes down and the big map comes out to choose from
  #onMap(then) {
    this.open = false;
    this.el.hidden = true;
    this.game.hud.pick(then);
  }

  go(page, about) {
    this.page = page;
    this.about = about ?? this.about;
    this.draw();
  }

  #back() {
    if (this.page === 'call') this.hang();
    else this.go({ near: 'Maps', thread: 'Messages', brands: 'Cars', models: 'brands', model: 'models', ride: 'Vrooma', where: 'home', Time: 'Cheats' }[this.page] || 'home');
  }

  draw() {
    if (!this.open) return;
    const g = this.game;
    const home = this.page === 'home';
    const screen = home ? { choices: APPS.map(([page]) => [page, '', () => this.go(page)]) } : this.#screen();
    this.choices = screen.choices || [];
    const el = this.el;
    const scrolled = this.shown === this.page ? el.querySelector('.body')?.scrollTop : 0;
    this.shown = this.page;
    el.textContent = '';
    const make = (parent, tag, cls, words) => {
      const d = document.createElement(tag);
      if (cls) d.className = cls;
      if (words != null) d.textContent = words;
      parent.append(d);
      return d;
    };
    const press = (node, i) => node.addEventListener('click', () => this.choose(i + 1));

    const [day, time] = g.clock.text().split(' ');
    const bar = make(el, 'div', 'status');
    make(bar, 'span', '', time);
    make(bar, 'div', 'notch');
    // it runs down through the day and is charged overnight
    make(bar, 'span', '', `▂▄▆ 5G ${Math.round(100 - ((g.clock.hour + 17) % 24) * 3.2)}%`);

    if (!home && this.page !== 'call') {
      const head = make(el, 'div', 'head');
      make(head, 'span', 'back', '‹').addEventListener('click', () => this.#back());
      make(head, 'span', '', screen.title);
    }
    const body = make(el, 'div', 'body');
    if (home) {
      const clock = make(body, 'div', 'clock');
      make(clock, 'b', '', time);
      make(clock, 'span', '', `${day}  ·  ${SKIES[g.weather.kind].name}`);
      const grid = make(body, 'div', 'grid');
      APPS.forEach(([page, icon, colour, label], i) => {
        const app = make(grid, 'div', 'app');
        make(app, 'i', '', icon).style.background = colour;
        make(app, 'span', '', label || page);
        if (page === 'Messages' && this.unread) make(app, 'em', '', this.unread);
        press(app, i);
      });
    } else if (screen.call) {
      const c = screen.call, box = make(body, 'div', 'call');
      make(box, 'i', '', c.name[0]);
      make(box, 'div', '', c.name).style.fontSize = '22px';
      make(box, 'div', 'text', c.said ? `${Math.floor(c.t / 60)}:${String(Math.floor(c.t % 60)).padStart(2, '0')}` : 'Calling…');
      for (const words of c.lines.slice(0, c.said)) make(box, 'p', '', words);
      this.choices.forEach(([words], i) => press(words === 'End call' ? make(box, 'div', 'end', '✕') : make(box, 'div', 'row', words), i));
    } else {
      for (const words of screen.text || []) make(body, 'div', 'text', words || ' ');
      for (const m of screen.messages || []) make(make(body, 'div', `msg${m.mine ? ' mine' : ''}`, m.words), 'small', '', m.at);
      for (const src of screen.images || []) make(body, 'img').src = src;
      this.choices.forEach(([words, note, , about], i) => {
        const row = make(body, 'div', 'row');
        const name = make(row, 'span', '', `${i < 9 ? `${i + 1}  ` : ''}${words}`);
        if (about) make(name, 'small', '', about);
        make(row, 'span', '', note || '›');
        press(row, i);
      });
    }
    if (home) make(el, 'div', 'foot', 'click or 1–9   ·   O puts it away');
    make(el, 'div', 'home').addEventListener('click', () => (home ? this.toggle() : (this.call = null, this.go('home'))));
    body.scrollTop = this.page === 'thread' ? body.scrollHeight : scrolled || 0;
  }

  // a number key or a tap: true if the phone took it
  choose(n) {
    if (!this.open) return false;
    if (n === 0) this.#back();
    else if (this.choices?.[n - 1]) {
      this.game.sound.tone(1200, 0.04, 0.03);
      this.choices[n - 1][2]();
      this.draw();
    }
    return true;
  }

  // ---- what the apps do ----

  spend(cost, why) {
    const g = this.game;
    if (g.money < cost) { g.hud.toast('Not enough money'); return false; }
    this.why = why;
    g.money -= cost;
    g.sound.cash();
    g.keep();
    return true;
  }

  #food(name, price) {
    if (!this.spend(price, name)) return;
    this.order = { name, left: 30 };
    this.game.hud.toast(`${name}: order in`);
  }

  // what is on the screen at this moment, kept small
  #photo() {
    const g = this.game;
    g.look.render(0);
    const shot = document.createElement('canvas');
    shot.width = 480;
    shot.height = Math.round(480 * g.renderer.domElement.height / g.renderer.domElement.width);
    shot.getContext('2d').drawImage(g.renderer.domElement, 0, 0, shot.width, shot.height);
    this.photos.push(shot.toDataURL('image/jpeg', 0.82));
    if (this.photos.length > 12) this.photos.shift();
    this.stats.photos++;
    g.sound.burst(0.2, 0.07, 6000, 1500);
  }

  // ---- every frame ----

  update(dt) {
    const g = this.game, p = g.player;
    // money is moved from all over: the bank sees the difference
    if (g.money !== this.money) {
      const sum = g.money - this.money;
      this.money = g.money;
      this.book.push({ sum, why: this.why || (sum > 0 ? 'Paid in' : 'Card payment'), at: g.clock.text() });
      if (this.book.length > 40) this.book.shift();
      this.stats[sum > 0 ? 'earned' : 'spent'] += Math.abs(sum);
      this.why = '';
      this.draw();
    }
    const at = p.at;
    if (this.last && !p.away) {
      const step = Math.hypot(at.x - this.last.x, at.z - this.last.z);
      if (step < 4) this.stats[p.car ? 'driven' : 'walked'] += step;
    }
    (this.last ||= new THREE.Vector3()).copy(at);
    if (this.way && !p.away && Math.hypot(at.x - this.way.x, at.z - this.way.z) < (p.car ? 18 : 6)) {
      g.hud.toast(`You are at ${this.way.name}`);
      this.way = null;
      this.draw();
    }
    // the countdown on the food page
    if (this.order && this.page === 'Food' && Math.ceil(this.order.left) !== Math.ceil(this.order.left - dt)) this.draw();
    if (this.order && (this.order.left -= dt) <= 0) {
      const { life } = g.town;
      life.food = Math.min(100, life.food + 60);
      p.health = Math.min(100, p.health + 10);
      g.hud.toast(`Your ${this.order.name} order arrived. Eaten on the spot`);
      g.sound.ping();
      this.order = null;
      this.draw();
    }
    if ((this.wait = (this.wait || 3) - dt) <= 0) {
      this.wait = 4;
      this.#news();
    }
    const c = this.call;
    if (c) {
      const before = Math.floor(c.t), said = c.said;
      c.t += dt;
      c.said = Math.min(c.lines.length, Math.floor((c.t + 1.4) / 3));
      if (c.said !== said) g.sound.burst(0.12, 0.05, 1400, 900, 'bandpass');
      if (c.said !== said || (c.said && Math.floor(c.t) !== before)) this.draw();
    }
  }
}
