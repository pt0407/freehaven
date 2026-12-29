// The title screen and the Esc menu: play, settings, keys and how to play.
import { STORY } from './story.js';
import { settings, ACTIONS, PRESETS } from './settings.js';
import { SKIES } from './weather.js';

const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const pct = (v) => `${Math.round(v * 100)}%`;
const times = (v) => `${v.toFixed(2)}×`;
const toggle = (name, label, note) => ({ type: 'toggle', name, label, note });
const slider = (name, label, min, max, step, show = pct, note) => ({ type: 'slider', name, label, min, max, step, show, note });
const choice = (name, label, options, note) => ({ type: 'choice', name, label, options, note });
const head = (label) => ({ type: 'head', label });

const PAGES = {
  Graphics: [
    choice('preset', 'Quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']], 'Sets everything below at once'),
    toggle('ultra', 'Ultra effects', 'Wet reflections, ambient shading, bloom, colour grading. Aims for 60 fps'),
    head('Sharpness'),
    slider('resolution', 'Render resolution', 0.6, 2, 0.05, times, 'The biggest single effect on frame rate'),
    toggle('dynamic', 'Dynamic resolution', 'Gives up sharpness before frames'),
    choice('fps', 'Frame rate limit', [[0, 'None'], [120, '120'], [60, '60'], [30, '30']]),
    head('Light'),
    choice('shadows', 'Shadows', [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]),
    slider('shadowRange', 'Shadow distance', 0.6, 2, 0.1),
    slider('brightness', 'Brightness', 0.6, 1.6, 0.05),
    head('Distance'),
    slider('detail', 'Detail distance', 0.5, 1.5, 0.05, pct, 'How far buildings and pavements are drawn in full'),
    slider('view', 'View distance', 0.4, 1.6, 0.1, pct, 'How far before the haze takes over'),
    slider('fov', 'Field of view', 55, 100, 1, (v) => `${v}°`),
    head('Life on the street'),
    slider('people', 'Pedestrians', 0.1, 1.3, 0.05),
    slider('cars', 'Traffic', 0.1, 1.3, 0.05),
    slider('parked', 'Parked cars', 0, 1, 0.05),
    slider('riders', 'Scooters, bikes, boards', 0, 1.5, 0.1),
  ],
  Screen: [
    toggle('hud', 'Show the HUD'),
    slider('hudSize', 'HUD size', 0.7, 1.4, 0.05),
    toggle('minimap', 'Minimap'),
    slider('mapSize', 'Minimap size', 0.7, 1.5, 0.05),
    slider('mapZoom', 'Minimap zoom', 0.5, 2, 0.1),
    toggle('crosshair', 'Crosshair'),
    choice('crossColour', 'Crosshair colour', [['#ffffff', 'White'], ['#ffcf3f', 'Yellow'], ['#4cff7a', 'Green'], ['#ff4d4d', 'Red'], ['#48d7ff', 'Blue']]),
    slider('subtitles', 'Subtitle size', 0.8, 1.6, 0.05),
    toggle('markers', 'Markers over the world'),
    choice('units', 'Speed', [['mph', 'mph'], ['kmh', 'km/h']]),
    toggle('counter', 'Frame rate counter'),
  ],
  Sound: [
    toggle('sound', 'Sound', 'Off until you turn it on'),
    slider('volume', 'Volume', 0, 1.4, 0.05),
  ],
  Mouse: [
    slider('sensX', 'Mouse sensitivity, across', 0.2, 3, 0.05, times),
    slider('sensY', 'Mouse sensitivity, up and down', 0.2, 3, 0.05, times),
    slider('aimSens', 'While aiming', 0.2, 1.5, 0.05, times),
    toggle('invertY', 'Invert up and down'),
    head('Camera'),
    slider('camera', 'Camera distance', 0.6, 1.8, 0.05),
    toggle('shake', 'Camera shake'),
    head('Buttons'),
    toggle('aimToggle', 'Aim: click to switch', 'Off means hold the right button'),
    toggle('sprintToggle', 'Run: tap to switch', 'Off means hold the key'),
    choice('pace', 'Usual pace on foot', [['walk', 'Walk'], ['jog', 'Jog']]),
  ],
  Keys: 'keys',
  City: [
    choice('weather', 'Weather', [['auto', 'Changes'], ['clear', 'Clear'], ['cloudy', 'Overcast'], ['rain', 'Rain'], ['storm', 'Thunderstorm'], ['fog', 'Fog'], ['snow', 'Snow']]),
    choice('timeSpeed', 'Speed of the day', [[0, 'Stopped'], [0.5, 'Half'], [1, 'Normal'], [3, 'Fast']]),
    { type: 'time', label: 'Set the time' },
    head('Rules'),
    toggle('police', 'Police', 'Off: nothing is reported and nobody comes'),
    toggle('cameras', 'Speed cameras', 'Fines, and people ringing in reckless driving'),
    toggle('gore', 'Blood and gore'),
  ],
};

const HOW = [
  STORY ? ['Story', 'The gold ring outside Marisol’s door starts it. Coloured rings start jobs.'] : ['Jobs', 'Coloured rings start jobs. Shops, colleges and offices hire too.'],
  ['Police', 'They only know what a witness, alarm or camera tells them. Stop the call, or change how you look.'],
  ['Arrested', 'Pay bail at the desk, serve the time, or break out. Every prison is laid out differently, and the worse the crime the harder it is.'],
  ['Stealth', 'Crouch. Seen? Knock them out before the ring runs down. Use or click behind someone for a takedown.'],
  ['Bodies', 'Use over a body searches it. Grab drags it by the arms; carry puts it over your shoulder.'],
  ['Cars', 'Take any car. The headlight key goes round full, off and automatic. Stopped, open the car editor.'],
  ['Getting about', 'Rent a scooter, bike or skateboard from the pavement, book a Vrooma on your phone, or wave down a passing cab. Not from a highway.'],
  ['Weapons', 'Hold the weapon wheel, or press 1 to 0. Scroll to step through. Left button attacks, right button aims.'],
  ['Cheats', 'In the Cheats app on your phone. Flight: jump, then Space again. Space goes up, crouch comes down, run goes fast. Spectator mode leaves your body where it stands. Time control slows, speeds up or stops the game.'],
  ['Empty hands', 'The right button gives the finger. Some people take it badly.'],
];

export class Menu {
  constructor(game) {
    this.game = game;
    this.screen = null;          // 'title' | 'pause' | null
    this.page = null;            // the settings tab showing, or 'how'
    this.waiting = null;         // the action waiting for a key
    this.opened = 0;
    this.root = $('menu');
    this.nav = $('nav');
    this.panel = $('panel');
    addEventListener('keydown', (e) => this.#key(e), true);
    this.apply();
  }

  open(screen) {
    this.screen = screen;
    this.opened = performance.now();
    this.waiting = null;
    this.root.hidden = false;
    this.root.dataset.screen = screen;
    this.show(null);
    this.#buttons();
  }

  close() {
    this.screen = null;
    this.waiting = null;
    this.root.hidden = true;
    document.activeElement?.blur?.();
  }

  #buttons() {
    const g = this.game, title = this.screen === 'title', fresh = g.story.pending;
    this.nav.replaceChildren();
    const add = (text, act, cls = '') => {
      const b = make('button', cls, text);
      b.addEventListener('click', act);
      this.nav.append(b);
      return b;
    };
    if (title) {
      add(!STORY ? 'Play' : fresh ? 'New game' : 'Continue', () => g.begin(), 'main').id = 'play';
      if (fresh) add('Free roam, no prologue', () => { g.story.pending = false; g.begin(); });
      else if (STORY) add('Play the prologue', () => g.begin(true));
    } else {
      add('Resume', () => g.begin(), 'main').id = 'play';
    }
    add('Settings', () => this.show('Graphics'));
    add('Controls', () => this.show('Keys'));
    add('How to play', () => this.show('how'));
    if (!title) add('Main menu', () => { g.keep(); this.open('title'); });
    $('sub').textContent = title ? 'Atlanta, Georgia' : `Paused  ·  ${g.clock.text()}`;
  }

  // ---- the panel on the right ----

  show(page) {
    this.page = page;
    this.waiting = null;
    this.panel.hidden = !page;
    this.root.classList.toggle('wide', !!page);
    for (const b of this.nav.children) b.classList.toggle('on', !!page && b.textContent === (page === 'how' ? 'How to play' : page === 'Keys' ? 'Controls' : 'Settings'));
    if (!page) return;
    const tabs = $('tabs'), rows = $('rows'), foot = $('foot');
    tabs.replaceChildren();
    rows.replaceChildren();
    foot.replaceChildren();
    const back = make('button', '', 'Back');
    back.addEventListener('click', () => this.show(null));
    if (page === 'how') {
      $('title').textContent = 'How to play';
      for (const [name, text] of HOW) {
        const row = make('div', 'row how');
        row.append(make('b', '', name), make('span', '', text));
        rows.append(row);
      }
      foot.append(back);
      return;
    }
    $('title').textContent = 'Settings';
    for (const name of Object.keys(PAGES)) {
      const b = make('button', name === page ? 'on' : '', name);
      b.addEventListener('click', () => this.show(name));
      tabs.append(b);
    }
    if (PAGES[page] === 'keys') this.#keys(rows);
    else for (const spec of PAGES[page]) rows.append(this.#row(spec));
    const reset = make('button', '', page === 'Keys' ? 'Reset keys' : 'Reset all settings');
    reset.addEventListener('click', () => {
      if (page === 'Keys') settings.resetKeys();
      else settings.reset();
      this.apply(page === 'Keys' ? 'keys' : 'preset');
      this.show(page);
    });
    foot.append(reset, back);
    rows.scrollTop = 0;
  }

  #value(name) { return name === 'sound' ? !this.game.sound.muted : settings.values[name]; }

  #change(name, value) {
    const v = settings.values;
    if (name === 'sound') {
      if (this.game.sound.muted === value) this.game.sound.toggle();
    } else if (name === 'preset') {
      Object.assign(v, PRESETS[value] || {});
      settings.set('preset', value);
    } else {
      if (PRESETS.high[name] !== undefined) v.preset = 'custom';
      settings.set(name, value);
    }
    this.apply(name);
  }

  #row(spec) {
    if (spec.type === 'head') return make('h3', '', spec.label);
    const row = make('div', 'row'), words = make('div', 'words');
    words.append(make('b', '', spec.label));
    if (spec.note) words.append(make('small', '', spec.note));
    const control = make('div', 'control');
    row.append(words, control);
    const redraw = () => { const at = $('rows').scrollTop; this.show(this.page); $('rows').scrollTop = at; };
    if (spec.type === 'toggle') {
      const on = this.#value(spec.name);
      const b = make('button', `switch${on ? ' on' : ''}`, on ? 'On' : 'Off');
      b.addEventListener('click', () => { this.#change(spec.name, !on); redraw(); });
      control.append(b);
    } else if (spec.type === 'choice') {
      const now = this.#value(spec.name);
      for (const [value, label] of spec.options) {
        const b = make('button', `seg${value === now ? ' on' : ''}`, label);
        if (value === 'custom') b.disabled = true;
        b.addEventListener('click', () => { this.#change(spec.name, value); redraw(); });
        control.append(b);
      }
    } else if (spec.type === 'slider') {
      const input = make('input'), out = make('output', '', spec.show(this.#value(spec.name)));
      Object.assign(input, { type: 'range', min: spec.min, max: spec.max, step: spec.step, value: this.#value(spec.name) });
      input.setAttribute('aria-label', spec.label);
      input.addEventListener('input', () => { const v = Number(input.value); out.textContent = spec.show(v); this.#change(spec.name, v); });
      input.addEventListener('change', redraw);
      control.append(input, out);
    } else if (spec.type === 'time') {
      for (const [label, hour] of [['Morning', 8], ['Noon', 12], ['Evening', 18], ['Night', 23]]) {
        const b = make('button', 'seg', label);
        b.disabled = this.game.story.inPrologue;
        b.addEventListener('click', () => { this.game.clock.until(hour); this.apply('time'); });
        control.append(b);
      }
    }
    return row;
  }

  #keys(rows) {
    rows.append(make('p', 'tip', 'Click a key, then press the new one. Esc cancels. Mouse: move to look, left to attack, right to aim, wheel to change weapon. 1 to 0 pick weapons and menu choices.'));
    let group = '';
    for (const [name, , label, in_] of ACTIONS) {
      if (in_ !== group) rows.append(make('h3', '', (group = in_)));
      const row = make('div', 'row'), words = make('div', 'words'), control = make('div', 'control');
      words.append(make('b', '', label));
      const b = make('button', `keycap${this.waiting === name ? ' on' : ''}`, this.waiting === name ? 'Press a key…' : settings.keyName(settings.key(name)));
      b.addEventListener('click', () => {
        const at = rows.scrollTop;
        this.waiting = name;
        rows.replaceChildren();
        this.#keys(rows);
        rows.scrollTop = at;
      });
      control.append(b);
      row.append(words, control);
      rows.append(row);
    }
  }

  // runs before the game's own handler, and only while the menu is up
  #key(e) {
    if (!this.screen) return;
    if (this.waiting) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== 'Escape' && !/^Digit/.test(e.code)) settings.bind(this.waiting, e.code);
      const rows = $('rows'), at = rows.scrollTop;
      this.waiting = null;
      rows.replaceChildren();
      this.#keys(rows);
      rows.scrollTop = at;
      return;
    }
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // the press that opened the menu may arrive after it
    if (e.repeat || performance.now() - this.opened < 300) return;
    if (this.page) this.show(null);
    else if (this.screen === 'pause') this.game.begin();
  }

  // ---- putting the choices to work ----

  apply(changed) {
    const g = this.game, v = settings.values, root = document.documentElement.style;
    // on screen
    root.setProperty('--hud', v.hudSize);
    root.setProperty('--subs', v.subtitles);
    root.setProperty('--cross', v.crossColour);
    root.setProperty('--map', v.mapSize);
    const cl = document.body.classList;
    cl.toggle('no-hud', !v.hud);
    cl.toggle('no-map', !v.minimap);
    cl.toggle('no-cross', !v.crosshair);
    cl.toggle('no-marks', !v.markers);
    $('fps').hidden = !v.counter;
    // sound
    g.sound.level(v.volume);
    // the city
    g.gore.on = v.gore;
    if (!v.police && changed === 'police') g.police.clear();
    if (!g.story.inPrologue) {
      if (v.weather !== 'auto') g.weather.force = v.weather;
      else if (changed === 'weather' || changed === 'preset') {
        g.weather.force = null;
        Object.assign(g.weather.now, SKIES[g.weather.kind]);    // seen at once, not faded in
      }
    }
    // graphics
    if (!changed || changed === 'ultra' || changed === 'preset') {
      if (v.ultra !== g.look.ultra) g.look.setUltra(v.ultra);
    }
    g.graphics();
    if (['preset', 'people', 'cars', 'parked'].includes(changed)) g.crowding();
  }
}
