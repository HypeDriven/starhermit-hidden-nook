// The lamplit miniature room on starhermit:scene, as the browser build's
// NookRenderer drew it: the open dollhouse (floor with plank grooves, back
// and left walls with the wallpaper tile tinted by the theme), two back-wall
// shelves, the side table and its legs, three crates, the round rug, and at
// Room detail "detailed" the wood-grain and woven-rug canvas textures, the
// wall trim, the framed print, the glowing window and the clock face; the
// candle with its flickering flame (and glow light on High/Ultra), the wall
// clock's swinging pendulum, the drifting dust motes; the 20 procedural
// object kinds built from primitives, each with its grounded selection ring
// (amber when focused or hinted, green when found), the found object lifting
// and slowly turning, unfound ones bobbing. Lighting is the warm key (with
// shadows by the level), the theme-tinted hemisphere fill, the interior
// lamp, the RoomEnvironment reflections; ACES tone mapping at 1.35, the fog
// band, and the old post chain (ambient occlusion, bloom on HDR highlights
// above 2.2, the colour grade with its vignette, anti-aliasing) as renderer
// settings, each on and sized by the graphics level.
//
// The browser build drew into a canvas between its rails: here the scene
// fills the window and the camera's view offset puts the room's picture in
// the playfield rectangle the UI leaves (setRect), so taps pick through the
// same projection.
//
// Lights, the key light's shadow box fitted to the room and the RoomEnvironment
// (lowered as r183+) are the browser build's. Gaps from three.js: the jar's glass writes depth as three.js's transparent
// materials do (`depthWrite: true`); Vector3 has no lerpVectors.
import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, ClampToEdgeWrapping,
  Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  PointLight, Points, PointsMaterial, Raycaster, RepeatWrapping, RingGeometry, RoomEnvironment, SphereGeometry, SRGBColorSpace,
  TextureLoader, TorusGeometry, Vector3, pointerToNdc, renderer, scene,
  type Material, type Texture,
} from "starhermit:scene";
import { OffscreenCanvas } from "starhermit:canvas";
import { Content as C, Rules as R, type Level, type RoomComposition, type Theme } from "./classic.ts";
import type { Look } from "./quality.ts";

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export const camera = new PerspectiveCamera(42, 1, 0.1, 200);
renderer.camera = camera;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
scene.background = new Color(0x0d1420);

let look: Look | null = null;
let reduced = false;
let level: Level | null = null;
let root = new Group();
scene.add(root);
let owned: { dispose(): void }[] = [];
let pickables: Object3D[] = [];
interface ColorEntry {
  mat: MeshLambertMaterial | MeshStandardMaterial | MeshPhysicalMaterial | MeshBasicMaterial;
  full: Color; mono: Color; emissiveFull?: Color; emissiveMono?: Color; threshold: number; blend: number;
}
interface ItemView { group: Group; ring: Mesh; ringMat: MeshBasicMaterial; baseY: number; bobPhase: number; found: boolean; hinted: boolean; lift: number; radar: boolean; radarMat: MeshBasicMaterial | null; radarDisc?: Mesh; cloth?: Group; lifted: number; covered: boolean; change?: string; before?: [number, number]; after: [number, number]; colorMats?: ColorEntry[] }
export const itemViews = new Map<number, ItemView>();
let particles: Points | null = null;
let moteBase: Float32Array | null = null;
let flame: Mesh | null = null;
let pendulum: Mesh | null = null;
let candleLight: PointLight | null = null;
let lampLight: PointLight | null = null;
let keyLight: DirectionalLight | null = null;
let hemi: HemisphereLight | null = null;
let hemiBase = 1;
let currentTheme: Theme | null = null;
let roomSurfaces: Object3D[] = [];
// Color-in bonus room state (progressive painting from monochrome to full theme color)
let colorEntries: ColorEntry[] = [];
let colorSink: ColorEntry[] | null = null;
let colorProgress = 0;
let colorVisual = 0;
let colorTheme: { bgFull: Color; bgMono: Color; keyFull: Color; keyMono: Color; fillFull: Color; fillMono: Color } | null = null;
// Night search state (dimmed silhouette room + moving warm candle pool)
let nightMode = false;
let searchLight: PointLight | null = null;
let searchCandle: Group | null = null;
let searchFlame: Mesh | null = null;
const candleTarget = new Vector3(0, 1.8, -0.8);
const candlePos = new Vector3(0, 1.8, -0.8);
let clockT = 0;
export let focusIndex = -1;

// ---- textures -------------------------------------------------------------------------------
// Procedural canvas textures for the "detailed" room (tileable, near-white so the authored
// material colour still decides the hue), authored at 256 px; `size` (the budget) scales them.
function woodTexture(seed: number, planks: number, size: number): OffscreenCanvas {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext("2d");
  g.scale(size / 256, size / 256);
  const rng = R.mulberry32(seed);
  g.fillStyle = "#e6e6e6";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const y = rng() * 256;
    const v = 170 + Math.floor(rng() * 70);
    g.strokeStyle = `rgba(${v},${v},${v},${0.25 + rng() * 0.35})`;
    g.lineWidth = 0.6 + rng() * 2.2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * (1 + rng() * 2.5));
    g.stroke();
  }
  for (let i = 0; i < 5; i++) { // knots
    const x = rng() * 256, y = rng() * 256;
    const grd = g.createRadialGradient(x, y, 0, x, y, 6 + rng() * 6);
    grd.addColorStop(0, "rgba(120,120,120,0.55)");
    grd.addColorStop(1, "rgba(200,200,200,0)");
    g.fillStyle = grd;
    g.fillRect(x - 14, y - 14, 28, 28);
  }
  if (planks) {
    g.fillStyle = "rgba(90,90,90,0.55)";
    for (let i = 0; i < planks; i++) g.fillRect(0, Math.round((i * 256) / planks), 256, 2);
  }
  return c;
}
function rugTexture(size: number): OffscreenCanvas {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext("2d");
  g.scale(size / 256, size / 256);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 256);
  const ring = (r: number, w: number, col: string): void => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); };
  ring(118, 10, "#e8c98a");
  ring(104, 4, "#b8a8a0");
  ring(80, 12, "#d9b079");
  ring(56, 3, "#c9b8b0");
  for (let i = 0; i < 16; i++) { // woven diamond band
    const a = (i / 16) * Math.PI * 2;
    g.save();
    g.translate(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
    g.rotate(a + Math.PI / 4);
    g.fillStyle = "#e0bf85";
    g.fillRect(-5, -5, 10, 10);
    g.restore();
  }
  ring(26, 8, "#e8c98a");
  const img = g.getImageData(0, 0, size, size); // fibre noise
  const d = img.data;
  const rng = R.mulberry32(0x5eed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 34;
    d[i] = d[i]! + n; d[i + 1] = d[i + 1]! + n; d[i + 2] = d[i + 2]! + n;
  }
  g.putImageData(img, 0, 0);
  return c;
}
let moteTex: Texture | null = null;
function moteTexture(): Texture {
  if (moteTex) return moteTex;
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  moteTex = new CanvasTexture(c);
  return moteTex;
}
let artCanvas: OffscreenCanvas | null = null;
/** The framed landscape print above the shelves. */
function printCanvas(): OffscreenCanvas {
  if (artCanvas) return artCanvas;
  const c = new OffscreenCanvas(128, 76);
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 76);
  sky.addColorStop(0, "#f3d9a8"); sky.addColorStop(1, "#c98f6a");
  g.fillStyle = sky; g.fillRect(0, 0, 128, 76);
  g.fillStyle = "#7d6a8a"; g.beginPath(); g.moveTo(0, 60); g.lineTo(34, 30); g.lineTo(62, 52); g.lineTo(92, 24); g.lineTo(128, 56); g.lineTo(128, 76); g.lineTo(0, 76); g.fill();
  g.fillStyle = "#4c5a48"; g.fillRect(0, 62, 128, 14);
  g.fillStyle = "#fff4d8"; g.beginPath(); g.arc(98, 18, 7, 0, Math.PI * 2); g.fill();
  artCanvas = c;
  return c;
}
let wallpaper: Texture | null = null;
let wallpaperAsked = false;
const wallMats: (MeshLambertMaterial | MeshStandardMaterial)[] = [];
/** Best-effort: the decoded wallpaper tile multiplies the flat wall colour; missing, the walls stay flat. */
function loadWallpaper(): void {
  if (wallpaperAsked) return;
  wallpaperAsked = true;
  new TextureLoader().loadAsync("assets/wall-paper.webp").then((t) => {
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(4, 2);
    wallpaper = t;
    for (const m of wallMats) m.map = t;
  }, () => undefined);
}
let envTex: Texture | null = null;
function environment(): Texture | null {
  if (!envTex) {
    try {
      const room = new RoomEnvironment(renderer);
      room.position.y = -3.5; // three.js r183+ lowers the room
      envTex = new PMREMGenerator(renderer).fromScene(room, 0.04).texture;
    }
    catch (e) { console.warn(`environment: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return envTex;
}

// ---- materials and geometry --------------------------------------------------------------------
function own<T extends { dispose(): void }>(o: T): T { owned.push(o); return o; }
function toMono(c: Color): Color {
  const l = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  return new Color(clamp(l * 0.84 + 0.10, 0, 1), clamp(l * 0.82 + 0.10, 0, 1), clamp(l * 0.78 + 0.11, 0, 1));
}
function trackColor<T extends MeshLambertMaterial | MeshStandardMaterial | MeshPhysicalMaterial | MeshBasicMaterial>(m: T): T {
  if (!colorSink) return m;
  const full = m.color.clone();
  const mono = toMono(full);
  const entry: ColorEntry = { mat: m, full, mono, threshold: 0, blend: 0 };
  if ("emissive" in m && m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) {
    entry.emissiveFull = m.emissive.clone();
    entry.emissiveMono = toMono(m.emissive).multiplyScalar(0.35);
    m.emissive.copy(entry.emissiveMono);
  }
  m.color.copy(mono);
  colorSink.push(entry);
  return m;
}
interface Extra { map?: Texture | null; emissive?: number | Color; emissiveIntensity?: number; transparent?: boolean; opacity?: number }
/** Lit material for the budget: Lambert on Low (no PBR), Standard otherwise. */
function mat(color: number, rough?: number, metal?: number, extra?: Extra): MeshLambertMaterial | MeshStandardMaterial {
  if (!look || look.budget.material === "lambert") {
    const m = new MeshLambertMaterial({ color });
    if (extra) {
      if (extra.map) m.map = extra.map;
      if (extra.emissive != null) m.emissive = new Color(extra.emissive);
      if (extra.emissiveIntensity != null) m.emissiveIntensity = extra.emissiveIntensity;
      if (extra.transparent != null) m.transparent = extra.transparent;
      if (extra.opacity != null) m.opacity = extra.opacity;
    }
    return trackColor(own(m));
  }
  return trackColor(own(new MeshStandardMaterial({ color, roughness: rough ?? 0.7, metalness: metal || 0.05, ...(extra ?? {}) } as ConstructorParameters<typeof MeshStandardMaterial>[0])));
}
/** Glossy pieces (glazed ceramic, polished metal, lacquer) get a clear coat at "detailed" on High+. */
function gloss(color: number, rough: number, metal: number, coat?: number): MeshLambertMaterial | MeshStandardMaterial | MeshPhysicalMaterial {
  if (!look || !look.detailed || look.budget.material !== "physical") return mat(color, rough, metal);
  return trackColor(own(new MeshPhysicalMaterial({ color, roughness: rough, metalness: metal || 0.05, clearcoat: coat ?? 0.7, clearcoatRoughness: 0.18 })));
}
function geo<T extends BufferGeometry>(g: T): T { return own(g); }
function canvasTex(c: OffscreenCanvas, rx: number, ry: number): Texture {
  const tex = own(new CanvasTexture(c));
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
/** Round-geometry segment count for the budget (authored count × LOD multiplier, at least `min`). */
function seg(n: number, min = 6): number { return Math.max(min, Math.round(n * (look ? look.budget.segments : 1))); }
const scaled = (hex: number, k: number): number => new Color(hex).multiplyScalar(k).getHex();

// ---- the room ------------------------------------------------------------------------------------
function buildRoom(t: Theme, decoSeed: number, room?: RoomComposition): void {
  const detailed = !!look && look.detailed;
  currentTheme = t;
  colorEntries = [];
  colorProgress = 0;
  colorVisual = 0;
  colorTheme = level?.colorIn ? {
    bgFull: new Color(t.fog), bgMono: toMono(new Color(t.fog)),
    keyFull: new Color(t.key), keyMono: new Color(0xe4e4e0),
    fillFull: new Color(t.fill), fillMono: new Color(0xa0a4ae),
  } : null;
  colorSink = level?.colorIn ? colorEntries : null;
  scene.background = colorTheme ? colorTheme.bgMono.clone() : new Color(t.fog);
  scene.fog = new Fog(colorTheme ? colorTheme.bgMono.getHex() : t.fog, 22, 46);

  // lighting: one dominant warm key + soft fill + hemisphere ambience
  hemi = new HemisphereLight(colorTheme ? colorTheme.fillMono.getHex() : t.fill, 0x4a3a28, t.ambient * 1.6);
  hemiBase = hemi.intensity;
  root.add(hemi);
  const key = new DirectionalLight(colorTheme ? colorTheme.keyMono.getHex() : t.key, 2.4);
  key.position.set(6, 9, 7);
  key.target.position.set(0, 1.5, -0.5);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.02;
  fitShadow(key, new Vector3(-6.5, -0.3, -4.5), new Vector3(6.5, 6.4, 4.5));
  root.add(key, key.target);
  keyLight = key;
  applyShadows();
  // warm interior fill so the miniature room reads even on dim themes
  lampLight = new PointLight(0xffe0b0, 30, 30, 1.8);
  lampLight.position.set(0, 5.2, 1.5);
  root.add(lampLight);

  const rng = R.mulberry32(decoSeed);
  const texSize = look ? look.budget.texture : 64;
  const woodA = detailed ? canvasTex(woodTexture(decoSeed ^ 0x51, 0, texSize), 2, 1) : null;
  const floorTex = detailed ? canvasTex(woodTexture(decoSeed ^ 0xf1, 4, texSize), 3, 2) : null;
  const add = (m: Mesh, x: number, y: number, z: number, cast = false, receive = true): Mesh => {
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive; root.add(m); roomSurfaces.push(m); return m;
  };

  // floor + two walls (miniature room, open dollhouse front)
  add(new Mesh(geo(new BoxGeometry(13, 0.3, 9)), mat(t.floor, detailed ? 0.72 : 0.9, 0.05, floorTex ? { map: floorTex } : undefined)), 0, -0.15, 0);
  const backMat = mat(t.wall, 0.95), leftMat = mat(t.wall, 0.95);
  add(new Mesh(geo(new BoxGeometry(13, 6.4, 0.3)), backMat), 0, 3.2, -4.35);
  add(new Mesh(geo(new BoxGeometry(0.3, 6.4, 9)), leftMat), -6.35, 3.2, 0);
  wallMats.length = 0;
  wallMats.push(backMat, leftMat);
  if (wallpaper) for (const m of wallMats) m.map = wallpaper;
  loadWallpaper();

  // plank grooves on the floor
  const plankMat = mat(scaled(t.floor, 0.8), 0.95);
  const grooveGeo = geo(new BoxGeometry(13, 0.02, 0.05));
  for (let i = 0; i < 6; i++) add(new Mesh(grooveGeo, plankMat), 0, 0.005, -4 + i * 1.6, false, false);

  if (room) buildComposedFurniture(room, woodA);
  else {
    // back-wall shelves
    const shelfMat = mat(0x6b4a2f, detailed ? 0.62 : 0.8, 0.05, woodA ? { map: woodA } : undefined);
    const shelfGeo = geo(new BoxGeometry(11, 0.16, 1.2));
    for (const y of [2.2, 3.6]) add(new Mesh(shelfGeo, shelfMat), 0, y - 0.55, -3.6, true);
    // side table + crates + rug
    const tableMat = detailed && look && look.budget.material === "physical"
      ? own(new MeshPhysicalMaterial({ color: 0x74543a, roughness: 0.55, metalness: 0.02, clearcoat: 0.35, clearcoatRoughness: 0.35, map: woodA }))
      : mat(0x74543a, 0.75);
    add(new Mesh(geo(new BoxGeometry(6.4, 0.18, 1.8)), tableMat), 0, 0.82, 0.6, true);
    const legGeo = geo(new BoxGeometry(0.22, 0.82, 0.22));
    for (const x of [-2.6, 2.6]) add(new Mesh(legGeo, shelfMat), x, 0.41, 0.6, detailed, false);
    const crateTex = detailed ? canvasTex(woodTexture(decoSeed ^ 0xc7, 3, texSize), 1, 1) : null;
    const crateMat = mat(0x7a5c3a, 0.85, 0.05, crateTex ? { map: crateTex } : undefined);
    const crateGeo = geo(new BoxGeometry(1.1, 0.9, 1.1));
    for (let i = 0; i < 3; i++) {
      const crate = add(new Mesh(crateGeo, crateMat), -2 + i * 2, 0.45, -0.2, true);
      crate.rotation.y = (rng() - 0.5) * 0.4;
    }
  }
  const rugTex = detailed ? canvasTex(rugTexture(texSize), 1, 1) : null;
  add(new Mesh(geo(new CylinderGeometry(2.6, 2.6, 0.04, seg(detailed ? 64 : 40, 24))), mat(room?.accent ?? 0x7a3a44, 0.98, 0, rugTex ? { map: rugTex } : undefined)), 0, 0.02, 1.8);

  if (room) buildRoomArt(room);
  else if (detailed) buildTrim(t);

  // animated details: candle flame, wall-clock pendulum, dust motes
  add(new Mesh(geo(new CylinderGeometry(0.09, 0.11, 0.5, seg(12))), mat(0xf0e6c8, 0.6)), 5.4, 4.0, -3.6, false, false);
  // flame colour above 1.0 so the bloom pass picks it up (tone mapping keeps it warm)
  flame = add(new Mesh(geo(new ConeGeometry(0.06, 0.2, seg(10))), own(new MeshBasicMaterial({ color: new Color(0xffc65c).multiplyScalar(detailed ? 6 : 1) }))), 5.4, 4.36, -3.6, false, false);
  if (detailed && look && look.budget.candleLight) {
    // candle glow that flickers with the flame (an extra light in every lit shader: High/Ultra only)
    candleLight = new PointLight(0xffb45a, 4, 5, 2);
    candleLight.position.set(5.4, 4.5, -3.3);
    root.add(candleLight);
  }
  const clockBody = add(new Mesh(geo(new CylinderGeometry(0.5, 0.5, 0.12, seg(24, 12))), gloss(0x8a6a3a, 0.45, 0.3, 0.5)), -5.2, 4.6, -4.1, false, false);
  clockBody.rotation.x = Math.PI / 2;
  if (detailed) {
    add(new Mesh(geo(new CircleGeometry(0.4, seg(32, 16))), mat(0xf2ead6, 0.5)), -5.2, 4.6, -4.03, false, false);
    const tickMat = mat(0x2b2118, 0.6);
    const tickLong = geo(new BoxGeometry(0.03, 0.09, 0.01)), tickShort = geo(new BoxGeometry(0.03, 0.05, 0.01));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const tick = add(new Mesh(k % 3 ? tickShort : tickLong, tickMat), -5.2 + Math.sin(a) * 0.33, 4.6 + Math.cos(a) * 0.33, -4.02, false, false);
      tick.rotation.z = -a;
    }
  }
  const pg = geo(new BoxGeometry(0.05, 0.8, 0.05));
  pg.translate(0, -0.4, 0);
  pendulum = add(new Mesh(pg, gloss(0xd4af37, 0.3, 0.8, 0.4)), -5.2, 4.2, -4.05, false, false);

  // dust particles (cosmetic layer — never raycastable): soft additive motes
  const n = look ? look.budget.motes : 100;
  const pos = new Float32Array(n * 3);
  const prng = R.mulberry32(decoSeed ^ 0xd157);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (prng() - 0.5) * 12;
    pos[i * 3 + 1] = prng() * 6;
    pos[i * 3 + 2] = (prng() - 0.5) * 8;
  }
  const pgeo = geo(new BufferGeometry());
  pgeo.setAttribute("position", new BufferAttribute(pos, 3));
  particles = new Points(pgeo, own(new PointsMaterial({
    color: 0xffeccc, size: moteSize(), map: moteTexture(), transparent: true, opacity: 0.4, depthWrite: false,
    blending: AdditiveBlending, sizeAttenuation: true,
  })));
  moteBase = pos.slice();
  root.add(particles);

  // Distribute color-in unlock thresholds evenly across every room material so each find paints a visible wave of surfaces.
  colorSink = null;
  if (colorEntries.length) {
    colorEntries.forEach((e, idx) => { e.threshold = 0.04 + (idx / Math.max(1, colorEntries.length)) * 0.9; });
  }

  // Night search moving candle (added to root only while nightMode is active)
  searchLight = new PointLight(0xffb454, 36, 9.5, 1.45);
  searchCandle = new Group();
  const wax = new Mesh(geo(new CylinderGeometry(0.055, 0.065, 0.34, seg(10))), own(new MeshBasicMaterial({ color: 0xf4e8cc })));
  wax.position.y = -0.22;
  const saucer = new Mesh(geo(new CylinderGeometry(0.14, 0.12, 0.04, seg(12))), own(new MeshBasicMaterial({ color: 0xb08d57 })));
  saucer.position.y = -0.39;
  searchFlame = new Mesh(geo(new ConeGeometry(0.05, 0.16, seg(8))), own(new MeshBasicMaterial({ color: new Color(0xffcf6a).multiplyScalar(detailed ? 5 : 1) })));
  searchFlame.position.y = 0.02;
  searchCandle.add(wax, saucer, searchFlame);
  candleTarget.set(0, 1.8, -0.8);
  candlePos.copy(candleTarget);
  syncNightMode();
}

function buildComposedFurniture(room: RoomComposition, woodTexture: Texture | null): void {
  const wood = mat(room.wood, 0.76, 0.04, woodTexture ? { map: woodTexture } : undefined);
  const trim = mat(room.accent, 0.58);
  for (const [x, y, z, w, d] of room.furniture) {
    const top = new Mesh(geo(new BoxGeometry(w, 0.16, d)), wood);
    top.position.set(x, y - 0.08, z);
    top.castShadow = top.receiveShadow = true;
    root.add(top);
    const edge = new Mesh(geo(new BoxGeometry(w, 0.065, 0.04)), trim);
    edge.position.set(x, y - 0.09, z + d * 0.5);
    root.add(edge);
    const onWall = z < -2;
    const height = onWall ? 0.38 : y - 0.16;
    const support = geo(new BoxGeometry(0.22, height, onWall ? 0.45 : 0.22));
    for (const dx of [-w * 0.41, w * 0.41]) {
      const leg = new Mesh(support, wood);
      leg.position.set(x + dx, y - 0.16 - height * 0.5, z - d * 0.23);
      leg.castShadow = true;
      root.add(leg);
    }
  }
}

/** Each composition has its own wall illustration, visible at every quality level. */
function buildRoomArt(room: RoomComposition): void {
  const c = new OffscreenCanvas(160, 100);
  const g = c.getContext("2d");
  if (room.decoration === "window") {
    const sky = g.createLinearGradient(0, 0, 0, 100);
    sky.addColorStop(0, "#87b8bf");
    sky.addColorStop(1, "#f5d291");
    g.fillStyle = sky;
    g.fillRect(0, 0, 160, 100);
    g.fillStyle = "#557d67";
    g.beginPath();
    g.moveTo(0, 90); g.lineTo(0, 60); g.quadraticCurveTo(35, 42, 78, 73);
    g.quadraticCurveTo(115, 39, 160, 63); g.lineTo(160, 100); g.lineTo(0, 100);
    g.fill();
    g.fillStyle = "#f3e3be";
    g.fillRect(77, 0, 6, 100); g.fillRect(0, 46, 160, 6);
  } else if (room.decoration === "tapestry") {
    g.fillStyle = "#823d46";
    g.fillRect(0, 0, 160, 100);
    g.strokeStyle = "#e6a474";
    g.lineWidth = 3;
    g.strokeRect(5, 5, 150, 90);
    for (const x of [28, 80, 132]) {
      g.beginPath();
      g.moveTo(x, 26); g.lineTo(x + 14, 50); g.lineTo(x, 74); g.lineTo(x - 14, 50); g.closePath();
      g.stroke();
    }
  } else {
    g.fillStyle = "#222c4d";
    g.fillRect(0, 0, 160, 100);
    g.strokeStyle = "#a7aec7";
    g.beginPath(); g.arc(80, 50, 35, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "#e1bf7a";
    g.fillStyle = "#fff1c7";
    const points = [[53, 60], [72, 37], [82, 55], [100, 28], [117, 48]] as const;
    g.beginPath(); g.moveTo(...points[0]);
    for (const [x, y] of points.slice(1)) g.lineTo(x, y);
    g.stroke();
    for (const [x, y] of points) { g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill(); }
  }
  const frame = new Mesh(geo(new BoxGeometry(3.4, 2.16, 0.12)), mat(room.accent, 0.6));
  frame.position.set(-0.15, 4.93, -4.12);
  root.add(frame);
  const illustration = new Mesh(geo(new PlaneGeometry(3.18, 1.99)),
    own(new MeshBasicMaterial({ map: canvasTex(c, 1, 1), color: 0xffffff })));
  illustration.position.set(-0.15, 4.93, -4.045);
  root.add(illustration);
}

// "detailed" room trim: skirting boards, a picture rail, a framed print and a small window.
// Wall-mounted only, above or beside every item anchor, so nothing new occludes a find.
function buildTrim(t: Theme): void {
  const trimMat = mat(new Color(t.wall).lerp(new Color(0xf0e2c8), 0.55).getHex(), 0.55);
  const add = (g: BufferGeometry, m: Material, x: number, y: number, z: number): Mesh => {
    const mesh = new Mesh(geo(g), m as MeshStandardMaterial); mesh.position.set(x, y, z); mesh.receiveShadow = true; root.add(mesh); return mesh;
  };
  add(new BoxGeometry(13, 0.32, 0.08), trimMat, 0, 0.16, -4.18);          // back skirting
  add(new BoxGeometry(0.08, 0.32, 9), trimMat, -6.18, 0.16, 0);           // left skirting
  add(new BoxGeometry(13, 0.1, 0.07), trimMat, 0, 4.25, -4.18);            // picture rail
  add(new BoxGeometry(0.07, 0.1, 9), trimMat, -6.18, 4.25, 0);
  add(new BoxGeometry(13, 0.22, 0.14), trimMat, 0, 6.29, -4.14);          // crown
  // framed print above the shelves
  const frame = gloss(0x5a3b22, 0.4, 0.1, 0.5);
  add(new BoxGeometry(2.3, 1.35, 0.06), frame, 1.4, 5.15, -4.17);
  const art = canvasTex(printCanvas(), 1, 1);
  art.wrapS = art.wrapT = ClampToEdgeWrapping;
  add(new PlaneGeometry(2.05, 1.12), mat(0xffffff, 0.8, 0, { map: art }), 1.4, 5.15, -4.13);
  // small window on the left wall: frame, glowing pane and sill
  const pane = own(new MeshStandardMaterial({
    color: 0x1a1a1a, emissive: new Color(t.key).lerp(new Color(t.fill), 0.35), emissiveIntensity: 2.4, roughness: 0.2,
  }));
  const win = add(new PlaneGeometry(1.8, 1.5), pane, -6.19, 5.1, 1.2);
  win.rotation.y = Math.PI / 2;
  add(new BoxGeometry(0.1, 1.64, 0.08), frame, -6.16, 5.1, 1.2);        // mullion
  add(new BoxGeometry(0.1, 0.08, 1.9), frame, -6.16, 5.1, 1.2);         // transom
  add(new BoxGeometry(0.1, 1.66, 0.1), frame, -6.16, 5.1, 0.25);
  add(new BoxGeometry(0.1, 1.66, 0.1), frame, -6.16, 5.1, 2.15);
  add(new BoxGeometry(0.1, 0.1, 2.0), frame, -6.16, 5.9, 1.2);
  add(new BoxGeometry(0.26, 0.08, 2.1), trimMat, -6.1, 4.32, 1.2);       // sill
}

// ---- procedural item meshes ----------------------------------------------------------------------
function buildItemMesh(kind: string, color: number, scale: number): Group {
  const g = new Group();
  const m = (gm: BufferGeometry, mt: Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): Mesh => {
    const mesh = new Mesh(geo(gm), mt as MeshStandardMaterial);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  const detailed = !!look && look.detailed;
  // glazed / lacquered kinds get a clear coat at "detailed"; metal kinds a polished coat
  const glazed = /^(mug|teapot|bottle|shell|button|jar|book)$/.test(kind);
  const body = glazed ? gloss(color, 0.42, 0.05, 0.8) : mat(color, 0.55, 0.15);
  const dark = mat(scaled(color, 0.55), 0.7, 0.1);
  const metal = gloss(color, 0.3, 0.75, 0.35);
  const PI = Math.PI;
  switch (kind) {
    case "mug":
      m(new CylinderGeometry(0.32, 0.28, 0.55, 20), body, 0, 0.28, 0);
      m(new TorusGeometry(0.2, 0.05, 10, 20, PI), dark, 0.34, 0.3, 0, 0, 0, -PI / 2);
      break;
    case "key":
      m(new TorusGeometry(0.2, 0.06, 10, 20), metal, 0, 0.1, 0, PI / 2);
      m(new BoxGeometry(0.5, 0.07, 0.07), metal, 0.42, 0.1, 0);
      m(new BoxGeometry(0.1, 0.07, 0.16), metal, 0.6, 0.1, 0.05);
      break;
    case "book":
      m(new BoxGeometry(0.55, 0.14, 0.75), body, 0, 0.07, 0);
      m(new BoxGeometry(0.5, 0.12, 0.7), mat(0xf0ead8, 0.9), 0.03, 0.074, 0); // pages sit under the cover (no coplanar z-fight)
      break;
    case "candle":
      m(new CylinderGeometry(0.14, 0.16, 0.6, 14), body, 0, 0.3, 0);
      m(new ConeGeometry(0.05, 0.14, 8), own(new MeshBasicMaterial({ color: new Color(0xffc65c).multiplyScalar(detailed ? 5 : 1) })), 0, 0.66, 0);
      break;
    case "spool":
      m(new CylinderGeometry(0.16, 0.16, 0.34, 14), body, 0, 0.2, 0);
      m(new CylinderGeometry(0.24, 0.24, 0.06, 14), dark, 0, 0.4, 0);
      m(new CylinderGeometry(0.24, 0.24, 0.06, 14), dark, 0, 0.03, 0);
      break;
    case "acorn":
      m(new SphereGeometry(0.24, 16, 12), body, 0, 0.2, 0);
      m(new SphereGeometry(0.26, 16, 8, 0, PI * 2, 0, PI / 2.6), dark, 0, 0.3, 0);
      break;
    case "bottle":
      m(new CylinderGeometry(0.2, 0.24, 0.6, 16), body, 0, 0.3, 0);
      m(new CylinderGeometry(0.07, 0.12, 0.3, 12), body, 0, 0.72, 0);
      break;
    case "clock":
      m(new CylinderGeometry(0.3, 0.3, 0.1, 24), metal, 0, 0.3, 0, PI / 2.3);
      m(new TorusGeometry(0.08, 0.03, 8, 16), metal, 0, 0.62, -0.13);
      break;
    case "teapot":
      m(new SphereGeometry(0.32, 18, 14), body, 0, 0.32, 0);
      m(new CylinderGeometry(0.05, 0.1, 0.35, 10), body, 0.36, 0.4, 0, 0, 0, -0.7);
      m(new TorusGeometry(0.18, 0.04, 8, 18, PI), dark, -0.32, 0.4, 0, 0, 0, PI / 2);
      m(new CylinderGeometry(0.1, 0.14, 0.1, 12), dark, 0, 0.62, 0);
      break;
    case "shell":
      m(new SphereGeometry(0.3, 16, 12, 0, PI), body, 0, 0.1, 0, 0, 0, PI / 2);
      m(new TorusGeometry(0.14, 0.05, 8, 14), dark, 0.1, 0.12, 0, PI / 2);
      break;
    case "bell":
      m(new ConeGeometry(0.26, 0.4, 16), metal, 0, 0.28, 0);
      m(new SphereGeometry(0.07, 10, 8), dark, 0, 0.06, 0);
      break;
    case "thimble":
      m(new CylinderGeometry(0.16, 0.22, 0.36, 14), metal, 0, 0.18, 0);
      break;
    case "feather":
      m(new ConeGeometry(0.1, 0.7, 8), body, 0, 0.35, 0, 0, 0, 0.5);
      m(new CylinderGeometry(0.015, 0.015, 0.5, 6), dark, -0.12, 0.25, 0, 0, 0, 0.5);
      break;
    case "coin":
      m(new CylinderGeometry(0.26, 0.26, 0.05, 24), metal, 0, 0.05, 0, 0.3, 0, 0.1);
      break;
    case "button":
      m(new CylinderGeometry(0.22, 0.22, 0.06, 20), body, 0, 0.05, 0);
      m(new CylinderGeometry(0.03, 0.03, 0.08, 8), dark, 0.06, 0.05, 0.05);
      m(new CylinderGeometry(0.03, 0.03, 0.08, 8), dark, -0.06, 0.05, -0.05);
      break;
    case "pencil":
      m(new CylinderGeometry(0.05, 0.05, 0.8, 8), body, 0, 0.06, 0, 0, 0, PI / 2);
      m(new ConeGeometry(0.05, 0.15, 8), mat(0xd8b98a, 0.8), 0.47, 0.06, 0, 0, 0, -PI / 2);
      break;
    case "lantern":
      m(new CylinderGeometry(0.2, 0.24, 0.4, 8), dark, 0, 0.28, 0);
      m(new CylinderGeometry(0.14, 0.14, 0.24, 8), own(new MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84a, emissiveIntensity: detailed ? 3.5 : 0.55, roughness: 0.4 })), 0, 0.28, 0);
      m(new TorusGeometry(0.12, 0.025, 8, 14, PI), metal, 0, 0.52, 0);
      break;
    case "pinecone":
      m(new ConeGeometry(0.22, 0.5, 10), body, 0, 0.26, 0);
      m(new ConeGeometry(0.16, 0.3, 8), dark, 0, 0.4, 0);
      break;
    case "jar":
      // three.js writes depth for transparent materials; the engine does not unless asked
      m(new CylinderGeometry(0.24, 0.2, 0.5, 16), trackColor(own(new MeshStandardMaterial({ color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.75, depthWrite: true }))), 0, 0.26, 0);
      m(new CylinderGeometry(0.2, 0.2, 0.08, 14), dark, 0, 0.54, 0);
      break;
    case "ribbon":
      m(new TorusGeometry(0.2, 0.07, 8, 18), body, -0.12, 0.12, 0, PI / 2);
      m(new TorusGeometry(0.2, 0.07, 8, 18), body, 0.12, 0.12, 0, PI / 2);
      break;
    default:
      m(new SphereGeometry(0.28, 16, 12), body, 0, 0.28, 0);
  }
  g.scale.setScalar(scale || 1);
  return g;
}

function buildItems(lv: Level): void {
  const ringGeo = geo(new RingGeometry(0.42, 0.55, 28));
  for (let i = 0; i < lv.items.length; i++) {
    const it = lv.items[i]!;
    const itemColors: ColorEntry[] = [];
    colorSink = lv.colorIn ? itemColors : null;
    const group = buildItemMesh(it.kind, it.color, it.scale);
    colorSink = null;
    group.position.set(it.pos[0], it.pos[1], it.pos[2]);
    group.rotation.y = it.rotY || 0;
    // grounded selection ring marker
    const ringMat = own(new MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false }));
    const ring = new Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(it.pos[0], Math.max(0.03, it.pos[1] + 0.02), it.pos[2]);
    ring.visible = false;
    root.add(ring);
    // every child mesh pickable
    group.traverse((o) => { if (o instanceof Mesh) { o.userData.itemIndex = i; pickables.push(o); } });
    root.add(group);
    itemViews.set(i, { group, ring, ringMat, baseY: it.pos[1], bobPhase: it.bobPhase || 0, found: false, hinted: false, lift: 0, radar: false, radarMat: null, lifted: 0, covered: false, change: it.change, before: it.pos0 ? [it.pos0[0], it.pos0[2]] : undefined, after: [it.pos[0], it.pos[2]], colorMats: itemColors.length ? itemColors : undefined });
    if (lv.covers?.includes(i)) {
      const v = itemViews.get(i)!;
      // a cloth draped over the object: a low dome, a hem ring, a fold
      const cloth = new Group();
      const fabric = own(new MeshStandardMaterial({ color: [0x7a5c8c, 0x5c7a8c, 0x8c6a5c, 0x6a8c5c][i % 4]!, roughness: 0.95, metalness: 0 }));
      const dome = new Mesh(geo(new SphereGeometry(0.62, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), fabric);
      dome.scale.set(1.15, 0.8, 1);
      const hem = new Mesh(geo(new CylinderGeometry(0.72, 0.74, 0.05, 18)), fabric);
      hem.position.y = 0.025;
      cloth.add(dome, hem);
      cloth.position.set(it.pos[0], it.pos[1], it.pos[2]);
      cloth.rotation.y = it.rotY || 0;
      cloth.traverse((o) => { if (o instanceof Mesh) { o.userData.itemIndex = i; pickables.push(o); } });
      root.add(cloth);
      v.cloth = cloth;
      v.covered = true;
      group.visible = false;
    }
  }
}

function disposeScene(): void {
  scene.remove(root);
  for (const d of owned) { try { d.dispose(); } catch { /* gone */ } }
  owned = [];
  pickables = [];
  roomSurfaces = [];
  colorEntries = [];
  colorSink = null;
  colorTheme = null;
  colorProgress = 0;
  colorVisual = 0;
  itemViews.clear();
  root = new Group();
  scene.add(root);
  particles = null; moteBase = null; flame = null; pendulum = null; candleLight = null; lampLight = null; keyLight = null; hemi = null;
  searchLight = null; searchCandle = null; searchFlame = null; currentTheme = null;
}

/** The room of a level (null: the empty title backdrop). */
export function load(lv: Level | null, opts?: { nightSearch?: boolean }): void {
  disposeScene();
  level = lv;
  showBefore = false;
  nightMode = !!(opts?.nightSearch ?? lv?.nightSearch);
  if (!lv) {
    scene.background = new Color(0x0d1420);
    scene.fog = null;
    scene.environment = null;
    return;
  }
  const theme = C.THEMES.find((t) => t.id === lv.theme) || C.THEMES[0]!;
  buildRoom(theme, lv.seed ^ 0xdec0, lv.room);
  buildItems(lv);
  applyEnv();
  syncNightMode();
  resetCamera();
}
/** Rebuild the room for a new look, keeping item and camera state. */
function rebuild(): void {
  if (!level) return;
  const states: [number, boolean, boolean, number, number][] = [];
  const radars: number[] = [];
  const opened: number[] = [];
  for (const [i, v] of itemViews) { states.push([i, v.found, v.hinted, v.lift, v.group.rotation.y]); if (v.radar) radars.push(i); if (v.cloth && !v.covered) opened.push(i); }
  const r = { yaw: rig.yaw, pitch: rig.pitch, dist: rig.dist, target: rig.target.clone() };
  const focus = focusIndex;
  const keepNight = nightMode;
  load(level, { nightSearch: keepNight });
  for (const [i, found, hinted, lift, rot] of states) {
    const v = itemViews.get(i);
    if (!v) continue;
    v.found = found; v.hinted = hinted; v.lift = lift;
    v.group.rotation.y = rot;
  }
  recalcColorProgress();
  for (const i of radars) markRadar(i);
  for (const i of opened) { setCovered(i, false); const v = itemViews.get(i); if (v?.cloth) { v.lifted = 1; v.cloth.visible = false; } }
  rig.yaw = r.yaw; rig.pitch = r.pitch; rig.dist = r.dist; rig.target.copy(r.target);
  focusIndex = focus;
}

/** The browser build's fitShadow: the key light's ortho box tight around the room's bounds. */
function fitShadow(light: DirectionalLight, min: Vector3, max: Vector3): void {
  const pos = light.position, f = new Vector3().subVectors(light.target.position, pos).normalize();
  const rt = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(rt, f);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = new Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).sub(pos);
    const v = [p.dot(rt), p.dot(up), -p.dot(f)];
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, v[k]!); hi[k] = Math.max(hi[k]!, v[k]!); }
  }
  Object.assign(light.shadow.camera, {
    left: lo[0]! - 0.2, right: hi[0]! + 0.2, bottom: lo[1]! - 0.2, top: hi[1]! + 0.2, near: Math.max(0.1, -hi[2]! - 0.5), far: -lo[2]! + 0.5,
  });
  light.shadow.camera.updateProjectionMatrix();
}

// ---- look -----------------------------------------------------------------------------------------
function applyShadows(): void {
  const on = !!look && look.shadows > 0;
  renderer.shadowMap.enabled = on;
  if (!keyLight || !look) return;
  keyLight.castShadow = on;
  // The level's map size: at engine.minor ≥ 23 the engine keeps whatever the game sets.
  if (on) keyLight.shadow.mapSize = look.shadows;
  keyLight.shadow.radius = look.shadows === 1024 ? 2 : 3;
  // Engine 1.58: contact-hardening directional shadows (PCSS) on High/Ultra tiers.
  keyLight.shadow.penumbra = on && look.shadows >= 2048 ? { angle: 1.8, maxRadius: 0.45 } : null;
}
function applyEnv(): void {
  const on = !!look && look.reflections && !!level;
  scene.environment = on ? environment() : null;
  scene.environmentIntensity = nightMode ? 0.06 : 0.45;
  // image-based light takes over part of the flat hemisphere fill
  if (hemi && !nightMode) hemi.intensity = hemiBase * (on ? 0.7 : 1);
}
function syncNightMode(): void {
  if (!level || !currentTheme) return;
  const on = nightMode;
  if (searchLight && searchCandle) {
    if (on) {
      if (searchLight.parent !== root) root.add(searchLight);
      if (searchCandle.parent !== root) root.add(searchCandle);
    } else {
      if (searchLight.parent === root) root.remove(searchLight);
      if (searchCandle.parent === root) root.remove(searchCandle);
    }
  }
  if (on) {
    scene.background = new Color(0x060812);
    scene.fog = new Fog(0x060812, 16, 36);
    if (hemi) { hemi.color.setHex(0x1c2848); hemi.groundColor.setHex(0x090c16); hemi.intensity = 0.14; }
    if (keyLight) { keyLight.color.setHex(0x6e88cc); keyLight.intensity = 0.28; }
    if (lampLight) lampLight.intensity = 0;
    scene.environmentIntensity = 0.06;
  } else {
    const bg = colorTheme ? colorTheme.bgMono.clone().lerp(colorTheme.bgFull, colorVisual) : new Color(currentTheme.fog);
    scene.background = bg;
    scene.fog = new Fog(bg.getHex(), 22, 46);
    if (hemi) {
      const fill = colorTheme ? colorTheme.fillMono.clone().lerp(colorTheme.fillFull, colorVisual) : new Color(currentTheme.fill);
      hemi.color.copy(fill);
      hemi.groundColor.setHex(0x4a3a28);
      const envOn = !!look && look.reflections;
      hemi.intensity = hemiBase * (envOn ? 0.7 : 1);
    }
    if (keyLight) {
      const kc = colorTheme ? colorTheme.keyMono.clone().lerp(colorTheme.keyFull, colorVisual) : new Color(currentTheme.key);
      keyLight.color.copy(kc);
      keyLight.intensity = 2.4;
    }
    if (lampLight) lampLight.intensity = 30;
    scene.environmentIntensity = 0.45;
  }
}
export function isNightMode(): boolean { return nightMode; }
export function setNightMode(on: boolean): void {
  if (nightMode === on) return;
  nightMode = on;
  syncNightMode();
}
export function colorInRatio(): number { return colorProgress; }
function recalcColorProgress(): void {
  if (!level?.colorIn) { colorProgress = 0; return; }
  const total = level.items.filter((it) => it.requested).length;
  let found = 0;
  for (const [i, v] of itemViews) if (v.found && level.items[i]?.requested) found++;
  colorProgress = total > 0 ? found / total : 1;
}
/** Moves the night-search candle pool toward what sits under the given window pixel. */
export function aimCandleScreen(x: number, y: number): void {
  if (!level || !nightMode) return;
  applyCamera();
  camera.updateMatrixWorld();
  ray.setFromCamera(pointerToNdc(x, y), camera);
  const hits = ray.intersectObjects([...pickables, ...roomSurfaces], false);
  if (hits.length > 0) {
    const p = hits[0]!.point.clone();
    const toCam = camera.position.clone().sub(p).normalize();
    p.addScaledVector(toCam, 0.9);
    candleTarget.set(clamp(p.x, -5.6, 5.6), clamp(p.y, 0.55, 5.2), clamp(p.z, -3.4, 3.6));
  } else {
    // fallback: intersect a plane at z = -0.8
    const dz = ray.ray.direction.z;
    if (Math.abs(dz) > 1e-4) {
      const t = (-0.8 - ray.ray.origin.z) / dz;
      if (t > 0) {
        const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
        candleTarget.set(clamp(p.x, -5.6, 5.6), clamp(p.y, 0.55, 5.2), clamp(p.z, -3.4, 3.6));
      }
    }
  }
}
export function applyLook(next: Look): void {
  if (look && JSON.stringify(look) === JSON.stringify(next)) return;
  const assets = (q: Look | null): string => (q ? [q.detailed, JSON.stringify(q.budget)].join("|") : "");
  const needRebuild = assets(look) !== assets(next);
  look = next;
  // The level's AO; full resolution is the engine's "high" (the old Ultra's wider denoise).
  const ao = next.ao, full = !!ao && ao.resolution >= 1;
  renderer.ao = ao && {
    blendIntensity: 0.85, radius: 0.6, distanceExponent: 1.4, thickness: 1.0, scale: 1.0,
    samples: ao.samples, resolution: ao.resolution,
    denoise: { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: full ? 6 : 4, rings: 2, samples: ao.denoiseSamples },
  };
  // The threshold is on pre-tone-mapping HDR values (exposure 1.35): lit surfaces stay below it,
  // only the flames, the lantern, the window and hot specular glints bloom.
  renderer.bloom = next.bloom === null ? null : { strength: 0.6, radius: 0.45, threshold: 2.2, resolution: next.bloom };
  // The browser build's grade pass: a gentle S-curve (0.22), saturation 1.1, cool shadows /
  // warm highlights, the 0.24 vignette.
  renderer.grade = next.grade ? {
    space: "display", contrastCurve: "s", contrast: 0.22, saturation: 1.1,
    shadows: [0.97, 0.99, 1.04], highlights: [1.04, 1.0, 0.95], split: [0.25, 0.8],
    vignette: { amount: 0.24, inner: 0.38, outer: 0.85 },
  } : null;
  renderer.antialias = next.antialias;
  renderer.motionBlur = next.bloom !== null ? { intensity: 0.25, samples: 8, maxPixels: 16, targetFps: 60, camera: false } : null;
  if (needRebuild && level) rebuild();
  else { applyShadows(); applyEnv(); }
}
export function setReducedMotion(on: boolean): void { reduced = on; }

// ---- camera ---------------------------------------------------------------------------------------
// authored camera rig: orbit target + yaw/pitch/distance
const HOME = { yaw: 0, pitch: 0.62 };
let homeDist = 15;
export const rig = { yaw: 0, pitch: 0.62, dist: 15, target: new Vector3(0, 1.6, -1) };
let camAnim: { from: Vector3; to: Vector3; t: number; dur: number } | null = null;
let onCameraMove: (() => void) | null = null;
export function setOnCameraMove(fn: () => void): void { onCameraMove = fn; }
export function resetCamera(): void {
  rig.yaw = HOME.yaw; rig.pitch = HOME.pitch; rig.dist = homeDist;
  rig.target.set(0, 1.6, -1);
  focusIndex = -1;
  camAnim = null;
}
export function panBy(dx: number, dy: number): void {
  // Orbit stays on the open face of the diorama: beyond ±0.75 rad yaw or
  // above ~1.0 rad pitch the side/back walls come between camera and room.
  rig.yaw = clamp(rig.yaw - dx * 0.005, -0.75, 0.75);
  rig.pitch = clamp(rig.pitch + dy * 0.004, 0.25, 1.0);
  if (onCameraMove) onCameraMove();
}
export function zoomBy(f: number): void {
  rig.dist = clamp(rig.dist * f, 7, 24);
  if (onCameraMove) onCameraMove();
}
export function focusItem(i: number): void {
  const v = itemViews.get(i);
  if (!v) return;
  focusIndex = i;
  // ease the camera target toward the item (interruptible)
  const dest = v.group.position.clone();
  dest.y += 0.3;
  camAnim = { from: rig.target.clone(), to: dest, t: 0, dur: reduced ? 0.01 : 0.35 };
  if (nightMode) candleTarget.set(clamp(dest.x, -5.6, 5.6), clamp(dest.y + 0.35, 0.55, 5.2), clamp(dest.z + 0.85, -3.4, 3.6));
  // focusing moves the camera; report it so keyboard-only players can
  // satisfy the lesson's look-around step without dragging
  if (onCameraMove) onCameraMove();
}
export function clearFocus(): void { focusIndex = -1; }
function stepCameraAnim(dt: number): void {
  const a = camAnim;
  if (!a) return;
  a.t = Math.min(1, a.t + dt / a.dur);
  const e = 1 - Math.pow(1 - a.t, 3);
  rig.target.copy(a.from).lerp(a.to, e);
  if (a.t >= 1) camAnim = null;
}
function applyCamera(): void {
  const cp = Math.cos(rig.pitch), sp = Math.sin(rig.pitch);
  camera.position.set(
    rig.target.x + Math.sin(rig.yaw) * cp * rig.dist,
    rig.target.y + sp * rig.dist,
    rig.target.z + Math.cos(rig.yaw) * cp * rig.dist,
  );
  camera.lookAt(rig.target);
}

// ---- the playfield rectangle ------------------------------------------------------------------------
export const view = { x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 };
/** three.js sized attenuated points by half the canvas (the playfield) height; the engine by the window's. */
function moteSize(): number { return 0.09 * (view.H > 0 ? view.h / view.H : 1); }
/** The playfield's window rectangle (window px) in a W × H window. */
export function setRect(x: number, y: number, w: number, h: number, W: number, H: number): void {
  w = Math.max(1, w); h = Math.max(1, h);
  if (view.x === x && view.y === y && view.w === w && view.h === h && view.W === W && view.H === H) return;
  Object.assign(view, { x, y, w, h, W, H });
  if (particles) particles.material.size = moteSize();
  camera.aspect = w / h;
  camera.setViewOffset(w, h, -x, -y, W, H);
  camera.updateProjectionMatrix();
  // Narrow playfields: the home distance grows so the whole room width fits
  // (the authored 15 assumes a ~1.3 aspect); the user-zoom clamp follows.
  const aspect = w / h;
  const next = Math.min(24, 15 * Math.max(1, 1.3 / aspect));
  const wasHome = Math.abs(rig.dist - homeDist) < 0.01;
  homeDist = next;
  if (wasHome) rig.dist = homeDist;
}
export function inView(x: number, y: number): boolean { return x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h; }

// ---- picking ------------------------------------------------------------------------------------------
const ray = new Raycaster();
/** The not-yet-found item under a window pixel, or null. */
/** Spot-the-change rooms show a Before and an After view of the same nook. */
export let showBefore = false;
export function setShowBefore(b: boolean): void { showBefore = b; }
/** Whether an object is in the view being shown (moved objects are in both, at their own place). */
function shownInView(v: ItemView): boolean {
  if (v.change === "appeared") return !showBefore;
  if (v.change === "vanished") return showBefore;
  return true;
}
export function visibleInView(i: number): boolean { const v = itemViews.get(i); return !v || shownInView(v); }
export function pick(x: number, y: number): number | null {
  if (!level) return null;
  applyCamera();
  camera.updateMatrixWorld();
  ray.setFromCamera(pointerToNdc(x, y), camera);
  const hits = ray.intersectObjects(pickables, false);
  for (const h of hits) {
    const idx = h.object.userData.itemIndex as number | undefined;
    const v = idx == null ? undefined : itemViews.get(idx);
    if (v && !v.found && shownInView(v)) return idx!;
  }
  return null;
}
const _p = new Vector3();
/** An item's window position (for tests and the browser check). */
export function itemScreen(i: number): { x: number; y: number } | null {
  const v = itemViews.get(i);
  if (!v) return null;
  _p.copy(v.group.position).project(camera);
  return { x: ((_p.x + 1) / 2) * view.W, y: ((1 - _p.y) / 2) * view.H };
}

export function markFound(i: number): void { const v = itemViews.get(i); if (v) { v.found = true; v.hinted = false; recalcColorProgress(); } }
/** The cloth over an object is lifted (or, undone, laid back). */
export function setCovered(i: number, covered: boolean): void {
  const v = itemViews.get(i);
  if (!v || !v.cloth) return;
  v.covered = covered;
  if (covered) { v.lifted = 0; v.cloth.visible = true; v.cloth.position.y = v.baseY; v.cloth.scale.set(1, 1, 1); v.group.visible = false; }
  else v.group.visible = true;
}
export function markHinted(i: number): void { const v = itemViews.get(i); if (v) v.hinted = true; }
/** Radius (room units) of the area a radar sweep lights, and where its centre sits relative to the object. */
export const RADAR_RADIUS = 1.3;
export function radarCentre(id: string, pos: readonly number[]): [number, number] {
  let h = 2166136261;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619) >>> 0;
  const a = (h % 3600) / 3600 * Math.PI * 2;
  const d = RADAR_RADIUS * (0.25 + ((h >>> 12) % 100) / 100 * 0.3); // always well inside the disc
  return [pos[0]! + Math.cos(a) * d, pos[2]! + Math.sin(a) * d];
}
/** Light the area around an object (a radar sweep): a soft disc on the floor under it, off-centre so the object itself is not marked. */
export function markRadar(i: number): void {
  const v = itemViews.get(i);
  const it = level?.items[i];
  if (!v || !it) return;
  v.radar = true;
  if (!v.radarMat) {
    v.radarMat = own(new MeshBasicMaterial({ color: 0x5ad6c8, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false }));
    const disc = new Mesh(geo(new CircleGeometry(RADAR_RADIUS, 40)), v.radarMat);
    const [cx, cz] = radarCentre(it.id, it.pos);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(cx, Math.max(0.035, it.pos[1] + 0.03), cz);
    disc.visible = false;
    root.add(disc);
    v.radarDisc = disc;
  }
}
export function markUnfound(i: number): void { const v = itemViews.get(i); if (v) { v.found = false; v.lift = 0; v.group.rotation.y = 0; recalcColorProgress(); } }
/** Snap every color-in surface to full painted color (for the finished picture showcase). */
export function finishColorIn(): void {
  if (!level?.colorIn) return;
  colorProgress = 1;
}
/** Settle every found object into its exact end pose (the round is over). */
export function settleFound(): void { for (const v of itemViews.values()) if (v.found) { v.lift = 0.35; v.group.position.y = v.baseY + 0.35; } }

// ---- the frame ----------------------------------------------------------------------------------------
export function update(dtIn: number): void {
  const dt = Math.min(0.1, Math.max(0, dtIn));
  clockT += dt;
  const t = clockT;
  stepCameraAnim(dt);
  // decorative animation, off with reduced motion
  if (!reduced) {
    if (flame) flame.scale.set(1 + Math.sin(t * 11) * 0.15, 1 + Math.sin(t * 13.7) * 0.25, 1);
    if (pendulum) pendulum.rotation.z = Math.sin(t * 2.2) * 0.35;
    if (candleLight) candleLight.intensity = 4 + Math.sin(t * 11) * 0.6 + Math.sin(t * 23.3) * 0.4;
    if (particles && moteBase) {
      const p = particles.geometry.attributes.position as BufferAttribute;
      const arr = p.array as Float32Array;
      const n = arr.length / 3;
      for (let i = 0; i < n; i++) {
        arr[i * 3 + 1] = moteBase[i * 3 + 1]! + Math.sin(t * 0.4 + i) * 0.25;
        arr[i * 3] = moteBase[i * 3]! + Math.sin(t * 0.2 + i * 1.7) * 0.15;
      }
      p.needsUpdate = true;
    }
  }
  if (particles) particles.visible = !reduced;
  // selection/hint/found presentation (lift + grounded marker)
  for (const [i, v] of itemViews) {
    const targetLift = v.found ? 0.35 : 0;
    v.lift += (targetLift - v.lift) * Math.min(1, dt * (reduced ? 100 : 8));
    const bob = (!reduced && !v.found) ? Math.sin(t * 1.6 + v.bobPhase) * 0.02 : 0;
    v.group.position.y = v.baseY + v.lift + bob;
    if (v.change) {
      const [tx, tz] = showBefore && v.before ? v.before : v.after;
      const k = Math.min(1, dt * (reduced ? 100 : 9));
      v.group.position.x += (tx - v.group.position.x) * k;
      v.group.position.z += (tz - v.group.position.z) * k;
      v.ring.position.x = v.group.position.x; v.ring.position.z = v.group.position.z;
      v.group.visible = shownInView(v) && !(v.cloth && v.covered);
    }
    const isFocus = i === focusIndex;
    const want = v.found ? 0.9 : (v.hinted ? 0.55 + Math.sin(t * 5) * 0.3 : (isFocus ? 0.75 : 0));
    v.ringMat.opacity += (want - v.ringMat.opacity) * Math.min(1, dt * 10);
    // a faded ring must not reach the depth/normal buffers (AO would draw a dark halo)
    v.ring.visible = v.ringMat.opacity > 0.01 && shownInView(v);
    v.ringMat.color.setHex(v.found ? 0x7dd87d : 0xffb84d);
    if (v.found && !reduced) v.group.rotation.y += dt * 0.6;
    if (v.cloth && !v.covered && v.cloth.visible) {
      v.lifted = Math.min(1, v.lifted + dt * (reduced ? 100 : 3));
      v.cloth.position.y = v.baseY + v.lifted * 0.9;
      v.cloth.rotation.z = v.lifted * 0.6;
      v.cloth.scale.setScalar(Math.max(0.01, 1 - v.lifted));
      if (v.lifted >= 1) v.cloth.visible = false;
    }
    if (v.radarMat) {
      const on = v.radar && !v.found;
      v.radarMat.opacity += ((on ? 0.2 + (reduced ? 0.05 : Math.sin(t * 3 + i) * 0.08) : 0) - v.radarMat.opacity) * Math.min(1, dt * 8);
      v.radarDisc!.visible = v.radarMat.opacity > 0.01;
    }
    if (v.colorMats) {
      const want = v.found || colorProgress >= 1 ? 1 : 0;
      const k = Math.min(1, dt * (reduced ? 100 : 3.2));
      for (const c of v.colorMats) {
        if (Math.abs(want - c.blend) > 0.001) {
          c.blend += (want - c.blend) * k;
          c.mat.color.copy(c.mono).lerp(c.full, c.blend);
          if (c.emissiveFull && c.emissiveMono && "emissive" in c.mat && c.mat.emissive) {
            c.mat.emissive.copy(c.emissiveMono).lerp(c.emissiveFull, c.blend);
          }
        }
      }
    }
  }
  // Color-in bonus room: smoothly wash color over the room surfaces and atmosphere as objects are found.
  if (colorEntries.length) {
    const k = Math.min(1, dt * (reduced ? 100 : 2.6));
    colorVisual += (colorProgress - colorVisual) * k;
    for (const c of colorEntries) {
      const want = colorProgress >= 1 || colorProgress >= c.threshold ? 1 : 0;
      if (Math.abs(want - c.blend) > 0.001) {
        c.blend += (want - c.blend) * k;
        c.mat.color.copy(c.mono).lerp(c.full, c.blend);
        if (c.emissiveFull && c.emissiveMono && "emissive" in c.mat && c.mat.emissive) {
          c.mat.emissive.copy(c.emissiveMono).lerp(c.emissiveFull, c.blend);
        }
      }
    }
    if (colorTheme && !nightMode) {
      const bg = colorTheme.bgMono.clone().lerp(colorTheme.bgFull, colorVisual);
      scene.background = bg;
      if (scene.fog) scene.fog.color.copy(bg);
      if (keyLight) keyLight.color.copy(colorTheme.keyMono).lerp(colorTheme.keyFull, colorVisual);
      if (hemi) hemi.color.copy(colorTheme.fillMono).lerp(colorTheme.fillFull, colorVisual);
    }
  }
  // Night search moving candle pool
  if (nightMode && searchLight && searchCandle) {
    candlePos.lerp(candleTarget, Math.min(1, dt * (reduced ? 100 : 12)));
    searchLight.position.copy(candlePos);
    searchCandle.position.copy(candlePos);
    if (!reduced) {
      searchLight.intensity = 36 + Math.sin(t * 11) * 3 + Math.sin(t * 21.7) * 2;
      if (searchFlame) searchFlame.scale.set(1 + Math.sin(t * 12) * 0.14, 1 + Math.sin(t * 14.3) * 0.22, 1);
    } else {
      searchLight.intensity = 36;
    }
  }
  applyCamera();
}
