// Freehaven on three.js: loading, the loop, and how the parts meet.
import { once, onceAll, pace } from './pace.js';
import { openPacks, packed } from './packed.js';
import { loadRooms } from './glimpse/index.js';
import { Sharpness } from './sharp.js';
import { onlySeen } from './tree.js';
import { Accidents } from './accidents.js';
import { dodge, stagger } from './balance.js';
import { Kerbside } from './kerbside.js';
import * as THREE from 'three';
import './bounds.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import './shade.js';
import { Sky } from './sky.js';
import { Lamps } from './field.js';
import { openSurfaces } from './surfaces.js';
import { buildRoom } from './interiors.js';
import { Fitout } from './forge/fitout.js';
import { World, NIGHT } from './world.js';
import { Nav } from './nav.js';
import { Cast, Crowd, Person } from './people.js';
import { Car, Garage, Fleet, KINDS } from './cars.js';
import { Tricks } from './tricks.js';
import { Occupants } from './occupants.js';
import { Boarding } from './boarding.js';
import { Damage, charred } from './damage.js';
import { Physics } from './physics.js';
import { Look } from './look.js';
import { rehearse } from './rehearse.js';
import { Ultra } from './ultra.js';
import { Doing } from './doing.js';
import { Arrests } from './arrests.js';
import { Crossfire } from './crossfire.js';
import { Bullets } from './bullets.js';
import { Town } from './town.js';
import { Ops } from './ops.js';
import { Takedown } from './takedown.js';
import { Capture } from './capture.js';
import { Booking } from './booking.js';
import { Bag } from './bag.js';
import { PICTURED, Stills } from './stills.js';
import { Taxi } from './taxi.js';
import { Traffic } from './traffic.js';
import { Bodies } from './bodies.js';
import { Alley, LOT, BACKLOT } from './alley.js';
import { Streets } from './streets.js';
import { Roadside } from './street/index.js';
import { Elevated } from './elevated.js';
import { Cheats } from './cheats.js';
import { Boroughs } from './boroughs.js';
import { Landmarks } from './landmarks.js';
import { stretch } from './scale.js';
import { Weather } from './weather.js';
import { Phone } from './phone.js';
import { Residents } from './residents.js';
import { Clock } from './clock.js';
import { Holdup } from './holdup.js';
import { Guns } from './guns.js';
import { Story } from './story.js';
import { Pickups } from './pickups.js';
import { Life } from './life.js';
import { Arsenal, WEAPONS } from './arsenal.js';
import { Gore } from './gore.js';
import { Wheel } from './wheel.js';
import { carEditor } from './cargen/editor.js';
import { Effects } from './fx.js';
import { Sound } from './audio.js';
import { Player } from './player.js';
import { Police } from './police.js';
import { Disguise } from './disguise.js';
import { surrender } from './holds.js';
import { Jobs } from './jobs.js';
import { Hud } from './hud.js';
import { StateMap, CITY } from './state.js';
import { Shadows } from './shadows.js';
import { Homes } from './homes/index.js';
import { Woods } from './giga/woods.js';
import { Places } from './forge/place.js';
import { Shelf } from './forge/shelf.js';
import { TIDE, TROPIC } from './giga/surface.js';
import { tropic } from './giga/land.js';
import { Bridges } from './giga/bridges.js';
import { Viaducts } from './giga/viaducts.js';
import { Spans } from './spans.js';
import { Sights } from './sights/index.js';
import { Frames } from './giga/frames.js';
import { Branches } from './branch.js';
import { Gps } from './gps.js';
import { Trip } from './trip.js';
import { Density } from './density.js';
import { Routines } from './routines.js';
import { Famous } from './famous.js';
import { Finds } from './finds.js';
import { settings } from './settings.js';
import { Signals } from './signals.js';
import { Kerbs } from './kerbs.js';
import { Menu } from './menu.js';
import { boot } from './boot.js';
import { Rides } from './rides.js';
import { clamp, pick } from './util.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'freehaven.web';

function textures(renderer) {
  const loader = new THREE.TextureLoader(), laid = new Map();
  const set = (t, colour) => {
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  return {
    // one picture, however many surfaces it is laid on and at whatever size
    tile: (url, metres, colour = true) => {
      if (!laid.has(url)) {
        const all = [], first = loader.load(url, () => { for (const t of all) { once(t, true); t.version = 1; } });
        laid.set(url, { all, first: set(first, colour) });
      }
      const { all, first } = laid.get(url), t = first.clone();
      t.version = 0;                     // not before it is here
      t.repeat.set(1 / metres, 1 / metres);
      all.push(t);
      if (first.image) { once(t, true); t.version = 1; }
      return t;
    },
    colour: async (url, flip) => { const t = set(await loader.loadAsync(url), true); t.flipY = flip; return t; },
    grass: () => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#56703a'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 7000; i++) {
        g.fillStyle = `hsl(${70 + Math.random() * 45} ${25 + Math.random() * 30}% ${18 + Math.random() * 28}%)`;
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2 + Math.random() * 3);
      }
      const t = set(new THREE.CanvasTexture(c), true);
      t.repeat.set(1 / 3, 1 / 3);
      return t;
    },
  };
}

class Game {
  constructor() {
    try { this.save = JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { this.save = {}; }
    this.money = this.save.money ?? 500;
    this.clock = new Clock(this.save.clock);
    // the car that comes when they call, as they have had it done up
    this.owned = this.save.owned || [];
    this.ride = this.save.ride || { kind: 'stradale', config: { paint_color: '#d9480f' } };
    this.burning = [];
    this.wrecks = [];
    this.running = false;
    this.keys = new Set();
    this.mouse = { fire: false, aim: false };
    this.clicked = false;
    this.fps = 60;
    this.callAt = -1e9;
    this.time = 0;
  }

  async load(progress) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true }));
    this.ratio = Math.min(devicePixelRatio, settings.values.resolution);
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // everything is drawn as plain light, and made into colours at the end: light/picture.js
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    document.body.prepend(renderer.domElement);
    // A shader once built is kept. three throws one away with the last thing that
    // wore it, and builds it again for the next, a second's wait each time.
    renderer.info.programs.push = function (made) { made.usedTimes++; return Array.prototype.push.call(this, made); };
    // The system restarts the graphics chip now and then, when another program
    // hangs it. What was on it is gone, and the page keeps no copies (pace.js),
    // so the game is saved and loaded again.
    renderer.domElement.addEventListener('webglcontextlost', () => {
      renderer.setAnimationLoop(null);
      if (this.last) this.keep();
      try { sessionStorage.setItem('freehaven.reset', '1'); } catch { /* private window */ }
      setTimeout(() => location.reload(), 300);
    });
    const scene = (this.scene = onlySeen(new THREE.Scene()));
    this.camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.15, 9000);
    scene.fog = new THREE.Fog(0xb9c8d8, 250, 3800);

    const sun = (this.sun = new THREE.DirectionalLight(0xfff0da, 2.6));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 340 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);
    this.shadows = new Shadows(this);
    this.sharp = new Sharpness(renderer);

    const ktx = new KTX2Loader().setTranscoderPath('/freehaven/vendor/three/examples/jsm/libs/basis/').detectSupport(renderer);
    await openPacks(renderer);
    const glimpses = loadRooms().then((all) => { for (const t of all) { renderer.initTexture(t); t.image.data = null; } }, (e) => console.warn('rooms', e.message));
    const gltf = new GLTFLoader().setKTX2Loader(ktx).register(packed);
    const tex = textures(renderer);
    const json = async (url) => (await fetch(url)).json();

    await progress('streets');
    const [buildings, streets, chapter] = await Promise.all([json('/freehaven/data/buildings.json'), json('/freehaven/data/streets.json'), json('/freehaven/data/chapter.json')]);
    stretch({ buildings, streets, chapter });
    // one building comes out of East 7th Street: the alley goes where it stood
    const [lot] = buildings.buildings.splice(buildings.buildings.findIndex((b) => b.address === LOT), 1);
    const places = Object.fromEntries(Object.entries(chapter.places).map(([k, p]) => [k, { x: p.xz[0], y: 0, z: p.xz[1] }]));
    this.places = places;
    await progress('sky');
    this.sky = new Sky(renderer, scene);
    await Promise.all([this.sky.load(), openSurfaces(renderer)]);

    await progress('buildings');
    this.world = new World();
    const tree = await gltf.loadAsync('/freehaven/assets/models/trees/ginkgo_tree.glb');
    onceAll(tree.scene);
    await this.world.build(buildings, streets, tex, tree.scene);
    this.lamps = this.world.lights = new Lamps(this);       // before any street is built that has them
    scene.add(this.world.group);
    // lanes only where there is ground under them
    const inside = (p) => Math.abs(p[0]) < CITY.ground && Math.abs(p[1]) < CITY.ground;
    this.nav = new Nav({ ...streets, roads: streets.roads.filter((r) => r.points.every(inside)) });
    this.alley = new Alley(this, lot);
    await progress('state map');
    this.state = new StateMap(scene, this.world, this.nav);
    this.state.renderer = renderer;
    if (await this.state.load()) {
      // terrain past the city, plus whatever pavement or roadway is built on it
      this.world.outside = (x, z) => {
        // rooms and maps are built out here, on the flat, over a part of Brooklyn
        // that has its own ground back whenever he is out of doors in it
        if (x > 8800 && x < 11600 && z > 8800 && z < 10100 && (this.town?.room || this.ops?.field || !this.player || Math.hypot(this.player.at.x - x, this.player.at.z - z) > 2500)) return null;
        const ground = this.state.height(x, z);
        return ground == null ? null : ground + (this.boroughs?.lift(x, z) || 0);
      };
    }

    let people = 0;
    // bodies stand on what is under them, those near enough to be seen doing it
    Person.floor = (x, z, y) => this.world.floorAt(x, z, y);
    Person.eye = this.camera.position;
    this.cast = new Cast();
    await this.cast.load(gltf, tex, () => progress(`people ${++people}/12`));
    let cars = 0;
    this.garage = new Garage();
    await this.garage.load(() => progress(`cars ${++cars}/${Object.keys(KINDS).length}`));

    await progress('city');
    this.fx = new Effects(scene);
    this.sound = new Sound();
    this.crowd = new Crowd(scene, this.cast, this.nav, this.world);
    this.crowd.onBledOut = (ped) => this.bledOut(ped);
    this.fleet = new Fleet(scene, this.garage, this.nav, this.world);
    this.world.fleet = this.fleet;          // ragdolls rest on cars
    this.fleet.onCrash = (car, impact) => this.crashed(car, impact);
    this.occupants = new Occupants(this);
    this.boarding = new Boarding(this);
    this.physics = await Physics.start(this.world);
    this.damage = new Damage(this);
    this.gore = new Gore(this);
    this.takedown = new Takedown(this);
    this.capture = new Capture(this);
    this.booking = new Booking(this);
    this.taxi = new Taxi(this);
    this.kerbs = this.crowd.kerbs = new Kerbs(this);
    this.signals = this.crowd.signals = new Signals(this);
    this.traffic = new Traffic(this);
    this.fleet.lights = this.traffic;
    // someone he is holding up leans on the horn
    this.fleet.onHonk = (car) => {
      const far = car.pos.distanceTo(this.camera.position);
      if (far < 60) for (const f of [370, 466]) this.sound.tone(f, 0.12 / (1 + far / 12), 0.45, f);
    };
    this.bodies = new Bodies(this);
    this.fleet.onRemove = (car) => { this.occupants.clear(car); this.damage.release(car); };
    // a shaken driver climbs out, and anyone with them; some want words
    this.fleet.onAbandon = (car) => {
      for (const rider of [...car.riders]) this.occupants.climbOut(car, rider.seat, Math.random() < 0.35 ? 'fight' : 'flee');
    };
    this.crowd.onPunch = (ped) => this.punched(ped);
    const hero = this.cast.hero();
    scene.add(hero.root);
    this.player = new Player(this, hero);
    Object.assign(this.player.items, this.save.items);
    this.arsenal = new Arsenal(this);
    await this.arsenal.load(gltf);
    // not on first sight
    for (const map of this.cast.maps) this.renderer.initTexture(map);
    for (const model of Object.values(this.arsenal.models)) model.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture) this.renderer.initTexture(v); });
    this.stills = new Stills(this);
    this.bag = new Bag(this);
    this.cheats = new Cheats(this);
    this.wheel = new Wheel(this);
    this.guns = new Guns(this);
    this.holdup = new Holdup(this);
    this.police = new Police(this);
    this.disguise = new Disguise(this);
    if (this.save.jacket) this.disguise.wear(this.save.jacket);
    this.jobs = new Jobs(this, places);
    this.story = new Story(this, places);
    this.pickups = new Pickups(this, places);
    this.life = new Life(this, places);
    this.doing = new Doing(this);
    this.town = new Town(this, places, this.save.town);
    // home is Marisol's door, beside the alley (the town keeps its own centre)
    places.home = { x: this.alley.mx - this.alley.nz * 11, y: 0, z: this.alley.mz + this.alley.nx * 11 };
    this.residents = new Residents(this, places.home);
    this.places = places;
    this.ops = new Ops(this, this.save.ops);
    this.gps = new Gps(this);
    this.trip = new Trip(this);
    this.hud = new Hud(this, { buildings, streets });
    this.streets = new Streets(streets);
    scene.add(this.streets.signs(this.world));
    this.weather = new Weather(this);
    // what the tyres have to hold on to
    Car.weather = () => 1 - Math.max(0.18 * (this.weather.wet || 0), 0.4 * (this.weather.snowed || 0));
    this.roadside = new Roadside(this.world, streets, buildings.street, this.world.docks, NIGHT);
    scene.add(this.roadside.group);
    this.boroughs = new Boroughs(this.world, this.state, this.roadside, NIGHT);
    // once the state's ground is in, so it stands on it
    this.backlot = new Alley(this, null, BACKLOT);
    this.state.listener = this.boroughs;
    this.elevated = new Elevated(this);
    if (await this.elevated.load()) {
      this.world.upper = (x, z, y) => this.elevated.floor(x, z, y);
      this.world.taken = (x, z) => this.elevated.taken(x, z);
    }
    scene.add(this.boroughs.group);
    if (this.state.giga) {
      // the country past New York City: its buildings and its trees
      const palm = await gltf.loadAsync('/freehaven/assets/models/trees/palm_date.glb');
      onceAll(palm.scene);
      this.homes = this.state.homes = new Homes(scene, NIGHT, this.world);
      this.homes.onResize = (recipes) => this.state.remake(recipes);
      this.woods = this.state.woods = new Woods(scene, this.world, renderer, palm.scene);
      this.woods.nav = this.nav;
      this.woods.homes = this.homes;
      this.night = NIGHT;
      this.dressing = this.state.dressing = new Places(this);        // everything in the yards, streets and fields
      this.boroughs.dressing = this.roadside.dressing = this.dressing;
      this.dressing.addItems('life', this.life.items);
      this.homes.onMade = () => this.dressing.remake();
      this.bridges = this.state.bridges = new Bridges(this);         // what carries a road over an interstate
      this.viaducts = this.state.viaducts = new Viaducts(this, this.bridges.stone);       // and an interstate through a town
      this.spans = new Spans(this);                                  // and over the rivers of New York
      this.world.bridge = (x, z, y, own = null) => this.viaducts.floor(x, z, y ?? own) ?? this.bridges.floor(x, z, y) ?? this.spans.floor(x, z, y);
      this.world.along = (x, z, fx, fz) => this.viaducts.along(x, z, fx, fz);
      this.world.roofed = (x, z, y, room) => this.viaducts.over(x, z, y, room);
      this.sights = new Sights(this, NIGHT);                         // stadiums, capitols, airports
      scene.add(this.sights.group);
      await Promise.all([this.homes.load(), this.dressing.shelf.ready, this.sights.load()]);
      await this.world.refit(this.dressing.shelf, Shelf.geometry);    // hydrants, lamps, baskets and benches of the first blocks
      Fitout.shelf = this.dressing.shelf;                            // rooms are furnished from the same workers
      const rail = this.world.upper;
      this.world.upper = (x, z, y) => { let h = rail?.(x, z, y) ?? null; for (const b of [this.homes.floor(x, z, y), this.sights.floor(x, z, y)]) if (b != null && (h == null || b > h)) h = b; return h; };
    }
    this.frames = new Frames(this);
    this.landmarks = new Landmarks(this.world);
    scene.add(this.landmarks.group);
    this.phone = new Phone(this, this.save.phone);

    const home = this.nav.nearest(places.home.x, places.home.z, (e) => e.drive);
    const spawn = this.nav.point(home.edge, 1, home.s, home.edge.width / 2 + 1.8);
    this.player.revive(spawn.x, spawn.z);
    this.player.camYaw = this.player.yaw = Math.atan2(home.fx, home.fz);
    this.bringCar(true);
    this.crowd.stock(36);
    this.world.update(this.player.at);
    this.look = new Look(this);
    this.density = new Density(this);
    this.rides = new Rides(this);
    this.tricks = new Tricks(this);
    this.routines = new Routines(this);
    this.kerbside = new Kerbside(this);
    this.accidents = new Accidents(this);
    this.arrests = new Arrests(this);
    this.crossfire = new Crossfire(this);
    this.bullets = new Bullets(this);
    this.famous = new Famous(this);
    // the only Volt Rocket in the city stands a street or two from his door
    this.finds = new Finds(this, [{ kind: 'rocket', x: places.home.x, z: places.home.z, from: 70, to: 190 }]);
    { const dome = this.sights.sites.find((e) => e.site.id === 'stahlberg')?.site; if (dome) this.finds.add({ kind: 'rocket', x: dome.x, z: dome.z, from: 160, to: 420 }); }     // and one by the stadium in Atlanta
    // home is Atlanta: the streets round his door, and what he needs near it
    this.branches = new Branches(this);
    if (this.state?.giga) { await progress('Atlanta'); await this.branches.arrive(); this.callAt = -99; this.bringCar(true); }
    // the street is already full when he first sees it
    this.fleet.traffic = this.density.driving;
    this.fleet.parked = 0;
    this.fleet.fill(this.player.at, 25, 99);
    this.density.update(0.3);
    this.extra = new Ultra(this);
    this.extra.set(this.look.ultra);
    this.input();
    addEventListener('resize', () => this.resize());
    this.resize();
    await progress('streets round you');
    this.world.buildings.prime(this.player.at);
    this.roadside.prime(this.player.at);
    await progress('shaders');
    this.player.camera(0.016, this.camera);
    // with the sky in place first: without its reflection every shader is a different one
    this.look.update(this.player.at);
    this.look.sky.reflect(0, true);
    // a room is made of things found nowhere in the street
    const rooms = ['home', 'diner', 'grocery'].map((type) => buildRoom(type, 1, 9000, 9900, true));
    this.town.home.furnish(rooms[0], true);
    const spare = this.cast.make(), extra = this.#samples();
    // and everyone there is, on the street yet or not
    extra.add(...rooms.map((room) => room.group), ...this.gore.samples(spare), ...Object.values(this.cast.templates).map((t) => t.scene));
    await rehearse(this, extra, (n, of) => progress(`shaders ${Math.min(n, of)}/${of}`));
    await glimpses;
    for (const map of this.cast.maps) renderer.initTexture(map);
    this.last = performance.now();
    renderer.setAnimationLoop(() => this.frame());
    this.#newcomers();
  }

  // the other faces come in a few each second, their textures sent to the graphics
  // chip as they do, so that neither the start nor a first sighting waits for them
  #newcomers() {
    this.cast.later(async (name, maps) => {
      for (const map of maps) this.renderer.initTexture(map);
      this.crowd.mix(name);
      await new Promise((next) => setTimeout(next, 200));
    });
  }

  // a little of what is not in the scene yet and will be: rehearse.js draws it
  // while the game loads, or it would hold the picture up when it is first met
  #samples() {
    const extra = new THREE.Group(), seen = new Set();
    extra.add(this.tricks.plumes.sample(this.garage.works.template('rocket').jets));
    if (this.sights) extra.add(this.sights.samples());
    extra.add(...this.doing.samples());
    extra.add(...this.bullets.samples());
    // street furniture knocked loose is drawn another way from furniture standing
    for (const prop of this.world.props) {
      for (const { mesh } of prop.parts) {
        if (seen.has(mesh)) continue;
        seen.add(mesh);
        const piece = new THREE.Mesh(mesh.geometry, mesh.material);
        piece.castShadow = true;
        extra.add(piece);
      }
    }
    // and what stands only outside the hand-made city
    const bit = (size) => {
      const g = new THREE.BufferGeometry();
      const own = { position: [3, Float32Array], normal: [4, Int8Array], uv: [2, Int16Array], color: [size, Uint8Array] };
      for (const [name, [n, Type]] of Object.entries(own)) if (n) g.setAttribute(name, new THREE.BufferAttribute(new Type(n * 3), n, name !== 'position'));
      return g;
    };
    // as car bodies are laid out (cargen/shape.js)
    const shell = () => { const g = bit(0); g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(12), 4, true)); g.deleteAttribute('uv'); return g; };
    const stand = (geometry, material, cast, depth) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      if (depth) mesh.customDepthMaterial = depth;
      extra.add(mesh);
      return mesh;
    };
    const { buildings } = this.world, board = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    board.needsUpdate = true;
    stand(bit(4), buildings.material, true);
    stand(bit(0), buildings.glass, false);
    stand(bit(0), new THREE.MeshStandardMaterial({ map: board, roughness: 0.5, emissive: 0xffffff, emissiveMap: board }), false);
    stand(bit(this.boroughs.material.vertexColors ? 3 : 0), this.boroughs.material, false);
    for (const mesh of [...this.state.samples(), ...this.elevated.samples(), ...(this.dressing?.shelf.samples() || []),
      ...(this.bridges?.samples() || []), ...(this.homes?.samples() || [])]) extra.add(mesh);
    // each cut of paint a car can have, striped or in camouflage
    for (const finish of ['stock', 'camo']) for (const stripes of [0, 1, 2]) stand(shell(), this.garage.works.paint(0x808080, finish, stripes), false);
    for (const g of [shell(), new THREE.PlaneGeometry(0.01, 0.01)]) stand(g, charred(new THREE.Color(0x808080)), false);
    // leaves and mesh fences, many at a time
    extra.add(new THREE.InstancedMesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshStandardMaterial({ map: board, alphaTest: 0.5, side: THREE.DoubleSide }), 1));
    // the road on the ground, and over a bridge, where it is laid out more simply
    for (const packed of [true, false]) {
      const road = new THREE.BufferGeometry();
      for (const [name, n] of [['position', 3], ['normal', 3], ['flat2', 2], ['pave', 2]]) road.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * 3), n));
      if (packed) road.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(12), 4, true));
      stand(road, this.boroughs.material, false);
    }
    return extra;
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.look?.resize();
  }

  // ---- input ----

  input() {
    const canvas = this.renderer.domElement;
    addEventListener('keydown', (e) => {
      const code = settings.canonical(e.code);
      if (this.running && (e.code === 'Tab' || e.code === 'Space' || e.code === 'F3')) e.preventDefault();
      if (this.editing && (code === 'KeyC' || code === 'Escape')) { this.closeEditor(); return; }
      if (!this.running || e.repeat || !code) return;
      if (code === 'ShiftLeft' && settings.values.sprintToggle) this.sprinting = !this.sprinting;
      if (this.bag.open) { if (code === 'Tab') e.preventDefault(); this.bag.key(code); return; }
      this.keys.add(code);
      this.press(code);
    });
    addEventListener('keyup', (e) => {
      const code = settings.canonical(e.code);
      this.keys.delete(code);
      if (code === 'Tab') this.wheel.close();
    });
    addEventListener('mousedown', (e) => {
      if (!this.running || this.wheel.open || this.hud.big || this.phone.open || this.bag.open || this.booking.active) return;
      if (this.cheats.ghost) { canvas.requestPointerLock?.()?.catch?.(() => {}); if (e.button === 0) this.cheats.click(); return; }
      if (!document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {});
      // a click behind a man's back, knife in reach, is the quick strike
      if (e.button === 0 && !this.bodies.held && (this.ops.job ? this.ops.quick() : this.takedown.street('quick'))) return;
      if (e.button === 0) { this.mouse.fire = true; this.clicked = true; }
      if (e.button === 2) this.mouse.aim = settings.values.aimToggle ? !this.mouse.aim : true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.fire = false;
      if (e.button === 2 && !settings.values.aimToggle) this.mouse.aim = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (Math.abs(e.movementX) > 350 || Math.abs(e.movementY) > 350) return;   // a browser hiccup, not a hand
      if (this.wheel.open) this.wheel.move(e.movementX, e.movementY);
      else if (document.pointerLockElement === canvas) (this.cheats.ghost ? this.cheats : this.player).look(e.movementX, e.movementY);
    });
    addEventListener('wheel', (e) => {
      if (!this.running || this.hud.big || this.phone.open || this.bag.open) return;
      if (this.cheats.ghost) { this.cheats.wheel(e.deltaY); return; }
      // on to the next one he can actually take up
      const step = e.deltaY > 0 ? 1 : WEAPONS.length - 1;
      let i = this.player.weapon;
      do i = (i + step) % WEAPONS.length; while (i !== this.player.weapon && this.player.locked(i));
      this.player.select(i);
    });
    document.addEventListener('pointerlockchange', () => { if (this.trip?.on) { if (!document.pointerLockElement) this.trip.hurry = true; return; } if (!document.pointerLockElement && this.running && !this.hud.big && !this.phone.open && !this.booking.active && !this.bag.open) this.pause(true); });
  }

  // out of the menu and into the street, from the top of the prologue if asked
  begin(prologue = false) {
    // photographs of what can be carried, one by one while he finds his feet
    if (!this.pictured) { this.pictured = true; setTimeout(() => { for (const id of [...WEAPONS.slice(1).map((w) => w.id), 'food', 'drink', ...PICTURED]) this.stills.get(id); }, 2500); }
    if (this.orbit != null) { this.player.camYaw = this.orbit; this.orbit = null; }
    this.pause(false);
    if (prologue) this.story.playPrologue(true);
    this.renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }

  // the picture as the settings have it
  graphics() {
    const v = settings.values, sun = this.sun;
    const most = Math.min(devicePixelRatio, v.resolution);
    if (!v.dynamic || this.ratio > most || this.asked !== most) this.ratio = most;
    this.asked = most;
    this.look.resize();
    sun.castShadow = v.shadows !== 'off';
    const size = { off: 512, low: 1024, medium: 2048, high: 4096 }[v.shadows];
    this.shadows.size(size);
    const reach = 55 * v.shadowRange;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.camera.updateProjectionMatrix();
    if (this.look.room) this.look.frame();
    // seen at once, with the world stood still behind the menu
    if (!this.running && !this.town.room) {
      this.look.hour(this.clock.hour);
      this.weather.update(0, this.camera);
      this.look.update(this.player.at);
      for (let i = 0; i < 20; i++) this.player.camera(0.05, this.camera);
    }
  }

  // fewer or more on the street: the pavements and kerbs are made up afresh
  crowding() {
    this.density.reset();
    let spare = this.fleet.cars.filter((c) => c.type === 'traffic').length - this.density.driving;
    for (const car of [...this.fleet.cars]) {
      if (spare <= 0) break;
      if (car.type !== 'traffic' || car.keep || car.pos.distanceTo(this.player.at) < 40) continue;
      this.fleet.remove(car);
      spare--;
    }
    this.fleet.traffic = this.density.driving;
    // behind the menu nothing is stepping, so fill the street again here
    if (!this.running && !this.town.room) for (let i = 0; i < 12; i++) this.density.update(0.3);
  }

  // whatever is running the place he is in: a room's job, or one out in the city
  get run() { return this.town.room?.run || (this.ops.field ? this.ops : null); }

  press(code) {
    const p = this.player;
    if (this.booking.active && code !== 'Escape' && code !== 'KeyK') { this.booking.key(code); return; }
    if (this.cheats.press(code)) return;
    // in the back of a cab there is nothing to press but the talk
    if (p.riding && !['Enter', 'Backspace', 'Escape', 'KeyK', ...(this.taxi.riding ? ['KeyE', 'KeyO', 'KeyM'] : [])].includes(code) && !/^Digit/.test(code)) return;
    // no skipping the night, no sending for a car
    if (this.story.inPrologue && ['KeyT', 'KeyP', 'KeyC'].includes(code) && !(code === 'KeyC' && !p.car)) return;
    if (code === 'Escape' && this.hud.big) this.hud.toggleMap();
    else if (code === 'Escape' && this.phone.open) this.phone.toggle();
    else if (code === 'Escape') { document.exitPointerLock?.(); this.pause(true); }
    else if (this.hud.big && code !== 'KeyM') return;
    else if (code === 'KeyE') {
      if (this.takedown.active || this.takedown.street('grab') || this.taxi.use() || this.rides.use()) return;
      if (this.town.room ? !this.pickups.search() : !this.story.use() && !this.pickups.search()) { if (!this.routines.use() && !this.town.use() && !this.trunk(true)) this.use(); }
    }
    else if (code === 'Enter') this.story.skip();
    else if (code === 'Backspace') { if (!this.taxi.skip() && !this.story.skipRide()) this.story.skipPrologue(); }
    else if (code === 'KeyR') p.reload();
    else if (code === 'KeyY') { if (!p.car && !this.taxi.hail()) this.hud.toast('No free cab in sight'); }
    else if (code === 'KeyP') this.bringCar();
    else if (code === 'KeyC') { if (p.car) this.openEditor(); else if (p.parkour.act) p.parkour.letGo = p.parkour.act.kind === 'ladder'; else if (!p.parkour.skid()) p.low = !p.low; }
    else if (code === 'KeyX') { if (p.car) this.tricks.press('X'); else this.rolled = true; }
    else if (code === 'KeyL' && p.car) this.beams(p.car);
    else if (code === 'KeyM') this.hud.toggleMap();
    else if (code === 'KeyK') this.hud.toast(this.sound.toggle() ? 'Sound on' : 'Sound off');
    else if (code === 'KeyT') { this.clock.skip(180); this.hud.toast(`Time passes.  ${this.clock.text()}`); }
    else if (code === 'KeyU') { this.look.setUltra(!this.look.ultra); settings.set('preset', 'custom'); this.graphics(); this.hud.toast(this.look.ultra ? 'Ultra graphics on' : 'Ultra graphics off'); }
    else if (code === 'F3') { settings.set('counter', !settings.values.counter); $('fps').hidden = !settings.values.counter; }
    else if (code === 'Tab') this.wheel.show();
    else if (code === 'KeyF') { if (p.car) this.tricks.press('F'); else if (!this.bodies.key(code)) this.gore.grab(); }
    else if (code === 'KeyV') this.hud.toast(p.view() ? 'First person' : 'Third person');
    else if (code === 'KeyQ') p.sights();
    else if (code === 'KeyZ') p.select(this.lastWeapon ?? 0);
    else if (code === 'KeyN' && !p.car) this.hud.toast(this.disguise.toggleMask() ? 'Face covered' : 'Bandana off');
    else if (code === 'KeyH') { if (p.car) this.horn(); else p.treat(); }
    else if (code === 'KeyO') { if (this.town.room?.run?.unarmed) this.hud.toast('They took your phone'); else this.phone.toggle(); }
    else if (code === 'KeyG') { if (!this.bodies.key(code)) p.refresh(); }
    else if (code === 'KeyI') this.bag.toggle();
    else if (/^Digit\d$/.test(code)) {
      const n = Number(code.slice(5));
      if (!this.phone.choose(n) && !this.town.choose(n) && !this.pickups.buy(n)) p.select((n + 9) % 10);
    }
  }

  pause(on) {
    this.running = !on;
    if (on) this.menu.open('pause');
    else this.menu.close();
    $('hud').hidden = false;
    this.sprinting = false;
    this.keys.clear();
    this.mouse.fire = this.mouse.aim = false;
    this.sound.start();
    this.sound.pause(on);
    this.last = performance.now();
  }

  // ---- money ----

  earn(cash, words) {
    if (!cash) return;
    if (this.phone) this.phone.why = words;
    this.money += Math.round(cash);
    this.hud.toast(`${words}  ${cash > 0 ? '+' : '−'}$${Math.abs(Math.round(cash)).toLocaleString('en-US')}`);
    if (cash > 0) this.sound.cash();
    this.keep();
  }

  keep() {
    try { localStorage.setItem(SAVE, JSON.stringify({ money: this.money, best: this.jobs.best, ride: this.ride, owned: this.owned, chapter: this.story.done, prologue: this.save.prologue, items: this.player.items, jacket: this.ops?.job?.outfit ?? this.disguise.outfit, clock: { minutes: this.clock.minutes, day: this.clock.day }, town: this.town.save(), phone: this.phone.save(), ops: this.ops?.save() ?? this.save.ops })); } catch { /* private window */ }
  }

  // two notes, and whoever is in front gets out of the way
  horn() {
    const car = this.player.car;
    if (!car || this.time - (this.honked ?? -9) < 0.6) return;
    this.honked = this.time;
    if (!this.tricks.horn()) for (const f of [392, 494]) this.sound.tone(f, 0.16, 0.55, f);
    const ahead = car.pos.clone().add(new THREE.Vector3(Math.sin(car.yaw) * 7, 0, Math.cos(car.yaw) * 7));
    for (const ped of this.crowd.peds) {
      if (!ped.alive || ped.ragdoll || ped.cop || ped.hostile || ped.post || Math.hypot(ped.pos.x - ahead.x, ped.pos.z - ahead.z) > 8) continue;
      ped.state = 'flee';
      ped.timer = 1.4;
      ped.chat = ped.act = null;
      ped.threat.copy(car.pos);
    }
  }

  // ---- cars ----

  // a spare jacket is kept in the back of his own car: E at the boot
  trunk(change = false) {
    const p = this.player;
    if (p.car || p.dead || this.boarding.busy || this.town.room) return false;
    const car = this.fleet.cars.find((c) => (c === this.called || c.taken) && c.type !== 'wreck' && (() => {
      const l = c.local(p.pos.x, p.pos.z);
      return Math.abs(l.x) < c.halfW + 0.2 && l.z < -c.halfL + 0.1 && l.z > -c.halfL - 1.2;
    })());
    if (car && change) { this.hud.toast(`${this.disguise.next()} on`); this.keep(); }
    return !!car;
  }

  use() {
    const p = this.player;
    if (p.dead || this.boarding.busy) return;
    if (p.car) { this.boarding.exit(); return; }
    let best = null, far = 1.9;
    for (const car of this.fleet.cars) {
      if (car.type === 'wreck') continue;
      const l = car.local(p.pos.x, p.pos.z);
      const d = Math.hypot(Math.max(0, Math.abs(l.x) - car.halfW), Math.max(0, Math.abs(l.z) - car.halfL));
      if (d < far) { far = d; best = car; }
    }
    if (best) this.boarding.enter(best);
  }

  // out of the car at once, standing beside it (wrecked, arrested, sent home)
  leave() {
    const p = this.player, car = p.car;
    this.boarding.cancel();
    if (!car) return;
    const out = car.halfW + 0.75;
    let x = car.pos.x + Math.cos(car.yaw) * out, z = car.pos.z - Math.sin(car.yaw) * out;
    if (this.world.inBuilding(x, z, 0.2)) { x = car.pos.x - Math.cos(car.yaw) * out; z = car.pos.z + Math.sin(car.yaw) * out; }
    p.yaw = car.yaw;
    this.boarding.unseat();
    p.car = null;
    car.type = 'loose';
    car.braking = false;
    car.openDoor();
    p.pos.set(x, this.world.floorAt(x, z), z);
    p.vel.set(car.vel.x * 0.4, 0, car.vel.y * 0.4);
    if (car.speed > 12) p.hurt((car.speed - 12) * 1.5);
  }

  // someone from a car, taking it out of the player or their ride
  punched(ped) {
    const p = this.player;
    this.sound.sample(this.sound.thud, 0.6);
    if (p.car) { this.harm(p.car, 3); return; }
    if (this.boarding.busy) return;
    p.hurt(6, { part: Math.random() < 0.3 ? 'head' : 'chest', kind: 'melee' });
    p.vel.x += Math.sin(ped.yaw) * 2.5;
    p.vel.z += Math.cos(ped.yaw) * 2.5;
  }

  // ---- the car editor ----

  openEditor() {
    const p = this.player, car = p.car;
    if (this.boarding.busy) return;
    if (!car || car.burning) { this.hud.toast('Get in a car to edit it'); return; }
    if (car.speed > 1) { this.hud.toast('Stop the car first'); return; }
    this.editing = true;
    this.running = false;
    this.keys.clear();
    car.braking = false;
    document.exitPointerLock?.();
    // stand off the front quarter to look at it
    p.camYaw = car.yaw + 2.45;
    p.camPitch = 0.2;
    p.camera(1, this.camera);
    const works = this.garage.works;
    const panel = carEditor(works.catalog, car.rig.config, (options) => {
      works.customize(car.rig, options);
      if (car === this.called) { this.ride.config = { ...car.rig.config }; const own = this.owned.find((o) => o.kind === this.ride.kind); if (own) own.config = this.ride.config; this.keep(); }
    });
    const done = document.createElement('button');
    done.textContent = 'Done (C)';
    done.style.cssText = 'grid-column:span 2;padding:7px;border:0;border-radius:6px;background:#ffcf3f;color:#111;font-weight:700;cursor:pointer';
    done.onclick = () => this.closeEditor();
    panel.append(done);
    panel.style.cssText += ';position:fixed;right:20px;top:90px';
    document.body.append(panel);
    this.editor = panel;
  }

  closeEditor() {
    this.editor?.remove();
    this.editing = false;
    this.running = true;
    this.last = performance.now();
    this.renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }

  // a fast car, put at the kerb beside them
  bringCar(quietly = false) {
    const p = this.player;
    if (p.car || p.dead || this.time - this.callAt < 6) return;
    let n = this.nav.nearest(p.pos.x, p.pos.z, (e) => e.drive);
    // away from the city's streets, it is left just beside them
    if (!n || n.distance > 40) {
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      n = { x: p.pos.x - fz * 3, z: p.pos.z + fx * 3, fx, fz, distance: 0, s: 0, edge: null };
    }
    this.callAt = quietly ? -1e9 : this.time;
    if (this.called && this.called !== p.car && this.called.type !== 'wreck') this.fleet.remove(this.called);
    const side = (p.pos.x - n.x) * -n.fz + (p.pos.z - n.z) * n.fx > 0 ? 1 : -1;
    const at = n.edge ? this.nav.point(n.edge, 1, Math.min(n.edge.len - 3, n.s + 3), side * Math.max(0, n.edge.width / 2 - 1.3))
      : { x: n.x, z: n.z, fx: n.fx * side, fz: n.fz * side };
    for (const other of [...this.fleet.cars]) if (other !== p.car && Math.hypot(other.pos.x - at.x, other.pos.z - at.z) < 5.5) this.fleet.remove(other);
    const car = this.fleet.add(this.garage.make(this.ride.kind, this.ride.config));
    car.place(at.x, at.z, Math.atan2(at.fx * side, at.fz * side), this.world);
    car.keep = true;
    this.called = car;
    if (!quietly) { this.hud.toast('Your ride is here'); this.sound.ping(); }
  }

  crashed(car, impact) {
    const loud = clamp(impact / 16, 0.1, 1) / (1 + car.pos.distanceTo(this.camera.position) / 25);
    this.sound.sample(this.sound.crashed, loud, 0.8 + Math.random() * 0.4);
    this.fx.sparks(car.pos.x + Math.sin(car.yaw) * car.halfL, car.pos.y + 0.6, car.pos.z + Math.cos(car.yaw) * car.halfL, 10);
    this.damage.hit(car, impact);
    // hit hard enough, a driver will not drive on
    if (car.riders?.length && car.type === 'traffic' && impact > 12) { car.type = 'loose'; car.shaken = 1 + Math.random(); }
    if (car === this.player.car) {
      this.player.shake = Math.min(1, this.player.shake + impact / 25);
      if (impact > 14) this.player.hurt((impact - 14) * 1.6);
      this.jobs.crash(impact);
    }
    if (car.damage >= 100) this.ignite(car);
  }

  // ---- violence ----

  // the car he is driving has hit someone
  struck(ped, killed, speed = 0) {
    if (ped.hostile || (this.police.quiet && !killed)) return;
    this.police.quiet = 2;
    this.accidents.struck(ped, killed, speed);
  }

  // he walked or drove into someone without flooring them
  bumped(ped, speed, driving = false) {
    if (speed > 3 || driving) this.sound.sample(this.sound.thud, Math.min(0.6, 0.2 + speed * 0.06), 1.2);
    if (ped.cop) { if (speed > 3.5 || driving) this.accidents.jostled(ped, speed, driving); return; }
    if (ped.brain || ped.ragdoll) return;
    ped.yaw = Math.atan2(this.player.pos.x - ped.pos.x, this.player.pos.z - ped.pos.z);
    ped.stare = 1.8;
    // a few take it personally
    if (!driving && speed > 4.5 && ped.state === 'walk' && Math.random() < 0.12) { ped.state = 'fight'; ped.grudge = 8; ped.hostile = true; }
  }

  // someone squared up to him gets their hands up in time
  blocks(ped) {
    if (ped.state !== 'fight' || ped.reel || ped.ragdoll || ped.swing > 0.7) return false;
    const dx = this.player.pos.x - ped.pos.x, dz = this.player.pos.z - ped.pos.z;
    return (Math.sin(ped.yaw) * dx + Math.cos(ped.yaw) * dz) / (Math.hypot(dx, dz) || 1) > 0.6 && Math.random() < 0.45;
  }

  // `mine` is false for what the city does to itself: nobody pins that on him
  hurtPed(ped, damage, push, blow, mine = true) {
    if (blow?.weapon?.kind === 'fists' && this.blocks(ped)) {
      this.sound.sample(this.sound.thud, 0.4, 1.5);
      stagger(ped, push.x, push.z, 0.18);
      return;
    }
    if (blow?.weapon?.kind !== 'fists') this.fx.blood(ped.pos.x, ped.pos.y + (ped.ragdoll ? 0.3 : 1.2), ped.pos.z);
    const was = ped.alive;
    const struck = this.gore.strike(ped, damage, blow);
    const kind = { gun: 'bullet', blade: 'blade', throw: 'blade', blunt: 'melee', fists: 'fist' }[blow?.weapon?.kind] || 'force';
    ped.hit(damage, push, { part: struck?.part, point: struck?.point, cut: struck?.cut, kind, weapon: blow?.weapon?.id });
    if (ped.alive && !ped.ragdoll) ped.person.flinch(struck?.part, push, Math.min(11, 3 + damage * 0.1));
    const killed = was && !ped.alive;
    if (!was) return;
    if (killed) this.bledOut(ped);
    else if (ped.health.down && !ped.brain) { ped.threat.copy(this.player.pos); }
    if (!mine) return;
    if (ped.cop) this.police.offence(killed ? 'copkill' : 'cop', { victim: ped });
    else if (!ped.hostile && killed) this.police.offence('killing', { victim: ped });
  }

  // someone has died: the blood under them, and what was in their pockets
  bledOut(ped) {
    if (this.phone) this.phone.stats.dead++;
    this.gore.pool(ped.person, 1.1 + Math.random() * 0.9);
    if (Math.random() < (ped.hostile || ped.cop ? 0.85 : 0.35)) {
      this.pickups.drop('cash', ped.pos.x + 0.6, ped.pos.z + 0.4, 1, Math.round(ped.hostile ? 30 + Math.random() * 60 : 5 + Math.random() * 30));
    }
  }

  // fast cars flatten what stands on the pavement
  // what stands within a car's length or two of a spot
  propsAt(x, z) {
    const CELL = 16, key = (i, j) => i * 100000 + j;
    if (this.propCount !== this.world.props.length) {
      this.propCount = this.world.props.length;
      this.propGrid = new Map();
      for (const prop of this.world.props) {
        const k = key(Math.floor(prop.x / CELL), Math.floor(prop.z / CELL));
        if (!this.propGrid.has(k)) this.propGrid.set(k, []);
        this.propGrid.get(k).push(prop);
      }
    }
    const near = [], ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) near.push(...(this.propGrid.get(key(i, j)) || []));
    return near;
  }

  props(dt) {
    for (const car of this.fleet.cars) {
      const speed = car.speed;
      if (speed < 7) continue;
      // fences, bins, letterboxes and garden furniture give way
      for (const { loose, x, y, z, heavy, kind, size } of this.dressing?.struck(car, dt) || []) {
        this.scene.add(loose);
        this.damage.add(loose, new THREE.Vector3(car.vel.x * 0.75, 1.6 + speed * 0.14, car.vel.y * 0.75), new THREE.Vector3(car.vel.y * 0.16, (Math.random() - 0.5) * 3, -car.vel.x * 0.16), Math.min(0.4, 0.1 + size * 0.05), 'post');
        car.vel.multiplyScalar(heavy);
        if (car === this.player.car) this.player.shake = Math.max(this.player.shake, 0.25);
        this.fx.dust?.(x, y + 0.4, z);
        if (kind[0] === 'h' && kind.startsWith('hire') || kind === 'skateboard') this.rides.lost(x, z);
        this.sound.sample(this.sound.thud, 0.8, kind.includes('fence') || kind === 'picket' ? 1.3 : 0.9);
      }
      for (const prop of this.propsAt(car.pos.x, car.pos.z)) {
        if (prop.gone || Math.abs(prop.x - car.pos.x) > 8 || Math.abs(prop.z - car.pos.z) > 8) continue;
        const l = car.local(prop.x - car.vel.x * 0.05, prop.z - car.vel.y * 0.05);
        if (Math.abs(l.x) > car.halfW + 0.3 || Math.abs(l.z) > car.halfL + 0.3) continue;
        const heavy = prop.kind === 'post' ? 0.8 : prop.kind === 'bin' ? 0.97 : 0.88;
        const loose = this.world.knock(prop);
        this.scene.add(loose);
        const fly = prop.kind === 'bin' ? 1.1 : 0.6;
        this.damage.add(loose, new THREE.Vector3(car.vel.x * fly, 2 + speed * (prop.kind === 'bin' ? 0.25 : 0.1), car.vel.y * fly),
          new THREE.Vector3(car.vel.y * 0.22, (Math.random() - 0.5) * 3, -car.vel.x * 0.22), 0.16, 'post');
        if (prop.kind !== 'bin') {
          car.contact = { x: prop.x, z: prop.z, nx: -car.vel.x / speed, nz: -car.vel.y / speed };
          this.crashed(car, speed * (1 - heavy) * 3 + 4);
        }
        car.vel.multiplyScalar(heavy);
        this.fx.sparks(prop.x, car.pos.y + 0.5, prop.z, 10);
        this.sound.sample(this.sound.thud, 1, 0.7);
        this.sound.burst(0.3, 0.3, 2600, 200);
        if (prop.kind === 'hydrant') (this.fountains ||= []).push({ x: prop.x, z: prop.z, left: 12 });
      }
    }
    // water out of a broken hydrant
    for (let i = (this.fountains?.length || 0) - 1; i >= 0; i--) {
      const f = this.fountains[i];
      if ((f.left -= dt) <= 0) { this.fountains.splice(i, 1); continue; }
      const y = this.world.floorAt(f.x, f.z);
      for (let n = 0; n < 4; n++) {
        this.fx.smoke.emit(f.x, y + 0.2, f.z, { vx: (Math.random() - 0.5) * 2.4, vy: 7 + Math.random() * 3, vz: (Math.random() - 0.5) * 2.4,
          life: 1.1, size: 0.22, grow: 0.9, color: 0xc4dcef, alpha: 0.6, gravity: -12 });
      }
    }
  }

  tearAt(ped, way, times) {
    const all = ['head', 'torso', 'hand_l', 'hand_r', 'fore_l', 'fore_r', 'arm_l', 'arm_r', 'foot_l', 'foot_r', 'shin_l', 'shin_r', 'thigh_l', 'thigh_r'];
    const toward = way.clone().setY(0).normalize();
    for (let i = 0; i < times; i++) {
      const cut = all[Math.floor(Math.random() * all.length)];
      const was = ped.alive;
      if (!this.gore.sever(ped, cut, toward, 4)) continue;
      ped.hit(0, way, { cut });
      if (was && !ped.alive) this.gore.pool(ped.person, 1.2);
    }
  }

  // someone shooting at the player, or at whoever they have it in for
  enemyShot(who, distance, damage, foe = this.player) { return this.crossfire.shot(who, foe, { damage, far: distance }); }

  // headlights: off, dipped, full beam, and back to seeing to themselves
  beams(car) {
    const lit = this.look.night > 0.25;
    car.beam = car.beam == null ? (lit ? 2 : 1) : car.beam === 1 ? 2 : car.beam === 2 ? 0 : null;
    this.sound.tone(1700, 0.025, 0.05, 900);
    this.hud.toast(`Headlights ${['off', 'on', 'on full beam'][car.beam] || 'automatic'}`);
  }

  harm(car, amount) {
    if (car.type === 'wreck') return;
    amount *= car.armour ?? 1;
    car.hurt = (car.hurt || 0) + amount;
    car.damage = Math.max(car.damage, Math.min(99, car.hurt / 2.4));
    if (car.type === 'traffic' && car.hurt > 70) car.type = 'loose';
    if (car.hurt >= 240) this.ignite(car);
  }

  ignite(car, fuse = 4.2) {
    if (car.type === 'wreck' || car.burning) return;
    car.burning = true;
    car.damage = 100;
    if (car.type === 'traffic') car.type = 'loose';
    this.burning.push({ car, left: fuse });
    if (car === this.player.car) this.hud.toast('The car is on fire. Get out! (E)');
  }

  explode(car) {
    if (this.phone) this.phone.stats.blasts++;
    const at = car.pos.clone().add(new THREE.Vector3(0, 0.8, 0));
    const driven = this.player.car === car;
    // his doing only if he shot it, rammed it or had driven it
    const mine = !!(driven || car.byPlayer || car.taken);
    if (car.type === 'police') this.police.drop(car);
    if (driven) this.leave();
    car.type = 'wreck';
    car.burning = false;
    car.keep = false;
    car.ai = null;
    const char = charred(car.rig.materials.plain.color);
    // whoever was inside goes with it
    this.occupants.assign(car);
    for (const rider of [...car.riders]) {
      const out = new THREE.Vector3((Math.random() - 0.5) * 8, 5 + Math.random() * 3, (Math.random() - 0.5) * 8);
      if (car.riders.length && car.pos.distanceTo(this.camera.position) < 45) this.occupants.throw(car, rider.seat, 40, out);
    }
    this.occupants.clear(car);
    this.damage.wreck(car, char);
    car.rig.driver.visible = false;
    car.mesh.traverse((o) => { if (o.isMesh && !o.userData.shadow) o.material = char; });
    car.tip.v += (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 4);
    car.yawRate += (Math.random() - 0.5) * 5;
    car.vy = 5.5;
    car.pos.y += 0.15;
    car.vel.x += (Math.random() - 0.5) * 5;
    car.vel.y += (Math.random() - 0.5) * 5;
    this.wrecks.push({ car, age: 0 });
    while (this.wrecks.length > 7) this.fleet.remove(this.wrecks.shift().car);
    this.fx.explosion(at);
    const far = at.distanceTo(this.camera.position);
    this.sound.boom(far);
    this.player.shake = Math.max(this.player.shake, clamp(1.6 - far / 45, 0, 1.4));
    if (far < 25) this.hitstop = Math.max(this.hitstop || 0, 0.07);
    const R = 12;
    this.damage.blast(at, R * 1.3);
    for (const prop of this.world.props) {
      if (prop.gone || prop.kind === 'post' || Math.hypot(prop.x - at.x, prop.z - at.z) > R * 0.7) continue;
      const loose = this.world.knock(prop);
      this.scene.add(loose);
      this.damage.add(loose, loose.position.clone().sub(at).setY(0).normalize().multiplyScalar(9).setY(7),
        new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4), 0.2, 'post');
    }
    let gone = 0;
    for (const ped of [...this.crowd.peds]) {
      const d = ped.pos.distanceTo(at);
      if (d > R) continue;
      const push = ped.pos.clone().sub(at).setY(0).normalize().multiplyScalar(7 * (1 - d / R) + 2).setY(8 * (1 - d / R) + 2);
      // close in there is nothing left to find
      const apart = d < R * 0.5 && gone < 6 && this.gore.on && !ped.protected;
      this.hurtPed(ped, apart ? 900 : 240 * (1 - d / R), push, undefined, mine);
      if (apart) {
        gone++;
        this.crowd.take(ped);
        this.gore.gib(ped.person, at);
      } else if (d < R * 0.75) this.tearAt(ped, push, d < R * 0.6 ? 2 : 1);
    }
    if (far < 11) this.hud.splatter(gone * (1 - far / 11));
    if (driven) this.player.hurt(400);
    else if (!this.player.car && !this.player.riding && this.player.pos.distanceTo(at) < R) {
      const share = 1 - this.player.pos.distanceTo(at) / R;
      this.player.vel.add(this.player.pos.clone().sub(at).setY(0).normalize().multiplyScalar(12 * share));
      this.player.vel.y = 4 * share;
      this.player.hurt(130 * share);
    }
    if (this.player.dead && !this.player.gibbed && this.gore.on && this.player.pos.distanceTo(at) < R * 0.45) {
      // and him with it
      const hips = this.player.person.bones.Pelvis.getWorldPosition(new THREE.Vector3());
      this.gore.burst(hips, hips.clone().sub(at).setY(0).normalize(), 1.2);
      this.player.doll?.dispose();
      this.player.doll = null;
      this.player.gibbed = true;
      this.player.person.root.visible = false;
      this.hud.splatter(3);
    }
    for (const other of this.fleet.cars) {
      if (other === car) continue;
      const d = other.pos.distanceTo(at);
      if (d > R) continue;
      const share = 1 - d / R;
      const dx = other.pos.x - at.x, dz = other.pos.z - at.z, len = Math.hypot(dx, dz) || 1;
      other.vel.x += dx / len * 11 * share / other.spec.mass;
      other.vel.y += dz / len * 11 * share / other.spec.mass;
      // the near ones are lifted off their wheels and can go over
      if (share > 0.35) { other.vy = 7 * share / other.spec.mass; other.pos.y += 0.12; other.shove(dx / len * 14 * share, dz / len * 14 * share, -dz / len, dx / len); }
      if (other.type === 'traffic') other.type = 'loose';
      other.byPlayer ||= car.byPlayer || driven;
      if (car.blame) other.blame = car.blame;
      this.harm(other, 440 * share);
      const next = this.burning.find((b) => b.car === other);
      if (next) next.left = Math.min(next.left, 0.5 + Math.random() * 1.4);
    }
    this.crowd.scare(at, 50);
    // only what he set off is laid at his door: not a car he once brushed, nor
    // his own burning after a crash
    if (!driven && this.fleet.time - (car.blame ?? -99) < 25) this.police.offence('explosion', { at });
    this.jobs.wrecked();
  }

  // the rivers and the sea: whoever goes in is put back on the bank
  wet(at) { return !(this.world.deckAt(at.x, at.z) || this.spans?.on(at) || this.state.viaducts?.on(at) || !this.state.water(at.x, at.z)); }

  keepDry() {
    const p = this.player;
    const body = p.car || p;
    if (p.away || this.cheats.flying) return;
    if (!this.wet(body.pos)) {
      this.dry = body.pos.clone();
      return;
    }
    if (!this.dry) return;
    body.pos.x = this.dry.x;
    body.pos.z = this.dry.z;
    if (p.car) body.vel.multiplyScalar(-0.25);
    else body.vel.set(0, 0, 0);
  }

  // everyone a driver has to look out for, and where those crossing will be next
  afoot() {
    const p = this.player, list = (this.people ||= []), pool = (this.soon ||= []);
    let n = 0;
    list.length = 0;
    const next = (c, x, y, z, speed) => {
      const dx = c.x1 - x, dz = c.z1 - z, l = Math.hypot(dx, dz);
      if (l < 1) return;
      for (const t of [0.7, 1.5]) {
        const o = (pool[n++] ||= { soon: true }), d = Math.min(l, speed * t);
        o.x = x + dx / l * d; o.y = y; o.z = z + dz / l * d;
        list.push(o);
      }
    };
    for (const q of this.crowd.peds) {
      if (!q.alive) continue;
      list.push(q.pos);
      if (q.cross?.go && !(q.hold > 0)) next(q.cross, q.pos.x, q.pos.y, q.pos.z, q.speed);
    }
    for (const w of this.density.walkers) {
      if (!w.cross?.go) continue;
      list.push(w);
      next(w.cross, w.x, w.y, w.z, w.speed);
    }
    if (!p.car && !p.riding) list.push(p.pos);
    return list;
  }

  // cars running into people: a nudge shoves, a knock puts them down, speed breaks them
  runOver(dt) {
    const p = this.player;
    if ((this.glimpse = (this.glimpse || 0) + 1) % 4 === 0) dodge(this.crowd.peds, this.fleet.cars);
    for (const car of this.fleet.cars) {
      const speed = car.speed;
      if (speed < 0.7) continue;
      const his = car === p.car && this.time - (car.gas ?? -9) < 4;
      const wx = car.halfW + 0.3, wz = car.halfL + 0.35;
      for (const ped of this.crowd.peds) {
        if (Math.abs(ped.pos.x - car.pos.x) > 8 || Math.abs(ped.pos.z - car.pos.z) > 8) continue;
        if (!ped.alive || ped.ragdoll || ped.rising) {
          // driven over while down: thrown again, no more than twice a second
          const at = ped.ragdoll ? car.local(ped.ragdoll.at.x, ped.ragdoll.at.z) : null;
          // the car's own body does the pushing; this is what it does to them
          if (at && speed > 5 && Math.abs(at.x) < wx && Math.abs(at.z) < wz && this.time - (ped.bumped || 0) > 0.5) {
            ped.bumped = this.time;
            if (ped.alive) ped.health.take({ damage: speed * 2, kind: 'force' });
            if (ped.health.dead && ped.alive) { ped.state = 'down'; this.bledOut(ped); }
            this.fx.blood(ped.ragdoll.at.x, car.pos.y + 0.3, ped.ragdoll.at.z);
            this.sound.sample(this.sound.thud, 0.7, 0.8);
          }
          continue;
        }
        const l = car.local(ped.pos.x, ped.pos.z);
        if (Math.abs(l.x) > wx || Math.abs(l.z) > wz || Math.abs(ped.pos.y - car.pos.y) > 1.5) continue;
        // a driver minding their own business never runs anyone down: they stand on
        // the brake, and whoever it is gets clear
        if (car.type === 'traffic' && !car.byPlayer) {
          const s = Math.sin(car.yaw), c = Math.cos(car.yaw), out = (l.x >= 0 ? wx - l.x : -wx - l.x);
          ped.pos.x += c * out;
          ped.pos.z += -s * out;
          car.pace = 0;
          car.vel.set(0, 0);
          continue;
        }
        if (speed < 3.2) {
          // eased out of the way, off balance and unhurt
          const s = Math.sin(car.yaw), c = Math.cos(car.yaw), out = (l.x >= 0 ? wx - l.x : -wx - l.x);
          ped.pos.x += c * out + car.vel.x * dt;
          ped.pos.z += -s * out + car.vel.y * dt;
          if (this.time - (ped.bumped || 0) > 0.8) {
            ped.bumped = this.time;
            stagger(ped, car.vel.x + c * out * 3, car.vel.y - s * out * 3, 0.2 + speed * 0.14);
            this.sound.sample(this.sound.thud, 0.35, 0.7);
            if (his) this.bumped(ped, speed, true);
          }
          continue;
        }
        const push = new THREE.Vector3(car.vel.x * 0.75, 0.6 + Math.max(0, speed - 6) * 0.22, car.vel.y * 0.75);
        if (speed > 7) this.fx.blood(ped.pos.x, ped.pos.y + 1, ped.pos.z);
        const result = ped.health.crash(speed);
        const killed = result === 'killed';
        if (killed) ped.die(push);
        else ped.fling(push);
        if (killed) {
          this.gore.pool(ped.person, 1.3);
          this.gore.splash(ped.pos.x, ped.pos.z, 1.1, 0.6);
          if (speed > 19 && Math.random() < 0.3) this.tearAt(ped, push, 1);
        } else ped.threat.copy(car.pos);
        this.sound.sample(this.sound.thud, 0.9);
        if (car === p.car) {
          car.vel.multiplyScalar(0.93);
          if (his) this.struck(ped, killed, speed);
        }
      }
      if (!p.car && !p.riding && !p.dead && !p.away && !this.boarding.busy && speed * this.cheats.rest > 0.7) {
        const l = car.local(p.pos.x, p.pos.z);
        if (Math.abs(l.x) < wx && Math.abs(l.z) < wz && Math.abs(p.pos.y - car.pos.y) < 1.2) {
          p.hurt(speed * 3 * dt * 12);
          // fast enough to take their legs away
          if (speed > 6) this.boarding.knock(new THREE.Vector3(car.vel.x * 0.8, 2 + speed * 0.18, car.vel.y * 0.8));
          else {
            p.vel.set(car.vel.x, 3.5, car.vel.y);
            p.pos.y += 0.1;
          }
        }
      }
    }
  }

  wasted() {
    this.story.fail('Rafa went down');
    if (this.story.inPrologue) { this.sound.lose(); this.respawn(2, 0); return; }
    this.jobs.finish(false, 'You were put down');
    this.hud.banner('WASTED', 'Patched up at home  −$100', '#ff5240', 4);
    this.sound.lose();
    this.respawn(4, 100);
  }

  // the police have him: hands up, knees, cuffs, and only then the cell
  busted() {
    if (this.capture.active) return;
    if (this.player.car) { this.arrested(); return; }
    const at = this.player.pos;
    const cop = this.crowd.peds.filter((o) => o.cop && o.fighting && !o.ragdoll && o.pos.distanceTo(at) < 9)
      .sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at))[0];
    this.capture.start(cop, 'You are under arrest', () => this.arrested());
  }

  arrested() {
    const stars = this.police.level;
    this.story.fail('You were taken in');
    if (this.story.inPrologue) { this.police.clear(); if (this.player.car) this.leave(); return; }
    this.jobs.finish(false, 'You were taken in');
    if (this.player.car) this.leave();
    this.booking.start(Math.max(1, stars));
  }

  respawn(wait, fee) {
    setTimeout(() => {
      this.police.clear();
      this.money = Math.max(0, this.money - fee);
      // out in the country he comes round a few streets from where it happened
      const at = this.frames.home || this.branches.near ? this.branches.home : { x: this.player.at.x + 160, z: this.player.at.z + 110 };
      const n = this.nav.nearest(at.x, at.z, (e) => e.drive);
      const s = this.nav.point(n.edge, 1, n.s, n.edge.width / 2 + 1.8);
      this.ops.abort();
      this.takedown.cancel();
      this.bodies.reset();
      this.gore.clear();
      this.guns.reset();
      this.town.leave();
      this.player.revive(s.x, s.z);
      this.keep();
    }, wait * 1000);
  }

  // behind a door there is no traffic, weather or police: only the room
  indoors(dt, input = null) {
    const p = this.player, { town } = this;
    if (!town.busy) {
      this.clock.update(dt * this.cheats.rest * this.cheats.clock);
      town.update(dt);
      this.physics.step(dt, this);
      this.arsenal.update(dt);
      this.guns.update(dt);
      this.holdup.update(dt);
      this.gore.update(dt);
      this.doing.update(dt);
      this.damage.update(dt);
      this.crowd.update(dt, p.at, this.camera);
      this.fx.update(dt);
    } else this.crowd.update(dt, p.at, this.camera);
    this.capture.update(dt);
    this.booking.pose(dt);
    // calls and alarms go on ringing while he is behind a door
    this.police.inside(dt);
    // the story goes on inside its own map
    if (town.room?.run && this.story.run) this.story.update(dt);
    p.camera(dt, this.camera);
    town.contain(this.camera);
    this.story.frame(this.camera);
    this.capture.frame(this.camera);
    this.booking.frame(this.camera);
    this.bag.frame(this.camera);
    this.fx.scale(this.look.dots, this.camera.fov);
    this.look.hour(this.clock.hour);
    this.weather.update(dt, this.camera, !town.room || !!town.room.open);
    this.phone.update(dt);
    if (town.room && !town.room.open) this.look.indoors();      // a shift at the garage is out in the open
    this.look.update(p.at);
    this.extra.update(dt, p.at);
    this.hud.update(this.camera);
    if (p.dead) town.busy = null;
  }

  // ---- the loop ----

  frame() {
    const now = performance.now();
    const cap = settings.values.fps;
    if (cap && now - this.last < 1000 / cap - 2) return;
    const real = (now - this.last) / 1000;
    this.last = now;
    this.fps += ((1 / Math.max(0.001, real)) - this.fps) * 0.05;
    this.sharp.frame(real * 1000);
    // the wheel slows the world, and a heavy blow stops it for an instant
    const rate = this.bag.open ? 0.08 : this.wheel.open ? 0.22 : this.hitstop > 0 ? 0.15 : 1;
    this.hitstop = Math.max(0, (this.hitstop || 0) - real);
    pace.begin(this.look.ultra, real * 1000);
    if (this.running) {
      this.cheats.frame(real);
      // sped up, a picture is made of more than one step, none of them too long
      const long = this.trip.shot ? 1 / 60 : Math.min(0.05, real) * rate * this.cheats.speed, n = Math.max(this.trip.rate, Math.ceil(long / 0.05 - 0.01));
      for (let i = n; i > 0; i--) this.step(this.trip.rate > 1 ? long : long / n);
    }
    else if (this.menu.screen === 'title' && !this.town.room) {
      // the title screen looks slowly round the street he stands in
      this.orbit ??= this.player.camYaw;
      this.player.camYaw += Math.min(0.05, real) * 0.05;
      this.player.idleLook = 0;
      this.player.camera(Math.min(0.05, real), this.camera);
    }
    pace.end();
    this.sharp.begin();
    this.draw(Math.min(0.05, real));
    this.sharp.end();
  }

  // one picture, through the Ultra passes when they are on; the counts cover all of them
  draw(dt = 1 / 60) {
    // (what stands still in them is kept: shadows.js)
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.look.render(dt);
  }

  step(dt) {
    // with the big map out, the world waits
    if (this.hud.big) { this.hud.update(this.camera); return; }
    if (this.frames.busy || (this.trip.on && !this.trip.shot)) return;            // between two places: giga/frames.js, trip.js
    this.time += dt;
    // what goes by for everyone else: less, when he has slowed or stopped them
    const rest = dt * this.cheats.rest, away = !!this.player.away;
    const k = (c) => (this.keys.has(c) ? 1 : 0);
    const p = this.player;
    // time to serve and not in there: that is where he is
    if (this.ops.sentence && !this.town.room && !p.dead && !this.boarding.busy) this.ops.resume();
    const x = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
    const y = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
    const input = {
      x, y, sprint: settings.values.sprintToggle ? this.sprinting : k('ShiftLeft') || k('ShiftRight'), jump: k('Space'), aim: this.mouse.aim,
      fire: (this.mouse.fire && !!WEAPONS[p.weapon].auto) || this.clicked,
      roll: this.rolled, walk: k('AltLeft'),
    };
    this.rolled = false;
    // with a piece in his hand, the button throws it
    if (this.gore.held && this.clicked) { this.gore.throw(); input.fire = false; }
    else if (this.gore.held) input.fire = false;
    this.clicked = false;
    // at work, in class or asleep: only the clock moves
    if (this.town.working(dt)) { this.indoors(dt); return; }
    // where the middle of the screen is on, for the arms
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    p.aimPoint.copy(this.camera.position).addScaledVector(dir, 25);
    // hands in the air: he is not going anywhere
    if (this.police.hands > 0 || this.capture.active || this.run?.busy || this.story.cine || this.story.dark || this.trip.on) Object.assign(input, { x: 0, y: 0, jump: false, fire: false, roll: false, sprint: false, aim: false });
    if (away) Object.assign(input, { x: 0, y: 0, jump: false, fire: false, roll: false, sprint: false, aim: false });
    this.cheats.steer(input);
    this.elevated.step(rest);
    p.update(dt, input);
    this.elevated.toll(p);
    this.rides.drive(dt, input);
    this.bodies.update(dt);
    this.alley.update(dt);
    this.backlot.update(dt);
    const walkers = this.afoot();
    const drive = this.tricks.steer(dt, p.dead || this.boarding.busy || this.trip.on ? null : away ? { throttle: 0, steer: 0, hand: 1 } : { throttle: y, steer: x, hand: k('Space') });
    if (this.town.room) { this.indoors(dt, input); return; }
    this.props(dt);
    // two steps for the cars, so fast ones do not pass through things
    // when he last had his foot on it, so a shunted car is not his doing
    if (p.car && drive?.throttle) p.car.gas = this.time;
    this.traffic.update(rest);
    this.fleet.update(rest / 2, p.at, drive, walkers, dt / 2);
    this.fleet.update(rest / 2, p.at, drive, walkers, dt / 2);
    this.tricks.update(dt);
    this.taxi.update(rest);
    this.keepDry();
    this.physics.step(rest, this);
    this.boarding.update(dt);
    this.occupants.update(p.car ? dt : rest, this.camera);
    this.damage.update(rest);
    this.arsenal.update(dt);
    this.guns.update(dt);
    this.holdup.update(rest);
    this.gore.update(this.gore.held ? dt : rest);
    this.doing.update(dt);
    this.runOver(rest);
    this.crowd.update(rest, p.at, this.camera);
    this.density.update(rest, dt);
    this.kerbside.update(rest);
    this.accidents.update(rest);
    this.arrests.update(rest);
    this.crossfire.update(rest);
    this.bullets.update();
    this.rides.update(rest, this.density.busy);
    this.police.update(rest);
    this.capture.update(dt);
    if (this.police.hands > 0 && !p.car && !p.dead && !this.capture.active) surrender(p.person, p.yaw, this.police.hands);
    // (nobody takes anything up, or gets to a job, by only looking)
    if (!away) this.jobs.update(dt);
    if (!away) this.story.update(dt);
    if (!this.ops.field && !away) this.pickups.update(dt);
    // that night has no errands or street trouble, but the city is still out and about
    const night = this.story.inPrologue;
    if (!night) this.life.update(rest);
    this.town.update(dt);
    this.ops.step(rest);
    if (!away && this.trunk()) { this.atBoot = true; this.hud.prompt('E   Change jacket'); }
    else if (this.atBoot) { this.atBoot = false; this.hud.prompt(''); }
    this.residents.update(rest);
    // that night, and any job, is not the time for the city's errands
    if (!night && !this.ops.field && !this.story.busy) this.routines.update(rest);
    else if (this.routines.all.length) this.routines.clear();
    this.famous.update(dt);
    if (!away) this.finds.update(dt);
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const b = this.burning[i];
      b.left -= rest;
      this.fx.burning(b.car.pos.x + Math.sin(b.car.yaw) * b.car.halfL * 0.6, b.car.pos.y + 1, b.car.pos.z + Math.cos(b.car.yaw) * b.car.halfL * 0.6, dt);
      if (b.left <= 0) { this.burning.splice(i, 1); this.explode(b.car); }
    }
    for (const w of this.wrecks) {
      w.age += rest;
      if (w.age < 20 && Math.random() < dt * 5) this.fx.smoke.emit(w.car.pos.x, w.car.pos.y + 1.1, w.car.pos.z, { vx: 0.4, vy: 1.4, life: 3, size: 1, grow: 1, color: 0x1a1918, alpha: 0.55 });
    }
    for (const car of this.fleet.cars) {
      if (car.scrape) {
        car.scrape = false;
        this.fx.sparks(car.pos.x + (Math.random() - 0.5) * car.halfW * 2, car.pos.y + 0.08, car.pos.z + (Math.random() - 0.5) * car.halfL, 4);
      }
      // left on its roof, it catches
      if (car.upset > 9 && car.type !== 'wreck') { car.upset = 0; this.ignite(car); }
      if (car.damage > 55 && car.type !== 'wreck' && !car.burning && Math.random() < dt * car.damage / 12) {
        this.fx.smoke.emit(car.pos.x + Math.sin(car.yaw) * car.halfL * 0.7, car.pos.y + 0.9, car.pos.z + Math.cos(car.yaw) * car.halfL * 0.7,
          { vy: 1.3, life: 1.4, size: 0.5, grow: 1, color: car.damage > 80 ? 0x333030 : 0xb5b3b0, alpha: 0.45 });
      }
      if (car.drift && car === p.car && Math.random() < dt * 30) {
        this.fx.dust(car.pos.x - Math.sin(car.yaw) * car.halfL * 0.7, car.pos.y + 0.2, car.pos.z - Math.cos(car.yaw) * car.halfL * 0.7, 0xc9c6c0, 1);
      }
    }
    this.slow = (this.slow || 0) + dt;
    // cars and walkers are topped up on different beats, so neither lands on the other
    this.filler = (this.filler || 0) + dt;
    if (this.filler > 0.22) {
      this.filler = 0;
      // the pavements and the kerbs are the density's work; the fleet keeps the traffic
      this.crowd.wanted = 0;
      this.fleet.traffic = this.density.driving;
      this.fleet.parked = 0;
      const look = this.camera.getWorldDirection(this.looking ||= new THREE.Vector3());
      this.fleet.fill(p.at, 45, 2, look);
    }
    if (this.slow > 0.7) {
      this.slow = 0;
      $('fps').textContent = `${Math.round(this.fps)} fps  ${this.renderer.info.render.calls} draws  ${(this.renderer.info.render.triangles / 1e6).toFixed(2)}M tris`;
      // keep it smooth: give up sharpness before frames, where that is what costs them (sharp.js)
      const most = Math.min(devicePixelRatio, settings.values.resolution);
      const ratio = settings.values.dynamic ? this.sharp.want(this.ratio, most, 0.7, settings.values.fps) : most;
      if (Math.abs(ratio - this.ratio) > 0.01) { this.ratio = ratio; this.look.resize(); }
    }
    this.sound.drive(p.car?.revs ? p.car.revs * 38 : p.car?.speed || 0, p.car?.revs || p.car?.throttle || 0, !!p.car, p.car?.feel.note, p.car && !p.car.revs ? p.car.chassis.rpm / p.car.chassis.spec.rpm : null);
    // a flash still goes out when time has stopped
    this.fx.update(Math.max(rest, dt * 0.08));
    p.camera(dt, this.camera);
    this.story.frame(this.camera);
    this.taxi.frame(this.camera);
    this.capture.frame(this.camera);
    this.trip.frame(this.camera);
    this.bag.frame(this.camera);
    this.world.update(p.at, this.camera);
    this.world.venues?.update();
    // more of a frame goes to building when he is moving fast
    const going = away ? this.cheats.going : p.car?.speed || this.cheats.going;
    this.world.buildings.update(p.at, pace.left(3));
    this.roadside.update(p.at, going > 12 ? 4 : 2);
    this.state.update(dt, p.at);
    this.boroughs.update(p.at, pace.left(going > 12 ? 4 : 2.5));
    if (this.homes) {
      this.homes.update(dt, p.at, going > 14);
      this.woods.update(p.at, this.camera, pace.left(2));
      this.bridges.update(dt, p.at);
      this.viaducts.update(dt, p.at);
      this.spans.update(dt, p.at, pace.left(2));
      this.sights.update(dt, p.at, pace.left(2.5));
      this.dressing.update(p.at, pace.left(going > 14 ? 2.5 : 1.6));
      TIDE.value += dt; TROPIC.value = tropic(this.player.pos.x + this.state.fx, this.player.pos.z + this.state.fz);
      this.frames.update(dt);
    }
    pace.run();
    this.landmarks.update(p.at, this.hud);
    this.fx.scale(this.look.dots, this.camera.fov);
    this.clock.update(rest * (this.story.inPrologue ? 1 : settings.values.timeSpeed) * this.cheats.clock);
    if (!this.story.inPrologue && settings.values.weather !== 'auto') this.weather.force = settings.values.weather;
    // the night of the prologue does not end while he takes his time
    if (this.story.inPrologue && this.clock.hour >= 1.5 && this.clock.hour < 22) this.clock.minutes = 90;
    this.look.hour(this.clock.hour);
    this.weather.update(rest, this.camera);
    // darker between the walls, easing off toward the street
    const lane = this.backlot.staged ? this.backlot : this.alley;
    const deep = lane.staged ? lane.deep(p.at) : 0;
    if (deep) this.look.alley(deep);
    this.elevated.draw();
    // the shadows belong on the ground, however high he is
    this.look.update(this.cheats.flying && !away ? this.cheats.under : p.at);
    this.phone.update(dt);
    this.extra.update(dt, p.at);
    this.hud.update(this.camera);
  }
}

const game = new Game();
window.game = game;
window.pick = pick;
const loading = boot();
game.load((what) => loading.step(what)).then(() => {
  game.menu = new Menu(game);
  game.menu.open('title');
  loading.done();
}).catch((error) => {
  console.error(error);
  loading.fail(error);
});
