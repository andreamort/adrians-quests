import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAlbum } from './family.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cottage as buildHouse } from './cottage.js';

/* =========================================================
   Adrian's Quests — a tap-to-play dollhouse game
   Coordinates for level design are in FEET (from the floor plan).
   x → east, y → south (front of house). World: x*FT, z = y*FT.
   ========================================================= */
const FT = 0.3048;
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const W = (x, y, h = 0) => new THREE.Vector3(x * FT, h, y * FT);

/* ---------------- save ---------------- */
// A separate, disposable profile lets the family review locked stories without changing a child's save.
const sampleDay=new URLSearchParams(location.search).get('preview')==='family';
const SAVE_KEY = sampleDay?'aq_family_walkthrough':document.body.dataset.preview ? 'aq_preview_'+document.body.dataset.preview : 'adrians_quests_v1';
const FRESH = () => ({ level:1, done:[], star:0, heart:0, thumb:0, ice:0,
  vol:{music:55,voice:100,sfx:80}, memories:[], songs:[], recipes:[], pictures:[], words:[], discoveries:[], short:false, smooth:false });
function storageWarning(message){
  let el=$('saveAlert');
  if(!el){el=document.createElement('div');el.id='saveAlert';el.setAttribute('role','alert');document.body.append(el)}
  el.textContent=message;
}
function validated(raw){
  const data=JSON.parse(raw);
  if(!data||!Number.isSafeInteger(data.level)||data.level<1||!Array.isArray(data.done))throw Error('Invalid day');
  const d=FRESH();
  for(const k of ['star','heart','thumb','ice','level'])if(Number.isSafeInteger(data[k])&&data[k]>=0)d[k]=data[k];
  for(const k in d.vol)if(Number.isFinite(data.vol?.[k]))d.vol[k]=Math.max(0,Math.min(100,data.vol[k]));
  for(const k of ['done','recipes','pictures','words','discoveries'])if(Array.isArray(data[k]))d[k]=[...new Set(data[k].filter(v=>typeof v==='string'&&v.length<60))];
  if(Array.isArray(data.songs))d.songs=data.songs.filter(n=>[60,62,64,65,67,69,71].includes(n)).slice(0,4);
  for(const k of ['short','smooth','harvest','lullaby'])d[k]=data[k]===true;
  for(const k of ['ending','favorite','frame','invitation','lastFavorite'])if(typeof data[k]==='string')d[k]=data[k];
  if(Array.isArray(data.memories))d.memories=data.memories.filter(x=>typeof x==='string').slice(-3);
  if(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.grandmaArt)&&data.grandmaArt.length<700000)d.grandmaArt=data.grandmaArt;
  return d;
}
function loadSave(){
  try{const raw=localStorage.getItem(SAVE_KEY);if(!raw)return FRESH();
    try{return validated(raw)}catch{localStorage.setItem(SAVE_KEY+'_unreadable',raw);storageWarning('This save needs attention. Check the backup in Settings.');return FRESH()}
  }catch{storageWarning('Saving is unavailable. Keep this tab open.');return FRESH()}
}
let S=loadSave();
if(sampleDay){
  S={...FRESH(),level:3,short:true,done:['cat','abc','plant'],memories:['cat','abc','plant'],
    pictures:['0','1','2'],recipes:['pancakes','varenyky','baklava'],words:['uk','sq'],
    discoveries:['music','trail'],songs:[60,62,64,67],harvest:true,lullaby:true,frame:'0'};
  $('playTx').textContent='Family preview';
}
function save(){
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(S));return true}
  catch{storageWarning('Progress could not be saved. Keep this tab open and check device storage.');return false}
}

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
const TOUCH = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(S.smooth?1:Math.min(devicePixelRatio, TOUCH ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
$('world').appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); }, false);
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload(), false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xfff3e4);
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.25, 300);
const hemi = new THREE.HemisphereLight(0xfff6e8, 0xc9c0e0, 1.55); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.castShadow = true; sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

/* ---------------- materials / helpers ---------------- */
const matCache = {};
function mat(color, rough = 0.85) {
  const k = color + '_' + rough;
  if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough });
  return matCache[k];
}
function shadowy(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }
let boxSeq = 0;
function boxF(x1, y1, x2, y2, h, color, y0 = 0, rough) {
  // every box gets a slightly different (few-mm) inset so touching boxes never share a face -> no z-fighting flicker
  const e = 0.002 + ((boxSeq++ * 37) % 11) * 0.0011;
  const w = Math.max(0.01, Math.abs(x2 - x1) * FT - e), d = Math.max(0.01, Math.abs(y2 - y1) * FT - e);
  h = Math.max(0.005, h - e * 0.5);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough)); m.userData.batch=true;
  m.position.set((x1 + x2) / 2 * FT, y0 + h / 2, (y1 + y2) / 2 * FT);
  return shadowy(m);
}
function cylF(x, y, rFt, h, color, y0 = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rFt * FT, rFt * FT, h, seg), mat(color)); m.userData.batch=true;
  m.position.set(x * FT, y0 + h / 2, y * FT);
  return shadowy(m);
}
function emojiTex(txt, size = 128, bg = null) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 4, 0, 7); g.fill(); }
  g.font = `${size * 0.62}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, size / 2, size / 2 + size * 0.04);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function emojiSprite(txt, scale = 0.6, bg = '#ffffff') {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(txt, 128, bg), depthTest: false, transparent: true }));
  s.scale.set(scale, scale, 1); s.renderOrder = 10; return s;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function floorRect(z, x1, y1, x2, y2, color, tex, yOff = 0.002) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry((x2 - x1) * FT, (y2 - y1) * FT),
    tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }) : mat(color, 0.95));
  m.rotation.x = -Math.PI / 2; m.position.set((x1 + x2) / 2 * FT, yOff, (y1 + y2) / 2 * FT); m.receiveShadow = true;
  z.group.add(m); return m;
}
const oakTex = canvasTex(512, 512, (g, w, h) => {
  // wide oak planks with staggered seams and soft grain
  const cols = ['#dcbc92', '#d6b489', '#e0c39b', '#d2af84', '#dbbb90', '#d8b78c'];
  const ph = 64;
  for (let i = 0; i < 8; i++) {
    let x = -((i * 173) % 300);
    while (x < w) {
      const len = 220 + ((i * 37 + x) % 90);
      g.fillStyle = cols[(i * 3 + Math.abs(x)) % cols.length]; g.fillRect(x, i * ph, len, ph);
      g.strokeStyle = 'rgba(150,110,70,.16)'; g.lineWidth = 1;
      for (let k = 0; k < 6; k++) { const yy = i * ph + 8 + k * 9 + Math.sin(x + k) * 3; g.beginPath(); g.moveTo(x + 4, yy); g.bezierCurveTo(x + len * 0.3, yy + 4, x + len * 0.6, yy - 4, x + len - 4, yy + 2); g.stroke(); }
      g.fillStyle = 'rgba(120,85,50,.35)'; g.fillRect(x + len - 2, i * ph, 2, ph);
      x += len;
    }
    g.fillStyle = 'rgba(120,85,50,.3)'; g.fillRect(0, i * ph + ph - 2, w, 2);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, i * ph, w, 2);
  }
});
oakTex.anisotropy = 8;
oakTex.wrapS = oakTex.wrapT = THREE.RepeatWrapping;
function oak(z, x1, y1, x2, y2) { const t = oakTex.clone(); t.needsUpdate = true; t.repeat.set((x2 - x1) / 14, (y2 - y1) / 14); return floorRect(z, x1, y1, x2, y2, null, t); }

/* ---------------- models ---------------- */
const loader = new GLTFLoader();
const MODELS = {};
async function loadModel(name) {
  const r = await fetch('./models/' + name + '.json');if(!r.ok)throw Error(name);
  const j = await r.json();const decodeStart=performance.now();
  const bin = atob(j.glb); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Promise((res, rej) => loader.parse(u8.buffer, './', g => {performance.measure('decode '+name,{start:decodeStart,end:performance.now()});res(g.scene)}, rej));
}
function fit(src, h, clone = true) {
  const root = clone ? src.clone(true) : src;
  if (root.parent) root.parent.remove(root);
  root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
  const b = new THREE.Box3().setFromObject(root, true);
  const s = h / (b.max.y - b.min.y);
  root.scale.multiplyScalar(s); root.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(root, true), c = b2.getCenter(new THREE.Vector3());
  root.position.x -= c.x; root.position.z -= c.z; root.position.y -= b2.min.y;
  const g = new THREE.Group(); g.add(root); shadowy(g);
  root.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
  return g;
}
function prop(z, name, x, y, h, rot = 0, block = 1) {
  if (!MODELS[name]) return null;
  const g = fit(MODELS[name], h);
  g.position.copy(W(x, y)); g.rotation.y = rot; z.group.add(g);
  if (block) {
    const b = new THREE.Box3().setFromObject(g);
    const sx = (b.max.x - b.min.x) * 0.2 * block, sz = (b.max.z - b.min.z) * 0.2 * block;
    z.obstacles.push([b.min.x + sx, b.min.z + sz, b.max.x - sx, b.max.z - sz]);
  }
  return g;
}

/* ---------------- audio: real voices (ElevenLabs), music, sound effects ---------------- */
let actx = null; const BUS = {};
function ac() {
  if (!actx) {
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      ['music', 'voice', 'sfx'].forEach(k => { BUS[k] = actx.createGain(); BUS[k].connect(actx.destination); });
      BUS.duck = actx.createGain(); BUS.duck.connect(BUS.music); BUS.mus = BUS.duck;
      applyVolumes();
    } catch (e) {}
  }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function applyVolumes() { if (!actx) return; for (const k of ['music', 'voice', 'sfx']) BUS[k].gain.value = Math.pow(S.vol[k] / 100, 1.6) * (k === 'music' ? 0.7 : 1); }
const bufCache = new Map(); const BUF_MAX = 36;
// Adrian's own recordings ship as one bundle (keeps the game under the host's file limit)
let adPack = null; const adPackP = fetch('audio/adrian_pack.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => (adPack = j));
// new narrator lines (race, snowman, sentences, art room) ship as a second bundle
const VO2_KEYS = new Set('nt_do nt_fa nt_fas nt_la nt_mi nt_re nt_si nt_sol sp_fa4 sp_fasharp sp_real sp_thumbs sp_thumbsback sp_which sp_yes4 gp_adrian gp_crowd gp_final gp_kapu gp_lead gp_max gp_passed gp_ready gp_second gp_tap gp_welcome gp_win q_snowday sd_beat sd_brush sd_carclean sd_champ sd_close sd_gold sd_ice sd_r1 sd_r2 sd_r3 sd_record sd_shovel sd_steer sd_tato sd_toss sd_turbo sd_watch q2_sopilka n2_sopholes n2_soplisten n2_soptry n2_sopsong n2_sopdone c_blue c_brown c_green c_orange c_pink c_purple c_red c_yellow n2_arms n2_dress n2_face n2_roll n2_snowdone n2_stack n_lap n_mixdone n_mixgray n_mixgreen n_mixorange n_mixpink n_mixpurple n_paint n_paintdone n_pedal n_racewin n_rdbuild n_rdwhich n_ready n_yesgray n_yesgreen n_yesorange n_yespink n_yespurple q2_snowman q_mix q_paint q_race s1 s10 s11 s12 s2 s3 s4 s5 s6 s7 s8 s9'.split(' '));
const VO3_KEYS = new Set('an_done an_goal1 an_goal2 an_greet an_hi an_higher an_kick an_save an_swing an_swingdone ed_al ed_de ed_done ed_find ed_fr ed_gr ed_greet ed_hi ed_it ed_no ed_ua ed_us ed_xk ed_yes1 ed_yes2 g_blackhelp g_bravo g_bye g_fingers g_found g_hi g_pianist g_reading g_song g_tryagain l_a l_b l_d l_h l_k l_m l_p l_r l_s l_ya l_zh lu_butter lu_cut lu_done lu_fork lu_glass lu_greet lu_hi lu_knife lu_nuts lu_oven lu_plate lu_sheet lu_spoon lu_syrup lu_table lu_tabledone lu_yes1 lu_yes2 n3_abc n3_bak1 n3_bak2 n3_bak3 n3_bak4 n3_bak5 n3_bak6 n3_kick n3_mem n3_paint n3_swing n3_table n3_welcome ok_c_blue ok_c_brown ok_c_green ok_c_orange ok_c_pink ok_c_red ok_c_yellow ok_done ok_find ok_greet ok_hi ok_night ok_no ok_p_done ok_p_door ok_p_flower ok_p_grass ok_p_leaves ok_p_roof ok_p_sky ok_p_sun ok_p_trunk ok_p_wrong ok_paint ok_yes1 ok_yes2 ok_yes3 pn_find_a pn_find_b pn_find_c pn_find_d pn_find_e pn_find_f pn_find_g pn_free pn_higher pn_is_a pn_is_b pn_is_c pn_is_d pn_is_e pn_is_f pn_is_g pn_keys pn_lines pn_listen pn_lower pn_middlec pn_pick pn_read pn_song pn_spaces q3_abc q3_bak q3_flags q3_paint q3_soccer q3_swing q3_table'.split(' '));
const VO4_KEYS = new Set('an_phi an_pdig an_pdeep an_papple an_pcherry an_ppear an_pno an_psoil an_pwater an_pgrow1 an_pgrow2 an_pnext an_pdone q3_plant n3_pdig n3_ppick n3_pfill n3_pwater ae_done ae_drib ae_greet ae_hi ae_jug ae_oops ae_pass ae_rain ae_shoot ae_skill ae_spin ae_step ae_wait ae_yes1 ae_yes2 ae_yes3 da_between da_done da_green da_greet da_hi da_light da_no da_orange da_paint da_pop da_purple da_wash da_wheel da_yes1 da_yes2 da_yes3 er_boss er_done er_fix er_greet er_hi er_l1 er_l2 er_l3 er_nice1 er_nice2 er_ouch n3_c1 n3_c2 n3_c3 n3_c4 n3_c5 n3_s1 n3_s2 n3_s3 n3_s4 n3_s5 n3_t1 n3_t2 n3_t3 n3_t4 n3_t5 q3_color q3_space q3_train q_break dg_thanks'.split(' '));
let vo2P = null, vo3P = null, vo4P = null;
function loadBuf(url) {
  const pk = url.startsWith('audio/vo/') && url.slice(9).split('.')[0];
  if (pk && VO4_KEYS.has(pk) && !bufCache.has(url)) {
    vo4P = vo4P || fetch('audio/vo_pack4.json?v=5').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const p = vo4P.then(j => { const bin = atob(j[pk] || ''), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; })
      .then(b => new Promise((res, rej) => ac().decodeAudioData(b, res, rej))).catch(() => null);
    bufCache.set(url, p); while (bufCache.size > BUF_MAX) bufCache.delete(bufCache.keys().next().value); return p;
  }
  if (pk && (VO2_KEYS.has(pk) || VO3_KEYS.has(pk)) && !bufCache.has(url)) {
    const in3 = VO3_KEYS.has(pk);
    if (in3) vo3P = vo3P || fetch('audio/vo_pack3.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    else vo2P = vo2P || fetch('audio/vo_pack2.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const p = (in3 ? vo3P : vo2P).then(j => { const bin = atob(j[pk] || ''), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; })
      .then(b => new Promise((res, rej) => ac().decodeAudioData(b, res, rej))).catch(() => null);
    bufCache.set(url, p); while (bufCache.size > BUF_MAX) bufCache.delete(bufCache.keys().next().value); return p;
  }
  if (pk && !bufCache.has(url) && (adPack ? adPack[pk] : /^(qs|wk|wa|w|o|f|mb|b|uk|sfx|n2|q2)_/.test(pk))) {
    const p = adPackP.then(j => { const b64 = j[pk]; if (!b64) return fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }); const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; })
      .then(b => new Promise((res, rej) => ac().decodeAudioData(b, res, rej))).catch(() => null);
    bufCache.set(url, p); while (bufCache.size > BUF_MAX) bufCache.delete(bufCache.keys().next().value); return p;
  }
  if (bufCache.has(url)) { const p = bufCache.get(url); bufCache.delete(url); bufCache.set(url, p); return p; }
  const p = fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => new Promise((res, rej) => ac().decodeAudioData(b, res, rej))).catch(() => null);
  bufCache.set(url, p); while (bufCache.size > BUF_MAX) bufCache.delete(bufCache.keys().next().value);
  return p;
}
function tone(freq, dur = 0.35, type = 'triangle', vol = 0.22, when = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(BUS.sfx); o.start(t); o.stop(t + dur + 0.05);
}
async function sfx(name, vol = 1) {
  const a = ac(); if (!a) return; const b = await loadBuf('audio/sfx/' + name + '.mp3'); if (!b) return;
  const s = a.createBufferSource(), g = a.createGain(); g.gain.value = vol; s.buffer = b; s.connect(g).connect(BUS.sfx); s.start();
}
// voice lines: say('key') or say(['key1','key2']) plays clips in order; returns a promise
let voiceSrc = null, voiceToken = 0;
async function say(keys) {
  const a = ac(); if (!a) return; keys = [].concat(keys).filter(Boolean); hush();
  const my = ++voiceToken;
  for (const k of keys) {
    const b = await loadBuf('audio/vo/' + k + '.mp3' + (/^[mda]_/.test(k) ? '?v=5' : FRESH_VO.has(k) ? '?v=3' : /^[suc]_/.test(k) ? '?v=4' : k[0] === 'g' ? '?v=2' : '')); if (my !== voiceToken) return; if (!b) continue;
    await new Promise(res => {
      const s = a.createBufferSource(); s.buffer = b; s.connect(BUS.voice); voiceSrc = s;
      BUS.duck.gain.setTargetAtTime(0.35, a.currentTime, 0.08);
      let done = false; const fin = () => { if (done) return; done = true; if (voiceSrc === s) { voiceSrc = null; BUS.duck.gain.setTargetAtTime(1, a.currentTime, 0.3); } res(); };
      s.onended = fin; setTimeout(fin, (b.duration + 0.35) * 1000); // never hang if the audio clock is paused
      s.start();
    });
    if (my !== voiceToken) return;
  }
}
/* Adrian mumbles, hums and talks to himself as he goes about his day (his own recordings) */
const MUMBLE = {
  walk: [['mb_uhuh', '♪ boop boop boop'], ['mb_sing', '♪ pop pop pop, hee hee'], ['mb_minutes', 'It might be minutes to get there…'], ['mb_moon', 'To the moon!'], ['mb_fist', 'Ta-da-da-da-da!'], ['mb_pooh', 'Boo!'], ['mb_memories', '…my memories of…'], ['mb_giggle', 'Hee hee!'], ['mb_lala', '♪ La la la, doo doo doo'], ['mb_feet', 'Left foot, right foot…'], ['mb_house', 'I love my house!'], ['mb_toy', 'Where did I put my toy?'], ['mb_whatsthat', "Ooh, what's that?"], ['mb_wonder', 'I wonder where Vincent is…'], ['mb_bigbro', "I'm a big brother!"], ['mb_growup', "When I grow up I'm gonna be…"], ['mb_pancakes', 'Pancakes are my favorite!'], ['mb_snack', "I'm hungry… maybe a snack?"], ['wa_hello', 'Hello? Anybody home?'], ['wa_over', 'Over here!'], ['mb_hmm', 'Hmm… hmmm.']],
  think: [['mb_hmm', 'Hmm… hmmm.'], ['mb_whatnow', 'What should I do?'], ['mb_okay', 'Okay.'], ['wk_where', 'Where is it?'], ['mb_emm', 'Hmmm…'], ['mb_calc', 'Hmm, calculations…'], ['mb_lamp', 'Wait, is that a lamp?'], ['mb_sailboat', 'Is that a sailboat?'], ['mb_alwayslamp', 'Why do I always make a lamp?'], ['mb_keep', 'Keep making the sailboat…'], ['mb_ohmy', 'Oh my…'], ['ad_why', 'Why?']],
};
// Adrian's own lines for every moment of the day
const AD = {
  start: { piano: ['qs_piano', 'Piano time! Plink plonk!'], trash: ['qs_trash', "I'll take out the trash. Pee-yew, stinky!"], cat: ['qs_cat', 'Vincent is hungry! Food time, kitty!'], ethan: ['qs_ethan', 'Ethan needs his bottle. I got it!'], vacuum: ['qs_vacuum', 'Vacuum time! Vroom vroom!'], laundry: ['qs_laundry', 'Laundry! Socks, socks, so many socks!'], homework: ['qs_homework', 'Homework. Okay, I can do it.'], ukr: ['qs_ukr', 'Ukrainian time!'], reading: ['qs_reading', "Let's read a book!"], vplay: ['qs_vplay', 'Vincent, wanna play?'], peek: ['qs_peek', 'Peekaboo with Ethan!'], move: ['qs_move', "Exercise! I'm super strong!"], bike: ['qs_bike', "Bike ride! Let's gooo!"], cook: ['qs_cook', "Let's make pancakes!"], dinner: ['qs_dinner', "I'll set the table for dinner."], dishes: ['qs_dishes', 'Dishes! Splish splash!'], xmas: ['qs_tree', "Let's decorate the Christmas tree!"], bed: ['qs_teeth', 'Brushing my teeth!'], calm: ['f_ethancry', "Ethan, don't cry, I'm here!"], snake: ['qs_vplay', 'Vincent, wanna play?'], socks: ['qs_laundry', 'Socks, socks, so many socks!'], recycle: ['qs_trash', "I'll take out the trash!"], stack: ['qs_dishes', 'Dishes! Splish splash!'], window: ['wa_cold', "Brrr, it's frosty!"], plants: ['qs_onit', "I'm on it!"], tetris: ['wk_myself', "I'm doing it all by myself!"], alb: ['f_tato', 'Tato! Wanna play?'], flags: ['f_sofiya', 'Aunt Sofiya!'] },
  any: [['qs_onit', "I'm on it!"], ['qs_next', "Okay, what's next?"]],
  win: ['w_didit', 'w_yes', 'w_woohoo', 'w_easy', 'w_helper', 'w_lookmama', 'w_alldone', 'w_star', 'w_fun', 'w_again', 'w_clean', 'w_icecream', 'ad_tada', 'ad_tada2', 'ad_yeah', 'uk_hooray', 'uk_molodets', 'sfx_fanfare'],
  oops: ['o_oops', 'o_uhoh', 'o_daisy', 'o_notthat', 'o_again', 'o_cando', 'o_silly', 'o_weird'],
  work: ['wk_here', 'wk_almost', 'wk_count', 'wk_heavy', 'wk_scrub', 'wk_updown', 'wk_where', 'wk_found', 'wk_careful', 'wk_help', 'wk_faster', 'wk_tricky', 'wk_myself', 'wk_wait'],
  tap: ['ad_yeah', 'ad_whee', 'ad_tada', 'ad_why', 'sfx_raspberry', 'sfx_boing', 'sfx_achoo', 'sfx_fanfare', 'w_woohoo', 'mb_giggle', 'mb_lala', 'w_yes'],
  hi: { mama: [['f_mama', 'Mama! Mama, look!'], ['f_lovemama', 'Mama, I love you!'], ['uk_hi', 'Привіт, мамо!'], ['f_hug', 'Mmmm, hug!']], dad: [['f_tato', 'Tato! Wanna play?'], ['f_tatostrong', "Tato, you're so strong!"]], ethan: [['f_ethan', 'Hi Ethan! Hi baby!'], ['f_ethancry', "Ethan, don't cry, I'm here."], ['sfx_waah', 'Waaah! (like Ethan)']], vincent: [['f_vincent', 'Vincent! Here, kitty kitty!'], ['f_fluffy', "Vincent, you're so fluffy."], ['sfx_meow', 'Meow!']], sofiya: [['f_sofiya', 'Aunt Sofiya!']], giorgio: [['f_giorgio', "Uncle Giorgio! Let's play piano!"]] },
};
const pickNew = (arr, last) => { const p = arr.filter(x => (x[0] || x) !== last); return pick(p.length ? p : arr); };
let lastWin = '', lastOops = '', lastChat = 0;
const winKey = () => (lastWin = pickNew(AD.win, lastWin));
const oops = () => (lastOops = Math.random() < 0.8 ? pickNew(AD.oops, lastOops) : 'n_oops');
// play one of Adrian's lines on a side channel without cutting off anyone talking
async function blurt(k, text, force = false) {
  const a = ac(); if (!a || (!force && (voiceSrc || mumbleSrc))) return false;
  const b = await loadBuf('audio/vo/' + k + '.mp3'); if (!b || (!force && (voiceSrc || mumbleSrc))) return false;
  const s = a.createBufferSource(); s.buffer = b; const g = a.createGain(); g.gain.value = 0.9; s.connect(g); g.connect(BUS.voice); mumbleSrc = s;
  const end = () => { if (mumbleSrc === s) mumbleSrc = null; }; s.onended = end; setTimeout(end, (b.duration + 0.4) * 1000); s.start();
  lastChat = performance.now(); lastMumble = performance.now();
  if (text && player && !$('stage').classList.contains('on')) { bubble(player.g, text, '', Math.max(1500, b.duration * 1000 + 600)); act(player, 'talk', b.duration * 1000); }
  return true;
}
// little work noises during the mini-games ("scrub scrub!", "almost…")
function chatter(p = 0.25) { if (Math.random() > p || performance.now() - lastChat < 5000) return; blurt(pick(AD.work)); }
let mumbleSrc = null, lastMumble = performance.now(), mumbleGap = 20000, lastMumbleKey = '';
async function mumble(kind) {
  const a = ac(); if (!a || voiceSrc || mumbleSrc) return; if (['stage', 'mini', 'title', 'settings', 'night', 'win'].some(id => $(id).classList.contains('on'))) return;
  let all = MUMBLE[kind]; if (kind === 'walk') { if (season() === 1) all = all.concat([['mb_snow', "It's snowing outside!"]]); if (zone && zone.id === 'floor2') all = all.concat([['mb_shh', 'Shhh, Ethan is sleeping.'], ['wa_room', 'This is my room!']]); if (S.done.length > 9) all = all.concat([['mb_tired', "Ugh, I'm so tired."], ['b_sleepy', "I'm sleepy…"]]); }
  const pool = all.filter(x => x[0] !== lastMumbleKey); const [k, t] = pick(pool); lastMumbleKey = k; lastMumble = performance.now(); mumbleGap = rnd(16000, 30000);
  const b = await loadBuf('audio/vo/' + k + '.mp3'); if (!b || voiceSrc || mumbleSrc) return;
  const s = a.createBufferSource(); s.buffer = b; const g = a.createGain(); g.gain.value = 0.85; s.connect(g); g.connect(BUS.voice); mumbleSrc = s;
  const end = () => { if (mumbleSrc === s) mumbleSrc = null; }; s.onended = end; setTimeout(end, (b.duration + 0.4) * 1000); s.start();
  bubble(player.g, t, '', Math.max(1600, b.duration * 1000 + 700)); act(player, 'talk', b.duration * 1000);
}
function hush() { if (mumbleSrc) { try { mumbleSrc.onended = null; mumbleSrc.stop(); } catch (e) {} mumbleSrc = null; } voiceToken++; if (voiceSrc) { try { voiceSrc.onended = null; voiceSrc.stop(); } catch (e) {} voiceSrc = null; if (actx) BUS.duck.gain.setTargetAtTime(1, actx.currentTime, 0.3); } }
// music: looping buffers with crossfade
let musicNow = null; const MUS = {};
function musEl(name) {
  if (!MUS[name]) {
    const el = new Audio('audio/music_' + name + '.mp3'); el.loop = name !== 'win'; el.preload = 'auto'; el.crossOrigin = 'anonymous';
    const a = ac(); const g = a.createGain(); g.gain.value = 0;
    try { a.createMediaElementSource(el).connect(g); } catch (e) {}
    g.connect(BUS.duck); MUS[name] = { el, g };
  }
  return MUS[name];
}
function unlockMusic() { ['title', 'home', 'out', 'win'].forEach(n => { const m = musEl(n); if (m.el.paused && musicNow?.name !== n) m.el.play().then(() => { if (musicNow?.name !== n) m.el.pause(); }).catch(() => {}); }); }
function music(name) {
  const a = ac(); if (!a || (musicNow && musicNow.name === name)) return;
  const old = musicNow; musicNow = name ? { name } : null;
  if (old) { const m = MUS[old.name]; if (m) { m.g.gain.setTargetAtTime(0, a.currentTime, 0.5); setTimeout(() => { if (musicNow?.name !== old.name) m.el.pause(); }, 2200); } }
  if (!name) return;
  const m = musEl(name); if (name === 'win') m.el.currentTime = 0;
  m.el.play().catch(() => {}); m.g.gain.setTargetAtTime(name === 'win' ? 1.2 : 1, a.currentTime, 0.6);
}
const FRESH_VO = new Set(['m_praise', 'm_thanks', 'd_leaves', 'd_alb', 'a_cat']); // re-recorded by the family: skip old cached copies
const VO_KEYS = 'n_welcome q_piano q_trash q_vacuum q_laundry q_count q_add q_reading q_cat q_ethan q_vplay q_peek q_pancakes q_varenyky q_dinner q_dishes q_leaves q_snow q_water q_move q_bike q_flags q_ukr q_alb q_bed q_done n_yes1 n_yes2 n_yes3 n_yes4 n_try n_bin n_food n_bottle n_ethanhappy n_bikeon n_ride n_bath n_teeth n_pj n_bedready n_lvl n_vanilla n_chocolate n_strawberry n_nextlvl n_rug n_plate n_platenext n_clean n_leaves n_snow n_water n_sort n_sorted n_colorful n_white n_count n_counthint n_add n_addhint n_findword n_readpic n_mouse n_catlove n_peek n_where n_peekaboo n_bigbro n_jump n_clap n_spin n_hands n_strong n_moves n_lesson n_goodnight m_hi m_praise m_thanks m_love m_smachnogo m_night m_cook m_flour m_eggs m_milk m_stir m_fry m_dough m_potato m_fold m_boil m_butter m_yum m_help m_hug m_welldone s_hi s_super s_flags s_which s_look s_ukr s_ukrdone d_hi d_team d_leaves d_snow d_water d_alb d_albdone g_hi g_listen g_turn g_bravo g_almost g_bye'.split(' ');
function preloadAudio() { ['m_hi', 'n_welcome', 'n_yes1', 'n_yes2', 'n_try'].forEach(k => loadBuf('audio/vo/' + k + '.mp3' + (/^[mda]_/.test(k) ? '?v=5' : ''))); }
const chime = () => { [784, 988, 1319].forEach((f, i) => tone(f, 0.4, 'sine', 0.16, i * 0.09)); };
const boop = () => tone(220, 0.2, 'square', 0.06);
const pop = () => { tone(660, 0.12, 'sine', 0.18); if (typeof ST !== 'undefined' && ST) chatter(0.22); };

/* ---------------- zones ---------------- */
const zones = {};
let zone = null;          // current zone
const season = () => ((S.level - 1) % 3);   // 0 fall, 1 winter, 2 spring
const SEASON_ICON = ['🍂', '❄️', '🌸'];

function newZone(id, bounds) {
  const z = { id, bounds, group: new THREE.Group(), walls: [], obstacles: [], portals: [], spots: {}, grid: null, decor: [] };
  z.group.visible = false; scene.add(z.group); zones[id] = z; return z;
}
const trimMat = new THREE.MeshStandardMaterial({ color: 0xf3eee6, roughness: 0.55 });
const baseMat = new THREE.MeshStandardMaterial({ color: 0xe4dccf, roughness: 0.6 });
function wall(z, x1, y1, x2, y2, gaps = [], color = 0xfbfaf7, h = 2.5) {
  const horiz = y1 === y2, a = horiz ? Math.min(x1, x2) : Math.min(y1, y2), b = horiz ? Math.max(x1, x2) : Math.max(y1, y2);
  const pieces = []; let cur = a;
  const sorted = gaps.slice().sort((p, q) => p[0] - q[0]);
  sorted.forEach(([g1, g2]) => { if (g1 > cur) pieces.push([cur, g1]); cur = Math.max(cur, g2); });
  if (cur < b) pieces.push([cur, b]);
  const T = 0.45, TM = T * FT;
  // a part that rides on a wall piece (scales with it when the wall is cut away)
  const addTo = (m, part, p, q, y0, hh, thick) => {
    const len = (q - p) * FT, c = (p + q) / 2;
    const geo = new THREE.BoxGeometry(horiz ? len : thick, hh, horiz ? thick : len);
    const o = new THREE.Mesh(geo, part); const wp = horiz ? W(c, y1, y0 + hh / 2) : W(x1, c, y0 + hh / 2);
    o.position.copy(wp).sub(m.position); o.receiveShadow = true; m.add(o); return o;
  };
  pieces.forEach(([p, q]) => {
    const m = horiz ? boxF(p, y1 - T / 2, q, y1 + T / 2, h, color, 0, 0.9) : boxF(x1 - T / 2, p, x1 + T / 2, q, h, color, 0, 0.9);
    // soft rounded top instead of a flat cap
    const len = (q - p) * FT;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(TM / 2, TM / 2, len, 14, 1), new THREE.MeshStandardMaterial({ color: 0xefe9df, roughness: 0.7 }));
    if (horiz) cap.rotation.z = Math.PI / 2; else cap.rotation.x = Math.PI / 2;
    cap.position.set(0, h / 2, 0); m.add(cap);
    addTo(m, baseMat, p, q, 0, 0.09, TM + 0.03);                        // baseboard, both sides
    // door frames at the edges of each opening
    sorted.forEach(([g1, g2]) => {
      if (g2 - g1 < 1.5 || g2 - g1 > 4.6) return;
      if (Math.abs(q - g1) < 0.01) addTo(m, trimMat, q - 0.22, q, 0, Math.min(2.1, h), TM + 0.05);
      if (Math.abs(p - g2) < 0.01) addTo(m, trimMat, p, p + 0.22, 0, Math.min(2.1, h), TM + 0.05);
    });
    z.group.add(m);
    const A = horiz ? W(p, y1) : W(x1, p), B = horiz ? W(q, y1) : W(x1, q);
    z.walls.push({ mesh: m, a: A, b: B, h, cur: 1 });
    const t = TM / 2 + 0.02;
    z.obstacles.push([Math.min(A.x, B.x) - t, Math.min(A.z, B.z) - t, Math.max(A.x, B.x) + t, Math.max(A.z, B.z) + t]);
  });
  // headers over doorways so openings read as real doors
  sorted.forEach(([g1, g2]) => {
    if (g2 - g1 < 1.5 || g2 - g1 > 4.6 || h <= 2.15) return;
    const hdr = horiz ? boxF(g1, y1 - T / 2, g2, y1 + T / 2, h - 2.1, color, 2.1, 0.9) : boxF(x1 - T / 2, g1, x1 + T / 2, g2, h - 2.1, color, 2.1, 0.9);
    const trim = horiz ? boxF(g1 - 0.22, y1 - T / 2 - 0.08, g2 + 0.22, y1 + T / 2 + 0.08, 0.08, 0xf3eee6, 2.06) : boxF(x1 - T / 2 - 0.08, g1 - 0.22, x1 + T / 2 + 0.08, g2 + 0.22, 0.08, 0xf3eee6, 2.06);
    hdr.add(trim); trim.position.sub(hdr.position);
    z.group.add(hdr);
    z.walls.push({ mesh: hdr, a: horiz ? W(g1, y1) : W(x1, g1), b: horiz ? W(g2, y1) : W(x1, g2), h, cur: 1, header: true });
  });
}
// a painted panel on a wall (child of the wall so it hides with the cutaway)
function decal(z, x1, y1, x2, y2, color, h0, h1, shape = 'rect', side = 1) {
  const horiz = y1 === y2;
  const len = (horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) * FT, hh = h1 - h0;
  const geo = shape === 'circle' ? new THREE.CircleGeometry(Math.min(len, hh) / 2, 40) : new THREE.PlaneGeometry(len, hh);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  z.decalN = (z.decalN || 0) + 1;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, off = (0.255 + (z.decalN % 4) * 0.009) * side;
  m.position.copy(W(horiz ? cx : cx + off, horiz ? cy + off : cy, (h0 + h1) / 2));
  if (!horiz) m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; else if (side < 0) m.rotation.y = Math.PI;
  // attach to nearest wall piece
  let best = null, bd = 1e9; const p = m.position;
  z.walls.forEach(w => { const d = distSeg(p.x, p.z, w.a, w.b); if (d < bd) { bd = d; best = w; } });
  if (best) { best.mesh.attach(m); } else z.group.add(m);
  return m;
}
function distSeg(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
  let t = ((px - a.x) * dx + (pz - a.z) * dz) / L; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz));
}
function portal(z, x, y, to, spawn, icon, label) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
  const s = emojiSprite(icon, 0.55, '#ffffffee'); s.position.y = 1.2; g.add(s);
  z.group.add(g);
  z.portals.push({ pos: g.position.clone(), to, spawn, icon, label, obj: g, sprite: s });
}
function spot(z, name, x, y) { z.spots[name] = [x, y]; }

/* ---- textures for rugs ---- */
const diamondRug = canvasTex(256, 192, (g, w, h) => {
  g.fillStyle = '#f2ede2'; g.fillRect(0, 0, w, h); g.fillStyle = '#a9b89c';
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2 === 0) { g.beginPath(); const cx = 32 + x * 64, cy = 32 + y * 64; g.moveTo(cx, cy - 30); g.lineTo(cx + 30, cy); g.lineTo(cx, cy + 30); g.lineTo(cx - 30, cy); g.fill(); }
});
const checkerRug = canvasTex(256, 192, (g, w, h) => { for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#f1ece0' : '#a9b89c'; g.fillRect(x * 32, y * 32, 32, 32); } });
const roadRug = (base, road) => canvasTex(256, 192, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h); g.strokeStyle = road; g.lineWidth = 22; g.lineCap = 'round';
  g.beginPath(); g.moveTo(20, 40); g.bezierCurveTo(120, -10, 200, 120, 236, 80); g.moveTo(30, 160); g.bezierCurveTo(90, 90, 160, 200, 230, 150); g.stroke();
  g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.setLineDash([8, 8]); g.stroke();
  g.setLineDash([]); ['#ef6b5b', '#5bb6ef', '#ffd25b'].forEach((c, i) => { g.fillStyle = c; g.fillRect(40 + i * 60, 100 - i * 20, 16, 12); });
});
const tileTex = (c1, c2) => { const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h); g.strokeStyle = c2; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

/* ---------------- kitchen + stair builders ---------------- */
const hexTex = (() => { const t = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#cdbfe0'; g.fillRect(0, 0, w, h); const r = 18, dx = r * 1.732;
  for (let row = -1; row < 10; row++) for (let col = -1; col < 9; col++) {
    const cx = col * dx + (row % 2 ? dx / 2 : 0), cy = row * r * 1.5; g.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + Math.cos(a) * (r - 1.5), cy + Math.sin(a) * (r - 1.5)); }
    g.closePath(); g.fillStyle = ['#ddd2ec', '#d6cae8', '#e2d8ef'][(row * 7 + col * 3 + 99) % 3]; g.fill();
  } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
const pullMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.35, metalness: 0.6 });
const doorMat = new THREE.MeshStandardMaterial({ color: 0xfdfbf7, roughness: 0.45 });
function cabinetRun(z, x1, x2, yFace, y0, hh, n, dir = 1, pulls = 'top') {
  // Smooth slab doors on the face of a cabinet box (dir=+1 faces south / +y)
  const w = (x2 - x1) / n;
  for (let i = 0; i < n; i++) {
    const a = x1 + i * w + 0.06, b = x1 + (i + 1) * w - 0.06;
    const d = boxF(a, yFace, b, yFace + 0.06 * dir, hh - 0.05, 0xfdfbf7, y0 + 0.025, 0.45); d.material = doorMat; d.castShadow = false; z.group.add(d);
  }
}
// Dimensions follow the existing floor plan in feet; heights are metres.
function soft(z,x,y,h,w,d,t,c){
  const m=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),mat(c,1));
  m.scale.set(w*FT/2,t/2,d*FT/2);m.position.copy(W(x,y,h));z.group.add(shadowy(m));return m;
}
function folds(width,height,color){
  const geo=new THREE.PlaneGeometry(width,height,72,6),v=geo.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),t=.5-v.getY(i)/height;
    v.setXYZ(i,x*(.88+.12*t),v.getY(i),.028*Math.sin(16*Math.PI*x/width+.3*t));
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:1}));
}
function daylight(z,x,y,X,Y,side,color,low=.36){
  const w=Math.hypot(X-x,Y-y)*FT;
  const win=panel(z,x,y,X,Y,side,low,2.24,new THREE.MeshBasicMaterial({map:winTex, toneMapped:false}),.31);
  const veil=new THREE.Mesh(new THREE.PlaneGeometry(w,2.24-low),new THREE.MeshBasicMaterial({color:0xfff1d7,transparent:true,opacity:.73,depthWrite:false}));
  veil.position.z=.012;win.add(veil);
  for(const [a,b] of [[w,.038],[.036,2.24-low],[w,.075]]){
    const bar=new THREE.Mesh(new THREE.BoxGeometry(a,b,.052),mat(0xfff9eb));bar.position.set(0,b===.075?(low-2.24)/2:0,.026);win.add(bar);
  }
  const rail=new THREE.Mesh(new THREE.CylinderGeometry(.017,.017,w+.45,12),mat(0xb69057));
  rail.rotation.z=Math.PI/2;rail.position.set(0,2.37-(2.24+low)/2,.1);win.add(rail);
  for(const s of [-1,1]){
    const cloth=folds(w*.33+.12,2.35,color);cloth.position.set(s*w*.425,1.20-(2.24+low)/2,.12);win.add(cloth);
  }
}
function diningDetails(z){
  const weave=canvasTex(512,512,g=>{
    g.fillStyle='#e6d7bc';g.fillRect(0,0,512,512);
    for(let i=1;i<257;i+=2){g.strokeStyle=i%4===1?'#fff8e454':'#947a532e';g.beginPath();g.arc(256,256,i,0,7);g.stroke()}
  });
  const rug=new THREE.Mesh(new THREE.CircleGeometry(4.94*FT,72),new THREE.MeshStandardMaterial({map:weave,roughness:1}));
  rug.rotation.x=-Math.PI/2;rug.position.copy(W(45,7.5,.01));rug.receiveShadow=true;z.group.add(rug);
  const colors=[0xd45e40,0xf1b63c,0x5baba4,0x537da9];
  for(let i=0;i<7;i++){
    const m=boxF(43.83,7.12,44.19,7.48,.105,colors[i%4],.765+i*.105);
    m.rotation.y=i*.24;z.group.add(m);
  }
  z.group.add(cylF(45.6,7.5,.34,.17,0xf3eadb,.76));
  for(let i=0;i<7;i++){
    const a=i*2.4,x=45.6+.33*Math.cos(a),y=7.5+.33*Math.sin(a),h=1.08+.035*(i%3);
    rod(z,W(45.6,7.5,.91),W(x,y,h),.006,0x607348);
    soft(z,x,y,h,.35,.35,.105,i%2?0xffedca:0xc5cb83);
  }
  const cup=cylF(30.6,9.4,.27,.18,0xffffff,.97);
  cup.material=new THREE.MeshStandardMaterial({map:canvasTex(256,64,g=>{
    for(let i=0;i<16;i++)for(let j=0;j<4;j++){g.fillStyle=(i+j)%2?'#f7eddf':'#273b62';g.fillRect(i*16,j*16,16,16)}
  })});z.group.add(cup);
  // Walnut shelving on the short wall beside the hall.
  const caseWall=z.walls.find(w=>w.a.x===31.5*FT && w.a.z===20*FT).mesh;
  const placeShelf=m=>caseWall.attach(m);
  const wood=0x825437;
  for(let i=0;i<5;i++)placeShelf(boxF(31.76,25.6+i*.85,32.52,25.68+i*.85,2.3,wood));
  for(let i=0;i<=6;i++)placeShelf(boxF(31.76,25.6,32.52,29.07,.034,wood,i*.375));
  for(let i=0;i<18;i++){
    const y=25.71+(i%4)*.85+(i%3)*.15;
    placeShelf(boxF(31.83,y,32.48,y+.12,.20+.025*(i%4),[0x465660,0xe9d9b9,0xb46247][i%3],.035+Math.floor(i/4)*.375));
  }
}
function kidsRooms(z){
  // Navy wardrobe carcass with an inset cream interior and hanging clothes.
  const navy=0x253954;
  z.group.add(boxF(34.5,11.31,38.5,11.48,2.16,navy),boxF(34.65,11.48,38.35,11.51,2.06,0xe5d5b9));
  for(const x of [34.5,38.35])z.group.add(boxF(x,11.3,x+.15,13,2.16,navy));
  for(const h of [.04,.71,1.85,2.11])z.group.add(boxF(34.5,11.3,38.5,13,.05,navy,h));
  for(let i=0;i<3;i++){
    z.group.add(boxF(34.68,11.54,38.32,12.96,.19,0xeee5d6,.09+i*.21),boxF(36.15,12.96,36.85,13,.024,navy,.22+i*.21));
  }
  rod(z,W(34.6,12.24,1.72),W(38.4,12.24,1.72),.016,0x604731);
  for(let i=0;i<6;i++){
    const x=35+i*.56;
    rod(z,W(x,12.24,1.72),W(x,12.24,1.55),.009,0xb99355);
    const shirt=boxF(x-.18,11.76,x+.18,12.77,.47+i%3*.06,[0xb9553e,0xf6e5bd,0x859dbb,0x354565,0xd4ab54,0x839276][i],1.58-.47-i%3*.06);
    shirt.rotation.y=-.22;z.group.add(shirt);
    soft(z,x,12.26,1.54,.49,1.22,.15,shirt.material.color.getHex());
  }
  z.group.add(boxF(36,18,44.5,21.8,.39,0xe3dacf),boxF(36,18,44.5,21.8,.11,0xf7f2e8,.39));
  soft(z,44.49,19.9,.53,.58,3.85,1.07,0xb8b5ae);
  for(const y of [19,20.76])soft(z,43.38,y,.60,1.88,1.75,.26,0xdde3da).rotation.z=.18;
  const quilt=new THREE.PlaneGeometry(2.02,1.22,44,32),v=quilt.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i);
    v.setZ(i,.021*Math.cos(y*28+x*3)+.012*Math.sin(x*15+y*8)-Math.max(0,Math.abs(y)-.53)*1.9-Math.max(0,-x-.91)*1.55);
  }
  quilt.computeVertexNormals();
  const cover=new THREE.Mesh(quilt,new THREE.MeshStandardMaterial({color:0xaebd88,roughness:1,side:THREE.DoubleSide}));
  cover.rotation.x=-Math.PI/2;cover.position.copy(W(39.24,19.9,.565));z.group.add(shadowy(cover));
  soft(z,42.2,19.9,.585,.77,3.82,.13,0xc4cd9f);
  // Nursery arch, clouds, scalloped pendant and spotted mushroom.
  const sky=canvasTex(640,420,g=>{
    g.fillStyle='#fff1d8';g.fillRect(0,0,640,420);g.fillStyle='#aecbdd';
    g.beginPath();g.arc(320,232,216,Math.PI,2*Math.PI);g.lineTo(536,420);g.lineTo(104,420);g.fill();
    g.fillStyle='#fff7ea';
    for(const [x,y] of [[235,135],[395,86],[445,187]])for(const dx of [-25,0,25]){g.beginPath();g.arc(x+dx,y+Math.abs(dx)*.34,dx?17:23,0,7);g.fill()}
  });
  panel(z,36,0,45.8,0,1,.08,2.46,new THREE.MeshStandardMaterial({map:sky}),.26);
  z.group.add(boxF(30.3,.25,45.75,.42,.105,0x90b0c7,2.37));
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    soft(z,38+.86*Math.cos(a),5+.86*Math.sin(a),2.17,.63,.63,.28,0xffdc93);
  }
  soft(z,38,5,2.13,1.95,1.95,.26,0xffefbf);
  z.group.add(cylF(38,5,.04,.23,0xb99158,2.27));
  for(let i=0;i<7;i++)soft(z,33+.79*Math.cos(i*.898),3.3+.79*Math.sin(i*.898),.574,.39,.39,.052,0xfff7e8);
  for(let i=0;i<5;i++)z.group.add(cylF(38,7.7,.56-i*.075,.061,[0xb95742,0xe5a231,0x90a85e,0x6998ad,0xeac582][i],.01+i*.061));
}
function bathDetails(z){
  const tile=tileTex('#966852','#dcc1a8');tile.repeat.set(1.65,1.9);
  panel(z,18.26,0,23.72,0,1,.45,2.08,new THREE.MeshStandardMaterial({map:tile}),.28);
  z.group.add(boxF(18.6,.4,23.6,3,.55,0xcda68b),boxF(18.65,.45,23.55,2.95,.04,0xfff8e9,.55));
  rod(z,W(18.35,3,2.21),W(23.73,3,2.21),.016,0xb08b55);
  const curtain=folds(.94,1.91,0xfff7ea);curtain.position.copy(W(20,3,1.23));z.group.add(curtain);
  floorRect(z,19.4,3.53,23.56,5.9,0xfff7ed,null,.011);
  panel(z,27,4,27,6.85,-1,1.03,2.05,mat(0xc3d2d0,.2),.29);
  for(let i=0;i<3;i++){
    z.group.add(boxF(25.14,3.48,25.21,7.42,.241,0x714b36,.05+.266*i));
    rod(z,W(25.09,5.05,.19+i*.266),W(25.09,5.85,.19+i*.266),.012,0xba9656);
  }
  z.group.add(boxF(25.12,.36,26.12,.8,.72,0xfffbf2));
  soft(z,25.6,1.6,.43,1.79,1.94,.10,0xfffdf5);
  rod(z,W(26.57,5.46,.9),W(26.57,5.46,1.13),.017,0xb89a65);
  rod(z,W(26.57,5.46,1.13),W(26.07,5.46,1.13),.017,0xb89a65);
  soft(z,25.96,5.47,.902,1.38,1.84,.12,0xfff9ee);
  z.group.add(cylF(26.4,6.95,.27,.23,0xe4e7db,.89));
  for(let i=0;i<5;i++){
    const a=i*2.4,x=26.35+.46*Math.cos(a),y=6.9+.44*Math.sin(a),h=1.41+i*.075;
    rod(z,W(26.4,6.95,1.09),W(x,y,h),.007,0x715229);
    soft(z,x,y,h,.24,.24,.08,0xffc541);
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    z.group.add(cylF(22.8+.71*Math.cos(a),4.6+.71*Math.sin(a),.14,.18,0xfff1d8,2.17));
  }
  z.group.add(cylF(22.8,4.6,.88,.04,0xb7945a,2.35),cylF(22.8,4.6,.12,.11,0xb7945a,2.39));
  soft(z,22.8,4.6,2.14,1.24,1.24,.22,0xffeed8);
}

function buildKitchen(z){
  if(!MODELS.kitchen){legacyKitchen(z);return;}
  const room=shadowy(MODELS.kitchen.clone(true));
  room.traverse(o=>{
    if(!o.isMesh)return;
    if(o.material.name==='fff1c7'){o.material.emissive.set(0xffe4ae);o.material.emissiveIntensity=1.4}
  });
  z.group.add(room);
  z.obstacles.push([20.2*FT,0,37.2*FT,2.45*FT],[22.85*FT,8.35*FT,34.15*FT,11.15*FT]);
  // Elongated lavender pickets, pale grout and a warm under-cabinet wash.
  const tile=canvasTex(1200,240,g=>{
    g.fillStyle='#f3e4d7';g.fillRect(0,0,1200,240);
    for(let row=-1;row<=4;row++)for(let col=-1;col<=24;col++){
      const x=col*50+(row%2?25:0),y=row*68;
      const grad=g.createLinearGradient(x-24,y,x+24,y);
      grad.addColorStop(0,'#f1dfed');grad.addColorStop(.12,'#d4bcd3');grad.addColorStop(.87,'#d9bed5');grad.addColorStop(1,'#b79bb5');
      g.fillStyle=grad;g.beginPath();
      for(const [dx,dy] of [[0,-42],[23,-25],[23,25],[0,42],[-23,25],[-23,-25]])g.lineTo(x+dx,y+dy);
      g.closePath();g.fill();
    }
    const light=g.createLinearGradient(0,0,0,240);
    light.addColorStop(0,'#ffdfa98c');light.addColorStop(.58,'#fff6de05');light.addColorStop(1,'#65394933');
    g.fillStyle=light;g.fillRect(0,0,1200,240);
  });
  panel(z,23.1,0,34.1,0,1,.951,1.61,new THREE.MeshStandardMaterial({map:tile,roughness:.38,emissive:0x392330}),.31);
  z.group.add(boxF(23.2,1.45,34,1.55,.018,0xffdf9c,1.592));
  // Bottle at the pickup point and a matching oak lid on the checkered jar.
  z.group.add(cylF(23.8,1.67,.18,.175,0xfff5df,.963),cylF(23.8,1.67,.19,.044,0x9ed5de,1.138));
  soft(z,23.8,1.67,1.2,.18,.18,.079,0xffd5a1);
  z.group.add(cylF(30.6,9.4,.30,.025,0xc68d51,1.15),cylF(30.6,9.4,.065,.039,0xb27a41,1.17));
  const contact=canvasTex(128,128,g=>{
    const a=g.createRadialGradient(64,64,12,64,64,64);a.addColorStop(0,'#6d3c25a8');a.addColorStop(1,'#6d3c2500');g.fillStyle=a;g.fillRect(0,0,128,128);
  });
  for(const [x,y,w,d] of [[28.5,9.8,15,5],[28.5,1.6,23,4],[27.8,12.25,2.8,2.4],[32.7,6,3.2,3.1],[45,7.5,7,6]]){
    const m=floorRect(z,x-w/2,y-d/2,x+w/2,y+d/2,null,contact,.013);
    m.material=new THREE.MeshBasicMaterial({map:contact,transparent:true,depthWrite:false});
  }
}
function studioDetails(z){
  // A dimensional sun and drifting striped balloons over the craft table.
  const base=panel(z,4.2,20,12,20,1,2.2,2.22,new THREE.MeshBasicMaterial({visible:false}),.33);
  function puff(x,y,d,w,h,t,c){
    const o=new THREE.Mesh(new THREE.SphereGeometry(1,18,12),mat(c,.68));
    o.scale.set(w,h,t);o.position.set(x,y,d);base.add(o);return o;
  }
  puff(0,.075,.065,.176,.176,.078,0xffc533);
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5;puff(.211*Math.cos(a),.075+.211*Math.sin(a),.04,.071,.036,.032,0xffb538).rotation.z=a;
  }
  for(const s of [-1,1]){
    puff(s*.061,.10,.142,.009,.016,.008,0x593137);
    puff(s*.105,.06,.131,.027,.014,.01,0xff8c80);
  }
  const smile=new THREE.Mesh(new THREE.TorusGeometry(.031,.005,6,20,Math.PI),mat(0x733b35));
  smile.rotation.z=Math.PI;smile.position.set(0,.06,.144);base.add(smile);
  for(const [x,c] of [[-.81,0x68c9e9],[.83,0xf77d90]]){
    const balloon=new THREE.Group();balloon.position.set(x,.019,.052);base.add(balloon);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,o=new THREE.Mesh(new THREE.SphereGeometry(1,12,10),mat(i%2?0xfff2d8:c));
      o.position.set(.078*Math.cos(a),0,.078*Math.sin(a));o.scale.set(.056,.153,.056);balloon.add(o);
    }
    const basket=new THREE.Mesh(new THREE.CylinderGeometry(.056,.044,.065,18),mat(0xd39454));
    basket.position.y=-.2;balloon.add(basket);
  }
}
function gardenDetails(z){
  const paint=[0xff8592,0x76c8ec,0xffd056,0x86d5b3];
  const umbrella=new THREE.Group();umbrella.position.copy(W(42,39.5));z.group.add(umbrella);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const wedge=new THREE.Mesh(new THREE.SphereGeometry(1.07,6,8,a,Math.PI/6,0,Math.PI/2),new THREE.MeshStandardMaterial({color:i%2?0xfff4da:0xff8b79,side:THREE.DoubleSide}));
    wedge.scale.y=.37;wedge.position.y=2.12;umbrella.add(wedge);
  }
  z.group.add(cylF(42,39.5,.083,1.56,0x98673e,.99));
  soft(z,42,39.5,2.54,.44,.44,.13,0xffc34c);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2,x=42+2.93*Math.cos(a),y=39.5+2.93*Math.sin(a);
    z.group.add(cylF(x,y,.19,.4,0xc3966b,.22));soft(z,x,y,.65,1.52,1.52,.16,paint[i]);
  }
  for(const x of [14,46]){
    const win=panel(z,x,45,x+(x===14?8:10),45,-1,1,2.6,new THREE.MeshStandardMaterial({color:0x93c5ce,roughness:.25}),.32);
    const w=win.geometry.parameters.width;
    for(let i=0;i<=4;i++){
      const bar=new THREE.Mesh(new THREE.BoxGeometry(.04,1.6,.04),mat(0x44454e));bar.position.set(w*(i/4-.5),0,.025);win.add(bar);
    }
    for(const y of [-.79,.35,.79]){
      const bar=new THREE.Mesh(new THREE.BoxGeometry(w,.04,.04),mat(0x44454e));bar.position.set(0,y,.03);win.add(bar);
    }
  }
}
function legacyKitchen(z) {
  z.group.add(boxF(20.2, 0.2, 35, 2.2, 0.86, 0xfbfaf7, 0.04, 0.5));                 // base cabinets
  z.group.add(boxF(20.2, 0.3, 35, 2.0, 0.04, 0xe4dccf, 0, 0.6));                     // toe kick
  z.group.add(boxF(20.1, 0.2, 35, 2.35, 0.06, 0xf6f3ee, 0.9, 0.25));                 // counter
  cabinetRun(z, 20.3, 26.4, 2.2, 0.06, 0.82, 4); cabinetRun(z, 30.1, 34.9, 2.2, 0.06, 0.82, 3);
  z.group.add(boxF(26.5, 0.5, 30, 1.9, 0.02, 0x1d1d22, 0.96, 0.2));                  // cooktop
  cabinetRun(z,26.4,30.1,2.2,.06,.82,2);
  z.group.add(boxF(20.2, 0.2, 33, 1.3, 0.78, 0xfbfaf7, 1.52, 0.5));                  // uppers
  cabinetRun(z, 20.3, 32.9, 1.3, 1.52, 0.76, 6, 1, 'bottom');
  [22, 25, 28, 31].forEach(x => { const pk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe6b8, emissiveIntensity: 1.2 })); pk.position.copy(W(x, 1.0, 1.51)); z.group.add(pk); });
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(12 * FT, 0.6), new THREE.MeshStandardMaterial({ map: tileTex("#e3dfd9","#c1bdb5"), roughness: 0.4 })); bs.material.map.repeat.set(4, .6);
  bs.position.copy(W(27, 0.3, 1.22)); z.group.add(bs);                                 // lilac hex backsplash
  // tall column with stacked dark ovens
  z.group.add(boxF(35, 0.2, 37.2, 2.2, 2.32, 0xfbfaf7, 0, 0.5));
  [0.55, 1.15].forEach(y => { z.group.add(boxF(35.25, 2.2, 36.95, 2.27, 0.52, 0x24252b, y, 0.3)); z.group.add(boxF(35.5, 2.27, 36.7, 2.29, 0.28, 0x3a3d46, y + 0.08, 0.15)); const hd = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.3, 4, 8), new THREE.MeshStandardMaterial({ color: 0xc9cdd4, metalness: 0.8, roughness: 0.3 })); hd.rotation.z = Math.PI / 2; hd.position.copy(W(36.1, 2.36, y + 0.46)); z.group.add(hd); });
  cabinetRun(z, 35.1, 37.1, 2.2, 0.05, 0.45, 1); cabinetRun(z, 35.1, 37.1, 2.2, 1.75, 0.55, 1, 1, 'bottom');
  z.obstacles.push([20.2 * FT, 0, 37.2 * FT, 2.4 * FT]);
  // cutting board + canister on the counter
  const cb = boxF(32.6, 0.35, 33.6, 0.45, 0.42, 0xc99b6a, 0.96, 0.6); cb.rotation.x = -0.12; z.group.add(cb); z.group.add(cylF(34.2, 0.9, 0.3, 0.22, 0xf1ece4, 0.96));
  // island with waterfall ends + black sink and gooseneck faucet
  z.group.add(boxF(23, 8.5, 34, 11, 0.9, 0xfbfaf7, 0, 0.45));
  z.group.add(boxF(22.85, 8.35, 34.15, 11.15, 0.07, 0xf6f3ee, 0.9, 0.25));
  z.group.add(boxF(22.85, 8.35, 23.05, 11.15, 0.9, 0xf6f3ee, 0, 0.25)); z.group.add(boxF(33.95, 8.35, 34.15, 11.15, 0.9, 0xf6f3ee, 0, 0.25));
  cabinetRun(z, 23.2, 33.8, 11, 0.06, 0.8, 5);
  z.group.add(boxF(27, 9, 29.5, 10.5, 0.03, 0x15151a, 0.95, 0.3));
  const fq = new THREE.Group(); fq.position.copy(W(28.25, 8.8, 0.97));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.32, 12), pullMat); stem.position.y = 0.16; fq.add(stem);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 8, 20, Math.PI), pullMat); arc.position.set(0, 0.32, 0.09); arc.rotation.y = Math.PI / 2; fq.add(arc);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.08, 10), pullMat); spout.position.set(0, 0.28, 0.18); fq.add(spout);
  z.group.add(fq);
  z.obstacles.push([22.85 * FT, 8.35 * FT, 34.15 * FT, 11.15 * FT]);
  // little white spot pendants over the island
  [25.5, 28.5, 31.5].forEach(x => { const g = new THREE.Group(); g.position.copy(W(x, 9.75)); const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 6), mat(0x222222)); cord.position.y = 2.25; g.add(cord); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 0.35 })); sh.position.y = 1.95; g.add(sh); z.group.add(g); });
}
function stairRail(z, y) {
  const g = new THREE.Group(), blk = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.4, metalness: 0.3 });
  const x0 = 37.4, x1 = 49.6, h0 = 0.12, h1 = 0.12 + 7 * 0.12, rail = 0.9;
  const A = W(x0, y, h0 + rail), B = W(x1, y, h1 + rail), len = A.distanceTo(B);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 10), blk); top.position.copy(A).add(B).multiplyScalar(0.5); top.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); g.add(top);
  for (let i = 0; i <= 16; i++) { const t = i / 16, x = x0 + (x1 - x0) * t, base = 0.12 + Math.min(7, Math.floor((x - 37) / 1.55)) * 0.12; const hgt = h0 + (h1 - h0) * t + rail - base; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, hgt, 6), blk); b.position.copy(W(x, y, base + hgt / 2)); g.add(b); }
  [x0, x1].forEach((x, i) => { const hb = (i ? h1 : h0) + rail; const pst = new THREE.Mesh(new THREE.BoxGeometry(0.05, hb, 0.05), blk); pst.position.copy(W(x, y, hb / 2)); g.add(pst); });
  z.group.add(g);
}

/* ---------- the art room ---------- */
const KIDART = {}; function kidArt(n) { if (!KIDART[n]) { const t = texLoader.load('art/' + n + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; KIDART[n] = t; } return KIDART[n]; }
function artRoom(z) {
  studioDetails(z);
  const C = [0xff818c, 0xffac64, 0xffd35a, 0x78d5b2, 0x6ac6f3, 0xab90ee, 0xf89ace];
  // rainbow rug
  { const t = canvasTex(512, 512, (g, w) => { const cols = ['#ef5b5b', '#ffa53a', '#ffd25b', '#6cc96a', '#4a9be8', '#9b6ae0', '#fff6e6']; cols.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(w / 2, w / 2, w / 2 * (1 - i / 7.4), 0, 7); g.fill(); }); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; for (let r = 20; r < w / 2; r += 18) { g.beginPath(); g.arc(w / 2, w / 2, r, 0, 7); g.stroke(); } });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(6.2 * FT, 64), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })); rug.rotation.x = -Math.PI / 2; rug.position.copy(W(15, 31, 0.008)); rug.receiveShadow = true; z.group.add(rug); }
  // paint splats on the floor by the easel
  [[3.2, 24.6, 0], [8.4, 24.2, 3], [5.2, 26.2, 4], [9.6, 25.6, 5], [2.4, 26.6, 2]].forEach(([x, y, c]) => { const m = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.12, 0.2), 14), new THREE.MeshStandardMaterial({ color: C[c], roughness: 0.4 })); m.rotation.x = -Math.PI / 2; m.position.copy(W(x, y, 0.011)); m.scale.set(1, rnd(0.6, 1), 1); z.group.add(m); });
  // craft table: painty top, colourful legs, paint pots, brush jar, paper
  { const top = canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#f7f1e6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { g.fillStyle = ['#ef5b5b', '#ffa53a', '#ffd25b', '#6cc96a', '#4a9be8', '#9b6ae0', '#f58ac0'][i % 7]; g.globalAlpha = 0.75; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(2, 9), rnd(2, 7), Math.random() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; });
    const tm = new THREE.Mesh(new RoundedBoxGeometry(12*FT,.075,3*FT,3,.034), [mat(0xe8dfcf), mat(0xe8dfcf), new THREE.MeshStandardMaterial({ map: top, roughness: 0.6 }), mat(0xe8dfcf), mat(0xe8dfcf), mat(0xe8dfcf)]);
    tm.position.copy(W(15, 31, 0.66)); tm.castShadow = tm.receiveShadow = true; z.group.add(tm);
    [[9.4, 29.8], [20.6, 29.8], [9.4, 32.2], [20.6, 32.2]].forEach(([x, y], i) => z.group.add(cylF(x, y, 0.22, 0.63, C[[0, 2, 4, 3][i]])));
    z.obstacles.push([9 * FT, 29.5 * FT, 21 * FT, 32.5 * FT]);
    [[11, 30.4], [12, 30.6], [13, 30.3], [17.6, 31.8], [18.6, 31.6], [19.6, 31.9]].forEach(([x, y], i) => { z.group.add(cylF(x, y, 0.28, 0.14, 0xffffff, 0.69)); z.group.add(cylF(x, y, 0.24, 0.02, C[i], 0.83)); });
    z.group.add(cylF(15.4, 30.4, 0.3, 0.2, 0x9fd6f0, 0.69)); [[-0.1, 0x8a5a33], [0.08, 0xd8b088], [0, 0xef5b5b]].forEach(([d, c], i) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), mat(c)); b.position.copy(W(15.4 + d * 3, 30.4, 0.98)); b.rotation.z = (i - 1) * 0.2; z.group.add(b); });
    [[13.5, 31.6, 0.2], [16.5, 31.2, -0.3]].forEach(([x, y, r]) => { const pp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.006, 0.22), mat(0xffffff)); pp.position.copy(W(x, y, 0.695)); pp.rotation.y = r; z.group.add(pp); });
    [11, 15, 19].forEach((x, i) => { z.group.add(cylF(x, 34, 0.7, 0.44, [0xef5b5b, 0xffd25b, 0x4a9be8][i])); z.group.add(cylF(x, 34, 0.75, 0.06, 0xffffff, 0.44)); });
    [11.5, 18.5].forEach((x, i) => { z.group.add(cylF(x, 28, 0.7, 0.44, [0x6cc96a, 0x9b6ae0][i])); z.group.add(cylF(x, 28, 0.75, 0.06, 0xffffff, 0.44)); });
  }
  // cubby shelf with colourful bins on the west wall
  { z.group.add(boxF(0.2, 26, 1.9, 36, 1.35, 0xffffff, 0, 0.6)); z.obstacles.push([0, 26 * FT, 2 * FT, 36 * FT]);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const y0 = 26.4 + k * 2.4; const bin=new THREE.Mesh(new RoundedBoxGeometry(.34,.32,.625,2,.038),mat(C[(r*4+k)%7]));bin.position.copy(W(1.57,y0+1,.25+r*.43));z.group.add(bin);soft(z,2.14,y0+1,.30+r*.43,.12,.56,.055,0xfff7e9); }
    [27.5, 31, 34.5].forEach((y, i) => { z.group.add(cylF(1.1, y, 0.3, 0.22, 0xffffff, 1.35)); for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), mat(C[(i + k) % 7])); c.position.copy(W(1.05 + (k % 2) * 0.12, y - 0.06 + (k >> 1) * 0.12, 1.62)); z.group.add(c); } });
  }
  // easel with Adrian's sunflower painting, palette and a little paint tray
  { const ex = 5.75, ey = 22.2;
    const leg = (dx, dz, rx, rz) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.75, 0.05), mat(0xc99b6a)); l.position.copy(W(ex + dx, ey + dz, 0.85)); l.rotation.set(rx, 0, rz); l.castShadow = true; z.group.add(l); };
    leg(-1.1, 0.25, 0.08, 0.1); leg(1.1, 0.25, 0.08, -0.1); leg(0, -1.6, -0.35, 0);
    const cv = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.98, 0.035), [mat(0xffffff), mat(0xffffff), mat(0xffffff), mat(0xffffff), new THREE.MeshStandardMaterial({ map: kidArt('kid4'), roughness: 0.75 }), mat(0xffffff)]);
    cv.position.copy(W(ex, ey + 0.45, 1.22)); cv.rotation.x = -0.08; cv.castShadow = true; z.group.add(cv);
    z.group.add(boxF(ex - 1.5, ey + 0.35, ex + 1.5, ey + 0.75, 0.05, 0xc99b6a, 0.68));
    [-0.9, -0.3, 0.3, 0.9].forEach((d, i) => z.group.add(cylF(ex + d, ey + 0.55, 0.12, 0.06, C[i * 2 % 7], 0.73)));
    z.obstacles.push([(ex - 2) * FT, (ey - 2) * FT, (ex + 2) * FT, (ey + 1) * FT]);
    const pal = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.015, 24), mat(0xd8b088)); pal.scale.z = 0.7; pal.position.copy(W(8.6, 23.6, 0.69)); z.group.add(pal);
    z.group.add(boxF(8, 23, 9.4, 24.2, 0.68, 0xffffff, 0, 0.6)); z.obstacles.push([7.8 * FT, 22.8 * FT, 9.6 * FT, 24.4 * FT]);
    [[-0.1, 0.05, 0], [0.08, -0.04, 2], [0.0, 0.1, 4], [-0.08, -0.08, 5]].forEach(([dx, dz, c]) => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(C[c])); d.position.copy(W(8.6, 23.6, 0.7)); d.position.x += dx; d.position.z += dz; z.group.add(d); });
  }
  // gallery wall: Adrian's drawings in colourful frames
  const framed = (x1, y1, x2, y2, side, h0, h1, img, fc) => { panel(z, x1, y1, x2, y2, side, h0 - 0.05, h1 + 0.05, mat(fc, 0.6), 0.3); const painting=panel(z, x1 + (y1 === y2 ? 0.15 : 0), y1 + (y1 === y2 ? 0 : 0.15), x2 - (y1 === y2 ? 0.15 : 0), y2 - (y1 === y2 ? 0 : 0.15), side, h0, h1, new THREE.MeshStandardMaterial({ map: kidArt(img), roughness: 0.85 }), 0.31); if(img==='kid2')z.gallery=painting; };
  framed(16.8, 25, 21, 25, 1, 0.95, 1.9, 'kid1', 0xef5b5b);
  framed(22.2, 25, 26.4, 25, 1, 1.05, 2.0, 'kid2', 0x4a9be8);
  framed(27.4, 25, 31, 25, 1, 0.95, 1.85, 'kid3', 0x6cc96a);
  // clothesline of little drawings + bunting in the easel nook
  { const kinds = ['sun', 'rocket', 'boat', 'abc', 'blobs'];
    kinds.forEach((k, i) => artAt(z, 1.2 + i * 2.9, 20, 3.4 + i * 2.9, 20, 1, 1.55, 2.1, k, C[i]));
    for (let i = 0; i < 14; i++) { const tri = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 3), mat(C[i % 7], 0.7)); tri.rotation.x = Math.PI; tri.position.copy(W(0.8 + i * 1.08, 20.35, 2.32 - Math.sin(i / 13 * Math.PI) * 0.12)); tri.scale.z = 0.2; z.group.add(tri); }
  }
  spot(z, 'paint', 5.8, 25.4); spot(z, 'mix', 15, 27.6);
}

// a chunky retro TV + console on the playroom's west wall (Eraldi's gaming corner)
function playroomTV(z) {
  z.group.add(boxF(0.3, 10.3, 2.4, 14.7, 0.48, 0xc99b6a, 0, 0.7));
  z.group.add(boxF(0.45, 10.9, 2.0, 14.1, 0.78, 0x2b2d33, 0.48, 0.5));
  const t = canvasTex(256, 176, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1030'); gr.addColorStop(1, '#3a1c5e'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.6})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#f2a33a'; g.beginPath(); g.arc(196, 54, 26, 0, 7); g.fill(); g.strokeStyle = '#ffe2a8'; g.lineWidth = 4; g.beginPath(); g.ellipse(196, 54, 40, 9, -0.3, 0, 7); g.stroke();
    g.fillStyle = '#e8eef5'; g.beginPath(); g.moveTo(60, 120); g.lineTo(118, 96); g.lineTo(96, 126); g.lineTo(118, 140); g.closePath(); g.fill(); g.fillStyle = '#e5484d'; g.fillRect(58, 116, 16, 8); g.fillStyle = '#58c7ff'; g.fillRect(92, 108, 12, 7);
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.7 * FT, 0.56), new THREE.MeshBasicMaterial({ map: t })); scr.rotation.y = Math.PI / 2; scr.position.copy(W(2.03, 12.5, 0.87)); z.group.add(scr);
  z.group.add(boxF(2.7, 11.8, 3.7, 13.2, 0.09, 0xb9bcc4, 0, 0.5)); z.group.add(boxF(2.95, 12.2, 3.45, 12.8, 0.03, 0x5b5f6b, 0.09, 0.5));
  z.obstacles.push([0, 10.1 * FT, 2.6 * FT, 14.9 * FT]);
}

/* ---------------- FLOOR 1 ---------------- */
function playroomFurniture(z) {
  // Coordinates follow the floor plan in feet, heights are in metres.
  const wood = 0xd6a374, yellow = 0xf1bd38;
  function cushion(x,y,h,w,d,t,color) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1,24,16),mat(color));
    m.scale.set(w*FT/2,t/2,d*FT/2); m.position.copy(W(x,y,h));
    z.group.add(shadowy(m));
  }
  for (const [x,c] of [[2.15,0x4f9e48],[4.45,0xfff9ed]]) {
    z.group.add(boxF(x-1.13,0.63,x+1.13,3,0.59,c));
    z.group.add(boxF(x-1.15,0.6,x+1.15,3.04,0.055,0xfff9ed,0.59));
    z.group.add(boxF(x-0.32,3,x+0.32,3.03,0.065,0x44372f,0.525));
  }
  for (const side of [-1,1]) {
    for (const end of [-1,1]) {
      z.group.add(cylF(17.65+side*.73,7.15+end*.68,.09,.22,wood));
      z.group.add(cylF(13+side*.39,8+end*.39,.075,.30,wood));
    }
    cushion(17.65+side*.91,7.13,.375,.49,1.95,.37,yellow);
  }
  cushion(17.65,7.16,.255,2.3,2.18,.23,yellow);
  cushion(17.65,6.34,.47,2.18,.71,.56,yellow);
  cushion(13,8,.32,1.48,1.48,.14,0x87a9c7);
}

// Living-room furnishings are in floor-plan feet. Attach fabric and glass to
// each wall so the game's cutaway camera hides them with the wall.
function loungeEntry(z){
  // White paneled door at the back of the entry.
  const door=canvasTex(320,680,g=>{
    g.fillStyle='#f1dfcc';g.fillRect(0,0,320,680);
    for(const x of [27,170]){
      g.strokeStyle='#cbb198';g.lineWidth=7;g.strokeRect(x,436,121,211);
      g.strokeStyle='#fff4de';g.strokeRect(x+6,442,109,199);
    }
    g.beginPath();g.ellipse(160,198,87,152,0,0,7);g.fillStyle='#fffbdc';g.fill();
    g.strokeStyle='#d6bda0';g.lineWidth=12;g.stroke();
    g.fillStyle='#483329';g.fillRect(257,318,25,64);
  });
  // The existing portal stays at the threshold. The entry beyond is scenery.
  const jamb=z.walls.find(w=>!w.header && Math.abs(w.a.x-35.8*FT)<.001 && Math.abs(w.a.z-38*FT)<.001).mesh;
  const trim=0xf4ebdf;
  for(const x of [32.4,35.9]) jamb.attach(boxF(x-.10,38,x+.10,40.15,2.5,trim));
  jamb.attach(boxF(32.3,40.12,36,40.32,2.5,trim));
  jamb.attach(boxF(32.3,37.98,36,40.32,.065,0xdab58c,-.062));
  jamb.attach(boxF(32.3,38,36,40.2,.35,trim,2.15));
  const leaf=new THREE.Group();leaf.position.copy(W(34.15,39.58,1.05));
  const face=new THREE.Mesh(new THREE.PlaneGeometry(.94,2.1),new THREE.MeshStandardMaterial({map:door,emissive:0x493827}));
  face.rotation.y=Math.PI;leaf.add(face);
  const knob=new THREE.Mesh(new THREE.SphereGeometry(.04,16,10),mat(0x342921));
  knob.position.set(-.36,-.15,-.04);leaf.add(knob);jamb.attach(leaf);
  // Sloping plaster return from the tall window wall to the flat hall ceiling.
  const outline=new THREE.Shape();
  outline.moveTo(35.8*FT,2.48);outline.lineTo(50*FT,2.48);
  outline.lineTo(50*FT,3.72);outline.lineTo(46.8*FT,4.03);
  outline.lineTo(36.4*FT,2.55);outline.closePath();
  const peak=new THREE.Mesh(new THREE.ExtrudeGeometry(outline,{depth:.137,bevelEnabled:false}),mat(0xfbfaf7));
  peak.position.z=38*FT-.0685;jamb.attach(peak);
  const side=z.walls.find(w=>!w.header && Math.abs(w.a.x-50*FT)<.001 && Math.abs(w.b.x-50*FT)<.001).mesh;
  for(const wallMesh of [side,jamb]){
    for(const child of wallMesh.children) if(child.geometry?.type==='CylinderGeometry') child.visible=false;
  }
  side.attach(boxF(49.775,15.4,50.225,38,1.22,0xfbfaf7,2.5));
  // Slim brass reading lamp and opal globe by the small window.
  z.group.add(cylF(43.4,37,.43,.032,0x9c7843),cylF(43.4,37,.032,1.42,0xb58a4c));
  const arm=cylF(43.02,37,.032,.24,0xb58a4c,1.29);arm.rotation.z=Math.PI/2;z.group.add(arm);
  const orb=new THREE.Mesh(new THREE.SphereGeometry(.135,24,16),new THREE.MeshStandardMaterial({color:0xffefcc,emissive:0xffc36a,emissiveIntensity:.8}));
  orb.position.copy(W(42.7,37,1.55));z.group.add(orb);

}
function littleTown(day=1){
  return canvasTex(640,420,g=>{
    g.fillStyle=day?'#becf5c':'#263955';g.fillRect(0,0,640,420);
    g.beginPath();g.moveTo(148,72);g.bezierCurveTo(304,31,270,192,441,99);
    g.bezierCurveTo(627,0,675,389,454,349);g.bezierCurveTo(257,325,371,205,189,317);
    g.bezierCurveTo(4,425,-15,85,148,72);g.closePath();
    for(const [w,c] of [[75,'#fff6dc'],[61,'#cdc6b8'],[4,'white']]){
      g.strokeStyle=c;g.lineWidth=w;if(w===4)g.setLineDash([14,12]);g.stroke()
    }
    g.setLineDash([]);
    for(const [x,y,c] of [[155,180,'#e58750'],[495,212,'#568ea7'],[278,349,'#efa735']]){
      g.fillStyle='#fff6df';g.fillRect(x-24,y,48,37);g.fillStyle=c;
      g.beginPath();g.moveTo(x-32,y);g.lineTo(x,y-24);g.lineTo(x+32,y);g.fill();g.fillRect(x-7,y+15,14,22);
      for(const dx of [-53,50]){g.fillStyle='#759646';g.beginPath();g.arc(x+dx,y+6,15,0,7);g.fill()}
    }
  });
}
function loungeWindows(z) {
  const glass = canvasTex(128,256,g=>{
    const sky=g.createLinearGradient(0,0,0,256);
    sky.addColorStop(0,'#fff1c9');sky.addColorStop(.6,'#fffef2');sky.addColorStop(1,'#ffe6b6');
    g.fillStyle=sky;g.fillRect(0,0,128,256);
    g.strokeStyle='#e0c8a9';g.lineWidth=6;g.strokeRect(0,0,128,256);
    g.fillStyle='#ebd5b6';g.fillRect(0,106,128,5);
  });
  function windowBay(east,c,w,drape=true) {
    const a=c-w/2,b=c+w/2;
    const p=panel(z,...(east?[50,a,50,b]:[a,38,b,38]),-1,.31,east?3.44:1.94,
      new THREE.MeshBasicMaterial({map:glass,toneMapped:false}),.265);
    if(!drape)return;
    const fabric=new THREE.Group();p.add(fabric);fabric.position.y=.015;fabric.scale.y=1.50;
    const bar=new THREE.Mesh(new THREE.CylinderGeometry(.024,.024,(w+1)*FT,16),mat(0xc69e74));
    bar.rotation.z=Math.PI/2;bar.position.set(0,1.035,.092);fabric.add(bar);
    for(const side of [-1,1]){
      const cloth=new THREE.PlaneGeometry(1,1,60,8),v=cloth.attributes.position;
      for(let i=0;i<v.count;i++){
        const u=v.getX(i)+.5, t=.5-v.getY(i), wave=Math.sin(10*Math.PI*u+.24*t);
        v.setXYZ(i,side*(w*.38*FT)+(u-.5)*w*FT*(.34+.11*t),1.08-t*2.31+.009*wave,.105+.030*wave+.035*t*t);
      }
      cloth.computeVertexNormals();
      const linen=new THREE.Mesh(cloth,new THREE.MeshStandardMaterial({color:0xfff1d9,roughness:1,side:THREE.DoubleSide,emissive:0x584328,transparent:true,opacity:.88}));
      fabric.add(linen);
    }
  }
  windowBay(true,22.65,3.05);windowBay(true,33.85,3.1);
  windowBay(false,46.75,3.35,false);
  const print=canvasTex(512,512,g=>{
    g.fillStyle='#cdb397';g.fillRect(0,0,512,512);
    const dark='#30261f',ivory='#f7ead0';
    function circle(x,y,r,c){g.beginPath();g.arc(x,y,r,0,7);g.fillStyle=c;g.fill()}
    circle(205,0,132,dark);circle(493,162,172,dark);
    circle(150,329,154,ivory);
    g.save();g.clip();g.fillStyle=dark;g.fillRect(205,120,112,209);g.restore();
    circle(510,530,165,ivory);
    g.strokeStyle=dark;g.lineWidth=19;g.strokeRect(0,0,512,512);
  });
  panel(z,50,26.55,50,29.85,-1,1.04,2.39,new THREE.MeshStandardMaterial({map:print}),.34);
}
function loungeFloor(z){
  const floor=oak(z,31.5,20,50,38);
  floor.material.color.set(0xffdfbf);
  const rug=canvasTex(1080,720,(g,w,h)=>{
    g.fillStyle='#f5e6c7';g.fillRect(0,0,w,h);
    g.save();g.translate(w/2,h/2);g.rotate(Math.PI/4);g.fillStyle='#96986c';
    for(let x=-5;x<=5;x++)for(let y=-5;y<=5;y++)if((x+y)%2===0)g.fillRect(x*174,y*174,174,174);
    g.restore();g.strokeStyle='#d4bd94';g.lineWidth=9;g.strokeRect(0,0,w,h);
    for(let i=0;i<48000;i++){g.fillStyle=i%2?'#ffffff25':'#48312119';g.fillRect(Math.random()*w,Math.random()*h,2,1)}
  });
  floorRect(z,35.5,25.5,46.5,32.5,null,rug,.009);
  const shade=canvasTex(128,128,g=>{
    const grad=g.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0,'#482614bb');grad.addColorStop(.52,'#51290757');grad.addColorStop(1,'#65351000');
    g.fillStyle=grad;g.fillRect(0,0,128,128);
  });
  for(const [x,y,w,d] of [[41,23.6,12.3,4.6],[44.6,24.9,3.3,4],[35.6,28.6,4,4],[46.6,28.6,4,4],[40.6,33.2,2.6,2.6],[42.6,33.6,2.6,2.6],[41,28.2,4,3],[48.6,36.6,3,3]]){
    const m=floorRect(z,x-w/2,y-d/2,x+w/2,y+d/2,null,shade,.014);
    m.material=new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false});
  }
}

function buildFloor1() {
  const z = newZone('floor1', [0, 0, 50, 38]);
  floorRect(z, -6, -6, 56, 44, 0xe9dfcf, null, -0.01);
  // A small repeating swatch keeps the pile fine across the full playroom.
  const pile = canvasTex(384, 384, g => {
    g.fillStyle = '#f6eee1'; g.fillRect(0,0,384,384);
    let seed = 77;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    g.lineCap = 'round'; g.lineWidth = 1.7;
    for (let i=0; i<30000; i++) {
      const x=rand()*384, y=rand()*384;
      g.strokeStyle = i%2 ? '#ae947b42' : '#fffdf6bb';
      g.beginPath(); g.moveTo(x,y); g.lineTo(x+rand()*6-3,y+rand()*5); g.stroke();
    }
  });
  pile.wrapS = pile.wrapT = THREE.RepeatWrapping; pile.repeat.set(5,5);
  const carpet = floorRect(z, 0, 0, 19.5, 20, null, pile);
  carpet.material.bumpMap = pile; carpet.material.bumpScale = 0.012;
  oak(z, 19.5, 0, 50, 20);                                // kitchen, dining, hall
  const lt = tileTex('#ece8e1', '#d8d2c8'); lt.repeat.set(3, 2); floorRect(z, 16, 20, 31.5, 25, null, lt);
  oak(z, 0, 20, 16, 25); oak(z, 0, 25, 31.5, 38);          // art room
  loungeFloor(z);
  floorRect(z, 32.4, 21.6, 36.5, 27.1, null, littleTown(), 0.008); // kids road rug
  // walls
  wall(z, 0, 0, 50, 0, [[37.6, 41]]);
  wall(z, 0, 0, 0, 38);
  wall(z, 0, 38, 50, 38, [[32.5, 35.8]]);
  wall(z, 50, 0, 50, 38);
  wall(z, 19.5, 0, 19.5, 13.6);
  wall(z, 0, 20, 16, 20);
  wall(z, 16, 20, 31.5, 20, [[17.6, 20.8], [26.5, 29]]);
  wall(z, 16, 20, 16, 25); wall(z, 25, 20, 25, 25); wall(z, 16, 25, 31.5, 25, [[16.5, 16.6]]);
  wall(z, 31.5, 20, 31.5, 38, [[29.5, 33]]);
  // Paint on a single surface so the cropped circles overlap without flicker.
  const mural = canvasTex(1140, 480, g => {
    g.fillStyle='#859cae'; g.fillRect(0,0,1140,480);
    g.fillStyle='#f5e9df'; g.fillRect(370,0,770,480);
    g.fillStyle='#f6da73'; g.fillRect(807,0,190,480);
    function disc(x,y,r,c) {
      g.fillStyle=c; g.beginPath(); g.arc(x,y,r,0,2*Math.PI); g.fill();
    }
    disc(445,300,234,'#aab18b');
    disc(1156,87,186,'#e9614b');
    disc(990,166,122,'#a5ac7ccc');
    g.save(); g.clip(); disc(1156,87,186,'#ee9f4e'); g.restore();
  });
  panel(z,0.23,0,19.27,0,1,0.09,2.5,new THREE.MeshStandardMaterial({map:mural,roughness:1}),0.24);
  panel(z,0,0.23,0,19.77,1,0.09,2.5,mat(0x859cae),0.24);
  // Kitchen and dining share the existing floor plan and doorway.
  buildKitchen(z); diningDetails(z);
  // dining: marble table, boucle chairs, black globe chandelier
  if (MODELS.dtable) {
    prop(z, 'dtable', 45, 7.5, 0.76, 0, 0);
    // The original texture bakes black legs into the upholstery. Use one
    // continuous boucle finish across the seat, frame and legs instead.
    const boucle=canvasTex(512,512,g=>{
      g.fillStyle='#eeeeee';g.fillRect(0,0,512,512);
      let seed=149;
      const rand=()=> (seed=seed*16807%2147483647)/2147483647;
      for(let i=0;i<38000;i++){
        g.fillStyle=i%2?'#ffffff':'#bcbcbc';
        g.fillRect(rand()*512,rand()*512,1.5,1.5);
      }
    });
    for(const [x,y,r,color] of [[45,3.7,0,0x252326],[48.9,7.5,-Math.PI/2,0xffffff],
      [45,11.3,Math.PI,0x835239],[41.1,7.5,Math.PI/2,0xffffff]]){
      const chair=prop(z,'dchair',x,y,.82,r,0);
      chair?.traverse(m=>{
        if(!m.isMesh)return;
        m.material=m.material.clone();
        Object.assign(m.material,{map:null,bumpMap:boucle,bumpScale:.003,roughness:.94,metalness:0});
        m.material.color.set(color);
      });
    }
  } else {
    z.group.add(cylF(45, 7.5, 2.3, 0.05, 0xf4f2ee, 0.74, 32)); z.group.add(cylF(45, 7.5, 0.5, 0.74, 0x222222));
  }
  z.obstacles.push([41.2 * FT, 3.6 * FT, 49 * FT, 11.4 * FT]);
  if (MODELS.chandelier) {
    const cl=prop(z,'chandelier',45,7.5,.88,0,0);cl.position.y=1.6;
    cl.traverse(o=>{if(o.isMesh)o.castShadow=false});
  }
  if (MODELS.lounge) z.group.add(shadowy(MODELS.lounge.clone(true)));
  else {
  // stairs (rising east): oak treads + black metal railing with balusters (like the living-room reference)
  for (let i = 0; i < 8; i++) { z.group.add(boxF(37 + i * 1.55, 15.6, 38.6 + i * 1.55, 19.6, 0.12 + i * 0.12, 0xf3eee6, 0, 0.7)); z.group.add(boxF(37 + i * 1.55, 15.6, 38.6 + i * 1.55, 19.75, 0.06, 0xd8b88e, 0.12 + i * 0.12 - 0.03, 0.6)); }
  stairRail(z, 19.85); stairRail(z, 15.35);
  }
  z.obstacles.push([38.8 * FT, 15.3 * FT, 50 * FT, 19.9 * FT]);
  // living room
  const couch=prop(z,'soderhamn',41,24.14,.86,0,0);
  if(couch){
    couch.name='Linen sofa';
    z.obstacles.push([36.7*FT,22.45*FT,45.3*FT,24.75*FT],[43*FT,24.75*FT,45.3*FT,25.85*FT]);
  }
  prop(z, 'boucle', 35.6, 28.6, 0.78, 0.9);
  prop(z, 'boucle', 46.6, 28.6, 0.78, -0.9);
  const ted = prop(z, 'teddy', 46.7, 28.9, 0.72, -0.9, 0); if (ted) ted.position.y = 0.32;
  prop(z, 'pouf', 40.6, 33.2, 0.5, 0); prop(z, 'pouf', 42.6, 33.6, 0.42, 0.6);
  prop(z, 'fig', 48.6, 36.6, 1.9, 0);
  if (!MODELS.lounge) z.group.add(boxF(39.6, 27.3, 42.4, 29.1, 0.42, 0xe8eef0, 0, 0.2));
  z.obstacles.push([39.6 * FT, 27.3 * FT, 42.4 * FT, 29.1 * FT]);
  loungeWindows(z); loungeEntry(z);
  // front door
  decal(z, 31.6, 38, 32.4, 38, 0xffffff, 0, 2.1, 'rect', -1);
  // playroom
  z.obstacles.push([3.1*FT,6.3*FT,4.9*FT,8.1*FT]);
  soft(z,4,7.2,.12,2.4,2.4,.22,0x272d28);
  const bag=cylF(3.8,7.2,.59,1.02,0x91b24c,.18);bag.rotation.z=.13;z.group.add(bag);
  soft(z,3.58,7.2,1.18,1.18,1.18,.23,0x91b24c);
  playroomTV(z); spot(z, 'tv', 5.2, 12.5);
  prop(z, 'piano', 9.5, 2.6, 1.0, 0);
  prop(z, 'easel', 15.5, 3, 1.05, -0.3);
  playroomFurniture(z);
  z.obstacles.push([1 * FT, 0.4 * FT, 5.6 * FT, 3.1 * FT]);
  z.obstacles.push([16.5 * FT, 6 * FT, 18.8 * FT, 8.3 * FT]);
  for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), mat(pick([0xef6b5b, 0x5bb6ef, 0xffd25b, 0x8bd36b, 0xffffff]), 0.4)); b.position.copy(W(rnd(2, 18), rnd(6, 18), 0.06)); b.castShadow = true; z.group.add(b); }
  // laundry + powder
  prop(z, 'washer', 21.6, 23.6, 0.95, 0);
  z.group.add(boxF(29,20.6,31,22.2,.76,0x946043),boxF(28.94,20.58,31.06,22.26,.065,0xffefdc,.76));
  for(const h of [.2,.54]){
    z.group.add(boxF(29.06,22.18,30.94,22.25,.31,0xa6704f,h-.14));
    rod(z,W(29.64,22.31,h),W(30.36,22.31,h),.012,0xc79553);
  }
  soft(z,30,21.6,.842,1.54,1.02,.095,0xfff9ef);
  rod(z,W(30,20.95,.8),W(30,20.95,1.03),.017,0xaa814c);
  rod(z,W(30,20.95,1.03),W(30,21.43,1.03),.017,0xaa814c);
  panel(z,29.18,20,30.82,20,1,1.12,1.88,mat(0xc7dadd),.33);
  z.obstacles.push([29 * FT, 20.4 * FT, 31.2 * FT, 22.4 * FT]);
  z.group.add(cylF(27,21.7,.51,.31,0xfffaf4));
  soft(z,27,21.7,.31,1.49,1.85,.28,0xf9f3e9);soft(z,27,21.73,.441,1.55,1.84,.091,0xffffff);
  z.group.add(boxF(26.29,20.4,27.71,21,.71,0xfffcf9),boxF(26.26,20.38,27.74,21.03,.046,0xffffff,.71)); z.obstacles.push([26 * FT, 20.3 * FT, 28 * FT, 22.6 * FT]);
  // art room (redesigned): rainbow rug, painty craft table, cubby shelf, easel with Adrian's painting, gallery wall
  artRoom(z);
  // hall trash bin
  z.group.add(cylF(25, 17.4, 0.8, 0.6, 0x9aa3ad)); z.group.add(cylF(25, 17.4, 0.85, 0.06, 0x7d8690, 0.6)); z.obstacles.push([24.2 * FT, 16.6 * FT, 25.8 * FT, 18.2 * FT]);
  // high chair for Ethan next to Mama's stove
  prop(z, 'highchair', 32.7, 6.15, 1.0, 0);
  // spots
  spot(z, 'bin', 25, 15.6); spot(z, 'toys', 13, 15); spot(z, 'plants', 37, 34.6); spot(z, 'window', 43, 35.4); spot(z, 'stairs', 37.8, 17.6); spot(z, 'sink', 25.36, 12.35); spot(z, 'catfood', 34, 3.2);
  spot(z, 'bottle', 23, 3.2); spot(z, 'table', 45, 13.2); spot(z, 'rug', 38.5, 31); spot(z, 'laundry', 19.4, 21.4);
  spot(z, 'homework', 15, 34.6); spot(z, 'piano', 9.5, 5.2);
  portal(z, 36.6, 17.6, 'floor2', [23, 12.2], '⬆️', 'Upstairs');
  portal(z, 39.3, 1.4, 'backyard', [39.5, 41.2], '🌳', 'Backyard');
  portal(z, 34.2, 36.8, 'circle', [64, 16], '🚲', 'Outside');
  decorFloor1(z);
  return z;
}

/* ---------------- FLOOR 2 ---------------- */
function buildFloor2() {
  const z = newZone('floor2', [0, 0, 46, 22]);
  floorRect(z, -6, -6, 52, 28, 0xe9dfcf, null, -0.01);
  oak(z, 0, 0, 18, 22);
  const bt = tileTex('#a98272', '#8f6a5c'); bt.repeat.set(3, 3); floorRect(z, 18, 0, 27, 8, null, bt);
  oak(z, 18, 8, 30, 14); oak(z, 20, 14, 30, 22);
  floorRect(z, 30, 0, 46, 11, 0xf1e9dc);
  floorRect(z, 32, 1.5, 44, 9.5, 0xd9dfcf, null, 0.006);  // play mat
  oak(z, 30, 11, 46, 22);
  floorRect(z, 32.5, 14, 41, 18.5, null, littleTown(0), 0.006);
  floorRect(z, 2, 6, 14, 18, 0xe8e1d6, null, 0.006);
  wall(z, 0, 0, 46, 0); wall(z, 0, 0, 0, 22); wall(z, 0, 22, 46, 22); wall(z, 46, 0, 46, 22);
  wall(z, 18, 0, 18, 22, [[9.5, 12.5]]);
  wall(z, 18, 8, 27, 8, [[20, 23]]); wall(z, 27, 0, 27, 8);
  wall(z, 30, 0, 30, 22, [[8.1, 10.7], [11.3, 13.9]]);
  wall(z, 30, 11, 46, 11);
  wall(z, 20, 14, 20, 22); wall(z, 26, 14, 26, 22); wall(z, 26, 14, 30, 14);
  kidsRooms(z);
  // Adrian's green accent wall
  decal(z, 30.25, 11, 35, 11, 0x358363, 0, 2.5, 'rect', 1);
  // stairs down
  for (let i = 0; i < 6; i++) z.group.add(boxF(20.3, 15 + i * 1.15, 25.7, 16.2 + i * 1.15, 0.05, i % 2 ? 0xc99f71 : 0xd8b88e, 0.01));
  // bathroom
  bathDetails(z); z.obstacles.push([18.4 * FT, 0.2 * FT, 23.8 * FT, 3.3 * FT]);
  z.group.add(cylF(25.6, 1.5, 0.85, 0.42, 0xffffff)); z.obstacles.push([24.7 * FT, 0.5 * FT, 26.6 * FT, 2.5 * FT]);
  z.group.add(boxF(25.2, 3.4, 26.8, 7.5, 0.85, 0x6b4430)); z.group.add(boxF(25.2, 3.4, 26.8, 7.5, 0.04, 0xe9e0cf, 0.85)); z.obstacles.push([25.1 * FT, 3.3 * FT, 26.9 * FT, 7.6 * FT]);
  // primary bedroom
  function upholstered(x,y,h,w,d,t,r,c){
    const m=new THREE.Mesh(new RoundedBoxGeometry(w*FT,t,d*FT,3,r),mat(c,1));
    m.position.copy(W(x,y,h));z.group.add(shadowy(m));return m;
  }
  upholstered(6,11,.26,8,8,.46,.085,0xdbbfa9);
  upholstered(6,7.45,.64,8.1,.75,1.18,.105,0xc6ad99);
  for(let i=0;i<7;i++)upholstered(2.55+i*1.15,7.8,.835,1.14,.45,.79,.065,0xe2cebb);
  upholstered(6,11.27,.48,7.93,7.42,.21,.093,0xfff7e5);
  for(const x of [4.22,7.78])upholstered(x,8.97,.665,3.39,1.81,.235,.114,0xfff8eb).rotation.x=.11;
  upholstered(6,12.49,.6,8.16,5.4,.18,.088,0x9ebbb0);
  upholstered(6,10.27,.716,8.18,.92,.118,.058,0xc1d5c4);
  upholstered(6,14.01,.70,8.21,1.21,.067,.032,0xe3b292);
  for(const x of [1.13,10.89])z.group.add(cylF(x,7.74,.74,.38,0xbc8f66),cylF(x,7.74,.81,.06,0xffedde,.38));
  z.obstacles.push([2*FT,7*FT,10*FT,15*FT]);
  z.group.add(boxF(.2,.3,8,2,2.2,0xd9c7b5));
  for(let i=0;i<4;i++){
    const x=1.185+i*1.945;
    upholstered(x,2.04,1.13,1.92,.15,2.10,.02,0xfff7ed);
    const k=x+(i%2?-.64:.64);
    rod(z,W(k,2.21,.85),W(k,2.21,1.3),.013,0xb58247);
  }
  z.obstacles.push([0,0,8.2*FT,2.2*FT]);
  // Ethan's nursery
  prop(z, 'crib', 41, 2.6, 1.1, 0);
  prop(z, 'rockinghorse', 35, 7.5, 0.7, 0.6);
  const mush = cylF(33, 3.3, 0.9, 0.42, 0xf1ece0); z.group.add(mush);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.25 * FT, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf2c230)); cap.position.copy(W(33, 3.3, 0.4)); cap.scale.y = 0.6; shadowy(cap); z.group.add(cap); z.obstacles.push([32 * FT, 2.3 * FT, 34 * FT, 4.3 * FT]);
  // Adrian's room
  prop(z, 'tent', 43.4, 14, 1.6, -0.4);
  prop(z, 'shelf', 31.2, 16, 1.5, Math.PI / 2);
  z.obstacles.push([34.4 * FT, 11.2 * FT, 38.6 * FT, 13.2 * FT]);
  z.obstacles.push([36 * FT, 17.9 * FT, 44.9 * FT, 21.9 * FT]);
  // telescope
  const tg = new THREE.Group(); tg.position.copy(W(45, 17.2));
  [0, 2.1, 4.2].forEach(a => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9), mat(0xb9bec6, 0.4)); l.position.set(Math.cos(a) * 0.15, 0.42, Math.sin(a) * 0.15); l.rotation.z = Math.cos(a) * 0.3; l.rotation.x = -Math.sin(a) * 0.3; tg.add(l); });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.75, 16), mat(0xffffff, 0.4)); tube.position.y = 0.95; tube.rotation.z = 0.9; tg.add(tube); shadowy(tg); z.group.add(tg);z.telescope=tg;
  spot(z, 'teeth', 23.4, 5.4); spot(z, 'bath', 21, 4.4); spot(z, 'bed', 40, 16.6); spot(z, 'books', 33.2, 16); spot(z, 'clothes', 34, 19.5);
  portal(z, 23, 14.6, 'floor1', [34, 16.4], '⬇️', 'Downstairs');
  decorFloor2(z);
  return z;
}

/* ---------------- BACKYARD ---------------- */
function treeCode(z, x, y, h = 5, color) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, h * 0.45, 8), mat(0x7a6252)); tr.position.y = h * 0.22; g.add(tr);
  const s = season();
  const col = color ?? [pick([0xe8913a, 0xd9572b, 0xf0b440]), 0xeef3f6, pick([0x7fc46a, 0x5fae5a])][s];
  if (s === 1 && !color) { const c = new THREE.Mesh(new THREE.SphereGeometry(h * 0.18, 12, 10), mat(0x9a8778)); c.position.y = h * 0.6; c.scale.set(1, 1.1, 1); g.add(c); const sn = new THREE.Mesh(new THREE.SphereGeometry(h * 0.16, 12, 8, 0, 7, 0, 1.2), mat(0xffffff)); sn.position.y = h * 0.66; g.add(sn); }
  else { [[0, 0.62, 0.28], [0.18, 0.5, 0.2], [-0.16, 0.52, 0.21]].forEach(([dx, dy, r]) => { const c = new THREE.Mesh(new THREE.SphereGeometry(h * r, 14, 10), mat(col)); c.position.set(dx * h, dy * h, (Math.random() - 0.5) * 0.4); g.add(c); }); }
  shadowy(g); z.group.add(g); z.obstacles.push([g.position.x - 0.3, g.position.z - 0.3, g.position.x + 0.3, g.position.z + 0.3]);
}
function arbor(z, x, y, h = 3) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const c = new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.31,.04],[.48,.12],[.54,.33],[.46,.56],[.33,.78],[.2,.93],[.09,.985],[0,1]].map(([r,t])=>new THREE.Vector2(r,h*(t-.5))),18), mat(season() === 1 ? 0x3d6b4c : 0x2f7a46)); c.position.y = h / 2; g.add(c);
  if (season() === 1) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.35, h * 0.35, 10), mat(0xffffff)); s.position.y = h * 0.86; g.add(s); }
  shadowy(g); z.group.add(g); z.obstacles.push([g.position.x - 0.5, g.position.z - 0.5, g.position.x + 0.5, g.position.z + 0.5]);
}
function groundColor() { return [0x7fae55, 0xf4f6f8, 0x86c25c][season()]; }
function sprinkle(z, x1, y1, x2, y2, n) {
  const s = season();
  for (let i = 0; i < n; i++) {
    let m;
    if (s === 0) { m = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.06, 0.12), 6), mat(pick([0xe8913a, 0xd9572b, 0xf0b440, 0xb5612a]))); m.rotation.x = -Math.PI / 2; m.position.copy(W(rnd(x1, x2), rnd(y1, y2), 0.015)); }
    else if (s === 1) { m = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.15, 0.4), 10, 6, 0, 7, 0, 1.4), mat(0xffffff)); m.scale.y = 0.35; m.position.copy(W(rnd(x1, x2), rnd(y1, y2), 0)); }
    else { m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(pick([0xffffff, 0xffd25b, 0xf48fb1, 0xb39ddb]))); m.position.copy(W(rnd(x1, x2), rnd(y1, y2), 0.05)); }
    m.receiveShadow = true; z.group.add(m);
  }
}
// the big blue spruce from the reference photos
function blueSpruce(z, x, y, h) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, h * 0.25, 10), mat(0x6b4f3a)); trunk.position.y = h * 0.12; g.add(trunk);
  const tiers = 6, snow = season() === 1;
  for (let i = 0; i < tiers; i++) {
    const r = (1 - i / tiers) * h * 0.3 + 0.18, th = h * 0.26, y0 = h * 0.16 + i * h * 0.135;
    const c = new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.83,.01],[.96,.045],[1,.11],[.96,.18],[.61,.51],[.25,.86],[.12,.97],[0,1]].map(([u,v])=>new THREE.Vector2(r*u,th*(v-.5))),24), mat(i % 2 ? 0x5f8f9c : 0x6a9aa6, 0.95)); c.position.y = y0 + th / 2; c.rotation.y = i; g.add(c);
    if (snow) { const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.82, th * 0.32, 18, 1, true), mat(0xffffff, 1)); s.position.y = y0 + th * 0.62; s.rotation.y = i; g.add(s); }
  }
  g.userData.h = h; shadowy(g); z.group.add(g);
  z.obstacles.push([g.position.x - 0.55, g.position.z - 0.55, g.position.x + 0.55, g.position.z + 0.55]);
  return g;
}
function decorateSpruce(g, instant) {
  if (!g || g.userData.decorated) return; g.userData.decorated = true;
  const h = g.userData.h, cols = [0xe53935, 0xffd25b, 0x1e88e5, 0xe414b4, 0x43a047, 0xffffff];
  const items = [];
  for (let i = 0; i < 34; i++) {
    const t = Math.random(), y = h * (0.22 + t * 0.66), r = ((1 - (y - h * 0.16) / (h * 0.82)) * h * 0.3 + 0.1) * 0.92, a = rnd(0, Math.PI * 2);
    const big = i % 3 === 0;
    const m = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.075 : 0.045, 12, 10), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], emissive: big ? 0x000000 : cols[i % cols.length], emissiveIntensity: big ? 0 : 0.9, roughness: 0.3, metalness: big ? 0.4 : 0 }));
    m.position.set(Math.cos(a) * r, y, Math.sin(a) * r); m.userData.tw = big ? 0 : rnd(0, 6); g.add(m); items.push(m);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: 0xffd25b, emissive: 0xffc400, emissiveIntensity: 1.2, metalness: 0.3 }));
  star.position.y = h * 1.0; star.scale.y = 1.3; g.add(star); items.push(star); g.userData.star = star; g.userData.lights = items;
  if (!instant) items.forEach((m, i) => { m.scale.setScalar(0.01); setTimeout(() => m.scale.setScalar(m === star ? 1 : 1), 60 * i); });
}
// level 3: the wooden A-frame swing Dido Andrii is building, and a little soccer goal
function rod(z, a, b, r, color, rough = 0.8) {
  const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10), mat(color, rough));
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); shadowy(m); z.group.add(m); return m;
}
function swingSet3D(z, x, y) {
  const H = 2.25, wood = 0xb07a45, dark = 0x8a5a30;
  rod(z, W(x - 5.6, y, H), W(x + 5.6, y, H), 0.07, dark);
  [-5, 5].forEach(dx => { rod(z, W(x + dx, y, H), W(x + dx * 1.18, y - 3.2, 0), 0.06, wood); rod(z, W(x + dx, y, H), W(x + dx * 1.18, y + 3.2, 0), 0.06, wood); rod(z, W(x + dx * 1.1, y - 1.7, 0.9), W(x + dx * 1.1, y + 1.7, 0.9), 0.035, wood); });
  const seat = new THREE.Group(); seat.position.copy(W(x, y, H)); z.group.add(seat);
  [-0.9, 0.9].forEach(dx => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, H - 0.5, 6), mat(0xe8dcc0)); r.position.set(dx * FT, -(H - 0.5) / 2, 0); seat.add(r); });
  const b = new THREE.Mesh(new THREE.BoxGeometry(2.2 * FT, 0.05, 0.8 * FT), mat(0xd2492f, 0.6)); b.position.y = -(H - 0.5); b.castShadow = true; seat.add(b);
  z.swingSeat = seat; z.decor.push({ obj: seat, swing: true });
  z.obstacles.push([(x - 6.6) * FT, (y - 3.6) * FT, (x - 4.6) * FT, (y + 3.6) * FT], [(x + 4.6) * FT, (y - 3.6) * FT, (x + 6.6) * FT, (y + 3.6) * FT]);
  // a hammer and planks on the grass: work in progress
  z.group.add(boxF(x + 7, y + 3, x + 11, y + 3.6, 0.06, 0xc89a62)); z.group.add(boxF(x + 7.4, y + 4, x + 11.4, y + 4.6, 0.06, 0xb58550, 0.06));
}
function soccerGoal3D(z, x, y) {
  const w = 3.2, h = 1.3, white = 0xf7f7f7;
  const P = (dx, dy, hh) => W(x + dx, y + dy, hh);
  rod(z, P(0, -w, 0), P(0, -w, h), 0.045, white, 0.4); rod(z, P(0, w, 0), P(0, w, h), 0.045, white, 0.4); rod(z, P(0, -w, h), P(0, w, h), 0.045, white, 0.4);
  rod(z, P(0, -w, h), P(2.4, -w, 0), 0.03, white, 0.4); rod(z, P(0, w, h), P(2.4, w, 0), 0.03, white, 0.4); rod(z, P(2.4, -w, 0), P(2.4, w, 0), 0.03, white, 0.4);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(w * 2 * FT, Math.hypot(h, 2.4 * FT), 12, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 }));
  net.position.copy(P(1.2, 0, h / 2)); net.rotation.set(0, Math.PI / 2, 0); net.rotateX(-Math.atan2(2.4 * FT, h)); z.group.add(net);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), mat(0xffffff, 0.5)); ball.position.copy(W(x - 5, y + 1, 0.11)); ball.castShadow = true; z.group.add(ball);
  z.obstacles.push([(x - 0.3) * FT, (y - w - 0.3) * FT, (x + 2.6) * FT, (y + w + 0.3) * FT]);
}
// level 3: the garden bed where Adrian and Dido plant; three little fruit trees stand there once the quest is done
function orchard3D(z, grown) {
  if (z.orchard) z.group.remove(z.orchard);
  const g = new THREE.Group(), XS = [10, 14, 18], Y = 26, soilM = mat(0x6b4028, 0.95); z.orchard = g;
  g.add(boxF(7.6, Y - 1.7, 20.4, Y + 1.7, 0.05, 0x6b4028, 0, 0.95));
  XS.forEach((x, i) => {
    const t = new THREE.Group(); t.position.copy(W(x, Y)); g.add(t);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10), soilM); m.scale.y = 0.4; m.position.y = 0.05; t.add(m);
    if (!grown) return;
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.8, 8), mat(0x8a5a30)); tr.position.y = 0.45; t.add(tr);
    [[0, 1.12, 0, 0.4], [0.2, 0.98, 0.08, 0.27], [-0.2, 1.0, -0.06, 0.28]].forEach(([dx, dy, dz, r]) => { const c = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(season() === 1 ? 0x5f8f5a : 0x4fae4a)); c.position.set(dx, dy, dz); t.add(c); });
    const fm = mat([0xe02b2b, 0xc0102e, 0xe2d23c][i], 0.4);
    for (let k = 0; k < 9; k++) { const a = k * 2.4, u = 0.25 + (k % 3) * 0.3, f = new THREE.Mesh(new THREE.SphereGeometry(i === 1 ? 0.045 : 0.06, 10, 8), fm); f.position.set(Math.cos(a) * 0.4 * Math.sin(u + 0.9), 1.12 + Math.cos(u + 0.9) * 0.4, Math.sin(a) * 0.4 * Math.sin(u + 0.9)); t.add(f); }
  });
  shadowy(g); z.group.add(g);
}
function buildBackyard() {
  const z = newZone('backyard', [2, 2, 68, 44]);
  floorRect(z, -40, -40, 110, 90, groundColor(), null, -0.01);
  // house back wall
  wall(z, 8, 45, 62, 45, [[38, 41]], 0xf3f1ec, 3.0);
  decal(z, 38, 45, 41, 45, 0x2b2b2b, 0, 2.1, 'rect', -1);
  gardenDetails(z);
  // deck
  z.group.add(boxF(30, 35, 48, 44.8, 0.22, 0xb98a5e, 0, 0.8));
  for (let i = 0; i < 9; i++) z.group.add(boxF(30, 35 + i * 1.1, 48, 35.05 + i * 1.1, 0.005, 0x9b7149, 0.22));
  z.group.add(cylF(42, 39.5, 2, 0.05, 0xfbfaf7, 0.95)); z.group.add(cylF(42, 39.5, 0.25, 0.75, 0x333333, 0.22));
  z.obstacles.push([40 * FT, 37.5 * FT, 44 * FT, 41.5 * FT]);
  if (season() === 1) treeCode(z, 18, 14, 6.5); else prop(z, 'tree', 18, 14, 6.5, 0.4, 0.3);
  z.obstacles.push([16 * FT, 12 * FT, 20 * FT, 16 * FT]);
  for (let x = 4; x <= 66; x += 4.5) arbor(z, x, 1.5, rnd(2.8, 3.4));
  for (let y = 6; y <= 38; y += 4.5) { arbor(z, 1.5, y, rnd(2.6, 3.2)); arbor(z, 68.5, y, rnd(2.6, 3.2)); }
  treeCode(z, 58, 8, 6); treeCode(z, 8, 34, 5);
  prop(z, 'mower', 49, 21, 0.6, -1.2);
  z.spruce = blueSpruce(z, 25, 20, 5.2);
  if (S.done.includes('xmas')) decorateSpruce(z.spruce, true);
  spot(z, 'spruce', 25, 25.5);
  sprinkle(z, 6, 6, 64, 34, season() === 2 ? 60 : 80);
  spot(z, 'exercise', 28, 28); spot(z, 'swing', 18, 18); spot(z, 'snowman', 36, 26);
  if (S.level >= 3) { swingSet3D(z, 44, 9); soccerGoal3D(z, 58, 26); spot(z, 'swing3', 44, 14.2); orchard3D(z, S.harvest||S.done.includes('plant')); spot(z, 'plant3', 14, 29.6); }
  if (season() === 1 && S.done.includes('snowman')) snowman3D(z, 36, 23.5);
  portal(z, 39.5, 43.4, 'floor1', [39.3, 3.4], '🏠', 'Inside');
  return z;
}

/* ---------------- CUL-DE-SAC ---------------- */
const CIRC = { x: 60, y: 66, r: 32 };
function buildCircle() {
  const z = newZone('circle', [4, -4, 116, 108]);
  floorRect(z, -80, -80, 200, 200, groundColor(), null, -0.02);
  const road = new THREE.Mesh(new THREE.CircleGeometry(CIRC.r * FT, 64), mat(0x9a958f, 0.95)); road.rotation.x = -Math.PI / 2; road.position.copy(W(CIRC.x, CIRC.y, 0.005)); road.receiveShadow = true; z.group.add(road);
  const isl = new THREE.Mesh(new THREE.CircleGeometry(11 * FT, 48), mat(season() === 1 ? 0xffffff : 0x8cbf5e)); isl.rotation.x = -Math.PI / 2; isl.position.copy(W(CIRC.x, CIRC.y, 0.012)); z.group.add(isl);
  const curb = new THREE.Mesh(new THREE.RingGeometry(11 * FT, 11.6 * FT, 48), mat(0xdedad4)); curb.rotation.x = -Math.PI / 2; curb.position.copy(W(CIRC.x, CIRC.y, 0.014)); z.group.add(curb);
  // dashed bike loop
  for (let i = 0; i < 36; i += 2) { const a = i / 36 * Math.PI * 2, b = (i + 1) / 36 * Math.PI * 2; const r = 21 * FT; const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.1, r * (b - a)), mat(0xffffff)); seg.rotation.x = -Math.PI / 2; seg.rotation.z = -(a + b) / 2; seg.position.set(CIRC.x * FT + Math.cos((a + b) / 2) * r, 0.016, CIRC.y * FT + Math.sin((a + b) / 2) * r); z.group.add(seg); }
  floorRect(z, 52, 96, 68, 140, 0x9a958f, null, 0.004);
  const paving=tileTex("#bdb5a9","#938b80");paving.repeat.set(2.5,4);
  floorRect(z,36.5,10,55,36,null,paving,.006);  // driveway
  floorRect(z, 72.4, 7.6, 75.4, 36, 0xd8d2c8, null, 0.034);  // front walk to the porch
  treeCode(z, CIRC.x, CIRC.y, 4.5);
  // our house (from Tanya's photo)
  { const h = buildHouse(season() === 1); h.position.copy(W(58.8, 2.7)); z.group.add(h); z.obstacles.push([35.2*FT,2.4*FT,66.1*FT,8.4*FT], [34.5 * FT, -26 * FT, 81.4 * FT, 2.4 * FT], [66.5 * FT, 0, 80.6 * FT, 7.4 * FT]); }
  // neighbors around the circle
  const nb = [[-140, '#4'], [-40, '#6'], [180, '#3'], [0, '#7'], [140, '#2'], [40, '#8']];
  nb.forEach(([deg, n], i) => {
    const a = deg * Math.PI / 180, R = 62, x = CIRC.x + Math.cos(a) * R, y = CIRC.y + Math.sin(a) * R;
    const g = prop(z, 'neighbor', x, y, 8.5 + (i % 3) * 0.6, Math.atan2(CIRC.x - x, CIRC.y - y), 0);
    if (g) { tintModel(g, [0xfff2e0, 0xe2ecff, 0xeefbe8, 0xffe6ee, 0xf3efe6, 0xe8f6ff][i]); g.scale.x *= [1, 1.12, 0.92, 1.06, 0.96, 1.1][i]; z.obstacles.push([(x - 16) * FT, (y - 16) * FT, (x + 16) * FT, (y + 16) * FT]); }
  });
  for (let x = 0; x <= 120; x += 9) { if (Math.abs(x - 60) > 16) treeCode(z, x, -14 + Math.random() * 4, rnd(5, 7)); }
  treeCode(z, 30, 20, 5.5); treeCode(z, 88, 18, 6); treeCode(z, 24, 104, 5); treeCode(z, 96, 104, 5);
  for (let y = 14; y <= 32; y += 4) { arbor(z, 36, y, 2.6); arbor(z, 82, y, 2.6); }
  // mailbox + bike parked
  z.group.add(boxF(51.5, 35, 52.3, 35.3, 1.0, 0x333333)); z.group.add(boxF(51.2, 34.6, 52.6, 35.7, 0.3, 0x2b2b2b, 1.0));
  sprinkle(z, 10, 0, 110, 100, 60);
  const flower=emojiSprite('🌻',.31,'#fff9e5');flower.position.copy(W(51.9,35.8,1.13));z.group.add(flower);
  spot(z, 'bike', 54, 34); spot(z, 'racestart', CIRC.x, CIRC.y - 21);
  portal(z, 73.9, 12.8, 'floor1', [34.2, 34.6], '🏠', 'Inside');
  return z;
}

/* ---------------- nav grid + pathfinding ---------------- */
const CELL = 0.22;
function buildGrid(z) {
  const [x1, y1, x2, y2] = z.bounds;
  const minx = x1 * FT, minz = y1 * FT, maxx = x2 * FT, maxz = y2 * FT;
  const w = Math.ceil((maxx - minx) / CELL), h = Math.ceil((maxz - minz) / CELL);
  const g = { minx, minz, w, h, b: new Uint8Array(w * h) };
  const R = 0.1; // player radius
  z.obstacles.forEach(([ax, az, bx, bz]) => {
    const i1 = Math.max(0, Math.floor((ax - R - minx) / CELL)), i2 = Math.min(w - 1, Math.floor((bx + R - minx) / CELL));
    const j1 = Math.max(0, Math.floor((az - R - minz) / CELL)), j2 = Math.min(h - 1, Math.floor((bz + R - minz) / CELL));
    for (let j = j1; j <= j2; j++) for (let i = i1; i <= i2; i++) g.b[j * w + i] = 1;
  });
  // keep portals walkable
  z.portals.forEach(p => { const [i, j] = cellOf(g, p.pos); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < w && jj < h) g.b[jj * w + ii] = 0; } });
  z.grid = g;
}
function cellOf(g, v) { return [Math.max(0, Math.min(g.w - 1, Math.floor((v.x - g.minx) / CELL))), Math.max(0, Math.min(g.h - 1, Math.floor((v.z - g.minz) / CELL)))]; }
function cellPos(g, i, j) { return new THREE.Vector3(g.minx + (i + 0.5) * CELL, 0, g.minz + (j + 0.5) * CELL); }
function nearestFree(g, i, j) {
  if (!g.b[j * g.w + i]) return [i, j];
  for (let r = 1; r < 40; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.w || jj >= g.h) continue;
    if (!g.b[jj * g.w + ii]) return [ii, jj];
  }
  return [i, j];
}
function findPath(z, from, to) {
  const g = z.grid; let [si, sj] = cellOf(g, from); let [ti, tj] = cellOf(g, to);
  [si, sj] = nearestFree(g, si, sj); [ti, tj] = nearestFree(g, ti, tj);
  const N = g.w * g.h, start = sj * g.w + si, goal = tj * g.w + ti;
  const gs = new Float32Array(N).fill(1e9), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const open = [start]; gs[start] = 0; const f = new Float32Array(N).fill(1e9);
  const hfun = k => { const i = k % g.w, j = (k / g.w) | 0; return Math.hypot(i - ti, j - tj); };
  f[start] = hfun(start); let iter = 0, best = start, bestH = hfun(start);
  while (open.length && iter++ < 60000) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
    const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (cur === goal) break; if (closed[cur]) continue; closed[cur] = 1;
    { const hh = hfun(cur); if (hh < bestH) { bestH = hh; best = cur; } }
    const ci = cur % g.w, cj = (cur / g.w) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= g.w || nj >= g.h) continue; const nk = nj * g.w + ni;
      if (g.b[nk] || closed[nk]) continue;
      if (di && dj && (g.b[cj * g.w + ni] || g.b[nj * g.w + ci])) continue;
      const ng = gs[cur] + (di && dj ? 1.414 : 1);
      if (ng < gs[nk]) { gs[nk] = ng; came[nk] = cur; f[nk] = ng + hfun(nk); open.push(nk); }
    }
  }
  let end = goal; if (came[goal] === -1 && goal !== start) end = best;
  if (end === start) return [];
  const cells = []; for (let k = end; k !== -1; k = came[k]) { cells.push(k); if (k === start) break; }
  cells.reverse();
  // smooth with line of sight
  const pts = cells.map(k => cellPos(g, k % g.w, (k / g.w) | 0));
  const out = []; let a = 0;
  while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !los(g, pts[a], pts[b])) b--; out.push(pts[b]); a = b; }
  return out.length ? out : [to.clone()];
}
function los(g, a, b) {
  const d = a.distanceTo(b), n = Math.ceil(d / (CELL * 0.5));
  for (let k = 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); const [i, j] = cellOf(g, p); if (g.b[j * g.w + i]) return false; }
  return true;
}

/* ---------------- characters ---------------- */
const HEIGHTS = { adrian_home: 1.12, adrian_outdoor: 1.12, adrian_pj: 1.12, adrian_winter: 1.12, dad_winter: 1.8, mama: 1.66, ethan: 0.55, dad: 1.8, sofiya: 1.63, giorgio: 1.76, vincent: 0.36, oksana: 1.62, andrii: 1.78, luli: 1.58, edi: 1.72, daniela: 1.5, aert: 1.72, eraldi: 1.3 };
const player = { g: new THREE.Group(), looks: {}, look: 'adrian_home', path: [], speed: 2.3, hold: null, holdSprite: null, bike: null, bikeOn: false, t: 0 };
scene.add(player.g);
const npcs = {};
function outdoorLook() { return season() === 1 && player.looks.adrian_winter ? 'adrian_winter' : 'adrian_outdoor'; }
function setLook(name) { player.look = name; for (const k in player.looks) player.looks[k].visible = (k === name); player.rig = player.rigs[name]; }
player.rigs = {};
// each character is measured, rigged and given its silhouette ONCE, then re-used on every rebuild
// (re-measuring a model that is still attached to its old spot put people in the wrong places)
const CHAR_CACHE = {};
function charModel(id) {
  if (!CHAR_CACHE[id]) { const m = MODELS[id]; if (!m) return null; const g = fit(m, HEIGHTS[id], false); const rig = makeRig(g); if (id !== 'ethan') addGhost(g); CHAR_CACHE[id] = { g, rig }; }
  return CHAR_CACHE[id];
}
function makeNPC(id, zoneId, x, y, rot = 0, extraY = 0) {
  const C = charModel(id === 'dad' && season() === 1 && MODELS.dad_winter ? 'dad_winter' : id); if (!C) return;
  const { g, rig } = C;
  if (g.parent) g.parent.remove(g);
  g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.set(1, 1, 1);
  const wrap = new THREE.Group(); wrap.add(g);
  wrap.position.copy(W(x, y, extraY)); wrap.rotation.y = rot;
  zones[zoneId].group.add(wrap);
  npcs[id] = { id, zone: zoneId, g: wrap, home: wrap.position.clone(), base: extraY, rot0: rot, bubble: null, t: Math.random() * 6, rig, anim: { mode: 'idle', until: 0 }, chores: null };
  if (id !== 'ethan') zones[zoneId].obstacles.push([wrap.position.x - 0.25, wrap.position.z - 0.25, wrap.position.x + 0.25, wrap.position.z + 0.25]);
  return npcs[id];
}

// silhouette only where a WALL hides the character: characters stamp the stencil where they are visible,
// the ghost draws only behind other geometry (GreaterDepth) and never on top of a visible character (stencil != 1)
const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffa6df, transparent: true, opacity: 0.9, depthWrite: false, depthFunc: THREE.GreaterDepth,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp });
function addGhost(model) {
  const meshes = []; model.traverse(o => { if (o.isMesh && !o.userData.ghost) meshes.push(o); });
  meshes.forEach(o => {
    o.renderOrder = 5; // draw characters after the house so their stencil only marks truly visible pixels
    [].concat(o.material).forEach(m => { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; });
    let g;
    if (o.isSkinnedMesh) { g = new THREE.SkinnedMesh(o.geometry, ghostMat); g.bind(o.skeleton, o.bindMatrix); }
    else g = new THREE.Mesh(o.geometry, ghostMat);
    g.userData.ghost = true; g.renderOrder = 8; g.frustumCulled = false; g.castShadow = g.receiveShadow = false;
    g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
    o.parent.add(g);
  });
}
/* ---------------- procedural animation on the Meshy rigs ----------------
   The rigged GLBs ship only a bind pose (arms out in an A-pose), so we pose the bones in code:
   arms relaxed, walk cycle, idle breathing, wave, cheer, talk, stir (Mama), rake (Tato). */
const UP = new THREE.Vector3(0, 1, 0);
const qAx = (axis, ang) => new THREE.Quaternion().setFromAxisAngle(axis, ang);
function makeRig(model) {
  let skinned = null; model.traverse(o => { if (o.isSkinnedMesh && !skinned) skinned = o; });
  if (!skinned) return null;
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert(), invQ = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bones = {};
  skinned.skeleton.bones.forEach(b => {
    const P = b.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(invQ);
    bones[b.name] = { b, rest: b.quaternion.clone(), P, Pi: P.clone().invert(), pos: b.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv) };
  });
  const need = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'RightUpLeg'];
  if (need.some(n => !bones[n])) return null;
  const left = bones.LeftUpLeg.pos.clone().sub(bones.RightUpLeg.pos).setY(0).normalize();
  const fwd = new THREE.Vector3().crossVectors(left, UP).normalize();
  const dir = (a, b) => bones[b].pos.clone().sub(bones[a].pos).normalize();
  const rig = { bones, left, fwd, armL: dir('LeftArm', 'LeftForeArm'), armR: dir('RightArm', 'RightForeArm') };
  // relaxed arms: hang down, slightly out and a touch forward
  rig.lowL = new THREE.Quaternion().setFromUnitVectors(rig.armL, left.clone().multiplyScalar(0.2).addScaledVector(UP, -1).addScaledVector(fwd, 0.06).normalize());
  rig.lowR = new THREE.Quaternion().setFromUnitVectors(rig.armR, left.clone().multiplyScalar(-0.2).addScaledVector(UP, -1).addScaledVector(fwd, 0.06).normalize());
  rig.upL = new THREE.Quaternion().setFromUnitVectors(rig.armL, left.clone().multiplyScalar(0.45).addScaledVector(UP, 1).addScaledVector(fwd, 0.1).normalize());
  rig.upR = new THREE.Quaternion().setFromUnitVectors(rig.armR, left.clone().multiplyScalar(-0.45).addScaledVector(UP, 1).addScaledVector(fwd, 0.1).normalize());
  rig.fwdR = new THREE.Quaternion().setFromUnitVectors(rig.armR, left.clone().multiplyScalar(-0.15).addScaledVector(UP, -0.55).addScaledVector(fwd, 0.8).normalize());
  rig.fwdL = new THREE.Quaternion().setFromUnitVectors(rig.armL, left.clone().multiplyScalar(0.15).addScaledVector(UP, -0.55).addScaledVector(fwd, 0.8).normalize());
  poseRig(rig, 'idle', 0, 0);
  return rig;
}
function setBone(rig, name, D) { const r = rig.bones[name]; if (!r) return; r.b.quaternion.copy(r.Pi).multiply(D).multiply(r.P).multiply(r.rest); }
// rotate a child bone by R *after* its parent's rotation D (so elbows bend in the arm's current frame)
const childAfter = (D, R) => D.clone().invert().multiply(R).multiply(D);
function poseRig(rig, mode, t, amt = 1) {
  if (!rig) return;
  const L = rig.left, F = rig.fwd, s = Math.sin(t), c = Math.cos(t);
  let aL = rig.lowL.clone(), aR = rig.lowR.clone(), eL = qAx(L, -0.18), eR = qAx(L, -0.18);
  let legL = new THREE.Quaternion(), legR = new THREE.Quaternion(), kneeL = new THREE.Quaternion(), kneeR = new THREE.Quaternion();
  let spine = new THREE.Quaternion(), head = new THREE.Quaternion(), hips = new THREE.Quaternion();
  if (mode === 'walk') {
    const sw = 0.55 * amt;
    legL = qAx(L, -s * sw); legR = qAx(L, s * sw);
    kneeL = qAx(L, Math.max(0, c) * 0.7 * amt); kneeR = qAx(L, Math.max(0, -c) * 0.7 * amt);
    aL = qAx(L, s * 0.5 * amt).multiply(aL); aR = qAx(L, -s * 0.5 * amt).multiply(aR);
    eL = qAx(L, -0.35); eR = qAx(L, -0.35);
    spine = qAx(UP, s * 0.12 * amt).multiply(qAx(L, 0.06)); hips = qAx(UP, -s * 0.08 * amt);
  } else if (mode === 'bike') {
    legL = qAx(L, -0.9 - s * 0.35); legR = qAx(L, -0.9 + s * 0.35); kneeL = qAx(L, 1.1 + s * 0.3); kneeR = qAx(L, 1.1 - s * 0.3);
    aL = rig.fwdL.clone(); aR = rig.fwdR.clone(); spine = qAx(L, 0.25);
  } else if (mode === 'wave') {
    aR = rig.upR.clone(); eR = qAx(F, Math.sin(t * 2.2) * 0.55);
    head = qAx(F, -0.08); spine = qAx(L, -0.03);
  } else if (mode === 'cheer') {
    aL = qAx(F, Math.sin(t * 2) * 0.12).multiply(rig.upL); aR = qAx(F, Math.sin(t * 2) * 0.12).multiply(rig.upR);
    eL = qAx(L, 0); eR = qAx(L, 0); head = qAx(L, -0.15);
  } else if (mode === 'talk') {
    aR = qAx(L, 0.35 + Math.sin(t * 1.3) * 0.12).multiply(rig.lowR).premultiply(qAx(UP, 0.25)); eR = qAx(L, -1.0 + Math.sin(t * 2.6) * 0.25);
    aL = qAx(L, Math.sin(t * 0.9) * 0.05).multiply(aL);
    head = qAx(L, Math.sin(t * 2.1) * 0.06).multiply(qAx(UP, Math.sin(t * 0.7) * 0.15));
  } else if (mode === 'stir') {
    aR = qAx(UP, Math.sin(t * 2.4) * 0.25).multiply(rig.fwdR); eR = qAx(L, -0.5 + Math.cos(t * 2.4) * 0.2);
    aL = qAx(L, 0.3).multiply(rig.lowL); head = qAx(L, 0.25); spine = qAx(L, 0.08);
  } else if (mode === 'rake') {
    const k = Math.sin(t * 1.6);
    aR = qAx(L, -0.2 + k * 0.45).multiply(rig.fwdR); aL = qAx(L, -0.2 + k * 0.45).multiply(rig.fwdL);
    eL = qAx(L, -0.4); eR = qAx(L, -0.4); spine = qAx(L, 0.28 + k * 0.08); head = qAx(L, 0.15);
  } else { // idle: breathe, tiny sway, look around
    aL = qAx(F, -Math.sin(t * 0.9) * 0.04).multiply(aL); aR = qAx(F, Math.sin(t * 0.9 + 1) * 0.04).multiply(aR);
    spine = qAx(L, Math.sin(t * 1.8) * 0.025); head = qAx(UP, Math.sin(t * 0.37) * 0.22).multiply(qAx(L, Math.sin(t * 0.5) * 0.05));
  }
  if (rig.sit && mode !== 'walk') { legL = qAx(L, -1.45); legR = qAx(L, -1.45); kneeL = qAx(L, 1.45); kneeR = qAx(L, 1.45); if (rig.sit === 'floor') { legL = qAx(UP, 0.34).multiply(qAx(L, -1.85)); legR = qAx(UP, -0.34).multiply(qAx(L, -1.85)); kneeL = qAx(L, 1.15); kneeR = qAx(L, 1.15); } hips = new THREE.Quaternion(); if (mode === 'idle') { aL = qAx(L, -0.5).multiply(rig.lowL); aR = qAx(L, -0.5).multiply(rig.lowR); eL = qAx(L, -0.9); eR = qAx(L, -0.9); } }
  if (rig.carry && (mode === 'idle' || mode === 'talk')) { aR = qAx(L, -0.12).multiply(rig.lowR); eR = qAx(L, -1.32); }
  setBone(rig, 'LeftArm', aL); setBone(rig, 'RightArm', aR);
  setBone(rig, 'LeftForeArm', childAfter(aL, eL)); setBone(rig, 'RightForeArm', childAfter(aR, eR));
  setBone(rig, 'LeftUpLeg', legL); setBone(rig, 'RightUpLeg', legR);
  setBone(rig, 'LeftLeg', kneeL); setBone(rig, 'RightLeg', kneeR);
  setBone(rig, 'LeftFoot', kneeL.clone().invert().multiply(legL.clone().invert()).slerp(new THREE.Quaternion(), 0.5));
  setBone(rig, 'RightFoot', kneeR.clone().invert().multiply(legR.clone().invert()).slerp(new THREE.Quaternion(), 0.5));
  setBone(rig, 'Spine01', spine); setBone(rig, 'Hips', hips); setBone(rig, 'Head', head);
}
function act(n, mode, ms = 2000) { if (!n) return; n.anim = { mode, until: performance.now() + ms, t0: performance.now() }; }
const ETHAN_SEAT = 0.56;
const NPC_NAME = { mama: 'Mama', ethan: 'Ethan', dad: 'Tato', giorgio: 'Giorgio', sofiya: 'Aunt Sofiya', vincent: 'Vincent', oksana: 'Grandma Oksana', andrii: 'Grandpa Andrii', luli: 'Grandma Luli', edi: 'Grandpa Edi', daniela: 'Cousin Daniela', aert: 'Cousin Aert', eraldi: 'Cousin Eraldi' };
// who tucks Adrian in: Mama, or Babysia Oksana when the grandparents babysit (level 3)
const HOST = () => npcs.oksana ? 'oksana' : 'mama';

/* ---------------- quests ---------------- */
const BIKE_PTS = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 - Math.PI / 2; return [CIRC.x + Math.cos(a) * 21, CIRC.y + Math.sin(a) * 21]; });
function questsFor(level) {
  const L2 = level >= 2, s = season();
  if (level >= 3) return questsL3();
  if (L2) return questsL2(s);
  const Q = [
    { id: 'piano', icon: '🎹', t: 'Piano with Giorgio', who: 'giorgio', vo: 'q_piano', r: 'star', steps: [{ npc: 'giorgio', mini: 'piano' }] },
    { id: 'trash', icon: '🗑️', t: 'Pick up the trash', vo: 'q_trash', r: 'star', steps: [{ zone: 'floor1', collect: { icon: pick(['🧃', '🍌', '📄']), pts: [[23, 16], [30, 18.4], [45, 22.5], [35, 24], [26, 13], [12, 11]] } }, { zone: 'floor1', at: 'bin', say: 'In the bin!', vo: 'n_bin' }] },
    { id: 'cat', icon: '🐱', t: 'Feed Vincent', vo: 'q_cat', r: 'heart', steps: [{ zone: 'floor1', at: 'catfood', pick: '🐟', say: 'Got the cat food!', vo: 'n_food' }, { npc: 'vincent', give: true, say: 'Meow! Thank you!', sfx: 'meow' }] },
    { id: 'ethan', icon: '🍼', t: 'Help baby Ethan', who: 'mama', vo: 'q_ethan', r: 'heart', steps: [{ zone: 'floor1', at: 'bottle', pick: '🍼', say: 'Got the bottle!', vo: 'n_bottle' }, { npc: 'ethan', give: true, say: 'Ethan is so happy!', vo: 'n_ethanhappy', sfx: 'giggle' }] },
    { id: 'vacuum', icon: '🧹', t: 'Vacuum the rug', vo: 'q_vacuum', r: 'star', steps: [{ zone: 'floor1', at: 'rug', mini: 'scrub:rug' }] },
    { id: 'laundry', icon: '🧺', t: 'Sort the laundry', vo: 'q_laundry', r: 'star', steps: [{ zone: 'floor1', at: 'laundry', mini: 'sort' }] },
    { id: 'paint', icon: '🎨', t: 'Paint a picture', vo: 'q_paint', r: 'star', steps: [{ zone: 'floor1', at: 'paint', mini: 'paint' }] },
    { id: 'mix', icon: '🖌️', t: 'Mix the colors', vo: 'q_mix', r: 'heart', steps: [{ zone: 'floor1', at: 'mix', mini: 'mix' }] },
    { id: 'homework', icon: '✏️', t: L2 ? 'Homework: adding' : 'Homework: counting', vo: L2 ? 'q_add' : 'q_count', r: 'star', steps: [{ zone: 'floor1', at: 'homework', mini: L2 ? 'add' : 'count' }] },
    L2 ? { id: 'alb', icon: '🇦🇱', t: 'Albanian with Tato', who: 'dad', vo: 'q_alb', r: 'star', steps: [{ npc: 'dad', mini: 'lesson:sq' }] }
       : { id: 'ukr', icon: '🇺🇦', t: 'Ukrainian with Aunt Sofiya', who: 'sofiya', vo: 'q_ukr', r: 'star', steps: [{ npc: 'sofiya', mini: 'lesson:uk' }] },
    { id: 'reading', icon: '📚', t: 'Reading time', who: 'mama', vo: 'q_reading', r: 'star', steps: [{ zone: 'floor2', at: 'books', mini: L2 ? 'readpic' : 'read' }] },
    { id: 'breaktime', icon: '🎮', t: 'Break time: play a video game', vo: 'q_break', r: 'star', steps: [{ zone: 'floor1', at: 'tv', mini: 'dragon' }] },
    { id: 'vplay', icon: '🧶', t: 'Play with Vincent', vo: 'q_vplay', r: 'heart', steps: [{ npc: 'vincent', mini: 'catplay' }] },
    { id: 'peek', icon: '🙈', t: 'Peekaboo with Ethan', vo: 'q_peek', r: 'heart', steps: [{ npc: 'ethan', mini: 'peek' }] },
    { id: 'yard', icon: s === 1 ? '❄️' : s === 0 ? '🍂' : '🌷', t: s === 1 ? 'Snow Day Cup with Tato' : s === 0 ? 'Rake leaves with Tato' : 'Water the garden', who: 'dad', vo: s === 1 ? 'q_snowday' : s === 0 ? 'q_leaves' : 'q_water', r: 'heart', steps: [{ npc: 'dad', mini: s === 1 ? 'snowday' : s === 0 ? 'scrub:leaves' : 'scrub:water' }] },
    { id: 'move', icon: '🤸', t: 'Exercise: copy the moves', vo: 'q_move', r: 'star', steps: [{ zone: 'backyard', at: 'exercise', mini: 'moves' }] },
    { id: 'bike', icon: '🚲', t: 'Stadium race vs Max & Kapuchino', vo: 'q_race', r: 'star', steps: [{ zone: 'circle', at: 'bike', say: 'Hop on your bike!', vo: 'n_bikeon', sfx: 'bell', bike: true }, { zone: 'circle', at: 'racestart', mini: 'stadium' }] },
    { id: 'cook', icon: L2 ? '🥟' : '🥞', t: L2 ? 'Make varenyky with Mama' : 'Make pancakes with Mama', who: 'mama', vo: L2 ? 'q_varenyky' : 'q_pancakes', r: 'star', steps: [{ npc: 'mama', mini: L2 ? 'cook2' : 'cook' }] },
    { id: 'dinner', icon: '🍽️', t: 'Eat dinner', vo: 'q_dinner', r: 'heart', needs: ['cook'], steps: [{ zone: 'floor1', at: 'table', eat: true }] },
    { id: 'dishes', icon: '🧽', t: 'Wash the dishes', vo: 'q_dishes', r: 'star', needs: ['dinner'], steps: [{ zone: 'floor1', at: 'sink', mini: 'scrub:plate' }] },
  ];
  if (s === 1) Q.splice(Q.findIndex(q => q.id === 'yard') + 1, 0, { id: 'xmas', icon: '🎄', t: 'Decorate the tree with Tato', who: 'dad', vo: 'q_xmas', r: 'heart', steps: [{ zone: 'backyard', at: 'spruce', mini: 'decorate' }] });
  if (L2) Q.splice(1, 0, { id: 'flags', icon: '🚩', t: 'Flags with Aunt Sofiya', who: 'sofiya', vo: 'q_flags', r: 'star', steps: [{ npc: 'sofiya', mini: 'flags' }] });
  Q.push({ id: 'bed', icon: '🌙', t: 'Bedtime: bath, teeth, hug', vo: 'q_bed', r: 'ice', needs: 'ALL', steps: [{ zone: 'floor2', at: 'bath', say: 'Splish splash!', vo: 'n_bath', sfx: 'splash' }, { zone: 'floor2', at: 'teeth', mini: 'teeth' }, { npc: 'mama', hug: true }, { zone: 'floor2', at: 'bed', sleep: true }] });
  return Q;
}
function questsL2(s) {
  const Q = [
    { id: 'piano', icon: '🎹', t: 'New songs with Giorgio', who: 'giorgio', vo: 'q_piano', r: 'star', steps: [{ npc: 'giorgio', mini: 'piano' }] },
    { id: 'flags', icon: '🚩', t: 'Flags with Aunt Sofiya', who: 'sofiya', vo: 'q_flags', r: 'star', steps: [{ npc: 'sofiya', mini: 'flags' }] },
    { id: 'recycle', icon: '♻️', t: 'Sort the recycling', vo: 'q2_recycle', r: 'star', steps: [{ zone: 'floor1', at: 'bin', mini: 'recycle' }] },
    { id: 'cat', icon: '🐱', t: 'Feed Vincent', vo: 'q_cat', r: 'heart', steps: [{ zone: 'floor1', at: 'catfood', pick: '🐟', say: 'Got the cat food!', vo: 'n_food' }, { npc: 'vincent', give: true, say: 'Meow! Thank you!', sfx: 'meow' }] },
    { id: 'calm', icon: '😢', t: 'Calm crying Ethan', vo: 'q2_calm', r: 'heart', steps: [{ npc: 'ethan', mini: 'calm' }] },
    { id: 'window', icon: '🪟', t: 'Wipe the frosty window', vo: 'q2_window', r: 'star', steps: [{ zone: 'floor1', at: 'window', mini: 'scrub:window' }] },
    { id: 'socks', icon: '🧦', t: 'Match the socks', vo: 'q2_socks', r: 'star', steps: [{ zone: 'floor1', at: 'laundry', mini: 'socks' }] },
    { id: 'paint', icon: '🎨', t: 'Paint a picture', vo: 'q_paint', r: 'star', steps: [{ zone: 'floor1', at: 'paint', mini: 'paint' }] },
    { id: 'mix', icon: '🖌️', t: 'Mix the colors', vo: 'q_mix', r: 'heart', steps: [{ zone: 'floor1', at: 'mix', mini: 'mix' }] },
    { id: 'homework', icon: '✏️', t: 'Homework: adding', vo: 'q_add', r: 'star', steps: [{ zone: 'floor1', at: 'homework', mini: 'add' }] },
    { id: 'alb', icon: '🇦🇱', t: 'Albanian with Tato', who: 'dad', vo: 'q_alb', r: 'star', steps: [{ npc: 'dad', mini: 'lesson:sq' }] },
    { id: 'tetris', icon: '🧸', t: 'Tidy the playroom', vo: 'q2_tetris', r: 'star', steps: [{ zone: 'floor1', at: 'toys', mini: 'tetris' }] },
    { id: 'snake', icon: '🧶', t: "Vincent's yarn trail", vo: 'q2_snake', r: 'heart', steps: [{ npc: 'vincent', mini: 'snake' }] },
    { id: 'plants', icon: '🪴', t: "Water Mama's plants", vo: 'q2_plants', r: 'heart', steps: [{ zone: 'floor1', at: 'plants', mini: 'water' }] },
    { id: 'reading', icon: '📚', t: 'Make sentences', vo: 'q_reading', r: 'star', steps: [{ zone: 'floor2', at: 'books', mini: 'readpic' }] },
    { id: 'sopilka', icon: '🎶', t: 'Sopilka with Mama', who: 'mama', vo: 'q2_sopilka', r: 'heart', steps: [{ npc: 'mama', mini: 'sopilka' }] },
    { id: 'yard', icon: s === 1 ? '❄️' : '🍂', t: s === 1 ? 'Snow Day Cup with Tato' : 'Rake leaves with Tato', who: 'dad', vo: s === 1 ? 'q_snowday' : 'q_leaves', r: 'heart', steps: [{ npc: 'dad', mini: s === 1 ? 'snowday' : 'scrub:leaves' }] },
    { id: 'bike', icon: '🚲', t: 'Stadium race vs Max & Kapuchino', vo: 'q_race', r: 'star', steps: [{ zone: 'circle', at: 'bike', say: 'Hop on your bike!', vo: 'n_bikeon', sfx: 'bell', bike: true }, { zone: 'circle', at: 'racestart', mini: 'stadium' }] },
    { id: 'cook', icon: '🥟', t: 'Make varenyky with Mama', who: 'mama', vo: 'q_varenyky', r: 'star', steps: [{ npc: 'mama', mini: 'cook2' }] },
    { id: 'dinner', icon: '🍽️', t: 'Eat dinner', vo: 'q_dinner', r: 'heart', needs: ['cook'], steps: [{ zone: 'floor1', at: 'table', eat: true }] },
    { id: 'stack', icon: '🍽️', t: 'Put the dishes away', vo: 'q2_stack', r: 'star', needs: ['dinner'], steps: [{ zone: 'floor1', at: 'sink', mini: 'stack' }] },
  ];
  if (s === 1) Q.splice(Q.findIndex(q => q.id === 'yard') + 1, 0, { id: 'xmas', icon: '🎄', t: 'Decorate the tree with Tato', who: 'dad', vo: 'q_xmas', r: 'heart', steps: [{ zone: 'backyard', at: 'spruce', mini: 'decorate' }] });
  if (s === 1) Q.splice(Q.findIndex(q => q.id === 'xmas') + 1, 0, { id: 'snowman', icon: '☃️', t: 'Build a snowman', vo: 'q2_snowman', r: 'heart', steps: [{ zone: 'backyard', at: 'snowman', mini: 'snowman' }] });
  Q.push({ id: 'bed', icon: '🌙', t: 'Bedtime: bath, teeth, hug', vo: 'q_bed', r: 'ice', needs: 'ALL', steps: [{ zone: 'floor2', at: 'bath', say: 'Splish splash!', vo: 'n_bath', sfx: 'splash' }, { zone: 'floor2', at: 'teeth', mini: 'teeth' }, { npc: 'mama', hug: true }, { zone: 'floor2', at: 'bed', sleep: true }] });
  return Q;
}
// level 3: Mama, Tato, Sofiya and Giorgio are out — the four grandparents babysit
function questsL3() {
  return [
    // the cousins come first so the newest games are at the top of the quest menu
    { id: 'colorlab', icon: '🎨', t: "Daniela's color lab", who: 'daniela', vo: 'q3_color', r: 'star', steps: [{ npc: 'daniela', mini: 'colorlab' }] },
    { id: 'train', icon: '⚽', t: 'Soccer training with Aert', who: 'aert', vo: 'q3_train', r: 'star', steps: [{ npc: 'aert', mini: 'train' }] },
    { id: 'space', icon: '🚀', t: 'Space game with Eraldi', who: 'eraldi', vo: 'q3_space', r: 'star', steps: [{ npc: 'eraldi', mini: 'space' }] },
    { id: 'abc', icon: '📖', t: 'Read to Ethan with Grandma', who: 'oksana', vo: 'q3_abc', r: 'heart', steps: [{ npc: 'oksana', mini: 'abc' }] },
    { id: 'paint3', icon: '🎨', t: 'Paint with Grandma Oksana', who: 'oksana', vo: 'q3_paint', r: 'star', steps: [{ npc: 'oksana', mini: 'paint3' }] },
    { id: 'bak', icon: '🍯', t: 'Make baklava with Grandma Luli', who: 'luli', vo: 'q3_bak', r: 'star', steps: [{ npc: 'luli', mini: 'baklava' }] },
    { id: 'soccer', icon: '⚽', t: 'Soccer with Grandpa Andrii', who: 'andrii', vo: 'q3_soccer', r: 'star', steps: [{ npc: 'andrii', mini: 'soccer' }] },
    { id: 'flags3', icon: '🚩', t: 'Flag memory with Grandpa Edi', who: 'edi', vo: 'q3_flags', r: 'star', steps: [{ npc: 'edi', mini: 'flagmem' }] },
    { id: 'swing', icon: '🌳', t: "Try Grandpa's new swing", who: 'andrii', vo: 'q3_swing', r: 'heart', steps: [{ zone: 'backyard', at: 'swing3', mini: 'swing' }] },
    { id: 'plant', icon: '🌱', t: 'Plant trees with Grandpa Andrii', who: 'andrii', vo: 'q3_plant', r: 'star', steps: [{ zone: 'backyard', at: 'plant3', mini: 'plant' }] },
    { id: 'cat', icon: '🐱', t: 'Feed Vincent', vo: 'q_cat', r: 'heart', steps: [{ zone: 'floor1', at: 'catfood', pick: '🐟', say: 'Got the cat food!', vo: 'n_food' }, { npc: 'vincent', give: true, say: 'Meow! Thank you!', sfx: 'meow' }] },
    { id: 'plants', icon: '🪴', t: "Water Mama's plants", vo: 'q2_plants', r: 'heart', steps: [{ zone: 'floor1', at: 'plants', mini: 'water' }] },
    { id: 'tetris', icon: '🧸', t: 'Tidy the playroom', vo: 'q2_tetris', r: 'star', steps: [{ zone: 'floor1', at: 'toys', mini: 'tetris' }] },
    { id: 'homework', icon: '✏️', t: 'Homework: adding', vo: 'q_add', r: 'star', steps: [{ zone: 'floor1', at: 'homework', mini: 'add' }] },
    { id: 'bike', icon: '🚲', t: 'Stadium race vs Max & Kapuchino', vo: 'q_race', r: 'star', steps: [{ zone: 'circle', at: 'bike', say: 'Hop on your bike!', vo: 'n_bikeon', sfx: 'bell', bike: true }, { zone: 'circle', at: 'racestart', mini: 'stadium' }] },
    { id: 'table', icon: '🍽️', t: 'Set the table with Grandma Luli', who: 'luli', vo: 'q3_table', r: 'star', steps: [{ zone: 'floor1', at: 'table', mini: 'table' }] },
    { id: 'dinner', icon: '🍽️', t: 'Dinner and baklava!', vo: 'q_dinner', r: 'heart', needs: ['table', 'bak'], steps: [{ zone: 'floor1', at: 'table', eat: true }] },
    { id: 'stack', icon: '🍽️', t: 'Put the dishes away', vo: 'q2_stack', r: 'star', needs: ['dinner'], steps: [{ zone: 'floor1', at: 'sink', mini: 'stack' }] },
    { id: 'bed', icon: '🌙', t: 'Bedtime: bath, teeth, hug Grandma', vo: 'q_bed', r: 'ice', needs: 'ALL', steps: [{ zone: 'floor2', at: 'bath', say: 'Splish splash!', vo: 'n_bath', sfx: 'splash' }, { zone: 'floor2', at: 'teeth', mini: 'teeth' }, { npc: 'oksana', hug: true }, { zone: 'floor2', at: 'bed', sleep: true }] },
  ];
}
let QUESTS = [], qstate = {}; // id -> step index
let activeQ = null;
function questAvailable(q) {
  if (S.done.includes(q.id)) return false;
  if(q.id==='bed' && S.short && shortReady())return true;
  if (q.needs === 'ALL') return QUESTS.every(o => o.id === q.id || S.done.includes(o.id));
  return !(q.needs || []).some(n => !S.done.includes(n));
}
function stepOf(q) { return q.steps[qstate[q.id] || 0]; }
function stepTarget(st) {
  if (st.npc) { const n = npcs[st.npc]; return n ? { zone: n.zone, pos: n.g.position.clone(), npc: n } : null; }
  if (st.collect) return { zone: st.zone, collect: true };
  const z = zones[st.zone]; const p = z.spots[st.at] || st.at; return { zone: st.zone, pos: W(p[0], p[1]) };
}

/* ---------------- markers + collectibles ---------------- */
const markers = []; // {obj, q}
let collectibles = []; // {obj, q}
function clearMarkers() { markers.forEach(m => clearHint(m.obj)); markers.length = 0; collectibles.forEach(c => clearHint(c.obj)); collectibles = []; }
function refreshMarkers() {
  clearMarkers();
  QUESTS.forEach(q => {
    if (!questAvailable(q)) return;
    const st = stepOf(q); if (!st) return;
    if (st.collect) {
      if (st.zone !== zone.id || q !== currentQuest()) return;
      if (q !== activeQ && !(st.collect.bike && player.bikeOn)) {
        // show one hint marker where the first item is
      }
      (st.collect.left || (st.collect.left = st.collect.pts.slice())).forEach(p => {
        const s = emojiSprite(st.collect.icon, 0.5, '#ffffffdd'); s.position.copy(W(p[0], p[1], 0.45));
        zone.group.add(s); collectibles.push({ obj: s, q, p });
      });
      return;
    }
    if (q !== currentQuest()) return;
    const tgt = stepTarget(st); if (!tgt || tgt.zone !== zone.id) return;
    const g = new THREE.Group(); g.position.copy(tgt.pos);
    const sp = emojiSprite(q.icon, 0.8, '#ffe3f6'); sp.position.y = tgt.npc ? HEIGHTS[tgt.npc.id] + 0.55 + tgt.npc.base : 1.15; g.add(sp);
    if (!tgt.npc) { const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0xe414b4, transparent: true, opacity: 0.8 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring); }
    zone.group.add(g); markers.push({ obj: g, q, sp });
  });
}

/* ---------------- HUD ---------------- */
const REW = { star: '⭐', heart: '❤️', ice: '🍦' };
const REW_IMG = { star: 'ui_star', heart: 'ui_heart', ice: 'ui_ice', thumb: 'ui_thumb' };
const SEASON_IMG = ['i_leaf', 'i_snow', 'sunflower'];
const Q_IMG = { sopilka: 'note', snowman: 'snowman', piano: 'i_piano', trash: 'i_trash', cat: 'i_catfood', ethan: 'i_bottle', vacuum: 'vacuum', laundry: 'basket_c', homework: 'i_homework', ukr: 'i_ukr', reading: 'i_books', vplay: 'i_yarn', peek: 'i_peek', move: 'i_rope', bike: 'i_bike', cook: 'pancakes', dinner: 'i_dinner', dishes: 'sponge', bed: 'i_moon', flags: 'hello', recycle: 'bin_blue', calm: 'pacifier', window: 'snowman', socks: 'sock7', alb: 'hello', tetris: 'robot', snake: 'fishtreat', plants: 'flower_ok', xmas: 'topstar', stack: 'plate', abc: 'i_books', paint3: 'sunflower', bak: 'l3_baklava', soccer: 'l3_ball', swing: 'l3_adrswing', plant: 'l3_tree_apple', table: 'l3_fork', colorlab: 'l3_brush', train: 'l3_cone', space: 'rocket', breaktime: 'dg_dragon' };
const WHO_FACE = { mama: 'mama', giorgio: 'giorgio', sofiya: 'sofiya', dad: 'dad', oksana: 'oksana', andrii: 'andrii', luli: 'luli', edi: 'edi', daniela: 'daniela', aert: 'aert', eraldi: 'eraldi' };
// cousin portraits live in the art pack (no extra files); everyone else has a jpg
const CASTPIC = id => (L2P && L2P.spr['cast_' + id]) || `art/cast/${id}.jpg`;
function qIcon(q) { if (q.id === 'flags3') { const i = new Image(); i.src = FLAG('al'); i.alt = ''; i.draggable = false; i.className = 'qflag'; return i; } const k = q.id === 'yard' ? (season() === 1 ? 'sd_cup' : season() === 0 ? 'leaf1' : 'sunflower') : q.id === 'cook' && S.level >= 2 ? 'varenyky' : Q_IMG[q.id]; if (!k) return document.createTextNode(q.icon); const i = new Image(); i.src = SPR(k); i.alt = ''; i.draggable = false; return i; }
function rwIcon(r) { const i = new Image(); i.src = `art/spr/${REW_IMG[r] || 'ui_star'}.webp`; i.alt = ''; return i; }
let lastScore = null;
const WHO = { narr: 'New quest', mama: 'Mama says', giorgio: 'Giorgio says', sofiya: 'Aunt Sofiya says', dad: 'Tato says', oksana: 'Grandma Oksana says', andrii: 'Grandpa Andrii says', luli: 'Grandma Luli says', edi: 'Grandpa Edi says', daniela: 'Daniela says', aert: 'Aert says', eraldi: 'Eraldi says' };
function currentQuest() {
  if(activeQ&&questAvailable(activeQ))return activeQ;
  const pickId=S.short&&shortReady()?'bed':S.invitation;
  return QUESTS.find(q=>q.id===pickId&&questAvailable(q))||QUESTS.find(questAvailable);
}
function renderHUD() {
  const sc = [S.star, S.heart, S.thumb, S.ice];
  ['sStar', 'sHeart', 'sThumb', 'sIce'].forEach((id, k) => { const el = $(id); el.textContent = sc[k]; if (lastScore && sc[k] > lastScore[k]) { const ch = el.parentNode; ch.classList.remove('bump'); void ch.offsetWidth; ch.classList.add('bump'); } }); lastScore = sc;
  $('lvl').textContent = `Level ${S.level}`; $('lvlIc').src = `art/spr/${SEASON_IMG[season()]}.webp`;
  { const tot = S.short?4:QUESTS.length, dn = S.short?dayProgress()+Number(S.done.includes('bed')):QUESTS.filter(q => S.done.includes(q.id)).length, pc = tot ? dn / tot * 100 : 0; $('progfill').style.width = Math.max(8, pc) + '%'; $('progme').style.left = Math.max(4, pc) + '%'; $('progtxt').textContent = `${dn}/${tot}`; }
  // progress dots: one per quest
  const dots = $('dots'); dots.innerHTML = '';
  QUESTS.forEach(q => { const i = document.createElement('i'); if (S.done.includes(q.id)) i.className = 'on'; dots.appendChild(i); });
  // the ONE big quest card
  const q = currentQuest();
  $('qwrap').style.visibility = q ? 'visible' : 'hidden';
  if (q) { $('qIc').replaceChildren(qIcon(q)); $('qT').textContent = q.t; $('qRw').replaceChildren(rwIcon(q.r)); const wh = q.who || 'narr'; $('qWho').textContent = WHO[wh] + ':'; $('qFace').src = wh === 'narr' ? 'art/spr/ui_star.webp' : CASTPIC(WHO_FACE[wh]); $('qFace').classList.toggle('narr', wh === 'narr'); }
  // full list (behind 📋)
  const box = $('qlist'); box.innerHTML = '';
  const ordered = QUESTS.filter(o => !S.done.includes(o.id)).concat(QUESTS.filter(o => S.done.includes(o.id)));
  ordered.forEach(o => {
    const avail = questAvailable(o), done = S.done.includes(o.id);
    if (!avail && !done) return;
    const b = document.createElement('button'); b.className = 'q' + (done ? ' done' : '');
    const ic = document.createElement('span'); ic.className = 'ic'; if (done) { const ck = new Image(); ck.src = 'art/spr/ui_check.webp'; ic.appendChild(ck); } else ic.appendChild(qIcon(o));
    const t = document.createElement('span'); t.className = 't'; t.textContent = o.t;
    const rw = document.createElement('span'); rw.className = 'rw'; rw.appendChild(rwIcon(o.r));
    b.append(ic, t, rw);
    b.onclick = () => { if (done) { say('q_done'); return; } $('qlist').classList.remove('on'); startQuest(o); };
    box.appendChild(b);
  });
}
const QUEST_CALL = {
  ethan: ['mama', 'm_ethan', 'Ти можеш мені допомогти з Ітаном?', 'Can you help me with Ethan?'],
  reading: ['mama', 'm_book', 'Давай почитаємо на ніч книжку!', "Let's read a bedtime book together!"],
  yard: ['dad', 'd_help', 'Adrian, I really need your help! Can you help me lift this?', ''],
};
function startQuest(q) {
  if (!q || busy) return; cancelDelivery();activeQ = q; const call = QUEST_CALL[q.id];
  const ad = AD.start[q.id] || (q.id === 'yard' && season() === 0 ? ['qs_leaves', 'Raking leaves! Big pile!'] : pick(AD.any));
  bubble(player.g, ad[1], '', 2400); act(player, 'talk', 1800);
  const w = say(ad[0]); if (call && npcs[call[0]]) { const myQ = q; w.then(() => { if (activeQ === myQ && !S.done.includes(myQ.id)) talk(...call); }); }
  goToQuest(q); renderHUD(); refreshMarkers();
}
$('qcard').onclick = () => { ac(); startQuest(currentQuest()); };
$('bHear').onclick = () => { ac(); const q = currentQuest(); if (q) say(q.vo); };
function fitList() { const l = $('qlist'); if (!l.classList.contains('on')) return; l.style.maxHeight = ''; const t = l.getBoundingClientRect().top, c = $('cam').getBoundingClientRect().top; l.style.maxHeight = Math.max(110, c - t - 12) + 'px'; }
$('bList').onclick = () => { $('qlist').classList.toggle('on'); fitList(); };
addEventListener('resize', () => setTimeout(fitList, 50));
function toast(big, small = '') {
  const t = $('toast'); t.innerHTML = ''; t.append(big); if (small) { const s = document.createElement('small'); s.textContent = small; t.appendChild(s); }
  t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1500);
}
function confetti(n = 24, set = ['⭐', '💖', '🎉', '✨', '🌟']) {
  const box = $('confetti');
  for (let i = 0; i < n; i++) { const e = document.createElement('i'); e.textContent = pick(set); e.style.left = rnd(0, 100) + 'vw'; e.style.animationDelay = rnd(0, 0.6) + 's'; e.style.fontSize = rnd(20, 40) + 'px'; box.appendChild(e); setTimeout(() => e.remove(), 2600); }
}
function reward(type, n = 1) {
  if (type === 'thumb') { S.thumb += n; } else if (type === 'star') S.star += n; else if (type === 'heart') S.heart += n; else if (type === 'ice') S.ice += n;
  save(); renderHUD(); chime(); if (type !== 'thumb') { sfx('sparkle', 0.8); confetti(type === 'star' ? 18 : 12, type === 'heart' ? ['💖', '❤️', '💕'] : undefined); act(player, 'cheer', 1400); }
  toast({ star: '⭐', heart: '❤️', thumb: '👍', ice: '🍦' }[type].repeat(Math.min(n, 3)), type === 'thumb' ? 'Thumbs up!' : '+' + n);
}
/* speech bubbles above characters */
function bubble(target, text, sub = '', ms = 2800) {
  const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
  $('bubbles').appendChild(el);
  const b = { el, target, until: performance.now() + ms };
  bubbles.push(b);
}
const bubbles = [];
// a character says a line: bubble + real voice + a little talking gesture
function talk(who, key, text, sub = '') {
  const n = who === 'player' ? player : npcs[who];
  const g = who === 'player' ? player.g : n && n.g; if (!g) return;
  bubble(g, text, sub, 3200);
  if (key) say(key);
  if (n && n !== player) { act(n, 'talk', 2400); facePlayer(n, true); n.lastTalk = performance.now(); }
}

/* ---------------- movement ---------------- */
let travelVersion=0,transitionVersion=0;
let pending = null; // {zone, pos, onArrive}
function walkTo(zoneId, pos, onArrive) {
  const version=++travelVersion;
  if(!onArrive)cancelDelivery();
  if(zoneId===zone.id&&!pos){pending=null;player.portalGoal=null;player.arrive=null;player.path=[];onArrive?.();return}
  if (zoneId !== zone.id) {
    const via = zone.portals.find(p => p.to === zoneId) || zone.portals.find(p => p.to === 'floor1');
    if (!via) return;
    player.arrive=null; pending = { zone: zoneId, pos, onArrive };
    player.path = findPath(zone, player.g.position, via.pos); player.portalGoal = via;
    return;
  }
  pending = null; player.portalGoal = zone.portals.find(p => p.pos.distanceTo(pos) < 0.8) || null;
  player.path = findPath(zone, player.g.position, pos);
  player.arrive = onArrive || null;
  if (!player.path.length) { const f = player.arrive; player.arrive = null; if (f) setTimeout(()=>{if(version===travelVersion)f()}, 30); else onPathEnd(); }
}
function goToQuest(q) {
  const st = q && stepOf(q); if (!st || S.done.includes(q.id)) return;
  if (st.collect) {
    if (zone.id !== st.zone) { walkTo(st.zone, null, () => goToQuest(q)); return; }
    const left = st.collect.left || st.collect.pts; if (!left.length) return;
    const p = left.slice().sort((a, b) => W(a[0], a[1]).distanceTo(player.g.position) - W(b[0], b[1]).distanceTo(player.g.position))[0];
    walkTo(zone.id, W(p[0], p[1]));
    return;
  }
  if(q.id==='bed'&&st.hug)bedtimeMama();
  const tgt = stepTarget(st);
  if (!tgt) return;
  if (tgt.zone !== zone.id) { walkTo(tgt.zone, null, () => goToQuest(q)); return; }
  let pos = tgt.pos.clone();
  if (tgt.npc) { const d = player.g.position.clone().sub(pos); d.y = 0; if (d.length() < 0.01) d.set(0, 0, 1); pos.add(d.normalize().multiplyScalar(0.75)); }
  walkTo(zone.id, pos, () => arriveStep(q));
}
function switchZone(id, spawn) {
  const transition=++transitionVersion;
  const itinerary=pending,version=travelVersion;
  const f = $('fade'); f.style.opacity = 1;
  const from = zone && zone.id, inside = z => z === 'floor1' || z === 'floor2';
  const line = from === 'floor1' && id === 'floor2' ? ['wa_up', "Let's go upstairs!"] : from === 'floor2' && id === 'floor1' ? ['wa_down', 'Going downstairs!'] : inside(from) && !inside(id) ? (season() === 1 ? ['wa_cold', "Brrr, it's cold out here!"] : ['wa_out', "Let's go outside!"]) : !inside(from) && inside(id) && from ? ['wa_in', 'Back inside!'] : null;
  if (line && started && Math.random() < 0.8) setTimeout(() => blurt(line[0], line[1]), 380);
  setTimeout(() => {
    if(transition!==transitionVersion)return;
    if(version!==travelVersion){f.style.opacity=0;return}
    if (zone) zone.group.visible = false;
    zone = zones[id]; zone.group.visible = true;
    setBackdrop(id); zoneMusic(id);
    player.g.position.copy(W(spawn[0], spawn[1])); player.path = [];
    zone.group.add(player.g);
    const outside = id === 'backyard' || id === 'circle';
    if (player.look !== 'adrian_pj') setLook(outside ? outdoorLook() : 'adrian_home');
    if (!outside) setBike(false);
    $('zTx').textContent = { floor1: 'Downstairs', floor2: 'Upstairs', backyard: 'Backyard', circle: 'Street' }[id]; $('zIc').src = 'art/spr/' + { floor1: 'i_stairs', floor2: 'i_stairs', backyard: 'leaf1', circle: 'i_bike' }[id] + '.webp';
    zoom = ZOOM[id]; refreshMarkers(); snapCam();
    f.style.opacity = 0;
    if(itinerary&&pending===itinerary){
      pending=null;
      walkTo(itinerary.zone,itinerary.pos,itinerary.onArrive);
    }
  }, 350);
}
function setBike(on) {
  player.bikeOn = on;
  if (on && !player.bike && MODELS.bike) { player.bike = fit(MODELS.bike, 0.62); player.bike.rotation.y = -Math.PI / 2; player.g.add(player.bike); }
  if (player.bike) player.bike.visible = on;
  player.speed = on ? 4.2 : 2.3;
}
function setHold(icon) {
  if (player.holdSprite) { clearHint(player.holdSprite); player.holdSprite = null; }
  player.hold = icon;
  if (icon) { player.holdSprite = emojiSprite(icon, 0.45, '#ffffffee'); player.holdSprite.position.y = 1.45; player.g.add(player.holdSprite); }
}


/* ---------------- 🚲 race Max and Kapuchino around the circle ---------------- */
let RACE = null, EXTRAS_P = null, GRAND_P = null;
// the grandparents (level 3) are only downloaded when they are needed
function loadGrand() { return GRAND_P || (GRAND_P = Promise.all(['oksana', 'andrii', 'luli', 'edi'].map(async n => { try { MODELS[n] = await loadModel(n); } catch (e) { console.warn('missing model', n); } }).concat(loadCousins()))); }
// the three cousins (Daniela, Aert, Eraldi) ship in ONE bundle to stay under the host's file limit
function loadCousins() {
  return fetch('./models/cousins.json').then(r => r.json()).then(j => Promise.all(Object.keys(j).map(n => new Promise(res => {
    const bin = atob(j[n]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    loader.parse(u8.buffer, './', g => { MODELS[n] = g.scene; res(); }, () => res());
  })))).catch(e => console.warn('missing cousins'));
}
const RACER_YAW = { max: 0, kapu: 0 };
function snowman3D(z, x, y) {
  const g = new THREE.Group(); const sm = mat(0xffffff, 0.9);
  [[0.42, 0.38], [0.31, 1.0], [0.22, 1.47]].forEach(([r, h]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), sm); b.position.y = h; b.castShadow = true; g.add(b); });
  const coal = mat(0x222222, 0.6); [[-0.07, 1.53, 0.19], [0.07, 1.53, 0.19], [0, 1.08, 0.3], [0, 0.94, 0.3]].forEach(p => { const c = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), coal); c.position.set(...p); g.add(c); });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 10), mat(0xff8a1e)); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.47, 0.3); g.add(nose);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 20), mat(0x1b1b1b)); hat.position.y = 1.76; g.add(hat); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 24), mat(0x1b1b1b)); brim.position.y = 1.66; g.add(brim);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.05, 20), mat(0xd62828)); band.position.y = 1.7; g.add(band);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 20), mat(0xd62828)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.27; g.add(scarf);
  [-1, 1].forEach(sd => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.55, 6), mat(0x6b4226)); a.position.set(sd * 0.48, 1.08, 0); a.rotation.z = sd * -1.0; g.add(a); });
  g.position.copy(W(x, y)); shadowy(g); z.group.add(g); z.obstacles.push([(x - 1.2) * FT, (y - 1.2) * FT, (x + 1.2) * FT, (y + 1.2) * FT]);
  return g;
}
async function startRace() {
  if (EXTRAS_P) await EXTRAS_P;
  return new Promise(done => {
    const z = zones.circle; const C0 = W(CIRC.x, CIRC.y);
    const lane = { adrian: 21 * FT, max: 18.2 * FT, kapu: 23.8 * FT };
    const A0 = -Math.PI / 2 + 0.04, LAPS = 2;
    const racers = ['max', 'kapu'].filter(n => MODELS[n]).map((n, i) => { const g = fit(MODELS[n], 0.95); const w = new THREE.Group(); w.add(g); g.rotation.y = RACER_YAW[n]; z.group.add(w); return { n, w, d: 0, v: 0, base: [3.05, 2.85][i], phase: Math.random() * 6 }; });
    const place = (obj, r, d) => { const a = A0 + d / r; obj.position.set(C0.x + Math.cos(a) * r, 0, C0.z + Math.sin(a) * r); obj.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a)); };
    busy = true; setBike(true); player.path = []; document.body.classList.add('racing');
    const total = LAPS * 2 * Math.PI * lane.adrian;
    RACE = { racers, d: 0, v: 0, boost: 0, go: false, lap: 1, finished: false, lane, place, total };
    place(player.g, lane.adrian, 0); racers.forEach(r => place(r.w, lane[r.n], 0));
    // HUD: countdown, pedal button, places
    const hud = mk('div', 'race-hud', document.body);
    const cd = mk('div', 'race-cd', hud, '');
    const ped = mk('button', 'race-pedal', hud); ped.appendChild(sImg('i_bike')); mk('b', '', ped, 'Pedal!');
    const board = mk('div', 'race-board', hud); const lapEl = mk('div', 'race-lap', hud, 'Lap 1 / 2');
    const chips = { adrian: mk('div', 'race-chip', board), max: mk('div', 'race-chip', board), kapu: mk('div', 'race-chip', board) };
    chips.adrian.appendChild(Object.assign(new Image(), { src: 'art/cast/adrian.jpg' })); mk('span', '', chips.adrian, 'Adrian');
    chips.max.appendChild(sImg('max')); mk('span', '', chips.max, 'Max'); chips.kapu.appendChild(sImg('kapu')); mk('span', '', chips.kapu, 'Kapuchino');
    RACE.hud = hud; RACE.chips = chips; RACE.lapEl = lapEl; RACE.done = done;
    const tap = e => { e.preventDefault(); if (!RACE || !RACE.go) return; RACE.boost = Math.min(3, RACE.boost + 0.75); ped.classList.remove('kick'); void ped.offsetWidth; ped.classList.add('kick'); tone(300 + Math.random() * 80, 0.06, 'triangle', 0.08); };
    ped.addEventListener('pointerdown', tap);
    const steps = ['3', '2', '1', 'GO!'];
    say(['q_race', 'n_ready']);
    steps.forEach((t, i) => setTimeout(() => { if (!RACE) return; cd.textContent = t; cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop'); tone(i < 3 ? 520 : 880, 0.25, 'square', 0.1); if (t === 'GO!') { RACE.go = true; sfx('bell'); setTimeout(() => { cd.textContent = ''; say('n_pedal'); }, 900); } }, 3600 + i * 800));
  });
}
function raceTick(dt) {
  const R0 = RACE; if (!R0 || !R0.go || R0.finished) return;
  const frac = R0.d / R0.total;
  R0.boost = Math.max(0, R0.boost - dt * 0.9);
  R0.v = 2.2 + R0.boost * 1.2;
  R0.d += R0.v * dt; player.t += dt * R0.v * 0.5;
  R0.place(player.g, R0.lane.adrian, R0.d);
  R0.racers.forEach(r => {
    const rf = r.d / (LAPS_OF(R0) * 2 * Math.PI * R0.lane[r.n]);
    let v = r.base + Math.sin(performance.now() / 700 + r.phase) * 0.25;
    if (rf - frac > 0.08) v = 1.9;                       // waits for Adrian if far ahead
    if (frac - rf > 0.06) v = 4.2;                       // catches up if far behind
    if (frac > 0.85 && rf >= frac - 0.01) v = Math.min(v, R0.v - 0.35); // Adrian always wins the sprint
    if (rf > 0.985) v = 0;
    r.d += Math.max(0, v) * dt; R0.place(r.w, R0.lane[r.n], r.d);
    r.w.position.y = Math.abs(Math.sin(performance.now() / 120 + r.phase)) * 0.03;
  });
  // standings
  const prog = [['adrian', frac], ...R0.racers.map(r => [r.n, r.d / (2 * 2 * Math.PI * R0.lane[r.n])])].sort((a, b) => b[1] - a[1]);
  prog.forEach(([n], i) => { const c = R0.chips[n]; if (c) { c.style.order = i; c.classList.toggle('first', i === 0); } });
  if (R0.lap === 1 && frac >= 0.5) { R0.lap = 2; R0.lapEl.textContent = 'Lap 2 / 2'; say('n_lap'); }
  if (frac >= 1) {
    R0.finished = true; R0.go = false; sfx('bell'); confetti(30, ['🏆', '⭐', '🎉', '🚲']); toast('🏆', 'Adrian wins!'); R0.lapEl.textContent = '🏁 Finish!';
    say(['n_racewin', 'ad_whee']); act(player, 'cheer', 2500);
    setTimeout(() => { R0.hud.remove(); R0.racers.forEach(r => r.w.parent && r.w.parent.remove(r.w)); setBike(false); busy = false; RACE = null; document.body.classList.remove('racing'); R0.done(); }, 4200);
  }
}
function LAPS_OF() { return 2; }

/* ---------------- quest flow ---------------- */
let busy = false;
async function arriveStep(q) {
  if (Math.random() < 0.3) setTimeout(() => mumble('think'), 300);
  if (busy || !questAvailable(q)) return;
  const st = stepOf(q); if (!st) return;
  activeQ = q;
  const npc = st.npc ? npcs[st.npc] : null;
  if (npc) facePlayer(npc, true);
  if (st.sfx) sfx(st.sfx);
  if (st.pick) { setHold(st.pick); pop(); act(player, 'cheer', 900); talk('player', st.vo, st.say); return nextStep(q); }
  if (st.give) {
    if (player.hold) { setHold(null); pop(); }
    if (st.npc === 'vincent') { bubble(npc.g, st.say); setTimeout(() => sfx('purr', 0.8), 900); }
    else { bubble(npc.g, st.say); say(st.vo); }
    if (st.npc === 'ethan' && npcs.mama) setTimeout(() => talk('mama', 'm_thanks', 'Дякую, дякую, Адріянчику!', 'Thank you, thank you, Adrian!'), 2200);
    return nextStep(q);
  }
  if (st.bike) { setBike(true); talk('player', [st.vo, 'ad_whee'], st.say); return nextStep(q); }
  if (st.race) { await startRace(); return nextStep(q); }
  if (st.eat) { await eatDinner(); return nextStep(q); }
  if (st.hug) {
    const gm = npc && npc.id === 'oksana';
    setLook('adrian_pj'); say(gm ? pick(['uk_love', 'f_hug']) : pick(['ad_mama', 'f_lovemama', 'uk_love', 'f_hug'])); setTimeout(() => gm ? talk('oksana', 'ok_night', ...L3TXTX('ok_night')) : talk('mama', 'm_love', 'Люблю тебе, сонечко!', 'I love you, sunshine!'), 1700); act(npc, 'cheer', 1800);
    toast('🤗', 'Big hug!'); confetti(14, ['💖', '💕', '🤗']); pop(); await new Promise(r => setTimeout(r, 2600)); return nextStep(q);
  }
  if (st.sleep) { return bedtime(q); }
  if (st.mini) {
    busy = true; player.path = [];
    const ok = await runMini(st.mini, npc);
    busy = false; if (st.mini === 'stadium') setBike(false);
    if (!ok) return;
    if (npc) praise(npc);
    return nextStep(q);
  }
  if (st.say) talk('player', st.vo, st.say);
  nextStep(q);
}
function nextStep(q) {
  qstate[q.id] = (qstate[q.id] || 0) + 1;
  if (qstate[q.id] >= q.steps.length) {
    if (!S.done.includes(q.id)) S.done.push(q.id);
    recordQuest(q);
    if (q.id === 'snowman' && zones.backyard && !zones.backyard.snowman) zones.backyard.snowman = snowman3D(zones.backyard, 36, 23.5);
    if (q.id === 'plant' && zones.backyard) orchard3D(zones.backyard, true);
    if (q.r !== 'ice') reward(q.r);
    activeQ = null; save(); bedtimeMama();
    const nxt = currentQuest();
    if (nxt && nxt.id === 'bed') setTimeout(() => { if (HOST() === 'oksana') talk('oksana', null, 'Час спати, сонечко!', 'Time for bed, sunshine!'); else bubble(npcs.mama.g, 'Time for bed, Adrian!'); say('n_bedready'); }, 2600);
    else if (nxt) setTimeout(() => { if (!busy && !activeQ) say(nxt.vo); }, 3200);
  }
  renderHUD(); refreshMarkers();
  const st = stepOf(q);
  if (st && qstate[q.id] < q.steps.length) { activeQ = q; renderHUD(); setTimeout(() => {if(activeQ===q)goToQuest(q)}, 900); }
}
function praise(npc) {
  if (performance.now() - (npc.lastTalk || 0) < 5000) return;
  const L = { mama: pick([['m_praise', 'Молодець, Адріане!', 'Well done, Adrian!'], ['m_welldone', 'Well done, Adrian!', '']]), sofiya: ['s_super', 'Супер! Молодець!', 'Super! Well done!'], dad: ['d_team', 'Great teamwork, buddy!', ''], giorgio: ['g_bravo', 'Bravo, maestro!', ''] }[npc.id];
  if (L) { setTimeout(() => { talk(npc.id, L[0], L[1], L[2]); act(npc, 'cheer', 1500); }, 300); }
  else if (npc.id === 'vincent') { bubble(npc.g, 'Purrr…'); sfx('purr'); }
  else if (npc.id === 'ethan') { bubble(npc.g, 'Hee hee! 😄'); sfx('giggle'); }
}
function facePlayer(n, now) {
  if (n.id === 'ethan' || (n.rig && n.rig.sit)) return; // Ethan and anyone sitting stay put
  const d = player.g.position.clone().sub(n.g.position); const a = Math.atan2(d.x, d.z);
  if (now) n.g.rotation.y = a; else n.g.rotation.y += (wrapA(a - n.g.rotation.y)) * 0.1;
}
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
async function eatDinner() {
  const z = zones.floor1; const plates = [];
  [[45, 5.1], [47.6, 7.5], [45, 9.9], [42.4, 7.5]].forEach(([x, y]) => { const p = cylF(x, y, 0.55, 0.03, 0xffffff, 0.8); z.group.add(p); plates.push(p); const f = emojiSprite(S.level >= 3 ? '🍯' : S.level >= 2 ? '🥟' : '🥞', 0.28, null); f.position.copy(W(x, y, 0.95)); z.group.add(f); plates.push(f); });
  if (npcs.luli) talk('luli', 'lu_tabledone', ...L3TXTX('lu_tabledone')); else talk('mama', 'm_smachnogo', 'Смачного!', 'Enjoy your meal!'); setTimeout(() => { bubble(player.g, 'Смачно! Yummy!'); say(pick(['uk_tasty', 'w_icecream'])); }, 1900);
  toast('🍽️', 'Yum yum!');
  await new Promise(r => setTimeout(r, 2600));
  plates.forEach(p => z.group.remove(p));
}
async function bedtime(q) {
  setLook('adrian_pj'); talk('player', 'n_pj', 'Pajamas on!');
  await new Promise(r => setTimeout(r, 1800));
  if (HOST() === 'oksana') talk('oksana', null, 'Добраніч, Адріанку!', 'Good night, little Adrian!'); else talk('mama', 'm_night', 'На добраніч, Адріане!', 'Good night, Adrian!');
  const f = $('fade'); f.style.background = '#1d2140'; f.style.opacity = 0.75;
  await new Promise(r => setTimeout(r, 2200));
  qstate[q.id] = q.steps.length; if (!S.done.includes(q.id)) S.done.push(q.id); S.ending='night'; save();
  goodNight();
  setTimeout(() => { f.style.opacity = 0; setTimeout(() => f.style.background = '', 400); }, 600);
}

/* ---------------- screens: good night -> celebration -> next level ---------------- */
/* ---------------- intro trailer: plays every time Play is pressed (Skip button) ---------------- */
function introSrc() { const r = innerWidth / innerHeight; return 'video/' + (r < 0.85 ? 'intro_tall' : r < 1.5 ? 'intro_ipad' : 'intro_wide') + '.mp4'; }
function playIntro(done) {
  const box = $('intro'), v = $('introVid'); let over = false;
  const finish = () => { if (over) return; over = true; v.pause(); box.classList.remove('on'); v.removeAttribute('src'); v.load(); done(); };
  hush(); music(null);
  v.src = introSrc(); v.currentTime = 0; v.muted = false;
  v.volume = Math.min(1, Math.max(0.15, (S.vol.music + S.vol.voice) / 200));
  box.classList.add('on');
  v.onended = finish; v.onerror = finish; $('introSkip').onclick = e => { e.stopPropagation(); finish(); };
  v.play().catch(() => { v.muted = true; v.play().catch(finish); });
}
function showScreen(id, on = true) { $(id).classList.toggle('on', on); }
function goodNight() {
  music(null); showScreen('night'); album.memories();

  setTimeout(() => $('night').classList.contains('on') && say(S.level >= 3 ? ['b_sleepy', 'n_goodnight', 'b_nethan', 'b_nvincent', 'uk_night', 'b_tomorrow'] : ['b_sleepy', 'n_goodnight', 'b_nmama', 'b_ntato', 'b_nethan', 'b_nvincent', 'uk_night', 'b_tomorrow']), 500);
}
$('wake').onclick = () => { ac(); showScreen('night', false); levelComplete(); };
function levelComplete() {
  S.ending='reward';save();
  if (S.level >= 2) loadGrand(); // warm up the grandparents for level 3
  showScreen('win'); music('win'); confetti(40);
  $('winT').textContent = `Level ${S.level} complete!`;
  const tot = $('winTot'); tot.innerHTML = '';
  [['⭐', S.star], ['❤️', S.heart], ['👍', S.thumb], ['🍦', S.ice]].forEach(([e, v]) => { const c = document.createElement('div'); c.className = 'chip'; c.textContent = e + ' ' + v; tot.appendChild(c); });
  const row = $('winOpts'); row.innerHTML = '';
  [['🍦', 'Vanilla', 'n_vanilla'], ['🍫', 'Chocolate', 'n_chocolate'], ['🍓', 'Strawberry', 'n_strawberry']].forEach(([e, n, k]) => {
    const b = document.createElement('button'); b.className = 'opt'; b.innerHTML = `${e}<small></small>`; b.querySelector('small').textContent = n;
    b.onclick = async () => {
      if (row.dataset.picked) return; row.dataset.picked = 1;
      b.classList.add('ok'); confetti(30, [e, '✨', '🎉']);
      await Promise.race([say([k,'n_nextlvl']),new Promise(resolve=>setTimeout(resolve,4500))]);
      if(S.level>=2){await loadGrand();if(!grandReady()){delete row.dataset.picked;GRAND_P=null;storageWarning('Family models could not load. Check your connection and choose again.');return}}
      S.ice++;newDay(S.level+1); save(); delete row.dataset.picked;
      showScreen('win', false); rebuildWorld(); music('home'); if(S.level>=4)album.replay();
    };
    row.appendChild(b);
  });
  setTimeout(()=>{if($('win').classList.contains('on')&&!row.dataset.picked)say('n_lvl')},700);
}

/* ---------------- mini-games ---------------- */
let cardResolve = null;
const MINI_ART = {}; // key -> loaded Image (illustrated scenes for the mini-games)
function miniArt(k) { if (!MINI_ART[k]) { const im = new Image(); im.src = 'art/mini/' + k + '.jpg'; MINI_ART[k] = im; } return MINI_ART[k]; }
function openCard(title, sub, art) {
  const m = $('mini'), c = $('card'); c.innerHTML = '';
  if (art) { const h = document.createElement('div'); h.className = 'hero'; h.style.backgroundImage = `url(art/mini/${art}.jpg)`; c.appendChild(h); }
  const h = document.createElement('h2'); h.textContent = title; c.appendChild(h);
  if (sub) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = sub; c.appendChild(p); }
  const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.onclick = () => { closeCard(); if (cardResolve) { const r = cardResolve; cardResolve = null; r(false); } }; c.appendChild(x);
  m.classList.add('on'); return c;
}
function closeCard(keepVoice) { $('mini').classList.remove('on'); if (!keepVoice) hush(); }
function finishCard(ok = true, ms = 1100) { const r = cardResolve; cardResolve = null; setTimeout(() => { closeCard(ms > 1500); r && r(ok); }, ms); }
function runMini(kind, npc) {
  return new Promise(res => {
    cardResolve = res;
    const [type, arg] = kind.split(':');
    if (STAGE_GAMES[kind]) { L2P_P.then(() => STAGE_GAMES[kind]()); return; }
    ({ piano: miniPiano, 'scrub': miniScrub, sort: miniSort, count: miniCount, add: miniAdd, read: miniRead, readpic: miniReadPic, flags: miniFlags, cook: miniCook, cook2: miniCook, moves: miniMoves, catplay: miniCatPlay, peek: miniPeek, lesson: miniLesson, decorate: miniDecorate })[type](arg, kind);
  });
}
function progDots(n) { const d = document.createElement('div'); d.className = 'prog'; for (let i = 0; i < n; i++) d.appendChild(document.createElement('i')); return { el: d, set: k => [...d.children].forEach((c, i) => c.classList.toggle('on', i < k)) }; }
const YES = ['n_yes1', 'n_yes2', 'n_yes3', 'n_yes4'];

/* piano: listen, then copy */
const NOTES = [['C', 261.6, '#ef5b5b'], ['D', 293.7, '#f39b33'], ['E', 329.6, '#e8c21a'], ['G', 392.0, '#47b35f'], ['A', 440.0, '#4a8fe0']];
function miniPiano() {
  const L2 = S.level >= 2;
  const c = openCard('🎹 Piano with Giorgio', L2 ? 'Let\'s play "Hot Cross Buns"! Listen, then copy me.' : 'Listen to Giorgio, then play the same notes!', 'piano');
  const tune = (n, keys) => Array.from({ length: n }, () => pick(keys));
  const rounds = L2 ? [['E', 'D', 'C'], ['E', 'D', 'C'], ['C', 'C', 'C', 'C', 'D', 'D', 'D', 'D'], ['E', 'D', 'C']] : [tune(3, ['C', 'D', 'E']), tune(4, ['C', 'D', 'E', 'G']), tune(4, ['C', 'D', 'E', 'G', 'A']), tune(5, ['C', 'D', 'E', 'G', 'A'])];
  const info = document.createElement('div'); info.className = 'big'; info.style.fontSize = '30px'; info.style.minHeight = '64px'; c.appendChild(info);
  const keys = document.createElement('div'); keys.className = 'keys'; c.appendChild(keys);
  const pd = progDots(rounds.length); c.appendChild(pd.el);
  const btn = {};
  NOTES.forEach(([n, f, col]) => { const k = document.createElement('button'); k.className = 'key'; k.style.background = col; k.textContent = n; keys.appendChild(k); btn[n] = k; k.onclick = () => press(n); });
  let r = 0, idx = 0, listening = false;
  const play = (n, d = 0) => setTimeout(() => { tone(NOTES.find(x => x[0] === n)[1], 0.5, 'triangle', 0.3); btn[n].classList.add('lit'); setTimeout(() => btn[n].classList.remove('lit'), 300); }, d);
  async function demo() {
    listening = false; idx = 0; info.textContent = '👂 Listen…'; await say('g_listen');
    rounds[r].forEach((n, i) => play(n, 300 + i * 580));
    setTimeout(() => { listening = true; info.textContent = '🎵 Your turn! ' + rounds[r].map(() => '•').join(' '); say('g_turn'); }, 300 + rounds[r].length * 580 + 200);
  }
  function press(n) {
    play(n);
    if (!listening) return;
    if (n === rounds[r][idx]) {
      idx++; info.textContent = '🎵 ' + rounds[r].map((x, i) => i < idx ? x : '•').join(' ');
      if (idx === rounds[r].length) { listening = false; reward('thumb'); r++; pd.set(r); if (r === rounds.length) { info.textContent = '🎉 Bravo, maestro!'; say('g_bye'); finishCard(true, 2600); } else setTimeout(demo, 1200); }
    } else { listening = false; info.textContent = '🙂 Almost! Listen again.'; say('g_almost'); setTimeout(demo, 1900); }
  }
  say('g_hi'); setTimeout(demo, 2600);
}

/* scrub: rub away crumbs / leaves / snow / grime */
function miniScrub(kind) {
  const cfg = {
    rug: { t: '🧹 Vacuum the rug', s: 'Rub the crumbs away! Some crumbs are stubborn, rub them twice!', vo: 'n_rug', img: 'rug_top', bg: (g, w, h) => { g.fillStyle = '#f2ede2'; g.fillRect(0, 0, w, h); g.fillStyle = '#a9b89c'; for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) if ((x + y) % 2 === 0) { const cx = 50 + x * 100, cy = 50 + y * 100; g.beginPath(); g.moveTo(cx, cy - 48); g.lineTo(cx + 48, cy); g.lineTo(cx, cy + 48); g.lineTo(cx - 48, cy); g.fill(); } }, dirt: ['#8a5a3b', '#b07a4f', '#5b3c28', '#e3c06b', '#c94f4f'], n: 115, r: [5, 12], icon: '🧹' },
    plate: { t: '🧽 Wash the dishes', s: 'Scrub every plate until it sparkles! Sticky spots need extra scrubbing.', vo: 'n_plate', img: 'plate_top', bg: (g, w, h) => { g.fillStyle = '#cfe8ff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2, h / 2, 170, 0, 7); g.fill(); g.strokeStyle = '#4a8fe0'; g.lineWidth = 10; g.beginPath(); g.arc(w / 2, h / 2, 160, 0, 7); g.stroke(); }, dirt: ['#d9a441', '#b5562f', '#8a5a3b', '#7a3e8f'], n: 60, r: [10, 22], icon: '🧽', inCircle: 150, plates: 4 },
    leaves: { t: '🍂 Rake leaves with Tato', s: 'Rake all the leaves into the pile!', vo: ['d_leaves', 'n_leaves'], img: 'lawn_top', bg: (g, w, h) => { g.fillStyle = '#7fae55'; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = i % 2 ? '#74a24c' : '#89b85f'; g.fillRect(Math.random() * w, Math.random() * h, 3, 9); } }, dirt: ['#e8913a', '#d9572b', '#f0b440', '#b5612a'], n: 135, r: [9, 16], icon: '🍁' },
    snow: { t: '❄️ Shovel snow with Tato', s: 'Clear the snow off the driveway!', vo: ['d_snow', 'n_snow'], bg: (g, w, h) => { g.fillStyle = '#9a958f'; g.fillRect(0, 0, w, h); g.fillStyle = '#8c8781'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 30, 4); }, dirt: ['#ffffff', '#f3f7fb', '#e8eef5'], n: 120, r: [20, 34], icon: '⛄' },
    water: { t: '🌷 Water the garden', s: 'Water every flower!', vo: ['d_water', 'n_water'], bg: (g, w, h) => { g.fillStyle = '#6b4a35'; g.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { const x = 50 + (i % 6) * 100, y = 120 + Math.floor(i / 6) * 170; g.fillStyle = '#4caf50'; g.fillRect(x - 3, y, 6, 60); g.fillStyle = pick(['#f48fb1', '#ffd25b', '#b39ddb', '#ff8a65']); g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); } }, dirt: ['#7a5844', '#83614b'], n: 50, r: [22, 30], icon: '💧' },
  }[kind];
  const c = openCard(cfg.t, cfg.s);
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 400; cv.className = 'scrub'; c.appendChild(cv);
  const bar = document.createElement('div'); bar.className = 'bar'; const bi = document.createElement('i'); bar.appendChild(bi); c.appendChild(bar);
  const g = cv.getContext('2d');
  const dirt = document.createElement('canvas'); dirt.width = 600; dirt.height = 400; const dg = dirt.getContext('2d');
  let plate = 0; const plates = cfg.plates || 1;
  function setup() {
    dg.clearRect(0, 0, 600, 400);
    for (let i = 0; i < cfg.n; i++) {
      let x = rnd(20, 580), y = rnd(20, 380);
      if (cfg.inCircle) { const a = rnd(0, 7), r = rnd(0, cfg.inCircle - 20); x = 300 + Math.cos(a) * r; y = 200 + Math.sin(a) * r; }
      dg.fillStyle = pick(cfg.dirt); dg.beginPath(); dg.ellipse(x, y, rnd(...cfg.r), rnd(...cfg.r) * 0.7, rnd(0, 3), 0, 7); dg.fill();
    }
    draw();
  }
  const im = cfg.img ? miniArt(cfg.img) : null; if (im && !im.complete) im.onload = () => draw();
  function draw() { g.clearRect(0, 0, 600, 400); if (im && im.complete && im.naturalWidth) g.drawImage(im, 0, 0, 600, 400); else cfg.bg(g, 600, 400); g.drawImage(dirt, 0, 0); if (cursor) { g.font = '54px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(cfg.icon, cursor[0], cursor[1]); } }
  const total0 = () => { const d = dg.getImageData(0, 0, 600, 400).data; let n = 0; for (let i = 3; i < d.length; i += 64) if (d[i] > 20) n++; return n; };
  let start = 0, cursor = null, down = false, done = false;
  setup(); start = total0();
  const pos = e => { const r = cv.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) / r.width * 600, (t.clientY - r.top) / r.height * 400]; };
  function rub(e) {
    if (done) return; e.preventDefault(); const [x, y] = pos(e); cursor = [x, y];
    if (down) { dg.globalCompositeOperation = 'destination-out'; dg.globalAlpha = 0.72; dg.beginPath(); dg.arc(x, y, 34, 0, 7); dg.fill(); dg.globalAlpha = 1; dg.globalCompositeOperation = 'source-over'; if (Math.random() < 0.15) tone(rnd(300, 500), 0.05, 'sine', 0.05); }
    draw();
    const left = total0(), pct = Math.max(0, 1 - left / start); bi.style.width = Math.round(pct * 100) + '%';
    if (pct > 0.93) {
      plate++;
      if (plate < plates) { reward('thumb'); say('n_platenext'); setup(); start = total0(); bi.style.width = '0'; }
      else { done = true; dg.clearRect(0, 0, 600, 400); draw(); reward('thumb'); say('n_clean'); finishCard(true, 1800); }
    }
  }
  cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture(e.pointerId); rub(e); });
  cv.addEventListener('pointermove', rub);
  cv.addEventListener('pointerup', () => { down = false; });
  say(cfg.vo);
}

/* laundry sort: whites vs colors */
function miniSort() {
  const c = openCard('🧺 Sort the laundry', 'Whites in the white basket, darks in the dark basket, colors in the rainbow basket!', 'laundry');
  const SH = { shirt: 'M30 12 L45 4 L55 4 L70 12 L92 28 L80 44 L70 37 L70 96 L30 96 L30 37 L20 44 L8 28 Z', pants: 'M24 4 L76 4 L82 96 L58 96 L50 38 L42 96 L18 96 Z', sock: 'M34 4 L62 4 L62 58 L88 72 L84 96 L44 96 L34 82 Z', dress: 'M38 4 L62 4 L60 30 L86 96 L14 96 L40 30 Z' };
  const items = shuffle([['shirt', '#ffffff', 'w'], ['sock', '#ffffff', 'w'], ['pants', '#f4f1ea', 'w'], ['dress', '#ffffff', 'w'], ['pants', '#1f2a44', 'd'], ['sock', '#222222', 'd'], ['shirt', '#3b3b46', 'd'], ['dress', '#1d2b5a', 'd'], ['dress', '#e85b9b', 'c'], ['shirt', '#47b35f', 'c'], ['sock', '#f39b33', 'c'], ['shirt', '#4a8fe0', 'c']]);
  const big = document.createElement('div'); big.className = 'big'; c.appendChild(big);
  const row = document.createElement('div'); row.className = 'opts';
  const bw = document.createElement('button'); bw.className = 'opt'; bw.innerHTML = '🤍<small>White basket</small>';
  const bd = document.createElement('button'); bd.className = 'opt'; bd.innerHTML = '🖤<small>Dark basket</small>';
  const bc = document.createElement('button'); bc.className = 'opt'; bc.innerHTML = '🌈<small>Rainbow basket</small>';
  row.append(bw, bd, bc); c.appendChild(row);
  const pd = progDots(items.length); c.appendChild(pd.el);
  let i = 0;
  function show() { const [k, col] = items[i]; big.innerHTML = ''; const ns = 'http://www.w3.org/2000/svg'; const sv = document.createElementNS(ns, 'svg'); sv.setAttribute('viewBox', '0 0 100 100'); sv.setAttribute('width', '120'); sv.setAttribute('height', '120'); const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', SH[k]); pth.setAttribute('fill', col); pth.setAttribute('stroke', '#2b2340'); pth.setAttribute('stroke-width', '3'); pth.setAttribute('stroke-linejoin', 'round'); sv.appendChild(pth); big.style.background = '#dfe7ef'; big.appendChild(sv); }
  function choose(k, b) { if (i >= items.length) return; if (items[i][2] === k) { pop(); b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 300); i++; pd.set(i); if (i === items.length) { reward('thumb'); say('n_sorted'); big.textContent = '🧺✨'; finishCard(); } else show(); } else { boop(); b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 400); say({ w: 'n_white', d: 'n_dark', c: 'n_colorful' }[items[i][2]]); } }
  bw.onclick = () => choose('w', bw); bd.onclick = () => choose('d', bd); bc.onclick = () => choose('c', bc);
  show(); say('n_sort3');
}

/* generic multiple choice. R.prompt / R.hint / option.say are voice keys (or arrays of keys) */
function choiceGame(title, sub, rounds, onDone, opts = {}) {
  const c = openCard(title, sub, opts.art);
  const big = document.createElement('div'); big.className = 'big'; c.appendChild(big);
  const row = document.createElement('div'); row.className = 'opts' + (opts.four ? ' four' : ''); c.appendChild(row);
  const pd = progDots(rounds.length); c.appendChild(pd.el);
  let r = 0, tries = 0, lock = false;
  function show() {
    const R = rounds[r]; big.innerHTML = ''; tries = 0; lock = false;
    if (R.html) big.appendChild(R.html()); else big.textContent = R.visual;
    row.innerHTML = '';
    shuffle(R.options).forEach(o => {
      const b = document.createElement('button'); b.className = 'opt' + (opts.pic ? ' pic' : '');
      b.textContent = o.label; if (o.small) { const s = document.createElement('small'); s.textContent = o.small; b.appendChild(s); }
      if (o.say) { const sp = document.createElement('span'); sp.className = 'say'; sp.textContent = '🔊'; sp.onclick = ev => { ev.stopPropagation(); say(o.say); }; b.appendChild(sp); }
      b.onclick = async () => {
        if (lock) return;
        if (o.ok) {
          lock = true; b.classList.add('ok'); reward('thumb'); r++; pd.set(r);
          const w = say(R.yes || pick(YES));
          if (r === rounds.length) { await w; onDone && onDone(); finishCard(true, onDone ? 3200 : 1200); } else { await Promise.race([w, new Promise(z => setTimeout(z, R.yes ? 3500 : 1300))]); show(); }
        }
        else { b.classList.add('bad'); boop(); tries++; setTimeout(() => b.classList.remove('bad'), 400); say(tries > 1 && R.hint ? R.hint : (opts.wrong || 'n_try')); if (tries > 2 && opts.glow) [...row.children].forEach(x => { if (x.textContent.startsWith(R.options.find(z => z.ok).label)) x.style.outline = '4px solid var(--pink)'; }); }
      };
      row.appendChild(b);
    });
    if (R.prompt) say(R.prompt);
  }
  if (opts.intro) say(opts.intro).then(() => { if (r === 0) show(); }); else show();
  if (opts.intro) { big.textContent = opts.introPic || '👂'; }
}
function miniCount() {
  const things = ['🍎', '🦆', '⭐', '🚗', '🐟', '🎈', '🍓', '🐞'];
  const L = S.level;
  const rounds = Array.from({ length: 6 }, (_, i) => {
    const mixed = i >= 2; const [e, e2] = shuffle(things);
    const n = Math.floor(rnd(mixed ? 3 : 4, (mixed ? 10 : 9) + (L - 1) * 3)), m = mixed ? Math.floor(rnd(2, 7)) : 0;
    const opts = new Set([n]); if (mixed) opts.add(n + m); while (opts.size < 4) { const k = Math.max(1, Math.min(18, n + Math.floor(rnd(-3, 4)))); opts.add(k); }
    const pile = shuffle([...Array(n).fill(e), ...Array(m).fill(e2)]);
    return { html: () => { const w = document.createElement('div'); if (mixed) { const t = document.createElement('div'); t.style.cssText = 'font-size:24px;font-weight:800;margin-bottom:6px'; t.textContent = 'Count only the ' + e; w.appendChild(t); } const p = document.createElement('div'); p.style.cssText = 'font-size:40px;line-height:1.25;max-width:520px'; p.textContent = pile.join(''); w.appendChild(p); return w; },
      prompt: mixed ? 'n_countonly' : 'n_count', hint: 'n_counthint', options: [...opts].map(k => ({ label: String(k), ok: k === n })) };
  });
  choiceGame('✏️ Homework: counting', 'Count carefully and tap the right number.', rounds, null, { four: true, art: 'homework' });
}
function miniAdd() {
  const big = S.level >= 3;
  const rounds = Array.from({ length: 5 }, () => {
    const a = Math.floor(rnd(1, big ? 8 : 6)), b = Math.floor(rnd(1, big ? 6 : 5)), n = a + b, e = pick(['🍎', '🍪', '🐥', '🍓']);
    const opts = new Set([n]); while (opts.size < 3) opts.add(Math.max(1, n + Math.floor(rnd(-3, 4))));
    return { html: () => { const d = document.createElement('div'); d.style.fontSize = '42px'; d.textContent = `${e.repeat(a)} + ${e.repeat(b)}`; const t = document.createElement('div'); t.style.fontSize = '34px'; t.textContent = `${a} + ${b} = ?`; const w = document.createElement('div'); w.append(d, t); return w; }, prompt: 'n_add', hint: 'n_addhint', options: [...opts].map(k => ({ label: String(k), ok: k === n })) };
  });
  choiceGame('✏️ Homework: adding', 'Add them up and tap the answer.', rounds, null, { art: 'homework' });
}
const SIGHT = ['the', 'and', 'cat', 'dog', 'mom', 'see', 'red', 'big', 'can', 'go', 'up', 'me', 'run', 'sun'];
function miniRead() {
  const rounds = shuffle(SIGHT).slice(0, 6).map(w => {
    const look = SIGHT.filter(x => x !== w && (x[0] === w[0] || x.slice(-1) === w.slice(-1) || x.length === w.length));
    const others = [...new Set([...shuffle(look), ...shuffle(SIGHT.filter(x => x !== w))])].slice(0, 3);
    return { prompt: ['n_findword', 'w_' + w], hint: ['w_' + w], options: [w, ...others].map(x => ({ label: x, ok: x === w })), html: () => { const b = document.createElement('button'); b.className = 'say'; b.style.fontSize = '30px'; b.textContent = '🔊 Hear the word'; b.onclick = () => say(['n_findword', 'w_' + w]); return b; } };
  });
  choiceGame('📚 Reading time', 'Listen to the word, then find it!', rounds, null, { four: true, art: 'reading' });
}
function miniReadPic() {
  const set = [['🐱', 'cat', ['cap', 'car']], ['🐶', 'dog', ['dig', 'log']], ['☀️', 'sun', ['run', 'sit']], ['🐷', 'pig', ['big', 'pin']], ['🚌', 'bus', ['bug', 'but']], ['🍎', 'apple', ['ant', 'arm']], ['🐟', 'fish', ['fist', 'dish']]];
  const rounds = shuffle(set).slice(0, 5).map(([e, w, o]) => ({ visual: e, prompt: 'n_readpic', hint: ['w_' + w], options: [w, ...o].map(x => ({ label: x, ok: x === w })) }));
  choiceGame('📚 Reading time', 'Look at the picture and find its word!', rounds, null, { art: 'reading' });
}

/* flags: 10 rounds, 4 choices, look-alike flags on purpose */
const FLAGS = {
  Ukraine: { d: [['h', '#0057b7', '#ffd700']], like: ['Sweden', 'Poland'] },
  'United States': { d: 'usa', like: ['United Kingdom', 'Greece'] },
  'United Kingdom': { d: 'uk', like: ['United States', 'Switzerland'] },
  Canada: { d: 'canada', like: ['Austria', 'Switzerland', 'Denmark'] },
  Mexico: { d: 'mexico', like: ['Italy', 'Ireland'] },
  Brazil: { d: 'brazil', like: ['Bangladesh', 'Ireland'] },
  France: { d: [['v', '#0055a4', '#ffffff', '#ef4135']], like: ['Netherlands', 'Italy', 'Romania'] },
  Netherlands: { d: [['h', '#ae1c28', '#ffffff', '#21468b']], like: ['France', 'Austria'] },
  Italy: { d: [['v', '#009246', '#ffffff', '#ce2b37']], like: ['Ireland', 'Mexico', 'France'] },
  Ireland: { d: [['v', '#169b62', '#ffffff', '#ff883e']], like: ['Italy', 'Mexico'] },
  Germany: { d: [['h', '#000000', '#dd0000', '#ffce00']], like: ['Belgium', 'Romania'] },
  Belgium: { d: [['v', '#000000', '#fdda24', '#ef3340']], like: ['Germany', 'Romania'] },
  Romania: { d: [['v', '#002b7f', '#fcd116', '#ce1126']], like: ['Belgium', 'France'] },
  Poland: { d: [['h', '#ffffff', '#dc143c']], like: ['Indonesia', 'Austria'] },
  Indonesia: { d: [['h', '#ce1126', '#ffffff']], like: ['Poland', 'Austria'] },
  Austria: { d: [['h', '#ed2939', '#ffffff', '#ed2939']], like: ['Poland', 'Indonesia', 'Netherlands'] },
  Sweden: { d: 'sweden', like: ['Finland', 'Norway', 'Denmark'] },
  Norway: { d: 'norway', like: ['Denmark', 'Sweden'] },
  Denmark: { d: 'denmark', like: ['Norway', 'Switzerland'] },
  Finland: { d: 'finland', like: ['Sweden', 'Greece'] },
  Japan: { d: 'japan', like: ['Bangladesh', 'China'] },
  Bangladesh: { d: 'bangladesh', like: ['Japan', 'Brazil'] },
  Switzerland: { d: 'swiss', like: ['Denmark', 'Austria'] },
  Albania: { d: 'albania', like: ['China', 'Germany'] },
  Greece: { d: 'greece', like: ['Finland', 'United States'] },
  China: { d: 'china', like: ['Albania', 'Japan'] },
};
const cKey = n => 'c_' + n.toLowerCase().replace(/ /g, '_');
function flagSVG(name) {
  const f = FLAGS[name].d; const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 300 200'); s.setAttribute('width', '260'); s.style.borderRadius = '10px'; s.style.boxShadow = '0 4px 14px rgba(0,0,0,.18)'; s.style.maxWidth = '100%';
  const el = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); s.appendChild(e); return e; };
  const R = (x, y, w, h, c) => el('rect', { x, y, width: w, height: h, fill: c });
  const cross = (bg, c1, c2) => { R(0, 0, 300, 200, bg); if (c2) { R(78, 0, 54, 200, c2); R(0, 73, 300, 54, c2); } R(90, 0, 30, 200, c1); R(0, 85, 300, 30, c1); };
  const star = (cx, cy, r, c, rot = 0) => { let p = ''; for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.4 : r; p += (cx + Math.cos(a) * rr).toFixed(1) + ',' + (cy + Math.sin(a) * rr).toFixed(1) + ' '; } el('polygon', { points: p, fill: c }); };
  if (Array.isArray(f)) { const [dir, ...cols] = f[0]; cols.forEach((c, i) => dir === 'h' ? R(0, i * 200 / cols.length, 300, 200 / cols.length + 1, c) : R(i * 300 / cols.length, 0, 300 / cols.length + 1, 200, c)); }
  else if (f === 'japan') { R(0, 0, 300, 200, '#fff'); el('circle', { cx: 150, cy: 100, r: 58, fill: '#bc002d' }); }
  else if (f === 'bangladesh') { R(0, 0, 300, 200, '#006a4e'); el('circle', { cx: 135, cy: 100, r: 60, fill: '#f42a41' }); }
  else if (f === 'usa') { for (let i = 0; i < 13; i++) R(0, i * 200 / 13, 300, 200 / 13 + 1, i % 2 ? '#fff' : '#b22234'); R(0, 0, 130, 108, '#3c3b6e'); for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) el('circle', { cx: 16 + i * 25, cy: 16 + j * 25, r: 5, fill: '#fff' }); }
  else if (f === 'uk') { R(0, 0, 300, 200, '#012169'); el('path', { d: 'M0,0 L300,200 M300,0 L0,200', stroke: '#fff', 'stroke-width': 40 }); el('path', { d: 'M0,0 L300,200 M300,0 L0,200', stroke: '#c8102e', 'stroke-width': 13 }); R(125, 0, 50, 200, '#fff'); R(0, 75, 300, 50, '#fff'); R(135, 0, 30, 200, '#c8102e'); R(0, 85, 300, 30, '#c8102e'); }
  else if (f === 'canada') { R(0, 0, 300, 200, '#fff'); R(0, 0, 75, 200, '#d52b1e'); R(225, 0, 75, 200, '#d52b1e'); el('path', { d: 'M150,40 L160,62 L176,56 L170,90 L190,76 L194,88 L214,84 L206,104 L216,110 L178,138 L182,152 L154,148 L154,172 L146,172 L146,148 L118,152 L122,138 L84,110 L94,104 L86,84 L106,88 L110,76 L130,90 L124,56 L140,62 Z', fill: '#d52b1e' }); }
  else if (f === 'mexico') { R(0, 0, 100, 200, '#006847'); R(100, 0, 100, 200, '#fff'); R(200, 0, 100, 200, '#ce1126'); el('circle', { cx: 150, cy: 100, r: 26, fill: '#8b5a2b' }); el('path', { d: 'M126,112 Q150,134 174,112', stroke: '#2e8b57', 'stroke-width': 6, fill: 'none' }); }
  else if (f === 'brazil') { R(0, 0, 300, 200, '#009c3b'); el('polygon', { points: '150,22 278,100 150,178 22,100', fill: '#ffdf00' }); el('circle', { cx: 150, cy: 100, r: 46, fill: '#002776' }); el('path', { d: 'M106,92 Q150,80 194,108', stroke: '#fff', 'stroke-width': 7, fill: 'none' }); }
  else if (f === 'sweden') cross('#006aa7', '#fecc00');
  else if (f === 'finland') cross('#ffffff', '#003580');
  else if (f === 'denmark') cross('#c8102e', '#ffffff');
  else if (f === 'norway') cross('#ba0c2f', '#00205b', '#ffffff');
  else if (f === 'swiss') { R(0, 0, 300, 200, '#da291c'); R(132, 50, 36, 100, '#fff'); R(100, 82, 100, 36, '#fff'); }
  else if (f === 'albania') { R(0, 0, 300, 200, '#e41e20'); el('path', { d: 'M150,48 L162,70 L190,56 L180,84 L214,80 L188,104 L206,124 L172,118 L164,150 L150,134 L136,150 L128,118 L94,124 L112,104 L86,80 L120,84 L110,56 L138,70 Z', fill: '#000' }); }
  else if (f === 'china') { R(0, 0, 300, 200, '#ee1c25'); star(55, 50, 30, '#ffff00'); star(105, 22, 10, '#ffff00', 0.4); star(125, 42, 10, '#ffff00', 0.8); star(125, 70, 10, '#ffff00', 0); star(105, 90, 10, '#ffff00', 0.4); }
  else if (f === 'greece') { for (let i = 0; i < 9; i++) R(0, i * 200 / 9, 300, 200 / 9 + 1, i % 2 ? '#fff' : '#0d5eaf'); R(0, 0, 111, 111, '#0d5eaf'); R(44, 0, 22, 111, '#fff'); R(0, 44, 111, 22, '#fff'); }
  return s;
}
function miniFlags() {
  const names = Object.keys(FLAGS);
  const order = ['Ukraine', 'United States', ...shuffle(names.filter(n => n !== 'Ukraine' && n !== 'United States')).slice(0, 8)];
  const rounds = order.map(n => {
    const like = shuffle(FLAGS[n].like).slice(0, 2);
    const others = like.concat(shuffle(names.filter(x => x !== n && !like.includes(x))).slice(0, 3 - like.length));
    return { html: () => flagSVG(n), prompt: 's_which', hint: cKey(n), options: [n, ...others].map(x => ({ label: x, ok: x === n, say: cKey(x) })), yes: ['n_yes' + (1 + Math.floor(Math.random() * 4)), cKey(n)] };
  });
  choiceGame('🚩 Flags with Aunt Sofiya', 'Look at the flag. Tap 🔊 to hear each country, then pick the right one!', rounds, null, { four: true, intro: 's_flags', introPic: '🚩', wrong: 's_look', glow: true });
}

/* language lessons: hear a word, find the picture. Level 1 Ukrainian with Aunt Sofiya, Level 2 Albanian with Tato */
const WORDS = [['hello', '👋'], ['thanks', '🙏'], ['mom', '👩'], ['dad', '👨'], ['cat', '🐱'], ['dog', '🐶'], ['apple', '🍎'], ['water', '💧'], ['sun', '☀️'], ['house', '🏠'], ['milk', '🥛'], ['bread', '🍞']];
const LANG = {
  uk: { p: 'u_', title: '🇺🇦 Ukrainian with Aunt Sofiya', intro: 's_ukr', done: ['s_ukrdone', 'Ти молодець!', 'You speak Ukrainian!'], who: 'sofiya', wrong: 's_again',
    w: { hello: 'Привіт', thanks: 'Дякую', mom: 'Мама', dad: 'Тато', cat: 'Кіт', dog: 'Собака', apple: 'Яблуко', water: 'Вода', sun: 'Сонце', house: 'Будинок', milk: 'Молоко', bread: 'Хліб' } },
  sq: { p: 'a_', title: '🇦🇱 Albanian with Tato', intro: 'd_alb', done: ['d_albdone', 'Shumë mirë!', 'You speak Albanian!'], who: 'dad', wrong: 'n_try',
    w: { hello: 'Përshëndetje', thanks: 'Faleminderit', mom: 'Mami', dad: 'Babi', cat: 'Mace', dog: 'Qen', apple: 'Mollë', water: 'Ujë', sun: 'Diell', house: 'Shtëpi', milk: 'Qumësht', bread: 'Bukë' } },
};
function miniLesson(lang) {
  const Lg = LANG[lang];
  const rounds = shuffle(WORDS).slice(0, 10).map(([k, e]) => {
    const others = shuffle(WORDS.filter(x => x[0] !== k)).slice(0, 3);
    return {
      html: () => { const w = document.createElement('div'); const t = document.createElement('div'); t.textContent = Lg.w[k]; t.style.fontSize = '48px'; const b = document.createElement('button'); b.className = 'say'; b.style.fontSize = '22px'; b.textContent = '🔊 Hear it again'; b.onclick = () => say(Lg.p + k); w.append(t, b); return w; },
      prompt: Lg.p + k, hint: Lg.p + k, yes: Lg.p + k + '_yes',
      options: [[k, e], ...others].map(([kk, ee]) => ({ label: ee, ok: kk === k })),
    };
  });
  choiceGame(Lg.title, 'Listen to the word, then tap the picture!', rounds, () => talk(Lg.who, Lg.done[0], Lg.done[1], Lg.done[2]), { four: true, pic: true, intro: Lg.intro, introPic: lang === 'uk' ? '🇺🇦' : '🇦🇱', glow: true, art: lang === 'uk' ? 'ukr' : null });
}

/* decorate the blue spruce with Tato: tap the glowing spots, then put the star on top */
function miniDecorate() {
  const c = openCard('🎄 Decorate the tree with Tato', 'Tap each sparkle to hang an ornament. Then the star!');
  const ns = 'http://www.w3.org/2000/svg', sv = document.createElementNS(ns, 'svg'); sv.setAttribute('viewBox', '0 0 300 330'); sv.style.cssText = 'width:100%;max-height:52vh;display:block;background:linear-gradient(#cfe6fb,#eef6ff);border-radius:22px;box-shadow:var(--sh);touch-action:none';
  const el = (tag, at, parent = sv) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); parent.appendChild(e); return e; };
  el('rect', { x: 0, y: 290, width: 300, height: 40, fill: '#ffffff' });
  el('rect', { x: 138, y: 262, width: 24, height: 40, fill: '#7a5a42', rx: 4 });
  [[150, 40, 60, 110], [150, 85, 90, 175], [150, 135, 120, 235], [150, 185, 140, 280]].forEach(([cx, top, half, bot], i) => el('polygon', { points: `${cx},${top} ${cx + half},${bot} ${cx - half},${bot}`, fill: i % 2 ? '#5f8f9c' : '#6a9aa6' }));
  [[150, 108, 46], [150, 172, 70], [150, 232, 96], [150, 278, 116]].forEach(([cx, y, w]) => el('path', { d: `M${cx - w},${y} Q${cx},${y - 14} ${cx + w},${y}`, stroke: '#fff', 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round', opacity: 0.9 }));
  const SPOTS = [[150, 95], [128, 140], [175, 150], [108, 195], [150, 185], [196, 200], [90, 252], [135, 248], [180, 255], [214, 258]];
  const COLS = ['#e53935', '#ffd25b', '#1e88e5', '#e414b4', '#43a047', '#ff8f00'];
  const N = S.level >= 3 ? SPOTS.length : 8; const spots = SPOTS.slice(0, N);
  let placed = 0, starOn = false;
  const pd = progDots(N + 1);
  spots.forEach(([x, y], i) => {
    const gl = el('circle', { cx: x, cy: y, r: 17, fill: 'rgba(255,255,255,.55)', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '4 4' });
    gl.style.cursor = 'pointer'; gl.style.animation = 'glow 1.2s ease-in-out infinite';
    gl.addEventListener('pointerdown', e => {
      e.preventDefault(); if (gl.dataset.done) return; gl.dataset.done = 1; gl.remove();
      const col = COLS[i % COLS.length]; el('line', { x1: x, y1: y - 14, x2: x, y2: y - 6, stroke: '#c9a227', 'stroke-width': 2 });
      const b = el('circle', { cx: x, cy: y, r: 2, fill: col, stroke: 'rgba(0,0,0,.15)', 'stroke-width': 1 });
      b.animate([{ r: 2 }, { r: 15 }, { r: 11 }], { duration: 380, fill: 'forwards' }); setTimeout(() => b.setAttribute('r', 11), 400);
      el('circle', { cx: x - 4, cy: y - 4, r: 3, fill: 'rgba(255,255,255,.75)' });
      tone(660 + i * 70, 0.18, 'sine', 0.2); placed++; pd.set(placed);
      if (placed === N) { say('d_star'); starSpot.style.display = ''; }
    });
  });
  const starSpot = el('g', {}); starSpot.style.display = 'none'; starSpot.style.cursor = 'pointer';
  el('circle', { cx: 150, cy: 34, r: 20, fill: 'rgba(255,210,91,.45)', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '4 4' }, starSpot);
  starSpot.addEventListener('pointerdown', e => {
    e.preventDefault(); if (starOn) return; starOn = true; starSpot.remove();
    let p = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 9 : 22; p += (150 + Math.cos(a) * rr).toFixed(1) + ',' + (34 + Math.sin(a) * rr).toFixed(1) + ' '; }
    el('polygon', { points: p, fill: '#ffd25b', stroke: '#e0a800', 'stroke-width': 2 });
    // fairy lights twinkle
    for (let i = 0; i < 26; i++) { const yy = rnd(70, 280), half = (yy - 40) * 0.5, l = el('circle', { cx: 150 + rnd(-half, half) * 0.85, cy: yy, r: 3, fill: pick(['#fff59d', '#ffffff', '#ffcc80']) }); l.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 500 + Math.random() * 700, iterations: Infinity, direction: 'alternate' }); }
    pd.set(N + 1); reward('thumb'); sfx('sparkle'); confetti(30, ['⭐', '❄️', '✨', '🎄']);
    say(['ad_star', 'd_tree']); decorateSpruce(zones.backyard && zones.backyard.spruce); finishCard(true, 3600);
  });
  sv.appendChild(starSpot);
  c.append(sv, pd.el);
  say(['d_xmas', 'ad_xmas']);
}

/* cooking: tap ingredients in order */
function miniCook(arg, kind) {
  const L2 = kind === 'cook2';
  const steps = L2 ? [['🥣', 'dough', 'm_dough'], ['🥔', 'potato filling', 'm_potato'], ['🥟', 'fold the varenyky', 'm_fold'], ['💧', 'boil', 'm_boil'], ['🧈', 'butter on top', 'm_butter']] : [['🌾', 'flour', 'm_flour'], ['🥚', 'eggs', 'm_eggs'], ['🥛', 'milk', 'm_milk'], ['🥄', 'stir', 'm_stir'], ['🍳', 'cook', 'm_fry']];
  const c = openCard(L2 ? '🥟 Varenyky with Mama' : '🥞 Pancakes with Mama', 'Listen to Mama! Tap the right thing, in order. Watch out for silly ingredients!', 'kitchen');
  const decoys = L2 ? [['🍫', 'chocolate'], ['🧅', 'onion'], ['🍌', 'banana']] : [['🧂', 'salt'], ['🧅', 'onion'], ['🥕', 'carrot']];
  const rec = document.createElement('div'); rec.className = 'recipe'; steps.forEach(() => { const s = document.createElement('span'); s.textContent = '?'; rec.appendChild(s); }); c.appendChild(rec);
  const big = document.createElement('div'); big.className = 'big'; big.style.fontSize = '30px'; c.appendChild(big);
  const row = document.createElement('div'); row.className = 'opts'; c.appendChild(row);
  let i = 0;
  function upd(first) { [...rec.children].forEach((s, k) => { s.className = k < i ? 'did' : k === i ? 'now' : ''; s.textContent = k < i ? steps[k][0] : '?'; }); if (i < steps.length) { big.textContent = 'Next: ' + steps[i][1]; say(first ? ['m_cook', steps[i][2]] : steps[i][2]); } }
  shuffle([...steps, ...decoys]).forEach(([e, n]) => { const b = document.createElement('button'); b.className = 'opt'; b.innerHTML = e + '<small></small>'; b.querySelector('small').textContent = n; b.onclick = () => { if (i >= steps.length) return; if (steps[i][0] === e) { pop(); b.classList.add('ok'); b.disabled = true; i++; upd(); if (i === steps.length) { big.textContent = L2 ? '🥟🥟🥟 Yum!' : '🥞🥞🥞 Yum!'; reward('thumb'); say('m_yum'); finishCard(true, 2600); } } else { boop(); b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 400); say([oops(), steps[i][2]]); } }; row.appendChild(b); });
  upd(true);
}
/* play with Vincent: catch the toy mouse */
function miniCatPlay() {
  const c = openCard('🧶 Play with Vincent', 'Tap the toy mouse before Vincent catches it! It gets faster!');
  const area = document.createElement('div'); area.style.cssText = 'position:relative;height:320px;background:#f6efe2 url(art/mini/catplay_top.jpg) center/cover;border-radius:22px;box-shadow:var(--sh);overflow:hidden;touch-action:none';
  const cat = document.createElement('div'); cat.textContent = '🐱'; cat.style.cssText = 'position:absolute;font-size:64px;left:20px;bottom:10px;transition:left .8s,bottom .8s';
  const mouse = document.createElement('button'); mouse.textContent = '🐭'; mouse.style.cssText = 'position:absolute;font-size:46px;border:0;background:none;cursor:pointer;transition:left .2s,top .2s;padding:6px;filter:drop-shadow(0 3px 3px rgba(0,0,0,.3))';
  area.append(cat, mouse); c.appendChild(area); const N = S.level >= 2 ? 12 : 10; const pd = progDots(N); c.appendChild(pd.el);
  let n = 0, tm;
  const hop = () => { const r = area.getBoundingClientRect(); const x = rnd(10, Math.max(20, r.width - 90)), y = rnd(10, 210); mouse.style.left = x + 'px'; mouse.style.top = y + 'px'; setTimeout(() => { cat.style.left = Math.max(0, x - 30) + 'px'; cat.style.bottom = Math.max(0, 230 - y) + 'px'; }, 250); };
  mouse.onclick = () => { n++; pd.set(n); tone(880 + n * 60, 0.15, 'sine', 0.2); if (n === 3) sfx('meow'); if (n === N) { clearInterval(tm); mouse.textContent = '💖'; say('n_catlove'); sfx('purr'); reward('thumb'); finishCard(true, 2200); } else hop(); };
  let gap = S.level >= 2 ? 1050 : 1250; const tick = () => { if (n >= N) return; hop(); gap = Math.max(700, gap - 40); tm = setTimeout(tick, gap); };
  setTimeout(hop, 50); tm = setTimeout(tick, gap); const clearInterval = clearTimeout;
  say('n_mouse');
}
/* peekaboo with Ethan: he hides under one of the spots, the spots shuffle around, then find him */
function miniPeek() {
  const c = openCard('🙈 Find baby Ethan', 'Watch where Ethan hides… the spots will mix up! Then tap where he is.');
  const area = document.createElement('div'); area.style.cssText = 'position:relative;height:300px;background:#fbeff4 url(art/mini/nursery.jpg) center/cover;border-radius:22px;box-shadow:var(--sh);overflow:hidden;touch-action:none';
  c.appendChild(area); const ROUNDS = 5; const pd = progDots(ROUNDS); c.appendChild(pd.el);
  const ICONS = ['🧺', '📦', '🛋️', '🧸'];
  let n = 0, busy = true, spots = [], ethanAt = 0;
  const place = () => { const k = spots.length; spots.forEach((b, i) => { b.style.left = `calc(${(i + 0.5) / k * 100}% - 52px)`; }); };
  function build(k) {
    area.innerHTML = ''; spots = [];
    for (let i = 0; i < k; i++) { const b = document.createElement('button'); b.dataset.id = i; b.textContent = ICONS[i]; b.style.cssText = 'position:absolute;bottom:40px;width:104px;height:104px;font-size:64px;border:0;border-radius:28px;background:rgba(255,255,255,.82);box-shadow:0 6px 16px rgba(0,0,0,.18);cursor:pointer;transition:left .38s ease-in-out,transform .2s'; b.onclick = () => tap(b); area.appendChild(b); spots.push(b); }
    place();
  }
  const baby = document.createElement('div'); baby.textContent = '👶'; baby.style.cssText = 'position:absolute;font-size:56px;transition:bottom .35s,left .35s,opacity .3s;pointer-events:none;z-index:2';
  async function round() {
    busy = true; const k = n < 2 ? 3 : 4; build(k); ethanAt = Math.floor(Math.random() * k);
    const b0 = spots[ethanAt]; area.appendChild(baby); baby.style.opacity = 1; baby.style.left = `calc(${(ethanAt + 0.5) / k * 100}% - 28px)`; baby.style.bottom = '160px';
    await wait(900); baby.style.bottom = '60px'; await wait(400); baby.style.opacity = 0; b0.style.transform = 'scale(1.1)'; await wait(250); b0.style.transform = '';
    const swaps = 3 + n * 2, speed = Math.max(300, 520 - n * 45);
    for (let s = 0; s < swaps; s++) {
      const a = Math.floor(Math.random() * k); let b = Math.floor(Math.random() * (k - 1)); if (b >= a) b++;
      [spots[a], spots[b]] = [spots[b], spots[a]]; spots.forEach(x => x.style.transitionDuration = speed / 1000 + 's'); place(); tone(420 + s * 30, 0.06, 'sine', 0.05); await wait(speed + 60);
    }
    busy = false; say('n_where');
  }
  async function tap(b) {
    if (busy) return; busy = true;
    if (+b.dataset.id === ethanAt) {
      n++; pd.set(n); const k = spots.length, i = spots.indexOf(b); baby.style.left = `calc(${(i + 0.5) / k * 100}% - 28px)`; baby.style.bottom = '150px'; baby.style.opacity = 1; baby.textContent = '😆';
      say('n_peekaboo'); setTimeout(() => sfx('giggle'), 400); pop();
      if (n === ROUNDS) { reward('thumb'); setTimeout(() => say('n_bigbro'), 1500); finishCard(true, 4200); return; }
      await wait(1700); baby.textContent = '👶'; round();
    } else { boop(); b.style.transform = 'rotate(-8deg)'; setTimeout(() => b.style.transform = '', 250); b.style.opacity = 0.45; say(oops()); busy = false; }
  }
  say('n_findethan'); setTimeout(round, 1600);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
/* exercise: watch the moves, then do them in the same order (a little memory game) */
function miniMoves() {
  const MOVES = [['⬆️', 'Jump!', 'n_jump'], ['👏', 'Clap!', 'n_clap'], ['🔄', 'Spin!', 'n_spin'], ['🙌', 'Hands up!', 'n_hands']];
  const lens = S.level >= 2 ? [3, 3, 4, 4, 5] : [2, 3, 3, 4, 4];
  const c = openCard('🤸 Copy the moves!', 'Watch the moves, do them with your body, then tap them in the same order!', 'exercise');
  const big = document.createElement('div'); big.className = 'big'; big.style.fontSize = '80px'; c.appendChild(big);
  const row = document.createElement('div'); row.className = 'opts four'; c.appendChild(row);
  const pd = progDots(lens.length); c.appendChild(pd.el);
  let r = 0, i = 0, seq = [], listening = false;
  async function demo(fresh) {
    listening = false; if (fresh) seq = Array.from({ length: lens[r] }, () => pick(MOVES));
    for (const m of seq) { big.textContent = m[0]; say(m[2]); await wait(1100); big.textContent = ''; await wait(180); }
    big.textContent = '👉 ' + seq.map(() => '❔').join(''); i = 0; listening = true;
  }
  MOVES.forEach(([e, n]) => { const b = document.createElement('button'); b.className = 'opt'; b.innerHTML = e + '<small></small>'; b.querySelector('small').textContent = n; b.onclick = () => {
    if (!listening) return;
    if (seq[i][0] === e) { pop(); i++; big.textContent = '👉 ' + seq.map((m, k) => k < i ? m[0] : '❔').join('');
      if (i === seq.length) { listening = false; r++; pd.set(r); if (r === lens.length) { big.textContent = '💪'; reward('thumb'); say('n_strong'); finishCard(true, 2200); } else { say(pick(YES)); setTimeout(() => demo(true), 1300); } } }
    else { boop(); b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 400); listening = false; say(oops()); setTimeout(() => demo(false), 1300); } }; row.appendChild(b); });
  big.textContent = '🤸'; say('n_watch').then(() => demo(true));
}

/* =====================================================================
   Toy-style mini-game stage (Level 1): full-screen illustrated scenes,
   chunky glossy UI, family presenters, real sprite art instead of emoji.
   ===================================================================== */
// Level 2 art ships as one bundle (sprites, scene art, flags) to stay under the host's file limit
// the tree-planting game's art ships as a small extra bundle, merged into the main one
let L2P = null; const L2P_P = Promise.all(['art/l2pack.json', 'art/l3plant.json?v=4'].map(u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null))).then(([j, k]) => { L2P = j || { spr: {}, mini: {}, flag: {} }; if (k) { Object.assign(L2P.spr, k.spr || {}); Object.assign(L2P.mini, k.mini || {}); } return L2P; });
const SPR = n => (L2P && L2P.spr[n]) || `art/spr/${n}.webp`;
const MINI = n => (L2P && season() === 1 && L2P.mini[n + '_w']) || (L2P && L2P.mini[n]) || `art/mini/${n}.jpg`;
const FLAG = c => (L2P && L2P.flag[c]) || `art/flags/${c}.svg`;
function sImg(n, cls = '', style = '') { const i = new Image(); i.src = SPR(n); i.draggable = false; if (cls) i.className = cls; if (style) i.style.cssText = style; return i; }
function mk(tag, cls, parent, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; }
let ST = null;
const OUT_BG = new Set(['snow_top', 'spruce', 'spruce_tree', 'exercise', 'snowyard', 'lawn_top']);
function stage(o) {
  if (o.host && season() === 1 && OUT_BG.has(o.bg) && (o.host === 'p_dad' || o.host === 'p_adrian')) o.host += '_w'; // winter jackets outside
  const m = $('stage'); m.innerHTML = ''; m.className = 'on' + (o.tray ? ' hasTray' : '') + (o.host ? ' hasHost ' + (o.hostSide === 'right' ? 'hostR' : 'hostL') : '');
  m.style.setProperty('--ac', o.accent || '#e414b4'); m.style.setProperty('--ac2', o.accent2 || 'rgba(0,0,0,.25)');
  const bg = mk('div', 'st-bg' + (o.soft ? ' soft' : ''), m); bg.style.backgroundImage = `url(${MINI(o.bg)})`;
  const top = mk('div', 'st-top', m);
  const back = mk('button', 'st-back', top, '‹'); back.onclick = () => { stopStage(); hush(); if (cardResolve) { const r = cardResolve; cardResolve = null; r(false); } };
  const plaque = mk('div', 'st-title', top); if (o.icon) plaque.appendChild(sImg(o.icon)); mk('span', '', plaque, o.title);
  const stars = mk('div', 'st-stars', top); const N = o.steps || 3; for (let i = 0; i < N; i++) stars.appendChild(sImg('ui_star0'));
  const play = mk('div', 'st-play', m);
  let host = null, bub = null;
  if (o.host) { host = mk('div', 'st-host ' + (o.hostSide || 'left'), m); host.appendChild(sImg(o.host)); bub = mk('div', 'st-bubble', host); }
  const tray = o.tray ? mk('div', 'st-tray', m) : null;
  const timers = [];
  ST = {
    m, play, tray, host, N, timers,
    star(k) { [...stars.children].forEach((s, i) => { if (i < k && !s.dataset.on) { s.dataset.on = 1; s.src = SPR('ui_star'); s.classList.add('popin'); } }); },
    say(text, pic, sub) {
      if (!bub) return; bub.innerHTML = ''; if (pic) bub.appendChild(sImg(pic)); if (text) { const sp = mk('span', '', bub, text); if (sub) mk('small', '', sp, sub); }
      bub.classList.remove('show'); void bub.offsetWidth; bub.classList.add('show');
      host.classList.remove('talk'); void host.offsetWidth; host.classList.add('talk');
    },
    later(fn, ms) { const t = setTimeout(() => { if (ST && ST.timers === timers) fn(); }, ms); timers.push(t); return t; },
  };
  return ST;
}
function stopStage() { if (ST) { ST.timers.forEach(clearTimeout); if (ST.stop) ST.stop(); } const m = $('stage'); m.className = ''; m.innerHTML = ''; ST = null; }
function winStage(text = 'Great job!', vo = 'n_greatjob', ms = 2700) {
  if (!ST) return; const s = ST;
  const w = mk('div', 'st-win', s.m); w.appendChild(sImg('ui_trophy')); mk('b', '', w, text);
  for (let i = 0; i < 22; i++) { const f = sImg(pick(['ui_star', 'ui_heart', 'sparkle', 'ui_star']), 'st-fly'); f.style.setProperty('--dx', rnd(-320, 320) + 'px'); f.style.setProperty('--dy', rnd(-300, 120) + 'px'); f.style.animationDelay = rnd(0, .35) + 's'; w.appendChild(f); }
  sfx('sparkle'); chime(); if (vo) say([winKey(), vo]);
  S.thumb++; save(); renderHUD();
  const r = cardResolve; cardResolve = null;
  setTimeout(() => { if (ST === s) stopStage(); r && r(true); }, ms);
}
const wait2 = ms => new Promise(r => setTimeout(r, ms));
// drag a node around; onDrop(elementUnderFinger, wasTap) returns true if it was accepted
function dragger(node, onDrop, onMove) {
  let sx = 0, sy = 0, on = false;
  node.style.touchAction = 'none';
  node.addEventListener('pointerdown', e => { e.preventDefault(); on = true; try { node.setPointerCapture(e.pointerId); } catch (_) { } sx = e.clientX; sy = e.clientY; node.classList.add('lift'); node.style.transition = 'none'; node.style.animation = 'none'; });
  node.addEventListener('pointermove', e => { if (!on) return; node.style.transform = `translate(${e.clientX - sx}px,${e.clientY - sy}px) scale(1.1)`; onMove && onMove(e); });
  const end = e => {
    if (!on) return; on = false; node.classList.remove('lift');
    const tap = Math.hypot(e.clientX - sx, e.clientY - sy) < 10;
    node.style.visibility = 'hidden'; const under = document.elementFromPoint(e.clientX, e.clientY); node.style.visibility = '';
    const ok = onDrop(under, tap);
    if (!ok) { node.style.transition = 'transform .28s cubic-bezier(.3,1.5,.5,1)'; node.style.transform = ''; }
  };
  node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
}
const within = (el, sel) => el && el.closest && el.closest(sel);

/* ---------- 🎹 piano with Giorgio ---------- */
/* ---------- 🎹 Piano lesson with Giorgio: a real keyboard, real grand-piano sound, notes on the staff ----------
   Lessons: Find the keys (black-key groups, middle C), Read notes (treble staff), Songs (read along), Free play.
   Piano samples: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0). */
const PN_COL = { C: '#ff4d5e', D: '#ff9a2e', E: '#ffd23f', F: '#4cd964', G: '#2ec4d6', A: '#4a7dff', B: '#b45cff' };
const PN_LET = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const PN_WHITE = [0, 2, 4, 5, 7, 9, 11];
const pnName = m => PN_LET[m % 12];
const pnOct = m => Math.floor(m / 12) - 1;
const pnIsBlack = m => !PN_WHITE.includes(m % 12);
const pnDia = m => pnOct(m) * 7 + PN_WHITE.indexOf(pnIsBlack(m) ? m % 12 - 1 : m % 12); // staff step (C4 = 28)
const PN_FINGER = { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5, 69: 5, 71: 5, 72: 5 };
const PN_CLEF = 'M434 2Q464 -103 464 -170Q464 -223 427.0 -257.0Q390 -291 337 -291Q287 -291 250.0 -261.5Q213 -232 213 -190Q213 -160 233.5 -133.5Q254 -107 283.5 -107.0Q313 -107 331.5 -128.5Q350 -150 350 -178Q350 -240 280 -240Q298 -268 338 -268Q353 -268 368.5 -263.5Q384 -259 401.0 -248.0Q418 -237 428.5 -213.5Q439 -190 439 -157Q439 -136 411 -6Q389 -12 356 -12Q259 -12 189.5 60.0Q120 132 120 232Q120 267 131.5 303.0Q143 339 157.5 366.5Q172 394 200.5 428.5Q229 463 248.5 483.5Q268 504 303 539Q280 621 280 689Q280 779 313.0 839.5Q346 900 379 900Q389 900 401.5 887.0Q414 874 426.0 851.0Q438 828 446.5 790.5Q455 753 455 710Q455 551 342 447L368 329Q384 332 397 332Q458 332 500.0 282.5Q542 233 542 162Q542 44 434 2ZM426 746Q426 801 394 801Q358 801 333.0 748.0Q308 695 308 630Q308 588 321 557Q359 580 392.5 639.5Q426 699 426 746ZM498 128Q498 183 466.0 216.0Q434 249 383 249L428 23Q498 52 498 128ZM407 17 361 247Q334 241 311.5 214.0Q289 187 289 158Q289 143 295.0 128.5Q301 114 309.5 104.0Q318 94 327.0 86.0Q336 78 342.0 74.5Q348 71 348 71L340 66Q307 75 277.5 106.0Q248 137 248 184Q248 231 277.5 270.5Q307 310 343 323L325 430Q168 299 168 177Q168 104 223.0 55.0Q278 6 348 6Q365 6 407 17Z';
// songs in "C position" (right thumb on middle C): [midi, beats]
const PN_SONGS = [
  { id: 'buns', name: 'Hot Cross Buns', lvl: 1, notes: [[64, 1], [62, 1], [60, 2], [64, 1], [62, 1], [60, 2], [60, .5], [60, .5], [60, .5], [60, .5], [62, .5], [62, .5], [62, .5], [62, .5], [64, 1], [62, 1], [60, 2]] },
  { id: 'mary', name: 'Mary Had a Little Lamb', lvl: 1, notes: [[64, 1.5], [62, .5], [60, 1], [62, 1], [64, 1], [64, 1], [64, 2], [62, 1], [62, 1], [62, 2], [64, 1], [67, 1], [67, 2], [64, 1.5], [62, .5], [60, 1], [62, 1], [64, 1], [64, 1], [64, 1], [64, 1], [62, 1], [62, 1], [64, 1], [62, 1], [60, 4]] },
  { id: 'twinkle', name: 'Twinkle, Twinkle', lvl: 2, notes: [[60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2], [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2], [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2], [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2], [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2], [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]] },
  { id: 'ode', name: 'Ode to Joy', lvl: 2, notes: [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, .5], [62, 2], [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, .5], [60, 2]] },
  { id: 'rusha', name: 'Rush A ⚡', icon: '⚡', lvl: 1, beat: 300, turbo: true, notes: [[67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [69, .5], [67, .5], [65, .5], [64, .5], [62, 1], [60, 1], [64, .5], [64, .5], [64, .5], [64, .5], [64, .5], [64, .5], [64, .5], [64, .5], [65, .5], [64, .5], [62, .5], [60, .5], [62, 2], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [67, .5], [69, .5], [67, .5], [65, .5], [64, .5], [62, 1], [64, 1], [60, .5], [64, .5], [67, .5], [69, .5], [67, 1], [60, 2]] }, // original "Rush E"-style speed song for Adrian
  { id: 'jingle', name: 'Jingle Bells', lvl: 2, notes: [[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, .5], [64, 4], [65, 1], [65, 1], [65, 1.5], [65, .5], [65, 1], [64, 1], [64, 1], [64, .5], [64, .5], [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2]] },
];
let PN_BUF = null, PN_BUF_P = null;
function pnLoad() {
  if (PN_BUF_P) return PN_BUF_P;
  const M = { C: 0, 'D#': 3, 'F#': 6, A: 9 };
  PN_BUF_P = fetch('audio/piano_pack.json').then(r => r.json()).then(j => Promise.all(Object.entries(j).map(([k, b64]) => {
    const mm = k.match(/^([A-G]#?)(\d)$/), midi = (+mm[2] + 1) * 12 + M[mm[1]];
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Promise(res => ac().decodeAudioData(u.buffer, b => res([midi, b]), () => res(null)));
  }))).then(list => (PN_BUF = list.filter(Boolean).sort((a, b) => a[0] - b[0]))).catch(() => (PN_BUF = []));
  return PN_BUF_P;
}
function pnPlay(m, vel = 0.8, dur = 1.6) {
  const a = ac(); if (!a) return;
  if (!PN_BUF || !PN_BUF.length) { tone(440 * Math.pow(2, (m - 69) / 12), 0.8, 'triangle', 0.22); return; }
  let best = PN_BUF[0]; PN_BUF.forEach(x => { if (Math.abs(x[0] - m) < Math.abs(best[0] - m)) best = x; });
  const src = a.createBufferSource(); src.buffer = best[1]; src.playbackRate.value = Math.pow(2, (m - best[0]) / 12);
  const g = a.createGain(), t = a.currentTime; g.gain.setValueAtTime(vel, t); g.gain.setTargetAtTime(0, t + dur, 0.25);
  src.connect(g).connect(BUS.sfx); src.start(t); src.stop(t + dur + 1.4);
}

const PN_TX = {"pn_keys": "Black keys come in groups of 2 and 3!", "pn_middlec": "This is middle C. Put your thumb there!", "pn_read": "Read the note, then play it!", "pn_lines": "Lines: E G B D F — Every Good Boy Does Fine!", "pn_spaces": "Spaces spell F A C E!", "pn_song": "Follow the music — play the glowing note!", "pn_listen": "Now listen to your song!", "pn_free": "Play anything, watch the notes appear!", "pn_pick": "Pick a lesson!", "pn_find_c": "Find C — right before the 2 black keys.", "pn_find_d": "Find D — between the 2 black keys.", "pn_find_e": "Find E — right after the 2 black keys.", "pn_find_f": "Find F — right before the 3 black keys.", "pn_find_g": "Find G!", "pn_find_a": "Find A!", "pn_find_b": "Find B — right after the 3 black keys."};
function stPiano() {
  const L1 = S.level < 2;
  const s = stage({ title: 'Piano lesson with Giorgio', icon: 'note', accent: '#8b5cf6', accent2: '#5b34c4', bg: 'piano', soft: true, steps: 3 });
  s.m.classList.add('pnmode');
  const fx = mk('div', 'pn2-fx', s.m); for (let i = 0; i < 14; i++) { const n = mk('i', '', fx, pick(['♪', '♫', '♩', '♬'])); n.style.left = rnd(2, 98) + '%'; n.style.animationDelay = -rnd(0, 14) + 's'; n.style.animationDuration = rnd(10, 18) + 's'; n.style.fontSize = rnd(20, 46) + 'px'; n.style.color = pick(Object.values(PN_COL)); }
  pnLoad();
  const narrow = innerWidth < 760 || innerHeight > innerWidth;
  const VW = narrow ? 600 : 1000, CX = VW / 2;
  const root = mk('div', 'pn2', s.m);
  // Giorgio talks from a portrait (English)
  const tk = mk('div', 'l3-talk pn2-talk', root); const face = mk('img', '', tk); face.src = 'art/cast/giorgio.jpg'; const tb = mk('div', 'l3-tb', tk);
  const gtalk = (text, vo) => { tb.innerHTML = ''; mk('b', '', tb, text); tk.classList.remove('show'); void tk.offsetWidth; tk.classList.add('show'); return vo ? say(vo) : Promise.resolve(); };
  // music stand: the staff
  const stand = mk('div', 'pn2-stand', root);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', `0 22 ${VW} 228`); svg.classList.add('pn2-staff'); stand.appendChild(svg);
  const cap = mk('div', 'pn2-cap', stand);
  const tools = mk('div', 'pn2-tools', stand);
  const lblBtn = mk('button', 'pn2-tool', tools, 'ABC'); const backBtn = mk('button', 'pn2-tool', tools, '☰ Lessons');
  // the piano
  const body = mk('div', 'pn2-piano', root); const fall = mk('div', 'pn2-fall', body); mk('span', '', fall, 'Giorgio'); mk('i', 'pn2-felt', body);
  const kb = mk('div', 'pn2-kb', body);
  const LO = narrow ? 60 : 48, HI = narrow ? 83 : 83;
  const keys = {}; const whites = []; for (let m = LO; m <= HI; m++) if (!pnIsBlack(m)) whites.push(m);
  whites.forEach((m, i) => { const k = mk('button', 'pk w', kb); k.dataset.m = m; k.style.setProperty('--kc', PN_COL[pnName(m)[0]]); const l = mk('span', 'pk-l', k, pnName(m)); if (m % 12 === 0) { l.classList.add('c'); mk('small', '', l, pnOct(m)); } if (m === 60) mk('i', 'pk-mid', k); keys[m] = k; });
  for (let m = LO; m <= HI; m++) if (pnIsBlack(m)) { const i = whites.indexOf(m - 1); const k = mk('button', 'pk b', kb); k.dataset.m = m; k.style.setProperty('--kc', PN_COL[pnName(m)[0]]); k.style.left = `calc(${(i + 1) / whites.length * 100}% - ${0.31 / whites.length * 100}%)`; k.style.width = `${0.62 / whites.length * 100}%`; mk('span', 'pk-l', k, pnName(m)); keys[m] = k; }
  let labels = true; const setLabels = on => { labels = on; kb.classList.toggle('nolabels', !on); lblBtn.classList.toggle('on', on); };
  lblBtn.onclick = () => setLabels(!labels);
  let onKey = null; const down = new Set();
  function press(m, fromUser = true) {
    pnPlay(m); const k = keys[m]; if (k) { k.classList.add('down'); setTimeout(() => k.classList.remove('down'), 220);
      const r = k.getBoundingClientRect(), br = body.getBoundingClientRect(); const bu = mk('i', 'pk-burst', body, pick(['♪', '♫', '♩'])); bu.style.left = (r.left - br.left + r.width / 2) + 'px'; bu.style.color = PN_COL[pnName(m)[0]]; bu.style.setProperty('--dx', rnd(-30, 30) + 'px'); setTimeout(() => bu.remove(), 1100); }
    if (fromUser && onKey) onKey(m);
  }
  kb.addEventListener('pointerdown', e => { const k = e.target.closest('.pk'); if (!k) return; e.preventDefault(); press(+k.dataset.m); });
  const KMAP = { a: 60, w: 61, s: 62, e: 63, d: 64, f: 65, t: 66, g: 67, y: 68, h: 69, u: 70, j: 71, k: 72, o: 73, l: 74 };
  const keyH = e => { const m = KMAP[e.key]; if (m && !e.repeat && keys[m]) press(m); };
  window.addEventListener('keydown', keyH);
  s.stop = () => window.removeEventListener('keydown', keyH);
  const glow = (m, cls, ms) => { const k = keys[m]; if (!k) return; k.classList.add(cls); if (ms) setTimeout(() => k.classList.remove(cls), ms); };
  const clearGlow = () => Object.values(keys).forEach(k => k.classList.remove('hint', 'ok', 'bad', 'grp'));
  const wait = ms => new Promise(r => s.later(r, ms));
  const nar = k => { if (PN_TX[k]) gtalk(PN_TX[k]); return say(k); };

  /* ---- staff drawing ---- */
  const yOf = m => 170 - (pnDia(m) - 30) * 10;
  function staff(x0 = 0) {
    svg.innerHTML = '';
    for (let i = 0; i < 5; i++) { const l = document.createElementNS(svgNS, 'line'); l.setAttribute('x1', 20); l.setAttribute('x2', VW - 10); l.setAttribute('y1', 90 + i * 20); l.setAttribute('y2', 90 + i * 20); l.classList.add('sl'); svg.appendChild(l); }
    const c = document.createElementNS(svgNS, 'path'); c.setAttribute('d', PN_CLEF); c.setAttribute('transform', 'translate(14 150) scale(0.132 -0.132)'); c.classList.add('clef'); svg.appendChild(c);
  }
  function note(m, x, { beats = 1, cls = '', label = '', finger = '' } = {}) {
    const g = document.createElementNS(svgNS, 'g'); g.setAttribute('class', 'nt ' + cls); g.style.setProperty('--nc', PN_COL[pnName(m)[0]]); const y = yOf(m), d = pnDia(m);
    const add = (tag, at, txt) => { const e = document.createElementNS(svgNS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; g.appendChild(e); return e; };
    for (let ly = 190; ly <= y; ly += 20) add('line', { x1: x - 20, x2: x + 20, y1: ly, y2: ly, class: 'ledger' }); // below the staff
    for (let ly = 70; ly >= y; ly -= 20) add('line', { x1: x - 20, x2: x + 20, y1: ly, y2: ly, class: 'ledger' }); // above
    if (pnIsBlack(m)) add('text', { x: x - 34, y: y + 8, class: 'acc' }, '♯');
    const hollow = beats >= 2;
    add('ellipse', { cx: x, cy: y, rx: 12.5, ry: 9, transform: `rotate(-22 ${x} ${y})`, class: hollow ? 'head hollow' : 'head' });
    if (beats < 4) { const up = d < 34; add('line', { x1: up ? x + 11.5 : x - 11.5, x2: up ? x + 11.5 : x - 11.5, y1: y, y2: up ? y - 64 : y + 64, class: 'stem' }); if (beats === .5) add('path', { d: up ? `M${x + 11.5} ${y - 64} q 4 18 18 30 q -6 -16 -18 -18` : `M${x - 11.5} ${y + 64} q 4 -18 18 -30 q -6 16 -18 18`, class: 'flag' }); }
    if (beats === 1.5 || beats === 3) add('circle', { cx: x + 20, cy: y - (d % 2 ? 0 : 6), r: 3.5, class: 'dot' });
    if (label) add('text', { x, y: 238, class: 'lab' }, label);
    if (finger) add('text', { x, y: 46, class: 'fing' }, finger);
    svg.appendChild(g); return g;
  }

  /* ---- hub ---- */
  const done = new Set(); let lessonOn = false;
  const hub = mk('div', 'pn2-hub', root);
  const LESSONS = [['keys', '🎹', 'Find the keys', 'Black keys, middle C, C D E F G A B'], ['read', '🎼', 'Read notes', 'Notes on the staff'], ['songs', '🎵', 'Songs', 'Read and play real songs'], ['free', '✨', 'Free play', 'See every note you play']];
  function showHub(first) {
    lessonOn = false; onKey = null; clearGlow(); setLabels(true); staff(); cap.textContent = ''; hub.innerHTML = ''; hub.classList.add('on');
    mk('b', 'pn2-htitle', hub, 'Pick a lesson');
    const row = mk('div', 'pn2-cards', hub);
    LESSONS.forEach(([id, ic, t, sub]) => { const c = mk('button', 'pn2-card' + (done.has(id) ? ' done' : ''), row); mk('i', '', c, ic); mk('b', '', c, t); mk('small', '', c, sub); if (done.has(id)) mk('em', '', c, '★'); c.onclick = () => start(id); });
    if (done.size) { const fin = mk('button', 'pn2-finish', hub, 'Done for today ✓'); fin.onclick = () => { hush(); say('g_bye'); winStage('Bravo, maestro!', null, 2600); }; }
    if (first) gtalk('Ciao, Adrian! Ready to make music?', 'g_hi').then(() => stillOn(s) && nar('pn_pick'));
    else nar('pn_pick');
  }
  backBtn.onclick = () => { hush(); showHub(); };
  function start(id) { hub.classList.remove('on'); lessonOn = true; ({ keys: lessonKeys, read: lessonRead, songs: songPicker, free: lessonFree })[id](); }
  function lessonDone(id, text, vo = 'g_bravo') {
    if (!done.has(id) && id !== 'free') { done.add(id); s.star(done.size); }
    chime(); confetti(14, ['🎵', '🎶', '⭐']); gtalk(text || 'Bravo, maestro!', vo);
    if (done.size === 3) { s.later(() => { gtalk('You are a real pianist, Adrian!'); say(['g_pianist', 'g_bye']); winStage('Bravo, maestro!', null, 4200); }, 1800); return; }
    s.later(() => stillOn(s) && showHub(), 2400);
  }

  /* ---- lesson 1: find the keys ---- */
  async function lessonKeys() {
    setLabels(false); staff(); cap.textContent = 'Black keys come in groups of 2 and 3';
    Object.keys(keys).forEach(m => { if (pnIsBlack(+m)) keys[m].classList.add('grp', [1, 3].includes(+m % 12) ? 'g2' : 'g3'); });
    await nar('pn_keys'); if (!lessonOn) return; await wait(400); clearGlow();
    cap.textContent = 'Middle C'; glow(60, 'hint'); note(60, CX, { beats: 4, label: 'middle C' });
    await new Promise(res => { nar('pn_middlec'); onKey = m => { if (m === 60) { onKey = null; clearGlow(); glow(60, 'ok', 900); res(); } else { glow(m, 'bad', 400); boop(); } }; }); if (!lessonOn) return;
    const ORDER = L1 ? ['c', 'd', 'e', 'f', 'g'] : ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
    for (const n of ORDER) {
      if (!lessonOn) return; const pc = PN_WHITE[['c', 'd', 'e', 'f', 'g', 'a', 'b'].indexOf(n)];
      cap.textContent = `Find ${n.toUpperCase()}`; staff(); note(60 + pc, CX, { beats: 4, label: n.toUpperCase() }); let miss = 0;
      await new Promise(res => {
        nar('pn_find_' + n);
        onKey = m => {
          if (m % 12 === pc) { onKey = null; glow(m, 'ok', 900); keys[m].classList.add('show'); setTimeout(() => keys[m] && keys[m].classList.remove('show'), 1200); pop(); if (Math.random() < 0.5) { gtalk('You found it!'); say('g_found').then(() => s.later(res, 300)); } else s.later(res, 900); }
          else { glow(m, 'bad', 450); keys[m].classList.add('show'); setTimeout(() => keys[m] && keys[m].classList.remove('show'), 800); boop(); if (++miss >= 2) { gtalk('Look at the black keys to help you.'); say('g_blackhelp'); Object.keys(keys).forEach(k => { if (+k % 12 === pc) glow(+k, 'hint', 2500); }); } else { gtalk('Almost! Try again.'); say('g_tryagain'); } }
        };
      });
    }
    lessonDone('keys', 'You know every white key!');
  }

  /* ---- lesson 2: read notes on the staff ---- */
  async function lessonRead() {
    setLabels(false); staff(); const pool = L1 ? [60, 62, 64, 65, 67] : [60, 62, 64, 65, 67, 69, 71, 72];
    const seq = []; while (seq.length < (L1 ? 8 : 10)) { const m = pick(pool); if (m !== seq[seq.length - 1]) seq.push(m); }
    await nar('pn_read'); if (!lessonOn) return;
    for (let i = 0; i < seq.length; i++) {
      if (!lessonOn) return; const want = seq[i]; staff(); note(want, CX, { beats: 4 }); cap.textContent = `Note ${i + 1} of ${seq.length}`; let miss = 0;
      if (i === 3) await nar('pn_lines'); if (i === 6 && !L1) await nar('pn_spaces'); if (!lessonOn) return;
      const mnem = i >= 3 ? (yOf(want) % 20 === 10 ? 'Line note: E G B D F — Every Good Boy Does Fine' : 'Space note: F A C E') : '';
      if (mnem) cap.textContent = mnem;
      await new Promise(res => {
        onKey = m => {
          if (m === want) { onKey = null; staff(); note(want, CX, { beats: 4, cls: 'good', label: pnName(want) }); glow(m, 'ok', 900); pop(); const ln = ['pn_is_' + pnName(want).toLowerCase()]; if (i % 3 === 2) { ln.push('g_reading'); gtalk('Great reading!'); } say(ln).then(() => s.later(res, 250)); }
          else { staff(); note(want, CX, { beats: 4 }); note(m, CX + 120, { beats: 4, cls: 'ghost', label: pnName(m) }); glow(m, 'bad', 450); boop(); say(m < want ? 'pn_higher' : 'pn_lower'); if (++miss >= 2) glow(want, 'hint', 3000); }
        };
      });
    }
    lessonDone('read', 'You can read music!');
  }

  /* ---- lesson 3: songs ---- */
  function songPicker() {
    hub.innerHTML = ''; hub.classList.add('on'); mk('b', 'pn2-htitle', hub, 'Pick a song');
    const row = mk('div', 'pn2-cards', hub);
    PN_SONGS.filter(x => x.lvl <= (L1 ? 1 : 2)).forEach(sg => { const c = mk('button', 'pn2-card song', row); mk('i', '', c, sg.icon || '🎵'); mk('b', '', c, sg.name); c.onclick = () => { hub.classList.remove('on'); playSong(sg); }; });
  }
  async function playSong(sg) {
    setLabels(L1); const N = sg.notes, SP = 78; let i = 0;
    const draw = () => {
      staff(); const x0 = 150 - Math.max(0, i - 3) * SP;
      N.forEach(([m, b], j) => { const x = x0 + j * SP; if (x < 110 || x > VW - 20) return; note(m, x, { beats: b, cls: j < i ? 'past' : j === i ? 'now' : '', label: pnName(m), finger: j === i ? String(PN_FINGER[m] || '') : '' }); });
      clearGlow(); if (i < N.length) glow(N[i][0], 'hint');
      cap.textContent = `${sg.name} · ${i} / ${N.length}`;
    };
    draw(); await nar('pn_song'); if (!lessonOn) return;
    await new Promise(res => { onKey = m => { if (m === N[i][0]) { i++; draw(); if (i === Math.floor(N.length / 2)) { gtalk('Nice fingers!'); say('g_fingers'); } if (i === N.length) { onKey = null; res(); } } else glow(m, 'bad', 350); }; });
    if (!lessonOn) return; clearGlow();
    if (sg.turbo) { gtalk('Now TURBO speed! Listen how fast your song can go!'); confetti(10, ['⚡', '🎵', '🔥']); await wait(1600); }
    else await nar('pn_listen');
    if (!lessonOn) return;
    // play it back at a real tempo, cursor moving along
    let t = 300; const beat = sg.beat || 520; i = 0; draw();
    N.forEach(([m, b], j) => { s.later(() => { if (!lessonOn) return; i = j; draw(); press(m, false); }, t); t += b * beat; });
    await wait(t + 400); if (!lessonOn) return; i = N.length; draw(); lessonDone('songs', sg.turbo ? 'Wow, Adrian! Super fast fingers!' : 'What a beautiful song!', 'g_song');
  }

  /* ---- free play ---- */
  function lessonFree() {
    setLabels(true); staff(); cap.textContent = 'Play anything!'; nar('pn_free'); const played = [];
    onKey = m => { played.push(m); if (played.length > (narrow ? 6 : 11)) played.shift(); staff(); played.forEach((p, j) => note(p, 150 + j * 76, { beats: 1, label: pnName(p), cls: j === played.length - 1 ? 'now' : '' })); cap.textContent = `${pnName(m)}${pnOct(m)}${m === 60 ? ' · middle C' : ''}`; };
  }

  staff(); showHub(true);
}

/* ---------- 🧹 rub-to-clean games: rug (vacuum), plate (sponge), leaves (rake) ---------- */
function stScrub(kind) {
  const C = {
    rug: { t: 'Vacuum the rug', icon: 'vacuum', ac: '#22a06b', ac2: '#147a50', surf: 'rug_top', host: 'p_adrian', tool: 'vacuum', sprites: ['crumb1', 'crumb2', 'crumb3', 'crumb4', 'cookie'], n: 80, size: [26, 46], vo: 'n_rug', line: 'Vacuum up all the crumbs!' },
    plate: { t: 'Wash the dishes', icon: 'sponge', ac: '#3b82f6', ac2: '#1d4fb0', surf: 'plate_top', host: 'p_mama', tool: 'sponge', blobs: ['#d9a441', '#b5562f', '#8a5a3b', '#7a3e8f'], sprites: ['crumb1', 'crumb4'], n: 46, size: [22, 40], inCircle: 0.26, plates: 4, vo: 'n_plate', line: 'Scrub every plate until it sparkles!' },
    leaves: { t: 'Rake leaves with Tato', icon: 'leaf1', ac: '#e8762b', ac2: '#b0501a', surf: 'lawn_top', host: 'p_dad', tool: 'rake', sprites: ['leaf1', 'leaf2', 'leaf3', 'leaf4'], n: 95, size: [34, 60], vo: ['d_leaves', 'n_leaves'], line: 'Rake up all the leaves!' },
    window: { t: 'Wipe the frosty window', icon: 'snowman', ac: '#3aa0d8', ac2: '#1f6f9c', surf: 'window_top', host: 'p_mama', tool: 'sponge', blobs: ['#ffffff', '#eef7ff', '#dcecfb', '#f6fbff'], sprites: ['sparkle'], n: 120, size: [40, 80], vo: 'n2_window', line: 'Wipe off all the frost!' },
    snow: { t: 'Shovel snow with Tato', icon: 'shovel', ac: '#3aa0d8', ac2: '#1f6f9c', surf: 'snow_top', host: 'p_dad', tool: 'shovel', blobs: ['#ffffff', '#f4f8fc', '#e9f1f8'], sprites: ['snowman'], n: 170, size: [46, 90], vo: ['d_snow', 'n_snow'], line: 'Shovel the path clear!' },
  }[kind];
  const plates = C.plates || 1;
  const s = stage({ title: C.t, icon: C.icon, accent: C.ac, accent2: C.ac2, bg: C.surf, soft: true, host: C.host, steps: plates > 1 ? plates : 3 });
  const wrap = mk('div', 'sc-wrap', s.play); const cv = mk('canvas', '', wrap); cv.width = 900; cv.height = 600;
  const toolEl = sImg(C.tool, 'sc-tool'); wrap.appendChild(toolEl);
  const meter = mk('div', 'meter', s.play); const mi = mk('i', '', meter);
  const g = cv.getContext('2d'); const dirt = document.createElement('canvas'); dirt.width = 900; dirt.height = 600; const dg = dirt.getContext('2d');
  const surf = new Image(); surf.src = MINI(C.surf); surf.onload = () => draw();
  const sprites = C.sprites.map(n => { const i = new Image(); i.src = SPR(n); return i; });
  let plate = 0, start = 1, done = false, down = false, last = 0;
  async function setup() {
    await Promise.all(sprites.map(i => i.complete ? 0 : new Promise(r => { i.onload = r; i.onerror = r; })));
    dg.clearRect(0, 0, 900, 600);
    if (kind === 'window') { const gr = dg.createRadialGradient(450, 300, 60, 450, 300, 560); gr.addColorStop(0, 'rgba(236,246,255,.86)'); gr.addColorStop(1, 'rgba(255,255,255,.97)'); dg.fillStyle = gr; dg.fillRect(0, 0, 900, 600);
      dg.strokeStyle = 'rgba(190,220,245,.8)'; dg.lineWidth = 2; for (let i = 0; i < 46; i++) { const x = rnd(0, 900), y = rnd(0, 600), a = rnd(0, 6.28), L = rnd(30, 90); dg.beginPath(); dg.moveTo(x, y); dg.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); for (let k = 1; k < 4; k++) { const px = x + Math.cos(a) * L * k / 4, py = y + Math.sin(a) * L * k / 4; dg.moveTo(px, py); dg.lineTo(px + Math.cos(a + 0.7) * L / 4, py + Math.sin(a + 0.7) * L / 4); dg.moveTo(px, py); dg.lineTo(px + Math.cos(a - 0.7) * L / 4, py + Math.sin(a - 0.7) * L / 4); } dg.stroke(); } }
    if (kind === 'snow') { dg.fillStyle = '#f7fbff'; dg.fillRect(0, 0, 900, 600); for (let i = 0; i < 22; i++) { const x = rnd(0, 900), y = rnd(0, 600), r = rnd(90, 190); const gr = dg.createRadialGradient(x - r * .35, y - r * .35, 10, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.7, 'rgba(236,243,250,.35)'); gr.addColorStop(1, 'rgba(225,236,247,0)'); dg.fillStyle = gr; dg.beginPath(); dg.arc(x, y, r, 0, 7); dg.fill(); } dg.fillStyle = 'rgba(190,212,235,.5)'; for (let i = 0; i < 260; i++) { dg.beginPath(); dg.arc(rnd(0, 900), rnd(0, 600), rnd(1, 2.6), 0, 7); dg.fill(); } }
    for (let i = 0; i < (kind === 'window' || kind === 'snow' ? 0 : C.n); i++) {
      let x = rnd(40, 860), y = rnd(40, 560);
      if (C.inCircle) { const a = rnd(0, 7), rr = Math.sqrt(Math.random()) * 600 * C.inCircle; x = 450 + Math.cos(a) * rr; y = 300 + Math.sin(a) * rr; }
      dg.save(); dg.translate(x, y); dg.rotate(rnd(0, 6.28));
      if (C.blobs && Math.random() < (kind === 'window' || kind === 'snow' ? 0.985 : 0.75)) { dg.fillStyle = pick(C.blobs); dg.beginPath(); const r1 = rnd(...C.size) * 0.7; dg.ellipse(0, 0, r1, r1 * rnd(0.5, 0.9), 0, 0, 7); dg.fill(); }
      else { const im = pick(sprites), sz = rnd(...C.size), k = sz / Math.max(im.width, im.height); dg.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k); }
      dg.restore();
    }
    draw(); start = count();
  }
  function draw() { g.clearRect(0, 0, 900, 600); if (surf.complete && surf.naturalWidth) g.drawImage(surf, 0, 0, 900, 600); g.drawImage(dirt, 0, 0); }
  function count() { const d = dg.getImageData(0, 0, 900, 600).data; let n = 0; for (let i = 3; i < d.length; i += 64) if (d[i] > 24) n++; return Math.max(1, n); }
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 900, (e.clientY - r.top) / r.height * 600, e.clientX - r.left, e.clientY - r.top]; };
  function move(e) {
    const [x, y, px, py] = pos(e); toolEl.style.transform = `translate(${px - 40}px,${py - 120}px)`;
    if (!down || done) return; toolEl.classList.add('rub');
    dg.globalCompositeOperation = 'destination-out'; dg.globalAlpha = 0.72; dg.beginPath(); dg.arc(x, y, 52, 0, 7); dg.fill(); dg.globalAlpha = 1; dg.globalCompositeOperation = 'source-over';
    draw();
    const now = performance.now(); if (now - last > 120) {
      last = now; if (Math.random() < 0.5) tone(rnd(300, 520), 0.05, 'sine', 0.04);
      if (kind === 'plate') { const b = sImg('bubbles', 'sc-bub'); b.style.left = px - 20 + 'px'; b.style.top = py - 20 + 'px'; wrap.appendChild(b); setTimeout(() => b.remove(), 900); }
      const pct = Math.max(0, 1 - count() / start); mi.style.width = Math.round(pct * 100) + '%';
      if (plates === 1) s.star(pct > 0.93 ? 3 : pct > 0.6 ? 2 : pct > 0.3 ? 1 : 0);
      if (pct > 0.93) {
        plate++; if (plates > 1) s.star(plate);
        if (plate < plates) { pop(); say('n_platenext'); s.say(`Plate ${plate + 1} of ${plates}!`); mi.style.width = '0'; setup(); }
        else { done = true; dg.clearRect(0, 0, 900, 600); draw(); toolEl.classList.remove('rub'); say('n_clean'); s.later(() => winStage('Sparkly clean!', null), 1200); }
      }
    }
  }
  cv.addEventListener('pointerdown', e => { down = true; try { cv.setPointerCapture(e.pointerId); } catch (_) { } move(e); });
  cv.addEventListener('pointermove', move);
  const up = () => { down = false; toolEl.classList.remove('rub'); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  toolEl.style.transform = 'translate(60%,40%)';
  setup(); s.say(C.line); say(C.vo);
}

/* ---------- 🧺 laundry: drag each piece into whites / darks / colors ---------- */
function stSort() {
  const s = stage({ title: 'Sort the laundry', icon: 'basket_c', accent: '#2f8fe0', accent2: '#1b62a6', bg: 'laundry', soft: true, host: 'p_adrian', steps: 4 });
  const items = shuffle([['shirt_w', 'w'], ['socks_w', 'w'], ['pants_w', 'w'], ['dress_w', 'w'], ['pants_d', 'd'], ['socks_d', 'd'], ['shirt_d', 'd'], ['dress_d', 'd'], ['dress_c', 'c'], ['shirt_g', 'c'], ['socks_o', 'c'], ['shirt_b', 'c']]);
  const board = mk('div', 'board', s.play); board.style.cssText = 'width:min(560px,70vw);height:min(300px,34vh);display:grid;place-items:center';
  mk('div', 'ld-line', board);
  const holder = mk('div', '', board); holder.style.cssText = 'display:grid;place-items:center';
  const row = mk('div', 'ld-baskets', s.play); const B = {};
  [['w', 'basket_w', 'Whites'], ['d', 'basket_d', 'Darks'], ['c', 'basket_c', 'Colors']].forEach(([k, im, lab]) => { const b = mk('div', 'ld-b', row); b.dataset.k = k; b.appendChild(sImg(im)); mk('span', 'chip', b, lab); B[k] = b; b.onclick = () => choose(k); });
  let i = 0, node = null;
  function show() {
    holder.innerHTML = ''; node = mk('div', 'ld-item', holder); node.appendChild(sImg(items[i][0], 'stk'));
    dragger(node, (under, tap) => { if (tap) return false; const b = within(under, '.ld-b'); if (!b) return false; return choose(b.dataset.k); }, e => { const u = document.elementFromPoint(e.clientX, e.clientY); Object.values(B).forEach(b => b.classList.toggle('hot', !!(u && b.contains(u)))); });
  }
  function choose(k) {
    Object.values(B).forEach(b => b.classList.remove('hot'));
    if (i >= items.length) return false;
    if (items[i][1] === k) {
      pop(); B[k].classList.remove('ok'); void B[k].offsetWidth; B[k].classList.add('ok');
      const r1 = node.getBoundingClientRect(), r2 = B[k].getBoundingClientRect();
      node.style.transition = 'transform .35s ease-in, opacity .35s'; node.style.animation = 'none';
      node.style.transform = `translate(${r2.left + r2.width / 2 - (r1.left + r1.width / 2)}px,${r2.top + r2.height / 3 - (r1.top + r1.height / 2)}px) scale(.3)`; node.style.opacity = '0';
      i++; if (i % 3 === 0) s.star(i / 3);
      if (i === items.length) { s.later(() => { say('n_sorted'); winStage('All sorted!', null); }, 500); }
      else s.later(show, 380);
      return true;
    }
    boop(); B[k].classList.add('shake'); setTimeout(() => B[k].classList.remove('shake'), 400);
    const real = items[i][1]; say({ w: 'n_white', d: 'n_dark', c: 'n_colorful' }[real]); s.say({ w: 'That one is white!', d: 'That one is dark!', c: 'That one is colorful!' }[real]);
    return false;
  }
  show(); s.say('Whites, darks, colors!'); say('n_sort3');
}

/* ---------- 🔢 counting: tap each thing to count it, then pick the number ---------- */
function stCount() {
  const things = ['apple', 'duck', 'car', 'fish', 'balloon', 'strawberry', 'ladybug', 'cookie', 'cupcake', 'butterfly', 'sunflower', 'turtle'];
  const s = stage({ title: 'Homework: counting', icon: 'apple', accent: '#f08a24', accent2: '#b85f0e', bg: 'homework', soft: true, host: 'p_adrian', steps: 6, tray: true });
  const board = mk('div', 'board ct-board', s.play);
  let r = 0;
  function round() {
    board.innerHTML = ''; s.tray.innerHTML = '';
    const mixed = r >= 2; const [e, e2] = shuffle(things);
    const n = Math.floor(rnd(mixed ? 3 : 4, mixed ? 10 : 9)), m = mixed ? Math.floor(rnd(2, 7)) : 0;
    const kinds = shuffle([...Array(n).fill(e), ...Array(m).fill(e2)]);
    // spread the pictures out on a jittered grid so nothing overlaps
    const cols = 6, rows = 3, cells = shuffle([...Array(cols * rows).keys()]).slice(0, kinds.length);
    let counted = 0;
    kinds.forEach((k, j) => {
      const c = cells[j], x = (c % cols + 0.5) / cols * 100 + rnd(-4, 4), y = (Math.floor(c / cols) + 0.5) / rows * 100 + rnd(-8, 8);
      const o = mk('div', 'ct-obj', board); o.style.left = x + '%'; o.style.top = y + '%'; o.style.setProperty('--r', rnd(-14, 14) + 'deg'); o.appendChild(sImg(k));
      o.onpointerdown = ev => { ev.preventDefault(); if (o.classList.contains('counted')) return; if (k !== e) { o.classList.add('nope'); boop(); setTimeout(() => o.classList.remove('nope'), 380); return; } counted++; o.classList.add('counted'); mk('i', '', o, String(counted)); tone(440 + counted * 45, 0.12, 'sine', 0.18); };
    });
    const opts = new Set([n]); if (mixed) opts.add(n + m); while (opts.size < 4) opts.add(Math.max(1, Math.min(16, n + Math.floor(rnd(-3, 4)))));
    let tries = 0;
    shuffle([...opts]).forEach(k => {
      const b = mk('button', 'tile num', s.tray, String(k));
      b.onclick = () => {
        if (k === n) { b.classList.add('ok'); pop(); r++; s.star(r); say(pick(YES)); if (r === 6) s.later(() => winStage('Super counting!'), 900); else s.later(round, 1100); }
        else { b.classList.add('bad'); boop(); tries++; setTimeout(() => b.classList.remove('bad'), 400); say(tries > 1 ? 'n_tapcount' : 'n_try'); if (tries > 1) s.say('Tap each one and count!', e); }
      };
    });
    if (mixed) { s.say('Count only these!', e); say('n_countonly'); } else { s.say('How many? Tap to count!'); say(r === 0 ? 'n_tapcount' : 'n_count'); }
  }
  round();
}

/* ---------- 🇺🇦 Ukrainian with Aunt Sofiya: hear the word, tap the picture ---------- */
const WORD_PIC = { hello: 'hello', thanks: 'thanks', mom: 'p_mama', dad: 'p_dad', cat: 'p_vincent', dog: 'dog', apple: 'apple', water: 'water', sun: 'sun', house: 'house', milk: 'milkglass', bread: 'bread' };
function stLesson(lang) {
  const Lg = LANG[lang];
  const s = lang === 'sq' ? stage({ title: 'Albanian with Tato', icon: 'hello', accent: '#e02424', accent2: '#8f1010', bg: 'maproom', soft: true, host: 'p_dad', steps: 12 }) : stage({ title: 'Ukrainian with Aunt Sofiya', icon: 'sunflower', accent: '#2f6fd6', accent2: '#ffc61a', bg: 'ukr', soft: true, host: 'p_sofiya', steps: 10 });
  const cloud = mk('div', 'cloud', s.play); cloud.style.minWidth = 'min(420px,70vw)';
  const word = mk('div', 'word', cloud); const spk = mk('button', 'spk', cloud); spk.appendChild(sImg('ui_speaker'));
  const HARD = lang === 'sq'; // Albanian with Tato (Level 2): 6 pictures, all 12 words, listen-only from round 5
  const grid = mk('div', 'pics' + (HARD ? ' six' : ''), s.play);
  const rounds = shuffle(WORDS).slice(0, HARD ? 12 : 10).map(([k]) => k);
  let r = 0, lock = false;
  function round() {
    const k = rounds[r]; const blind = HARD && r >= 4; word.textContent = blind ? '? ? ?' : Lg.w[k]; word.classList.toggle('blind', blind); spk.onclick = () => say(Lg.p + k); grid.innerHTML = ''; lock = false; let tries = 0;
    const others = shuffle(WORDS.map(w => w[0]).filter(x => x !== k)).slice(0, HARD ? 5 : 3);
    shuffle([k, ...others]).forEach(x => {
      const b = mk('button', 'tile pic', grid); b.appendChild(sImg(WORD_PIC[x]));
      b.onclick = async () => {
        if (lock) return;
        if (x === k) { lock = true; b.classList.add('ok'); word.textContent = Lg.w[k]; word.classList.remove('blind'); pop(); r++; s.star(r); s.say('Так! 🎉'); const w = say(Lg.p + k + '_yes'); if (r === rounds.length) { await w; talk(Lg.who, Lg.done[0], Lg.done[1], Lg.done[2]); winStage(lang === 'sq' ? 'Shumë mirë!' : 'Ти молодець!', null, 3200); } else { await Promise.race([w, wait2(3500)]); if (ST) round(); } }
        else { b.classList.add('bad'); boop(); tries++; setTimeout(() => b.classList.remove('bad'), 400); say(tries > 1 ? [lang === 'uk' ? 's_again' : 'n_try', Lg.p + k] : (lang === 'uk' ? 's_again' : 'n_try')); if (tries > (HARD ? 3 : 2)) [...grid.children].forEach((c, i) => { if (c.firstChild.src.endsWith(WORD_PIC[k] + '.webp')) c.classList.add('hint'); }); }
      };
    });
    s.say('Listen!'); say(lang === 'uk' && r > 0 && r % 3 === 0 ? ['s_listen', Lg.p + k] : Lg.p + k);
  }
  s.say(lang === 'sq' ? 'Përshëndetje, Adrian!' : 'Привіт, Адріане!'); say(lang === 'uk' ? ['s_hi', Lg.intro] : Lg.intro).then(() => { if (ST) round(); });
}

/* ---------- 📚 reading: picture in the cloud, fill in the missing letters ---------- */
function stRead() {
  const WORDS_R = [['cat', 'p_vincent'], ['dog', 'dog'], ['sun', 'sun'], ['mom', 'p_mama'], ['fish', 'fish'], ['apple', 'apple']];
  const s = stage({ title: 'Reading time', icon: 'teddy', accent: '#14a39a', accent2: '#0b6f69', bg: 'reading', soft: true, host: 'p_adrian', steps: 6, tray: true });
  const cloud = mk('div', 'cloud rd-cloud', s.play); const pic = mk('div', '', cloud); pic.style.cssText = 'width:100%;height:100%;display:grid;place-items:center';
  const spk = mk('button', 'spk', cloud); spk.style.cssText = 'position:absolute;right:-20px;top:-10px'; spk.appendChild(sImg('ui_speaker'));
  const wordRow = mk('div', 'rd-word', s.play);
  const order = shuffle(WORDS_R); let r = 0;
  function round() {
    const [w, p] = order[r]; pic.innerHTML = ''; pic.appendChild(sImg(p)); spk.onclick = () => say('w_' + w);
    const nBlank = r < 3 ? 1 : 2; const idxs = shuffle([...w].map((_, i) => i)).slice(0, nBlank).sort((a, b) => a - b);
    let fill = 0; wordRow.innerHTML = '';
    const tiles = [...w].map((ch, i) => { const t = mk('div', 'ltile' + (idxs.includes(i) ? ' blank' : ''), wordRow, ch); return t; });
    s.tray.innerHTML = '';
    const need = idxs.map(i => w[i]);
    const pool = new Set(need); const ABC = 'abcdefghilmnoprstu'; while (pool.size < need.length + 2) pool.add(pick([...ABC]));
    shuffle([...pool]).forEach(ch => {
      const b = mk('button', 'ltile pick', s.tray, ch);
      b.onclick = () => {
        if (fill >= idxs.length) return;
        if (ch === need[fill]) { const t = tiles[idxs[fill]]; t.classList.remove('blank'); t.classList.add('pop'); pop(); fill++; if (!need.slice(fill).includes(ch)) b.style.visibility = 'hidden';
          if (fill === idxs.length) { r++; s.star(r); say(['w_' + w, pick(YES)]); s.say(w.toUpperCase() + '!', p); if (r === order.length) s.later(() => winStage('Super reader!'), 2000); else s.later(round, 2100); } }
        else { b.classList.add('shake'); boop(); setTimeout(() => b.classList.remove('shake'), 400); say('w_' + w); }
      };
    });
    s.say('Which letter is missing?'); say(['n_missing', 'w_' + w]);
  }
  round();
}

/* ---------- 🧶 play with Vincent: catch the toy mouse before he does ---------- */
function stCat() {
  const s = stage({ title: 'Play with Vincent', icon: 'mouse', accent: '#f0782e', accent2: '#b54f13', bg: 'catplay_top', soft: true, steps: 10 });
  const area = mk('div', 'fl-area', s.play); area.style.backgroundImage = 'url(art/mini/catplay_top.jpg)';
  const cat = sImg('p_vincent', 'ct-cat stk'); area.appendChild(cat);
  const mouse = sImg('mouse', 'ct-mouse stk'); area.appendChild(mouse);
  const N = 10; let n = 0, gap = 1250, tm = null;
  function hop() {
    const W = area.clientWidth, H = area.clientHeight, x = rnd(10, W - 110), y = rnd(10, H - 100);
    const fromX = parseFloat(mouse.style.left) || 0; mouse.style.transform = x < fromX ? 'scaleX(1)' : 'scaleX(-1)';
    mouse.style.left = x + 'px'; mouse.style.top = y + 'px';
    s.later(() => { cat.style.left = Math.max(0, x - 120) + 'px'; cat.style.top = Math.max(0, y - 40) + 'px'; cat.style.transform = x < parseFloat(cat.style.left || 0) ? 'scaleX(1)' : 'scaleX(-1)'; }, 260);
  }
  mouse.onpointerdown = e => {
    e.preventDefault(); if (n >= N) return; n++; s.star(n); tone(880 + n * 60, 0.15, 'sine', 0.2); if (n === 3 || n === 7) sfx('meow');
    if (n === N) { clearTimeout(tm); mouse.src = SPR('ui_heart'); say('n_catlove'); sfx('purr'); s.later(() => winStage('Vincent loves you!', null), 1400); } else hop();
  };
  const tick = () => { if (!ST || n >= N) return; hop(); gap = Math.max(700, gap - 45); tm = setTimeout(tick, gap); };
  s.stop = () => clearTimeout(tm);
  cat.style.left = '10px'; cat.style.top = '40%';
  s.later(() => { hop(); tm = setTimeout(tick, gap); }, 600); say('n_mouse');
}

/* ---------- 🙈 find baby Ethan: watch where he hides, the spots shuffle, find him ---------- */
import {hunt} from './hunt.js';
function stPeek() {
  const s=stage({title:'Find Ethan',bg:'nursery',steps:3});
  const back=s.m.querySelector('.st-back');
  s.m.querySelector('.st-top').hidden=true;
  s.m.querySelector('.st-top').style.display='none';
  s.stop=hunt(s.m,{exit:()=>back.click(),star:s.star,
    sound:event=>event==='start'?say('n_findethan'):event==='baby'?sfx('giggle'):sfx('sparkle'),
    finish:points=>winStage('Ethan found! '+(points-3)+'/6 bonuses','n_bigbro')});
}

/* ---------- 🤸 copy the moves: watch the sequence, tap it back ---------- */
function stMoves() {
  const MOVES = [['m_jump', 'Jump!', 'n_jump'], ['m_clap', 'Clap!', 'n_clap'], ['m_spin', 'Spin!', 'n_spin'], ['m_hands', 'Hands up!', 'n_hands']];
  const lens = [2, 3, 3, 4, 4];
  const s = stage({ title: 'Copy the moves!', icon: 'm_hands', accent: '#16a34a', accent2: '#0e6f33', bg: 'exercise', soft: true, host: 'p_dad', hostSide: 'left', steps: 5, tray: true });
  const show = mk('div', 'tile mv-show', s.play); const slots = mk('div', 'mv-slots', s.play);
  let r = 0, i = 0, seq = [], listening = false;
  const cards = MOVES.map(m => { const b = mk('button', 'tile mv-card', s.tray); b.appendChild(sImg(m[0])); mk('small', '', b, m[1]); b.onclick = () => press(m, b); return b; });
  function drawSlots() { slots.innerHTML = ''; seq.forEach((m, k) => { const d = mk('div', 'mv-slot', slots, k < i ? '' : '?'); if (k < i) d.appendChild(sImg(m[0])); }); }
  async function demo(fresh) {
    listening = false; if (fresh) seq = Array.from({ length: lens[r] }, () => pick(MOVES)); i = 0; drawSlots(); s.say('Watch me!');
    for (const m of seq) { if (!ST) return; show.innerHTML = ''; show.appendChild(sImg(m[0])); show.classList.remove('ok'); void show.offsetWidth; show.style.animation = 'jelly .5s'; say(m[2]); await wait2(1150); show.style.animation = ''; show.innerHTML = ''; await wait2(200); }
    if (!ST) return; show.appendChild(sImg('ui_bulb')); listening = true; s.say('Your turn! Same order!');
  }
  function press(m, b) {
    if (!listening) return;
    if (seq[i][0] === m[0]) { pop(); b.classList.remove('ok'); void b.offsetWidth; b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 450); i++; drawSlots();
      if (i === seq.length) { listening = false; r++; s.star(r); if (r === lens.length) { say('n_strong'); s.later(() => winStage('So strong!', null), 1500); } else { say(pick(YES)); s.later(() => demo(true), 1300); } } }
    else { boop(); b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 400); listening = false; say(oops()); s.later(() => demo(false), 1300); }
  }
  show.appendChild(sImg('m_hands')); say('n_watch').then(() => { if (ST) demo(true); });
}

/* ---------- 🥞 pancakes with Mama: drag the right thing into the bowl, in order ---------- */
function stCook(v2) {
  const steps = v2 ? [['dough', 'dough', 'm_dough'], ['potato', 'potato', 'm_potato'], ['varenyky', 'fold', 'm_fold'], ['water', 'boil', 'm_boil'], ['butter', 'butter', 'm_butter']] : [['flour', 'flour', 'm_flour'], ['eggs', 'eggs', 'm_eggs'], ['milk', 'milk', 'm_milk'], ['whisk', 'stir', 'm_stir'], ['pan', 'cook', 'm_fry']];
  const decoys = v2 ? [['cookie', 'cookie'], ['onion', 'onion'], ['strawberry', 'berry']] : [['salt', 'salt'], ['onion', 'onion'], ['carrot', 'carrot']];
  const s = stage({ title: v2 ? 'Varenyky with Mama' : 'Pancakes with Mama', icon: 'pancakes', accent: '#e05a8a', accent2: '#a8305c', bg: 'kitchen', soft: true, host: 'p_mama', steps: 5, tray: true });
  const slots = mk('div', 'ck-slots', s.play); const sl = steps.map(() => mk('div', 'ck-slot', slots, '?'));
  const bowl = mk('div', 'ck-bowl', s.play); const bowlImg = sImg('bowl'); bowl.appendChild(bowlImg);
  let i = 0, wrong = 0;
  function upd(first) { sl.forEach((d, k) => { d.className = 'ck-slot' + (k === i ? ' now' : ''); if (k < i && !d.firstChild?.src) { d.textContent = ''; d.appendChild(sImg(steps[k][0])); } }); if (i < steps.length) { s.say('What do we need next?'); say(first ? ['m_cook', steps[i][2]] : steps[i][2]); wrong = 0; } }
  function give(name, node) {
    if (i >= steps.length) return false;
    if (steps[i][0] === name) {
      pop(); node.classList.add('used'); node.style.transform = ''; bowl.style.animation = 'jelly .5s'; setTimeout(() => bowl.style.animation = '', 520);
      if (name === 'pan' || name === 'water') { bowl.innerHTML = ''; bowl.appendChild(sImg('pan')); }
      i++; s.star(i); upd();
      if (i === steps.length) { s.later(() => { bowl.innerHTML = ''; const fin = v2 ? 'varenyky' : 'pancakes'; bowl.appendChild(sImg(fin)); bowl.style.animation = 'popin .6s'; say('m_yum'); s.say(v2 ? 'Mmm, varenyky!' : 'Mmm, pancakes!', fin); s.later(() => winStage('Yummy!', null), 1800); }, 700); }
      return true;
    }
    boop(); node.classList.add('bad'); setTimeout(() => node.classList.remove('bad'), 400); wrong++;
    say([oops(), steps[i][2]]); if (wrong >= 2) s.say('Mama needs:', steps[i][0]);
    return false;
  }
  shuffle([...steps, ...decoys]).forEach(([name, label]) => {
    const t = mk('div', 'tool', s.tray); t.appendChild(sImg(name)); mk('small', '', t, label);
    dragger(t, (under, tap) => { if (t.classList.contains('used')) return true; if (tap || within(under, '.ck-bowl')) return give(name, t); return false; },
      e => { const u = document.elementFromPoint(e.clientX, e.clientY); bowl.classList.toggle('hot', !!(u && bowl.contains(u))); });
  });
  upd(true);
}

/* ---------- 🪥 brush teeth (bedtime): paste → top teeth → bottom teeth → rinse ---------- */
function stTeeth() {
  const s = stage({ title: 'Brush your teeth', icon: 'tooth', accent: '#18a8c9', accent2: '#0b7189', bg: 't_bath', soft: true, steps: 4, tray: true });
  const stepsRow = mk('div', 'tt-steps', s.play);
  const ST_ = [['1', 'Toothpaste'], ['2', 'Top teeth'], ['3', 'Bottom teeth'], ['4', 'Rinse']].map(([n, t]) => { const d = mk('div', 'tt-step', stepsRow); mk('b', '', d, n); mk('span', '', d, t); return d; });
  const mirror = mk('div', 'tt-mirror big', s.play); const face = sImg('t_mouth', 'face'); mirror.appendChild(face);
  const brushCur = sImg('brush_paste', 'sc-tool'); brushCur.style.opacity = 0; brushCur.style.width = '42%'; mirror.appendChild(brushCur);
  // sugar bugs sit on the teeth (positions measured on the face art: % of the mirror)
  const TOP = [[37.5, 55.8], [44.3, 57.1], [51.1, 57.1], [58, 56.4], [64.2, 55.1]], BOT = [[34.1, 67.9], [41.5, 71.8], [48.9, 73.1], [56.2, 73.1], [63.1, 70.5]];
  const germs = [...TOP.map(p => [...p, 't']), ...BOT.map(p => [...p, 'b'])].map(([x, y, row], k) => { const gI = sImg(['germ_g', 'germ_p', 'germ_y'][k % 3], 'tt-germ' + (row === 'b' ? ' dim' : '')); gI.style.left = x + '%'; gI.style.top = y + '%'; mirror.appendChild(gI); return { el: gI, row, hp: 4, x, y }; });
  let step = 0, brushing = false, down = false, last = 0;
  const tools = {};
  [['paste', 'Toothpaste'], ['brush', 'Brush'], ['cup', 'Water'], ['towel', 'Towel']].forEach(([n, lab]) => { const t = mk('div', 'tool', s.tray); t.appendChild(sImg(n)); mk('small', '', t, lab); tools[n] = t; });
  function setStep(k) { step = k; ST_.forEach((d, i) => d.className = 'tt-step' + (i < k ? ' did' : i === k ? ' now' : '')); s.star(k); Object.values(tools).forEach(t => t.classList.remove('glow'));
    if (k === 0) { tools.paste.classList.add('glow'); say(['ad_aaah', 'n_paste']); }
    if (k === 1) { say('n_top'); tools.brush.classList.add('glow'); }
    if (k === 2) { say('n_bottom'); germs.forEach(g => g.row === 'b' && g.el.classList.remove('dim')); }
    if (k === 3) { brushing = false; brushCur.style.opacity = 0; tools.cup.classList.add('glow'); say('n_rinse'); }
  }
  // 1) drag the toothpaste onto the brush
  dragger(tools.paste, under => { if (step !== 0) return false; if (within(under, '.tool') === tools.brush) { tools.paste.classList.add('used'); tools.paste.style.transform = ''; tools.brush.firstChild.src = SPR('brush_paste'); pop(); setStep(1); return true; } boop(); return false; });
  // 2/3) pick up the brush and scrub the bugs
  tools.brush.addEventListener('pointerdown', () => { if (step === 1 || step === 2) { brushing = true; tools.brush.classList.remove('glow'); tools.brush.classList.add('used'); brushCur.style.opacity = 1; } else if (step === 0) { boop(); tools.paste.classList.add('glow'); } });
  function scrub(e) {
    if (!brushing) return; const r = mirror.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top;
    brushCur.style.transform = `translate(${px - r.width * 0.08}px,${py - r.width * 0.33}px) rotate(-20deg)`;
    if (!down) return; brushCur.classList.add('rub');
    const now = performance.now(); if (now - last < 90) return; last = now;
    const xp = px / r.width * 100, yp = py / r.height * 100; tone(rnd(500, 700), 0.04, 'sine', 0.03);
    if (Math.random() < 0.6) { const b = sImg('bubbles', 'sc-bub'); b.style.left = px - 20 + 'px'; b.style.top = py - 20 + 'px'; mirror.appendChild(b); setTimeout(() => b.remove(), 900); }
    const row = step === 1 ? 't' : 'b';
    germs.forEach(g => { if (g.row !== row || g.hp <= 0) return; if (Math.hypot(g.x - xp, (g.y - yp) * 0.86) < 9) { g.hp--; g.el.classList.add('hit'); setTimeout(() => g.el.classList.remove('hit'), 120); if (g.hp <= 0) { g.el.style.opacity = 0; g.el.style.transform = 'translate(-50%,-50%) scale(1.6)'; pop(); } } });
    if (germs.filter(g => g.row === row).every(g => g.hp <= 0)) { if (step === 1) setStep(2); else if (step === 2) setStep(3); }
  }
  mirror.addEventListener('pointerdown', e => { down = true; try { mirror.setPointerCapture(e.pointerId); } catch (_) { } scrub(e); });
  mirror.addEventListener('pointermove', scrub); window.addEventListener('pointermove', scrub);
  const up = () => { down = false; brushCur.classList.remove('rub'); }; mirror.addEventListener('pointerup', up); mirror.addEventListener('pointercancel', up);
  s.stop = () => window.removeEventListener('pointermove', scrub);
  // 4) drag the cup to the mouth to rinse
  dragger(tools.cup, (under, tap) => { if (step !== 3) { boop(); return false; } if (tap || within(under, '.tt-mirror')) { tools.cup.classList.add('used'); tools.cup.style.transform = ''; for (let i = 0; i < 10; i++) { const b = sImg(i % 2 ? 'bubbles' : 'sparkle', 'sc-bub'); b.style.left = rnd(30, 70) + '%'; b.style.top = rnd(55, 80) + '%'; b.style.animationDelay = rnd(0, .4) + 's'; mirror.appendChild(b); setTimeout(() => b.remove(), 1500); } setStep(4); say('n_sparkle'); s.later(() => winStage('Sparkly teeth!', null), 1700); return true; } return false; });
  setStep(0);
}

/* ================= LEVEL 2: winter games ================= */

/* ---------- 🧸 toy Tetris: tidy the playroom ---------- */
function stTetris() {
  const s = stage({ title: 'Tidy the playroom', icon: 'robot', accent: '#f0782e', accent2: '#b54f13', bg: 'playroom', soft: true, steps: 6, tray: true });
  const COLS = 8, ROWS = 13, GOAL = 6;
  const SH = [ // tetrominoes + toy + color
    [[[0, 0], [1, 0], [2, 0], [3, 0]], 'train', '#ef4b4b'], [[[0, 0], [1, 0], [0, 1], [1, 1]], 'ball', '#ffc21a'],
    [[[1, 0], [0, 1], [1, 1], [2, 1]], 'robot', '#9b6bf2'], [[[0, 0], [0, 1], [1, 1], [2, 1]], 'dino', '#3fbf5a'],
    [[[2, 0], [0, 1], [1, 1], [2, 1]], 'rocket', '#3b8df0'], [[[1, 0], [2, 0], [0, 1], [1, 1]], 'teddy', '#ec5fa8'],
    [[[0, 0], [1, 0], [1, 1], [2, 1]], 'duck', '#22b8b0'],
  ];
  const wrap = mk('div', 'tt2-wrap', s.play);
  const side = mk('div', 'tt2-side', wrap); mk('b', '', side, 'Next'); const nextBox = mk('div', 'tt2-next', side);
  const box = sImg('toybox', 'tt2-box'); side.appendChild(box); const cnt = mk('div', 'tt2-cnt', side, `0 / ${GOAL}`);
  const board = mk('div', 'tt2-board', wrap); board.style.setProperty('--cols', COLS); board.style.setProperty('--rows', ROWS);
  const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  let cur = null, next = Math.floor(Math.random() * SH.length), lines = 0, tick = null, speed = 900, over = false, busy = false;
  const cellEl = (x, y, t, ghost) => { const d = mk('div', 'tt2-cell' + (ghost ? ' ghost' : ''), board); d.style.left = (x / COLS * 100) + '%'; d.style.top = (y / ROWS * 100) + '%'; d.style.setProperty('--c', SH[t][2]); if (!ghost) d.appendChild(sImg(SH[t][1])); return d; };
  const rot = cells => { const m = Math.max(...cells.map(c => Math.max(c[0], c[1]))); return cells.map(([x, y]) => [m - y, x]); };
  const norm = cells => { const mx = Math.min(...cells.map(c => c[0])), my = Math.min(...cells.map(c => c[1])); return cells.map(([x, y]) => [x - mx, y - my]); };
  const fits = (cells, ox, oy) => cells.every(([x, y]) => { const X = x + ox, Y = y + oy; return X >= 0 && X < COLS && Y < ROWS && (Y < 0 || !grid[Y][X]); });
  function draw() {
    board.querySelectorAll('.tt2-cell').forEach(e => e.remove());
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[y][x] != null) cellEl(x, y, grid[y][x]);
    if (cur) {
      let gy = cur.y; while (fits(cur.cells, cur.x, gy + 1)) gy++;
      if (gy !== cur.y) cur.cells.forEach(([x, y]) => y + gy >= 0 && cellEl(x + cur.x, y + gy, cur.t, true));
      cur.cells.forEach(([x, y]) => y + cur.y >= 0 && cellEl(x + cur.x, y + cur.y, cur.t));
    }
  }
  function drawNext() { nextBox.innerHTML = ''; const t = next; const w = Math.max(...SH[t][0].map(c => c[0])) + 1, h = Math.max(...SH[t][0].map(c => c[1])) + 1; nextBox.style.setProperty('--w', w); nextBox.style.setProperty('--h', h); SH[t][0].forEach(([x, y]) => { const d = mk('div', 'tt2-cell', nextBox); d.style.left = x / w * 100 + '%'; d.style.top = y / h * 100 + '%'; d.style.width = 100 / w + '%'; d.style.height = 100 / h + '%'; d.style.setProperty('--c', SH[t][2]); d.appendChild(sImg(SH[t][1])); }); }
  function spawn() {
    const t = next; next = Math.floor(Math.random() * SH.length); drawNext();
    const cells = norm(SH[t][0].map(c => [...c])); const w = Math.max(...cells.map(c => c[0])) + 1;
    cur = { t, cells, x: Math.floor((COLS - w) / 2), y: -1 };
    if (!fits(cur.cells, cur.x, cur.y + 1)) { // the shelf filled up: tidy the top half and keep playing
      boop(); say(oops()); for (let y = 0; y < 7; y++) grid[y].fill(null);
      board.classList.add('shake'); setTimeout(() => board.classList.remove('shake'), 400);
    }
    draw();
  }
  function move(dx) { if (!cur || busy) return; if (fits(cur.cells, cur.x + dx, cur.y)) { cur.x += dx; tone(520, 0.04, 'sine', 0.05); draw(); } }
  function turn() { if (!cur || busy) return; const r = norm(rot(cur.cells)); for (const k of [0, -1, 1, -2, 2]) if (fits(r, cur.x + k, cur.y)) { cur.cells = r; cur.x += k; tone(700, 0.05, 'sine', 0.06); draw(); return; } }
  function fall() { if (!cur || busy) return; if (fits(cur.cells, cur.x, cur.y + 1)) { cur.y++; draw(); } else land(); }
  function drop() { if (!cur || busy) return; while (fits(cur.cells, cur.x, cur.y + 1)) cur.y++; tone(300, 0.08, 'triangle', 0.1); land(); }
  function land() {
    cur.cells.forEach(([x, y]) => { if (y + cur.y >= 0) grid[y + cur.y][x + cur.x] = cur.t; }); cur = null; pop();
    const full = []; for (let y = 0; y < ROWS; y++) if (grid[y].every(v => v != null)) full.push(y);
    if (!full.length) { draw(); spawn(); return; }
    busy = true; draw();
    full.forEach(y => { for (let x = 0; x < COLS; x++) { const d = cellEl(x, y, grid[y][x]); d.classList.add('fly'); d.style.setProperty('--dx', (-x * 30 - 120) + 'px'); d.style.animationDelay = x * 0.04 + 's'; } });
    sfx('sparkle', 0.7); chime(); box.style.animation = 'jelly .6s .3s';
    setTimeout(() => {
      box.style.animation = ''; full.sort((a, b) => a - b).forEach(y => { grid.splice(y, 1); grid.unshift(Array(COLS).fill(null)); });
      lines += full.length; cnt.textContent = `${Math.min(lines, GOAL)} / ${GOAL}`; s.star(Math.min(lines, GOAL)); busy = false;
      if (lines >= GOAL) { over = true; clearInterval(tick); draw(); say('n2_tidy'); winStage('Playroom tidy!', null, 3000); return; }
      say(full.length > 1 ? pick(['w_woohoo', 'w_yes', 'ad_yeah']) : pick(['n2_row', 'wk_found', 'w_clean'])); speed = Math.max(420, speed - 70); restart(); draw(); spawn();
    }, 700);
  }
  const restart = () => { clearInterval(tick); tick = setInterval(() => { if (ST === s && !over) fall(); }, speed); };
  // controls: big buttons, swipes on the board, keyboard
  [['◀', () => move(-1)], ['⟳', turn], ['▼', drop], ['▶', () => move(1)]].forEach(([t, f]) => { const b = mk('button', 'gbtn round tt2-btn' + (t === '▼' ? ' pink' : t === '⟳' ? ' yellow' : ''), s.tray, t); b.onpointerdown = e => { e.preventDefault(); f(); if (t === '◀' || t === '▶') { b.rep = setTimeout(function r() { f(); b.rep = setTimeout(r, 90); }, 260); } }; const st = () => clearTimeout(b.rep); b.onpointerup = st; b.onpointerleave = st; b.onpointercancel = st; });
  let sx = 0, sy = 0, sxl = 0, t0 = 0;
  board.onpointerdown = e => { e.preventDefault(); sx = sxl = e.clientX; sy = e.clientY; t0 = performance.now(); try { board.setPointerCapture(e.pointerId); } catch (_) { } };
  board.onpointermove = e => { if (!t0) return; const cw = board.clientWidth / COLS; while (e.clientX - sxl > cw * 0.8) { move(1); sxl += cw * 0.8; } while (sxl - e.clientX > cw * 0.8) { move(-1); sxl -= cw * 0.8; } };
  board.onpointerup = e => { const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.hypot(dx, dy) < 12 && performance.now() - t0 < 350) turn(); else if (dy > 70 && Math.abs(dy) > Math.abs(dx) * 1.5) drop(); t0 = 0; };
  const key = e => { if (ST !== s) return; if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowUp' || e.key === ' ') turn(); else if (e.key === 'ArrowDown') drop(); };
  addEventListener('keydown', key); s.stop = () => { clearInterval(tick); removeEventListener('keydown', key); };
  drawNext(); say('n2_tetris'); s.later(() => { spawn(); restart(); }, 1400);
}

/* ---------- 🧶 Vincent's yarn snake ---------- */
function stSnake() {
  const s = stage({ title: "Vincent's yarn trail", icon: 'fishtreat', accent: '#ec4f9b', accent2: '#b3236b', bg: 'yarn_top', soft: true, steps: 5, tray: true });
  const tall = innerHeight > innerWidth, C = tall ? 7 : 11, R = tall ? 10 : 7, GOAL = 10;
  const area = mk('div', 'fl-area sn-area', s.play); area.style.backgroundImage = `url(${MINI('yarn_top')})`; area.style.aspectRatio = C + '/' + R; area.style.setProperty('--ar', C / R);
  const cv = mk('canvas', '', area); cv.width = C * 64; cv.height = R * 64; const g = cv.getContext('2d');
  const cat = new Image(); cat.src = SPR('p_vincent'); const fishI = new Image(); fishI.src = SPR('fishtreat'); const mouseI = new Image(); mouseI.src = SPR('mouse');
  const score = mk('div', 'sn-score', area); const scoreImg = sImg('fishtreat'); score.append(scoreImg, mk('span', '', null, `0 / ${GOAL}`));
  let body = tall ? [[3, 5], [3, 6], [3, 7]] : [[4, 3], [3, 3], [2, 3]], dir = tall ? [0, -1] : [1, 0], want = tall ? [0, -1] : [1, 0], food = null, bonus = null, eaten = 0, grow = 0, step = 260, tm = null, faceL = false, stun = 0;
  const free = () => { for (let k = 0; k < 200; k++) { const p = [Math.floor(Math.random() * C), Math.floor(Math.random() * R)]; if (!body.some(b => b[0] === p[0] && b[1] === p[1]) && !(food && food[0] === p[0] && food[1] === p[1])) return p; } return [0, 0]; };
  food = free();
  function draw() {
    g.clearRect(0, 0, cv.width, cv.height);
    // food
    const bob = Math.sin(performance.now() / 200) * 4;
    if (fishI.complete) g.drawImage(fishI, food[0] * 64 + 6, food[1] * 64 + 10 + bob, 52, 40);
    if (bonus && mouseI.complete) g.drawImage(mouseI, bonus[0] * 64 + 4, bonus[1] * 64 + 6 - bob, 56, 52);
    // yarn trail: a soft pink strand with stitches
    for (let i = body.length - 1; i >= 1; i--) {
      const [x, y] = body[i], cx = x * 64 + 32, cy = y * 64 + 32, r = 22 - Math.min(8, i * 0.4);
      const grd = g.createRadialGradient(cx - 6, cy - 8, 3, cx, cy, r); grd.addColorStop(0, '#ffd1e6'); grd.addColorStop(1, i % 2 ? '#f06aa8' : '#e2508f');
      g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r * 0.62, 0.6, 2.4); g.stroke(); g.beginPath(); g.arc(cx, cy, r * 0.62, 3.7, 5.5); g.stroke();
    }
    const [hx, hy] = body[0]; if (cat.complete) { const ch = 120 * cat.height / cat.width; g.save(); g.translate(hx * 64 + 32, Math.max(hy * 64 + 30, ch * 0.62)); if (faceL) g.scale(-1, 1); if (stun > 0) g.rotate(Math.sin(performance.now() / 60) * 0.2); g.drawImage(cat, -60, -ch * 0.62, 120, ch); g.restore(); }
  }
  let raf = 0; const loop = () => { if (ST !== s) return; draw(); raf = requestAnimationFrame(loop); }; loop();
  function tick() {
    if (ST !== s) return;
    if (stun > 0) { stun--; tm = setTimeout(tick, step); return; }
    if (!(want[0] === -dir[0] && want[1] === -dir[1])) dir = want;
    if (dir[0]) faceL = dir[0] < 0;
    const h = [(body[0][0] + dir[0] + C) % C, (body[0][1] + dir[1] + R) % R]; // walls wrap around
    const hit = body.findIndex((b, i) => i > 0 && b[0] === h[0] && b[1] === h[1]);
    if (hit > 0) { // tangled: trim the yarn there instead of game over
      boop(); say(pick(['n2_tangle', 'o_uhoh', 'o_silly'])); body = body.slice(0, Math.max(3, hit)); stun = 2; area.classList.add('shake'); setTimeout(() => area.classList.remove('shake'), 400); tm = setTimeout(tick, step); return;
    }
    body.unshift(h);
    if (h[0] === food[0] && h[1] === food[1]) {
      eaten++; grow += 2; tone(880 + eaten * 50, 0.15, 'sine', 0.2); if (eaten % 3 === 0) sfx('meow'); else if (Math.random() < 0.35) blurt(pick(['w_yes', 'wk_found', 'ad_yeah']));
      score.lastChild.textContent = `${eaten} / ${GOAL}`; scoreImg.style.animation = 'none'; void scoreImg.offsetWidth; scoreImg.style.animation = 'jelly .5s';
      s.star(Math.floor(eaten / 2)); step = Math.max(165, step - 9);
      if (eaten >= GOAL) { sfx('purr'); say('n_catlove'); s.later(() => winStage('Yummy fish!', null), 900); return; }
      food = free(); if (!bonus && eaten >= 3 && Math.random() < 0.4) { bonus = free(); s.later(() => { bonus = null; }, 5000); }
    } else if (bonus && h[0] === bonus[0] && h[1] === bonus[1]) { bonus = null; grow += 1; sfx('meow'); chime(); }
    if (grow > 0) grow--; else body.pop();
    tm = setTimeout(tick, step);
  }
  const setDir = d => { want = d; };
  [['◀', [-1, 0]], ['▲', [0, -1]], ['▼', [0, 1]], ['▶', [1, 0]]].forEach(([t, d]) => { const b = mk('button', 'gbtn round tt2-btn', s.tray, t); b.onpointerdown = e => { e.preventDefault(); setDir(d); }; });
  let sx = 0, sy = 0, dn = false;
  area.onpointerdown = e => { dn = true; sx = e.clientX; sy = e.clientY; try { area.setPointerCapture(e.pointerId); } catch (_) { } };
  area.onpointermove = e => { if (!dn) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.hypot(dx, dy) > 28) { setDir(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]); sx = e.clientX; sy = e.clientY; } };
  area.onpointerup = () => { dn = false; };
  const key = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d && ST === s) { e.preventDefault(); setDir(d); } };
  addEventListener('keydown', key); s.stop = () => { clearTimeout(tm); cancelAnimationFrame(raf); removeEventListener('keydown', key); };
  say(['f_vincent', 'n2_snake']); s.later(() => tick(), 2600);
}

/* ---------- 😢 calm crying Ethan ---------- */
function stCalm() {
  const ITEMS = [['i_bottle', 'Bottle'], ['pacifier', 'Pacifier'], ['teddy', 'Teddy'], ['rattle', 'Rattle'], ['blanket', 'Blanket'], ['musicbox', 'Music']];
  const s = stage({ title: 'Calm baby Ethan', icon: 'pacifier', accent: '#5aa7e8', accent2: '#2f74b5', bg: 'nursery', soft: true, steps: 5, tray: true });
  const area = mk('div', 'fl-area cm-area', s.play); area.style.backgroundImage = `url(${MINI('nursery')})`;
  const baby = mk('div', 'cm-baby cry', area); const bImg = sImg('p_ethan'); baby.appendChild(bImg);
    const wah = mk('div', 'cm-wah', area, 'WAAAH!');
  const think = mk('div', 'cloud cm-think', area); const thinkImg = mk('div', 'cm-want', think);
  const meter = mk('div', 'meter cm-meter', s.play); const mi = mk('i', '', meter); mk('span', 'cm-lbl', meter, '😢 → 😊');
  let r = 0, need = null, lock = true, calm = 0, wrong = 0;
  const ROUNDS = 5;
  const setCalm = v => { calm = Math.max(0, Math.min(100, v)); mi.style.width = calm + '%'; };
  function round() {
    lock = false; wrong = 0; baby.classList.add('cry'); wah.style.opacity = 1; bImg.src = SPR('ethan_cry');
    need = pick(ITEMS.filter(x => !need || x[0] !== need[0]));
    thinkImg.innerHTML = ''; thinkImg.appendChild(sImg(need[0])); think.classList.add('show'); think.classList.remove('hide');
    if (r >= 3) { s.later(() => { if (!lock) { think.classList.add('hide'); } }, 1600); say('n2_remember'); }
    else say(r === 0 ? ['n2_calm'] : pick([['sfx_waah'], ['f_ethancry']]));
    babyCry();
  }
  function babyCry() { tone(560, 0.25, 'sine', 0.05); setTimeout(() => tone(470, 0.35, 'sine', 0.05), 260); }
  baby.onclick = () => { if (!lock && think.classList.contains('hide')) { think.classList.remove('hide'); s.later(() => !lock && think.classList.add('hide'), 1300); babyCry(); } };
  function give(name, node) {
    if (lock) return false;
    if (name === need[0]) {
      lock = true; pop(); node.style.transform = ''; r++; s.star(r); setCalm(r / ROUNDS * 100);
      baby.classList.remove('cry'); wah.style.opacity = 0; bImg.src = SPR('p_ethan'); think.classList.remove('show');
      const held = sImg(name, 'cm-held'); area.appendChild(held); setTimeout(() => held.remove(), 1500);
      if (name === 'musicbox') [523, 659, 784, 659, 523].forEach((f, i) => tone(f, 0.35, 'triangle', 0.12, i * 0.25));
      sfx('giggle');
      if (r === ROUNDS) { s.later(rockTime, 1600); } else s.later(round, 2000);
      return true;
    }
    boop(); wrong++; node.classList.add('bad'); setTimeout(() => node.classList.remove('bad'), 400); setCalm(calm - 8); babyCry();
    baby.classList.remove('shake2'); void baby.offsetWidth; baby.classList.add('shake2');
    say(wrong > 1 ? 'n2_remember' : oops()); if (wrong > 1) { think.classList.remove('hide'); }
    return false;
  }
  ITEMS.forEach(([n, lab]) => { const t = mk('div', 'tool', s.tray); t.appendChild(sImg(n)); mk('small', '', t, lab); dragger(t, (under, tap) => (tap || within(under, '.cm-area')) ? give(n, t) : false, e => { const u = document.elementFromPoint(e.clientX, e.clientY); baby.classList.toggle('hot', !!(u && area.contains(u))); }); });
  // final step: rock him to sleep by dragging side to side, gently
  function rockTime() {
    s.tray.querySelectorAll('.tool').forEach(t => t.classList.add('used')); baby.classList.add('rockme'); s.star(ROUNDS);
    const hint = mk('div', 'cm-hint', area, '↔'); say('n2_rock'); setCalm(0); mi.style.background = 'linear-gradient(90deg,#b9b3ff,#7c6cf0)';
    let sx = 0, dn = false, lastSide = 0, swings = 0, lastT = 0;
    baby.onpointerdown = e => { dn = true; sx = e.clientX; try { baby.setPointerCapture(e.pointerId); } catch (_) { } };
    baby.onpointermove = e => {
      if (!dn || swings >= 8) return; const dx = Math.max(-90, Math.min(90, e.clientX - sx)); baby.style.transform = `translateX(${dx * 0.6}px) rotate(${dx / 9}deg)`;
      const side = dx > 45 ? 1 : dx < -45 ? -1 : 0;
      if (side && side !== lastSide) { const now = performance.now(), gentle = now - lastT > 450; lastT = now; lastSide = side;
        if (gentle) { swings++; setCalm(swings / 8 * 100); tone(side > 0 ? 392 : 330, 0.4, 'triangle', 0.08); hint.style.opacity = 0; }
        else tone(220, 0.1, 'sine', 0.05);
        if (swings >= 8) asleep();
      }
    };
    baby.onpointerup = () => { dn = false; baby.style.transform = ''; };
  }
  function asleep() {
    baby.classList.remove('rockme'); baby.classList.add('sleep'); bImg.src = SPR('ethan_sleep'); area.classList.add('night'); baby.style.transform = '';
    for (let i = 0; i < 3; i++) { const z = mk('div', 'cm-z', area, 'z'); z.style.animationDelay = i * 0.5 + 's'; }
    say(['mb_shh', 'n2_asleep']); s.later(() => winStage('Sweet dreams, Ethan!', null, 3200), 3200);
  }
  setCalm(0); s.later(round, 500);
}

/* ---------- 🪴 water Mama's plants: fill each to its green zone ---------- */
function stWater() {
  const P = [['fern', 'Fern'], ['flower', 'Flower'], ['plant', 'Plant']];
  const s = stage({ title: "Water Mama's plants", icon: 'wcan', accent: '#16a34a', accent2: '#0e6f33', bg: 'plants', steps: 6 });
  const shelf = mk('div', 'wt-shelf', s.play);
  const pots = Array.from({ length: 6 }, (_, i) => {
    const kind = P[i % 3][0], lo = Math.round(rnd(35, 62)), hi = lo + Math.round(rnd(16, 24));
    const el = mk('div', 'wt-pot', shelf); const im = sImg(kind + '_dry'); el.appendChild(im);
    const m = mk('div', 'wt-m', el); const band = mk('b', '', m); band.style.bottom = lo + '%'; band.style.height = (hi - lo) + '%'; const fill = mk('i', '', m);
    return { el, im, fill, kind, lo, hi, v: rnd(5, 18), done: false, flood: 0 };
  });
  const can = sImg('wcan', 'wt-can'); s.play.appendChild(can);
  const tip = mk('div', 'wt-tip', s.play, 'Hold the can over a plant!');
  let target = null, pouring = false, done = 0, last = 0, raf = 0;
  const upd = p => { p.fill.style.height = Math.min(100, p.v) + '%'; p.fill.style.background = p.v > p.hi ? '#4a7bd6' : p.v >= p.lo ? '#2fca85' : '#7cc8f0'; };
  pots.forEach(upd);
  const potAt = (x, y) => pots.find(p => { const r = p.el.getBoundingClientRect(); return x > r.left - 10 && x < r.right + 10 && y > r.top - 140 && y < r.bottom; });
  function moveCan(e) { const r = s.play.getBoundingClientRect(); can.style.transform = `translate(${e.clientX - r.left - 70}px,${e.clientY - r.top - 120}px) rotate(${pouring ? -38 : 0}deg)`; target = pouring ? potAt(e.clientX, e.clientY + 90) : null; }
  s.play.addEventListener('pointerdown', e => { pouring = true; tip.style.opacity = 0; try { s.play.setPointerCapture(e.pointerId); } catch (_) { } moveCan(e); });
  s.play.addEventListener('pointermove', moveCan);
  const stop = () => { pouring = false; can.style.transform = can.style.transform.replace(/rotate\([^)]*\)/, 'rotate(0deg)'); check(); };
  s.play.addEventListener('pointerup', stop); s.play.addEventListener('pointercancel', stop);
  function check() { pots.forEach(p => { if (!p.done && p.v >= p.lo && p.v <= p.hi && p.wasPoured) happy(p); p.wasPoured = false; }); }
  function happy(p) {
    p.done = true; p.im.src = SPR(p.kind + '_ok'); p.el.classList.add('ok'); done++; s.star(done); chime(); say(done % 2 ? 'n2_happy' : pick(YES));
    for (let i = 0; i < 6; i++) { const f = sImg('sparkle', 'st-fly'); f.style.left = '40%'; f.style.top = '30%'; f.style.setProperty('--dx', rnd(-80, 80) + 'px'); f.style.setProperty('--dy', rnd(-120, -20) + 'px'); p.el.appendChild(f); setTimeout(() => f.remove(), 1300); }
    if (done === pots.length) s.later(() => { say('m_thanks'); winStage('Happy plants!', null, 3000); }, 900);
  }
  function loop(t) {
    if (ST !== s) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    if (pouring && target && !target.done) {
      target.v += dt * 34; target.wasPoured = true; upd(target);
      if (Math.random() < 0.5) { const d = sImg('drop', 'wt-drop'); const r = target.el.getBoundingClientRect(), pr = s.play.getBoundingClientRect(); d.style.left = (r.left - pr.left + r.width / 2 + rnd(-16, 16)) + 'px'; d.style.top = (r.top - pr.top - 30) + 'px'; s.play.appendChild(d); setTimeout(() => d.remove(), 600); }
      if (Math.random() < 0.08) tone(rnd(900, 1300), 0.04, 'sine', 0.03);
      if (target.v > target.hi + 6) { // too much: the pot overflows and drains
        const p = target; p.v = p.lo * 0.5; upd(p); p.el.classList.add('flood'); setTimeout(() => p.el.classList.remove('flood'), 900); boop(); say('n2_toomuch'); pouring = false; target = null;
      }
    }
  }
  raf = requestAnimationFrame(loop); s.stop = () => cancelAnimationFrame(raf);
  say('n2_plants');
}

/* ---------- 🚩 flags with Aunt Sofiya ---------- */
const FLAG_CODE = { Albania: 'al', Austria: 'at', Bangladesh: 'bd', Belgium: 'be', Brazil: 'br', Canada: 'ca', China: 'cn', Denmark: 'dk', Finland: 'fi', France: 'fr', Germany: 'de', Greece: 'gr', Indonesia: 'id', Ireland: 'ie', Italy: 'it', Japan: 'jp', Mexico: 'mx', Netherlands: 'nl', Norway: 'no', Poland: 'pl', Romania: 'ro', Sweden: 'se', Switzerland: 'ch', Ukraine: 'ua', 'United Kingdom': 'gb', 'United States': 'us' };
function stFlags() {
  const s = stage({ title: 'Flags with Aunt Sofiya', icon: 'star', accent: '#2f6fd6', accent2: '#1a4796', bg: 'maproom', soft: true, host: 'p_sofiya', hostSide: 'left', steps: 10 });
  const names = Object.keys(FLAG_CODE);
  const order = ['Ukraine', 'Albania', 'United States', 'Italy', ...shuffle(names.filter(n => !['Ukraine', 'Albania', 'United States', 'Italy'].includes(n))).slice(0, 6)];
  const rounds = shuffle(order.slice(0, 4)).concat(order.slice(4));
  const cloud = mk('div', 'cloud fg-cloud', s.play); const nm = mk('div', 'word', cloud); const spk = mk('button', 'spk', cloud); spk.appendChild(sImg('ui_speaker'));
  const grid = mk('div', 'fg-grid', s.play);
  let r = 0, lock = false;
  function round() {
    const n = rounds[r]; nm.textContent = n; spk.onclick = () => say(cKey(n)); grid.innerHTML = ''; lock = false; let tries = 0;
    const k = r < 4 ? 3 : 4; const like = (FLAGS[n] && FLAGS[n].like || []).filter(x => FLAG_CODE[x]);
    const others = shuffle(like).slice(0, r < 4 ? 1 : 2); while (others.length < k - 1) { const o = pick(names); if (o !== n && !others.includes(o)) others.push(o); }
    grid.style.setProperty('--k', k);
    shuffle([n, ...others]).forEach(x => {
      const b = mk('button', 'fg-flag', grid); const f = mk('div', 'fg-cloth', b); f.style.backgroundImage = `url("${FLAG(FLAG_CODE[x])}")`; mk('i', 'fg-pole', b);
      b.onclick = () => {
        if (lock) return;
        if (x === n) { lock = true; b.classList.add('ok'); pop(); r++; s.star(r); s.say(pick(['Так! 🎉', 'Super!', 'Bravo!'])); say([pick(YES), cKey(n)]); if (r === rounds.length) s.later(() => { say('s_champ'); winStage('Flag champion!', null, 3000); }, 1600); else s.later(round, 1700); }
        else { b.classList.add('bad'); boop(); tries++; setTimeout(() => b.classList.remove('bad'), 400); say(tries > 1 ? ['s_look', cKey(n)] : [oops(), cKey(x)]); if (tries > 1) s.say('Look closely!'); }
      };
    });
    s.say(r === 0 ? 'Find the flag!' : pick(['Which one?', 'Find it!', 'Hmm…'])); say(r === 0 ? ['s_which', cKey(n)] : cKey(n));
  }
  s.say('Привіт! Let\'s travel the world!'); say('s_flags').then(() => { if (ST === s) round(); });
}

/* ---------- ♻️ recycling: catch each item before it rolls past ---------- */
function stRecycle() {
  const ITEMS = [['r_bottle', 'b'], ['r_can', 'b'], ['r_paper', 'b'], ['r_box', 'b'], ['r_jar', 'b'], ['r_carton', 'b'], ['r_banana', 'g'], ['r_core', 'g'], ['r_egg', 'g']];
  const s = stage({ title: 'Recycling helper', icon: 'bin_blue', accent: '#2f8fe0', accent2: '#1b62a6', bg: 'mudroom', steps: 5 });
  const belt = mk('div', 'rc-belt', s.play);
  const bins = mk('div', 'rc-bins', s.play); const B = {};
  [['b', 'bin_blue', 'Recycling'], ['g', 'bin_green', 'Food scraps']].forEach(([k, im, lab]) => { const b = mk('div', 'ld-b rc-bin', bins); b.dataset.k = k; b.appendChild(sImg(im)); mk('span', 'chip', b, lab); B[k] = b; });
  const queue = shuffle([...ITEMS, ...shuffle(ITEMS).slice(0, 6)]); const N = queue.length; let got = 0, live = 0, idx = 0, speed = 15;
  function send() {
    if (ST !== s || idx >= queue.length) return;
    const [im, k] = queue[idx++]; live++;
    const node = mk('div', 'ld-item rc-item', belt); node.appendChild(sImg(im, 'stk')); node.style.animationDuration = speed + 's';
    let gone = false;
    const lost = () => { if (gone) return; gone = true; live--; node.remove(); queue.push([im, k]); say('o_uhoh'); s.later(send, 300); };
    node.addEventListener('animationend', lost);
    dragger(node, (under, tap) => {
      if (tap) return false; const b = within(under, '.rc-bin'); if (!b) return false;
      if (b.dataset.k === k) {
        gone = true; live--; node.removeEventListener('animationend', lost); pop(); B[k].classList.remove('ok'); void B[k].offsetWidth; B[k].classList.add('ok'); node.remove();
        got++; s.star(Math.floor(got / N * 5)); speed = Math.max(9, speed - 0.4);
        if (got === N) { s.later(() => { say('n2_recycled'); winStage('Earth says thanks!', null, 3000); }, 500); }
        else if (live < 2) s.later(send, 500);
        return true;
      }
      boop(); B[b.dataset.k].classList.add('shake'); setTimeout(() => B[b.dataset.k].classList.remove('shake'), 400); say(k === 'b' ? 'n2_blue' : 'n2_green'); return false;
    }, e => { const u = document.elementFromPoint(e.clientX, e.clientY); Object.values(B).forEach(b => b.classList.toggle('hot', !!(u && b.contains(u)))); });
  }
  say('n2_recycle'); s.later(send, 2500); s.later(send, 7500);
}

/* ---------- 🧦 sock memory: flip two, find the pairs ---------- */
function stSocks() {
  const s = stage({ title: 'Match the socks', icon: 'sock7', accent: '#8b5cf6', accent2: '#5b34c4', bg: 'laundry', soft: true, host: 'p_adrian', hostSide: 'right', steps: 3 });
  const grid = mk('div', 'sk-grid', s.play); const basket = sImg('basket_c', 'sk-basket'); s.play.appendChild(basket);
  const LV = [3, 4, 6]; let lv = 0;
  function level() {
    grid.innerHTML = ''; const n = LV[lv]; grid.style.setProperty('--r', n <= 3 ? 2 : n <= 4 ? 2 : 3); const socks = shuffle(['sock1', 'sock2', 'sock3', 'sock4', 'sock5', 'sock6', 'sock7', 'sock8']).slice(0, n);
    const cards = shuffle([...socks, ...socks]); grid.style.setProperty('--c', n <= 3 ? 3 : 4);
    let open = [], found = 0, lock = false;
    cards.forEach(k => {
      const c = mk('button', 'sk-card', grid); const inner = mk('div', 'sk-in', c); mk('div', 'sk-back', inner); const f = mk('div', 'sk-front', inner); f.appendChild(sImg(k));
      c.onclick = () => {
        if (lock || c.classList.contains('up')) return; c.classList.add('up'); tone(600 + open.length * 100, 0.08, 'sine', 0.1); open.push([c, k]);
        if (open.length < 2) return; lock = true;
        const [[a, ka], [b, kb]] = open; open = [];
        if (ka === kb) {
          setTimeout(() => { pop(); [a, b].forEach(x => x.classList.add('gone')); found++; if (Math.random() < 0.5) blurt(pick(['w_yes', 'wk_found', 'w_woohoo'])); else say('n2_pair'); lock = false;
            if (found === n) { lv++; s.star(lv); if (lv === LV.length) s.later(() => winStage('All matched!', null), 900); else s.later(() => { say(pick(YES)); level(); }, 1100); } }, 450);
        } else setTimeout(() => { a.classList.remove('up'); b.classList.remove('up'); boop(); lock = false; }, 900);
      };
    });
  }
  say('n2_socks'); level();
}

/* ---------- ➕ homework: adding ---------- */
function stAdd() {
  const things = ['apple', 'duck', 'car', 'fish', 'balloon', 'strawberry', 'ladybug', 'cookie', 'cupcake', 'butterfly', 'sunflower', 'turtle'];
  const s = stage({ title: 'Homework: adding', icon: 'apple', accent: '#f08a24', accent2: '#b85f0e', bg: 'homework', soft: true, steps: 6, tray: true });
  const eq = mk('div', 'ad-eq', s.play); let r = 0;
  function round() {
    eq.innerHTML = ''; s.tray.innerHTML = ''; const e = pick(things);
    const a = Math.floor(rnd(1, r < 3 ? 4 : 6)), b = Math.floor(rnd(1, r < 3 ? 4 : 5)), sum = a + b;
    const grp = n => { const g = mk('div', 'board ad-grp', eq); g.style.setProperty('--n', n); for (let i = 0; i < n; i++) { const o = sImg(e, 'ad-obj'); o.style.setProperty('--r', rnd(-12, 12) + 'deg'); o.onpointerdown = ev => { ev.preventDefault(); if (o.classList.contains('counted')) return; o.classList.add('counted'); const all = eq.querySelectorAll('.counted').length; tone(500 + all * 60, 0.12, 'sine', 0.15); mk('i', 'ad-n', o.parentNode).textContent = ''; o.dataset.n = all; }; g.appendChild(o); } mk('b', 'ad-num', g, String(n)); return g; };
    grp(a); mk('div', 'ad-op', eq, '+'); grp(b); mk('div', 'ad-op', eq, '='); const q = mk('div', 'board ad-ans', eq, '?');
    const opts = new Set([sum]); while (opts.size < 4) opts.add(Math.max(1, sum + Math.floor(rnd(-3, 4))));
    let tries = 0;
    [...opts].sort((x, y) => x - y).forEach(k => { const t = mk('button', 'tile num', s.tray, String(k)); t.onclick = () => {
      if (k === sum) { t.classList.add('ok'); q.textContent = sum; q.classList.add('ok'); pop(); r++; s.star(r); say(pick(YES)); if (r === 6) s.later(() => winStage('Math star!'), 1000); else s.later(round, 1300); }
      else { t.classList.add('bad'); boop(); tries++; setTimeout(() => t.classList.remove('bad'), 400); say(tries > 1 ? 'n2_tapall' : 'n_try'); if (tries > 1) eq.classList.add('hint'); }
    }; });
    eq.classList.remove('hint'); say(r === 0 ? 'n2_add' : pick(['n2_altogether', 'n_count']));
  }
  round();
}

/* ---------- 🍽️ put the dishes away: each one on its shelf ---------- */
function stStack() {
  const s = stage({ title: 'Put the dishes away', icon: 'plate', accent: '#3b82f6', accent2: '#1d4fb0', bg: 'kitchen', soft: true, host: 'p_mama', hostSide: 'right', steps: 3, tray: true });
  const cup = mk('div', 'sd-cupboard', s.play); const SH = {};
  [['plate', 'Plates'], ['cup', 'Glasses'], ['mug', 'Mugs']].forEach(([k, lab]) => { const sh = mk('div', 'sd-shelf', cup); sh.dataset.k = k; const tag = mk('div', 'sd-tag', sh); tag.appendChild(sImg(k)); mk('span', '', tag, lab); SH[k] = mk('div', 'sd-row', sh); });
  const pile = shuffle([['plate', 'plate'], ['plate', 'plate'], ['plate', 'plate'], ['cup', 'cup'], ['cup', 'cup'], ['cup', 'cup'], ['mug', 'mug'], ['mug', 'mug'], ['mug', 'mug']]);
  let i = 0, rack = [];
  function refill() { while (rack.length < 4 && i < pile.length) { const [im, k] = pile[i++]; const t = mk('div', 'tool', s.tray); t.appendChild(sImg(im)); rack.push(t);
    dragger(t, (under, tap) => { if (tap) return false; const sh = within(under, '.sd-shelf'); if (!sh) return false;
      if (sh.dataset.k === k) { pop(); t.remove(); rack = rack.filter(x => x !== t); const it = sImg(im, 'sd-item'); SH[k].appendChild(it); sh.classList.remove('ok'); void sh.offsetWidth; sh.classList.add('ok');
        const placed = cup.querySelectorAll('.sd-item').length; s.star(Math.floor(placed / 3)); if (placed === pile.length) s.later(() => { say('m_thanks'); winStage('All put away!', null); }, 600); else { if (placed % 3 === 0) say(pick(YES)); refill(); } return true; }
      boop(); sh.classList.add('shake'); setTimeout(() => sh.classList.remove('shake'), 400); say('n2_shelf'); return false;
    }, e => { const u = document.elementFromPoint(e.clientX, e.clientY); cup.querySelectorAll('.sd-shelf').forEach(x => x.classList.toggle('hot', !!(u && x.contains(u)))); }); } }
  refill(); s.say('Plates, glasses and mugs!'); say('q2_stack');
}

/* ---------- 🎄 decorate the spruce: finish each ornament pattern, then the star ---------- */
function stDecorate() {
  const O = ['orn_red', 'orn_blue', 'candycane'];
  const s = stage({ title: 'Decorate the tree with Tato', icon: 'topstar', accent: '#16a34a', accent2: '#0e6f33', bg: 'spruce', host: 'p_dad', hostSide: 'left', steps: 4, tray: true });
  const tree = mk('div', 'dc-tree', s.play); tree.style.backgroundImage = `url(${MINI('spruce_tree')})`;
  // three rows on the tree (narrow at the top), each a pattern with the last one missing
  const ROWS = [{ y: 33, xs: [38, 50, 62] }, { y: 54, xs: [30, 43, 57, 70] }, { y: 74, xs: [22, 36, 50, 64, 78] }];
  const pats = [['orn_red', 'orn_blue'], ['orn_red', 'orn_red', 'orn_blue'], ['orn_blue', 'candycane', 'orn_red']];
  let row = 0, need = null, slot = null;
  function setRow() {
    tree.querySelectorAll('.dc-slot.now').forEach(e => e.classList.remove('now'));
    if (row === ROWS.length) { need = 'topstar'; slot = mk('div', 'dc-slot now star', tree); slot.style.left = '50%'; slot.style.top = '5%'; say('n2_topper'); s.tray.querySelectorAll('.tool').forEach(t => t.classList.toggle('used', t.dataset.k !== 'topstar')); return; }
    const R = ROWS[row], p = pats[row];
    R.xs.forEach((x, i) => { const k = p[i % p.length]; if (i < R.xs.length - 1) { const o = sImg(k, 'dc-orn'); o.style.left = x + '%'; o.style.top = R.y + '%'; o.style.animationDelay = i * 0.12 + 's'; tree.appendChild(o); } else { need = k; slot = mk('div', 'dc-slot now', tree); slot.style.left = x + '%'; slot.style.top = R.y + '%'; } });
    say(row === 0 ? ['d_xmas', 'n2_tree'] : 'n2_pattern');
  }
  [...O, 'topstar'].forEach(k => { const t = mk('div', 'tool', s.tray); t.dataset.k = k; t.appendChild(sImg(k)); if (k === 'topstar') t.classList.add('used');
    dragger(t, (under, tap) => { if (t.classList.contains('used')) return false; if (!(tap || within(under, '.dc-tree'))) return false;
      if (k === need) { pop(); const o = sImg(k, 'dc-orn' + (k === 'topstar' ? ' top' : '')); o.style.left = slot.style.left; o.style.top = slot.style.top; tree.appendChild(o); slot.remove(); row++; s.star(row);
        if (k === 'topstar') { tree.classList.add('lit'); sfx('sparkle'); say(['ad_star', 'd_tree']); s.later(() => winStage('Merry Christmas!', null, 3200), 1800); return true; }
        say(pick(YES)); s.later(setRow, 900); return true; }
      boop(); slot.classList.add('shake'); setTimeout(() => slot.classList.remove('shake'), 400); say('n2_pattern'); return false; }); });
  setRow();
}

/* ---------- L2 spin on Level 1 games ---------- */
function stSpell() { // reading: spell the whole word from scrambled letters
  const WORDS_R = [['cat', 'p_vincent'], ['dog', 'dog'], ['sun', 'sun'], ['mom', 'p_mama'], ['fish', 'fish'], ['apple', 'apple']];
  const s = stage({ title: 'Spell it!', icon: 'teddy', accent: '#14a39a', accent2: '#0b6f69', bg: 'reading', soft: true, host: 'p_adrian', steps: 6, tray: true });
  const cloud = mk('div', 'cloud rd-cloud', s.play); const pic = mk('div', '', cloud); pic.style.cssText = 'width:100%;height:100%;display:grid;place-items:center';
  const spk = mk('button', 'spk', cloud); spk.style.cssText = 'position:absolute;right:-20px;top:-10px'; spk.appendChild(sImg('ui_speaker'));
  const wordRow = mk('div', 'rd-word', s.play); const order = shuffle(WORDS_R); let r = 0;
  function round() {
    const [w, p] = order[r]; pic.innerHTML = ''; pic.appendChild(sImg(p)); spk.onclick = () => say('w_' + w);
    wordRow.innerHTML = ''; const tiles = [...w].map(() => mk('div', 'ltile blank', wordRow, '')); let fill = 0; s.tray.innerHTML = '';
    const extra = pick([...'bdeklmrt'].filter(c => !w.includes(c))); shuffle([...w, extra]).forEach(ch => { const b = mk('button', 'ltile pick', s.tray, ch);
      b.onclick = () => { if (fill >= w.length) return;
        if (ch === w[fill]) { tiles[fill].textContent = ch; tiles[fill].classList.remove('blank'); tiles[fill].classList.add('pop'); b.style.visibility = 'hidden'; pop(); fill++;
          if (fill === w.length) { r++; s.star(r); say(['w_' + w, pick(YES)]); s.say(w.toUpperCase() + '!', p); if (r === order.length) s.later(() => winStage('Super speller!'), 2000); else s.later(round, 2100); } }
        else { b.classList.add('shake'); boop(); setTimeout(() => b.classList.remove('shake'), 400); say('w_' + w); } }; });
    s.say('Spell the word!'); say(r === 0 ? ['n2_spell', 'w_' + w] : 'w_' + w);
  }
  round();
}

/* ================= new mini-games: snowman, painting, colour mixing, sentences ================= */

/* ---------- ☃️ build a snowman (Level 2, backyard) ---------- */
function stSnowman() {
  const s = stage({ title: 'Build a snowman', icon: 'snowman', accent: '#3aa0d8', accent2: '#1f6f9c', bg: 'snowyard', soft: true, host: 'p_adrian', steps: 5, tray: true });
  const area = mk('div', 'sm-area', s.play);
  const man = mk('div', 'sm-man', area);
  const SZ = [46, 35, 26];                    // big, medium, small (cqw-ish % of the area width)
  const balls = [];                           // built snowballs (img elements)
  let phase = 'roll', rolling = 0, taps = 0;
  const NEED = [7, 5, 4];
  // --- phase 1: roll three snowballs ---
  const roller = mk('button', 'sm-roller', area); const rimg = sImg('snowball'); roller.appendChild(rimg);
  const hint = mk('div', 'sm-hint', area, 'Tap to roll!');
  function setRoll() { const k = rolling, t = taps / NEED[k]; const sz = 16 + (SZ[k] - 16) * t; roller.style.setProperty('--sz', sz + '%'); rimg.style.transform = `rotate(${taps * 70}deg)`; }
  setRoll();
  roller.onclick = () => {
    if (phase !== 'roll') return; taps++; pop(); setRoll();
    for (let i = 0; i < 4; i++) { const f = mk('i', 'sm-puff', area); f.style.left = (40 + Math.random() * 20) + '%'; f.style.bottom = (8 + Math.random() * 10) + '%'; setTimeout(() => f.remove(), 700); }
    if (taps >= NEED[rolling]) {
      const b = sImg('snowball', 'sm-ball'); b.style.setProperty('--sz', SZ[rolling] + '%'); b.dataset.k = rolling; balls.push(b);
      const pile = area.querySelector('.sm-pile') || mk('div', 'sm-pile', area); pile.appendChild(b); sfx('sparkle', 0.5);
      rolling++; taps = 0;
      if (rolling < 3) { setRoll(); if (rolling === 1) chatter(0.5); }
      else { roller.remove(); hint.remove(); s.star(1); startStack(); }
    }
  };
  // --- phase 2: stack them big → medium → small ---
  let stacked = 0;
  function startStack() {
    phase = 'stack'; area.classList.add('stacking'); s.say('Big, medium, small!'); say('n2_stack');
    const pile = area.querySelector('.sm-pile'); shuffle(balls).forEach(b => pile.appendChild(b));
    balls.forEach(b => b.onclick = () => {
      if (phase !== 'stack') return; const k = +b.dataset.k;
      if (k !== stacked) { b.classList.remove('sm-no'); void b.offsetWidth; b.classList.add('sm-no'); boop(); say('n_try'); return; }
      pop(); b.onclick = null; man.appendChild(b); b.classList.add('sm-on', 'sm-on' + k); stacked++;
      if (stacked === 3) { pile.remove(); s.star(2); s.later(startDress, 900); }
    });
  }
  // --- phases 3–5: face, clothes, arms (tap things in the tray) ---
  const SLOTS = {
    face: [['coal', 'sm-eye sm-eyeL'], ['coal', 'sm-eye sm-eyeR'], ['carrot', 'sm-nose'], ['coal', 'sm-btn sm-btn1'], ['coal', 'sm-btn sm-btn2']],
    dress: [['tophat', 'sm-hat'], ['scarf', 'sm-scarf']],
    arms: [['stick', 'sm-arm sm-armL'], ['stick', 'sm-arm sm-armR']],
  };
  const ORDER = ['face', 'dress', 'arms'], VO = { face: 'n2_face', dress: 'n2_dress', arms: 'n2_arms' }, TXT = { face: 'Eyes and a carrot nose!', dress: 'A hat and a scarf!', arms: 'Two stick arms!' };
  let pi = 0, si = 0;
  function startDress() { phase = ORDER[pi]; si = 0; s.say(TXT[phase]); say(VO[phase]); }
  ['coal', 'carrot', 'tophat', 'scarf', 'stick'].forEach(n => {
    const t = mk('button', 'tool sm-tool', s.tray); t.appendChild(sImg(n));
    t.onclick = () => {
      const slot = SLOTS[phase] && SLOTS[phase][si]; if (!slot) return; const [need, cls] = slot;
      if (n !== need) { t.classList.remove('sm-no'); void t.offsetWidth; t.classList.add('sm-no'); boop(); return; }
      pop(); const it = sImg(n, 'sm-it ' + cls); man.appendChild(it); si++;
      if (si >= SLOTS[phase].length) {
        pi++; s.star(2 + pi); sfx('sparkle', 0.6);
        if (pi < ORDER.length) startDress();
        else { phase = 'done'; man.classList.add('sm-done'); s.later(() => { say('n2_snowdone'); winStage('What a snowman!', null, 3200); }, 600); }
      }
    };
  });
  s.say('Tap to roll the snow!'); say(['q2_snowman', 'n2_roll']);
}

/* ---------- 🎨 paint by colour dots ---------- */
const PAINT_COL = { red: '#ef4f4f', blue: '#3b8fe6', yellow: '#ffd23f', green: '#4cbf5a', orange: '#ff9a2e', purple: '#9b5de5', pink: '#f78fc4', brown: '#9a6332' };
const PICTURES = [
  { name: 'House', regions: [
    ['blue', 'M0 0H400V190H0Z', 40, 40], ['yellow', 'M330 55m-34 0a34 34 0 1 0 68 0a34 34 0 1 0 -68 0', 330, 55], ['green', 'M0 190H400V300H0Z', 60, 260],
    ['orange', 'M120 150H270V265H120Z', 140, 175], ['red', 'M105 152L195 85L285 152Z', 195, 128], ['brown', 'M178 200H214V265H178Z', 196, 235],
    ['purple', 'M232 175H262V205H232Z', 247, 190], ['green', 'M330 175m-38 0a38 38 0 1 0 76 0a38 38 0 1 0 -76 0', 330, 172], ['brown', 'M322 205H338V262H322Z', 330, 238]] },
  { name: 'Fish', regions: [
    ['blue', 'M0 0H400V250H0Z', 40, 40], ['brown', 'M0 250H400V300H0Z', 40, 278], ['orange', 'M90 140C120 80 240 80 270 140C240 200 120 200 90 140Z', 170, 140],
    ['yellow', 'M265 140L330 95L320 140L330 185Z', 310, 140], ['green', 'M40 250C30 200 60 170 50 120C75 160 70 210 75 250Z', 57, 215], ['green', 'M345 250C340 215 365 195 355 160C380 190 375 225 372 250Z', 360, 222],
    ['pink', 'M200 262L210 240L220 262L244 264L226 276L232 298L210 286L188 298L194 276L176 264Z', 210, 268], ['purple', 'M150 120m-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0', 150, 120]] },
  { name: 'Rocket', regions: [
    ['purple', 'M0 0H400V300H0Z', 40, 40], ['yellow', 'M70 70m-40 0a40 40 0 1 0 80 0a40 40 0 1 0 -80 0', 70, 70], ['blue', 'M170 90C170 50 200 20 200 20C200 20 230 50 230 90V210H170Z', 200, 150],
    ['red', 'M170 92C175 55 200 20 200 20C200 20 225 55 230 92Z', 200, 70], ['yellow', 'M200 125m-17 0a17 17 0 1 0 34 0a17 17 0 1 0 -34 0', 200, 125],
    ['red', 'M170 170L140 220H170Z', 160, 205], ['red', 'M230 170L260 220H230Z', 240, 205], ['orange', 'M178 212H222L200 285Z', 200, 240], ['pink', 'M320 220m-30 0a30 30 0 1 0 60 0a30 30 0 1 0 -60 0', 320, 220]] },
];
function stPaint() {
  const L2 = S.level >= 2;
  const pics = L2 ? [PICTURES[2], PICTURES[0]] : [PICTURES[0], PICTURES[1]];
  const s = stage({ title: 'Paint a picture', icon: 'sunflower', accent: '#e85b9b', accent2: '#a8346a', bg: 'artstudio', soft: true, host: 'p_adrian', hostSide: 'right', steps: pics.length, tray: true });
  const frame = mk('div', 'pt-frame', s.play);
  let cur = null, pi = 0, left = 0;
  const pots = {};
  function build() {
    const P = pics[pi]; frame.innerHTML = '';
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 300'); svg.classList.add('pt-svg'); frame.appendChild(svg);
    left = P.regions.length;
    P.regions.forEach(([col, d, cx, cy]) => {
      const g = document.createElementNS(NS, 'g'); svg.appendChild(g);
      const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', 'pt-r'); g.appendChild(p);
      const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('r', 9); dot.setAttribute('fill', PAINT_COL[col]); dot.setAttribute('class', 'pt-dot'); g.appendChild(dot);
      g.addEventListener('click', () => {
        if (g.dataset.done) return;
        if (!cur) { s.say('Pick a paint first!'); boop(); return; }
        if (cur !== col) { boop(); g.classList.remove('pt-no'); void g.getBoundingClientRect(); g.classList.add('pt-no'); say('c_' + col); s.say('Find ' + col + '!'); return; }
        g.dataset.done = 1; p.style.fill = PAINT_COL[col]; dot.remove(); pop(); left--;
        if (!left) { rememberPicture(PICTURES.indexOf(P)); pi++; s.star(pi); sfx('sparkle'); if (pi < pics.length) { s.later(() => { s.say('One more!'); build(); }, 1300); } else s.later(() => { say('n_paintdone'); winStage('Beautiful painting!', null, 3200); }, 900); }
      });
    });
    // only the colours this picture needs (plus one extra) in the tray
    s.tray.innerHTML = ''; const need = [...new Set(P.regions.map(r => r[0]))]; const extra = Object.keys(PAINT_COL).find(c => !need.includes(c));
    shuffle([...need, extra]).forEach(c => {
      const b = mk('button', 'pt-pot', s.tray); b.style.setProperty('--pc', PAINT_COL[c]); mk('i', '', b); mk('small', '', b, c);
      b.onclick = () => { cur = c; Object.values(pots).forEach(x => x.classList.remove('on')); b.classList.add('on'); say('c_' + c); tone(500 + Object.keys(PAINT_COL).indexOf(c) * 60, 0.12, 'sine', 0.12); };
      pots[c] = b;
    });
    cur = null;
  }
  build(); s.say('Pick a paint, tap its dot!'); say(['q_paint', 'n_paint']);
}

/* ---------- 🧪 mix two colours ---------- */
const MIXES = [['orange', 'red', 'yellow', '#ff9a2e'], ['green', 'blue', 'yellow', '#4cbf5a'], ['purple', 'red', 'blue', '#9b5de5'], ['pink', 'red', 'white', '#f7a1c4'], ['gray', 'black', 'white', '#9a9aa2']];
const BASE = { red: '#ef4f4f', yellow: '#ffd23f', blue: '#3b8fe6', white: '#ffffff', black: '#2b2b30' };
function mixHex(a, b) { const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = h(a), B = h(b); return '#' + A.map((v, i) => Math.round((v + B[i]) / 2).toString(16).padStart(2, '0')).join(''); }
function stMix() {
  const L2 = S.level >= 2; const rounds = L2 ? shuffle(MIXES.slice()) : shuffle(MIXES.slice(0, 3));
  const s = stage({ title: 'Mix the colors', icon: 'drop', accent: '#9b5de5', accent2: '#6a35b8', bg: 'artstudio', soft: true, host: 'p_adrian', hostSide: 'right', steps: rounds.length, tray: true });
  const row = mk('div', 'mx-row', s.play);
  const goal = mk('div', 'mx-goal', row); const gBlob = mk('i', '', goal); const gTxt = mk('b', '', goal);
  mk('div', 'mx-eq', row, '=');
  const bowl = mk('div', 'mx-bowl', row); const paint = mk('i', 'mx-paint', bowl); const picked = mk('div', 'mx-picked', s.play);
  let r = 0, sel = [], lock = false;
  Object.entries(BASE).forEach(([c, hex]) => {
    const b = mk('button', 'pt-pot', s.tray); b.style.setProperty('--pc', hex); mk('i', '', b); mk('small', '', b, c);
    b.onclick = () => {
      if (lock || sel.includes(c)) return; sel.push(c); pop(); b.classList.add('on');
      const sw = mk('i', 'mx-sw', picked); sw.style.background = hex;
      paint.style.background = sel.length === 1 ? hex : mixHex(BASE[sel[0]], BASE[sel[1]]); paint.classList.remove('stir'); void paint.offsetWidth; paint.classList.add('stir');
      if (sel.length === 2) {
        lock = true; const [name, a, bb, hx] = rounds[r]; const ok = sel.includes(a) && sel.includes(bb);
        if (ok) { paint.style.background = hx; say('n_yes' + name); sfx('sparkle'); r++; s.star(r); s.later(() => { if (r < rounds.length) next(); else { say('n_mixdone'); winStage('Color wizard!', null, 3200); } }, 2600); }
        else { boop(); s.say('Hmm, try two others!'); s.later(() => { say('n_mix' + name); reset(); lock = false; }, 1300); }
      }
    };
  });
  function reset() { sel = []; picked.innerHTML = ''; paint.style.background = '#f3efe8'; [...s.tray.children].forEach(x => x.classList.remove('on')); }
  function next() { reset(); lock = false; const [name, , , hx] = rounds[r]; gBlob.style.background = hx; gTxt.textContent = name; s.say('Make ' + name + '!'); say('n_mix' + name); }
  s.say('Mix two paints!'); say('q_mix').then(() => { if (ST === s) next(); });
}

/* ---------- 📖 sentences: finish the sentence (Level 1) / build the sentence (Level 2) ---------- */
const SENT = {
  s1: ['The cat is on the mat.', 'p_vincent', 'cat', ['dog', 'sun']], s2: ['The sun is hot.', 'sun', 'sun', ['cup', 'fish']],
  s3: ['I see a red apple.', 'apple', 'apple', ['duck', 'milk']], s4: ['The dog can run fast.', 'dog', 'dog', ['cat', 'cake']],
  s5: ['The fish can swim.', 'fish', 'fish', ['bike', 'sun']], s6: ['The duck is in the pond.', 'duck', 'duck', ['dog', 'apple']],
  s7: ['I can ride my bike.', 'i_bike'], s8: ['Ethan is my baby brother.', 'p_ethan'], s9: ['We built a big snowman.', 'snowman'],
  s10: ['I love my family.', 'heart'], s11: ['Vincent likes to nap.', 'p_vincent'], s12: ['Mama makes yummy pancakes.', 'pancakes'],
};
function stFinish() {
  const ks = shuffle(['s1', 's2', 's3', 's4', 's5', 's6']);
  const s = stage({ title: 'Reading time', icon: 'teddy', accent: '#14a39a', accent2: '#0b6f69', bg: 'reading', soft: true, host: 'p_adrian', steps: ks.length, tray: true });
  const cloud = mk('div', 'cloud rd-cloud', s.play); const pic = mk('div', 'rd-pic', cloud);
  const spk = mk('button', 'spk', cloud); spk.appendChild(sImg('ui_speaker'));
  const line = mk('div', 'sn-line', s.play);
  let r = 0;
  function round() {
    const k = ks[r], [txt, p, ans, wrong] = SENT[k]; pic.innerHTML = ''; pic.appendChild(sImg(p));
    line.innerHTML = ''; const words = txt.split(' ');
    words.forEach(w => { const clean = w.replace(/[.!?]/g, '').toLowerCase(); if (clean === ans) { const b = mk('span', 'sn-w sn-blank', line, '?'); b.dataset.end = w.slice(clean.length); } else mk('span', 'sn-w', line, w); });
    spk.onclick = () => say('n_rdwhich');
    s.tray.innerHTML = '';
    shuffle([ans, ...wrong]).forEach(w => {
      const t = mk('button', 'ltile pick sn-pick', s.tray, w);
      t.onclick = () => {
        if (w !== ans) { t.classList.remove('sn-no'); void t.offsetWidth; t.classList.add('sn-no'); boop(); say('n_try'); return; }
        const bl = line.querySelector('.sn-blank'); bl.textContent = w + (bl.dataset.end || ''); bl.classList.replace('sn-blank', 'sn-fill'); pop();
        s.tray.innerHTML = ''; r++; s.star(r); say([k, pick(YES)]);
        if (r === ks.length) s.later(() => winStage('Super reader!'), 2600); else s.later(round, 2800);
      };
    });
  }
  s.say('Which word fits?'); say('n_rdwhich').then(() => { if (ST === s) round(); });
}
function stBuild() {
  const ks = ['s2', 's5', 's11', 's7', 's12', 's8'];
  const s = stage({ title: 'Make a sentence', icon: 'teddy', accent: '#14a39a', accent2: '#0b6f69', bg: 'reading', soft: true, host: 'p_adrian', steps: ks.length, tray: true });
  const cloud = mk('div', 'cloud rd-cloud', s.play); const pic = mk('div', 'rd-pic', cloud);
  const spk = mk('button', 'spk', cloud); spk.appendChild(sImg('ui_speaker'));
  const line = mk('div', 'sn-line', s.play);
  let r = 0;
  function round() {
    const k = ks[r], [txt, p] = SENT[k]; pic.innerHTML = ''; pic.appendChild(sImg(p));
    const words = txt.split(' '); let i = 0;
    line.innerHTML = ''; const slots = words.map(() => mk('span', 'sn-w sn-blank', line, '·'));
    spk.onclick = () => say(k);
    s.tray.innerHTML = '';
    shuffle(words.map((w, j) => [w, j])).forEach(([w]) => {
      const t = mk('button', 'ltile pick sn-pick', s.tray, w.replace(/[.!?]/g, ''));
      t.onclick = () => {
        if (w !== words[i]) { t.classList.remove('sn-no'); void t.offsetWidth; t.classList.add('sn-no'); boop(); if (i === 0) say('n_rdbuild'); return; }
        slots[i].textContent = w; slots[i].classList.replace('sn-blank', 'sn-fill'); t.style.visibility = 'hidden'; pop(); i++;
        if (i === words.length) { r++; s.star(r); say([k, pick(YES)]); if (r === ks.length) s.later(() => winStage('Sentence star!'), 2600); else s.later(round, 3000); }
      };
    });
  }
  s.say('Words in order!'); say('n_rdbuild').then(() => { if (ST === s) round(); });
}
/* ---------- 🎶 sopilka with Mama (Level 2): cover the shiny holes, blow, then play a little song ---------- */
function sopTone(freq, dur = 0.9) {
  const a = ac(); if (!a) return; const t = a.currentTime, out = a.createGain(); out.gain.value = 0; out.connect(BUS.sfx || a.destination);
  out.gain.linearRampToValueAtTime(0.32, t + 0.06); out.gain.setValueAtTime(0.32, t + dur - 0.12); out.gain.linearRampToValueAtTime(0, t + dur);
  const o1 = a.createOscillator(); o1.type = 'sine'; o1.frequency.value = freq;
  const o2 = a.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2; const g2 = a.createGain(); g2.gain.value = 0.08;
  const lfo = a.createOscillator(); lfo.frequency.value = 5.2; const lg = a.createGain(); lg.gain.value = freq * 0.006; lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
  // breathy air
  const nb = a.createBuffer(1, a.sampleRate * dur, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ns = a.createBufferSource(); ns.buffer = nb; const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq * 2; bp.Q.value = 1.2; const ng = a.createGain(); ng.gain.value = 0.05;
  ns.connect(bp); bp.connect(ng); ng.connect(out); o1.connect(out); o2.connect(g2); g2.connect(out);
  [o1, o2, lfo, ns].forEach(n => { n.start(t); n.stop(t + dur + 0.05); });
}
// Real 10-hole chromatic sopilka (prima in C): 8 holes on the front + 2 thumb holes on the back.
// Fingerings (fingers 1 = thumb … 5 = pinky; Л = left hand on the top holes, П = right hand):
// До Л12345 П12345 · До♯ Л12345 П1234 · Ре Л12345 П123 · Мі Л12345 П12 · Фа Л12345 П1 · Фа♯ Л1234 П1 · Соль Л123 П1 · Ля Л12 П1 · Сі Л1 П1
// → with both thumbs on the back holes, the number of front holes covered from the top is: До 8, До♯ 7, Ре 6, Мі 5, Фа 4, Фа♯ 3, Соль 2, Ля 1, Сі 0.
const SOPN = {
  C: { f: 523.25, k: 8, ua: 'До', lat: 'C', col: '#ef4f4f', st: -2, vo: 'nt_do' },
  Cs: { f: 554.37, k: 7, ua: 'До♯', lat: 'C♯', col: '#e8735a', st: -2, sharp: 1 },
  D: { f: 587.33, k: 6, ua: 'Ре', lat: 'D', col: '#ff9a2e', st: -1, vo: 'nt_re' },
  E: { f: 659.25, k: 5, ua: 'Мі', lat: 'E', col: '#e0b000', st: 0, vo: 'nt_mi' },
  F: { f: 698.46, k: 4, ua: 'Фа', lat: 'F', col: '#3fb34f', st: 1, vo: 'nt_fa' },
  Fs: { f: 739.99, k: 3, ua: 'Фа♯', lat: 'F♯', col: '#16a085', st: 1, sharp: 1, vo: 'nt_fas' },
  G: { f: 783.99, k: 2, ua: 'Соль', lat: 'G', col: '#3b8fe6', st: 2, vo: 'nt_sol' },
  A: { f: 880.0, k: 1, ua: 'Ля', lat: 'A', col: '#6c5ce7', st: 3, vo: 'nt_la' },
  B: { f: 987.77, k: 0, ua: 'Сі', lat: 'B', col: '#b45bd6', st: 4, vo: 'nt_si' },
};
const SOP_BYK = ['B', 'A', 'G', 'Fs', 'F', 'E', 'D', 'Cs', 'C'];
// hole spacing and sizes copied from Mama's own sopilka (big, big, small, small, small, big, small, small)
const SOP_HOLES = [0.488, 0.557, 0.613, 0.653, 0.695, 0.755, 0.829, 0.883], SOP_SIZE = [1, 1.05, 0.74, 0.7, 0.62, 1.05, 0.62, 0.58];
function sopStaff(n) {
  const N = SOPN[n], gap = 11, bot = 70, yOf = st => bot - st * gap / 2, x = 104;
  let h = `<svg viewBox="0 0 150 96" class="sp-staffsvg">`;
  for (let i = 0; i < 5; i++) h += `<line x1="6" x2="144" y1="${bot - i * gap}" y2="${bot - i * gap}" stroke="#4a3f5c" stroke-width="1.6"/>`;
  h += `<text x="6" y="${bot + 12}" font-size="66" fill="#4a3f5c" font-family="'Noto Music','Apple Symbols','Segoe UI Symbol',serif">𝄞</text>`;
  if (N.st <= -2) h += `<line x1="${x - 14}" x2="${x + 14}" y1="${yOf(-2)}" y2="${yOf(-2)}" stroke="#4a3f5c" stroke-width="1.6"/>`;
  if (N.sharp) h += `<text x="${x - 30}" y="${yOf(N.st) + 7}" font-size="22" font-weight="700" fill="${N.col}">♯</text>`;
  h += `<ellipse cx="${x}" cy="${yOf(N.st)}" rx="8.5" ry="6.2" transform="rotate(-20 ${x} ${yOf(N.st)})" fill="${N.col}"/>`;
  h += `<line x1="${x + 7.6}" x2="${x + 7.6}" y1="${yOf(N.st)}" y2="${yOf(N.st) - 30}" stroke="${N.col}" stroke-width="2"/>`;
  return h + '</svg>';
}
function stSopilka() {
  const LEARN = ['B', 'A', 'G', 'F', 'E', 'D', 'C'], SONG = ['C', 'C', 'G', 'G', 'A', 'A', 'G'];
  const s = stage({ title: 'Sopilka with Mama', icon: 'note', accent: '#c0392b', accent2: '#7d2016', bg: 'ukr', soft: true, host: 'p_mama_sop', steps: LEARN.length + 2, tray: false });
  const wrap = mk('div', 'sp-wrap', s.play);
  const noteBox = mk('div', 'sp-note', wrap); const staff = mk('div', 'sp-staff', noteBox); const nTxt = mk('div', 'sp-ntxt', noteBox); const nName = mk('b', '', nTxt); const nLat = mk('small', '', nTxt); const nCnt = mk('em', 'sp-cnt', nTxt);
  const song = mk('div', 'sp-song', wrap);
  const flute = mk('div', 'sp-flute', wrap); flute.appendChild(sImg('sopilka', 'sp-img'));
  mk('span', 'sp-hand l', flute, 'left hand'); mk('span', 'sp-hand r', flute, 'right hand');
  const holes = SOP_HOLES.map((x, i) => { const h = mk('button', 'sp-hole', flute); h.style.left = (x * 100) + '%'; h.style.setProperty('--hs', SOP_SIZE[i]); mk('i', '', h, String(i + 1)); return h; });
  const thumbs = [0.522, 0.725].map((x, i) => { const t = mk('button', 'sp-thumb', flute); t.style.left = (x * 100) + '%'; mk('span', '', t, '👍'); mk('small', '', t, i ? 'R thumb' : 'L thumb'); return t; });
  mk('span', 'sp-back', flute, 'back holes');
  const blow = mk('button', 'sp-blow', wrap); mk('span', '', blow, '💨'); mk('b', '', blow, 'Blow!');
  let cover = Array(8).fill(0), th = [0, 0], target = null, lock = true, phase = 'thumbs', li = 0, si = 0, stars = 0, wantThumbs = false;
  const shape = n => Array.from({ length: 8 }, (_, i) => i < SOPN[n].k ? 1 : 0);
  const star = () => { stars++; s.star(stars); };
  // what the sopilka really plays for the current fingering (null = a squeak)
  function sounding() { if (!th[0] || !th[1]) return null; let k = 0; while (k < 8 && cover[k]) k++; for (let i = k; i < 8; i++) if (cover[i]) return null; return SOP_BYK[k]; }
  function paint() {
    const want = target ? shape(target) : null;
    holes.forEach((h, i) => { h.classList.toggle('on', !!cover[i]); h.classList.toggle('want', !!(want && want[i] && !cover[i])); h.classList.toggle('extra', !!(want && !want[i] && cover[i])); });
    thumbs.forEach((t, i) => { t.classList.toggle('on', !!th[i]); t.classList.toggle('want', !th[i] && (wantThumbs || !!target)); });
  }
  holes.forEach((h, i) => h.onclick = () => { if (lock) return; cover[i] ^= 1; tone(cover[i] ? 900 : 700, 0.04, 'sine', 0.05); paint(); });
  thumbs.forEach((t, i) => t.onclick = () => {
    if (lock && phase !== 'thumbs') return; th[i] ^= 1; tone(th[i] ? 760 : 600, 0.05, 'sine', 0.05); paint();
    if (phase === 'thumbs' && th[0] && th[1]) { phase = 'learn'; wantThumbs = false; pop(); say(pick(YES)); s.say('Great! Thumbs stay on the back.'); s.later(() => demo(LEARN[0], true), 1300); }
  });
  function show(n) {
    target = n; const N = SOPN[n]; staff.innerHTML = sopStaff(n); nName.textContent = N.ua; nLat.textContent = N.lat; noteBox.style.setProperty('--nc', N.col);
    nCnt.textContent = N.k === 0 ? '0 holes · just thumbs' : N.k + (N.k === 1 ? ' hole' : ' holes') + ' + 👍👍';
    noteBox.classList.remove('pop'); void noteBox.offsetWidth; noteBox.classList.add('pop');
  }
  function playNote(n, dur = 1.0) { sopTone(SOPN[n].f, dur); flute.classList.add('play'); s.later(() => flute.classList.remove('play'), dur * 900); }
  function demo(n, first) {
    lock = true; show(n); cover = shape(n); th = [1, 1]; paint(); s.say('Mama plays ' + SOPN[n].ua + '!');
    say(SOPN[n].vo).then(() => { if (ST !== s) return; playNote(n); s.later(() => { cover = Array(8).fill(0); paint(); lock = false; s.say('Your turn! ' + SOPN[n].ua); if (first) say('n2_soptry'); }, 1300); });
  }
  blow.onclick = () => {
    if (lock || !target) return;
    const got = sounding(), ok = got === target;
    blow.classList.remove('no');
    if (!ok) {
      void blow.offsetWidth; blow.classList.add('no');
      if (!th[0] || !th[1]) { sopTone(1660, 0.25); s.say('Thumbs on the back holes!'); say('sp_thumbsback'); }
      else if (got) { playNote(got, 0.6); const d = SOPN[target].k - SOPN[got].k; s.say(`That's ${SOPN[got].ua}! ` + (d > 0 ? `Cover ${d} more` : `Lift ${-d}`) + (Math.abs(d) === 1 ? ' hole.' : ' holes.')); }
      else { sopTone(1580, 0.3); s.say('Squeak! Cover the shiny holes from the top.'); }
      paint(); return;
    }
    lock = true; playNote(target, 0.9); pop();
    if (phase === 'learn') {
      li++; star(); if (li % 2 === 1) say(pick(['m_praise', 'm_welldone'])); else say(pick(YES));
      if (target === 'F') return s.later(sharpLesson, 1300);
      s.later(next, 1300);
    } else {
      song.children[si].classList.add('done'); si++;
      s.later(() => { cover = Array(8).fill(0); if (si < SONG.length) { song.children[si].classList.add('now'); show(SONG[si]); paint(); lock = false; } else finish(); }, 380);
    }
  };
  function next() { cover = Array(8).fill(0); if (li < LEARN.length) demo(LEARN[li], false); else startSong(); }
  // theory moment: why ФА needs four holes, and what three holes make
  function sharpLesson() {
    lock = true; show('F'); cover = shape('F'); paint(); s.say('Clean ФА = 4 holes'); say('sp_fa4').then(() => {
      if (ST !== s) return; playNote('F');
      s.later(() => { show('Fs'); cover = shape('Fs'); paint(); s.say('3 holes = ФА-дієз, a bit higher!'); say('sp_fasharp').then(() => { if (ST !== s) return; playNote('Fs'); s.later(quiz, 1400); }); }, 1500);
    });
  }
  function quiz() {
    target = null; cover = Array(8).fill(0); paint();
    const q = mk('div', 'sp-quiz', wrap); mk('b', '', q, 'Which one is the clean ФА?'); const row = mk('div', 'sp-qrow', q);
    shuffle([['F', 4], ['Fs', 3]]).forEach(([n, k]) => {
      const b = mk('button', 'sp-qbtn', row); const dots = mk('div', 'sp-dots', b); for (let i = 0; i < 8; i++) mk('i', i < k ? 'on' : '', dots); mk('span', '', b, k + ' holes');
      b.onclick = () => {
        playNote(n, 0.7);
        if (n === 'F') { b.classList.add('ok'); star(); say('sp_yes4'); s.say('Yes! 4 holes = clean ФА'); s.later(() => { q.remove(); next(); }, 2600); }
        else { b.classList.add('bad'); s.say('That one is ФА-дієз — listen, a bit higher!'); setTimeout(() => b.classList.remove('bad'), 700); }
      };
    });
    s.say('Which one is clean ФА?'); say('sp_which');
  }
  function startSong() {
    phase = 'song'; si = 0; song.innerHTML = ''; SONG.forEach(n => { const d = mk('i', '', song, SOPN[n].ua); d.style.setProperty('--nc', SOPN[n].col); });
    song.classList.add('on'); s.say("Let's play «Twinkle, Twinkle»!");
    say('n2_sopsong').then(() => {
      if (ST !== s) return;
      SONG.forEach((n, k) => s.later(() => { sopTone(SOPN[n].f, 0.42); song.children[k].classList.add('hi'); setTimeout(() => song.children[k].classList.remove('hi'), 400); }, k * 520));
      s.later(() => { song.children[0].classList.add('now'); show(SONG[0]); paint(); lock = false; s.say('Your turn!'); }, SONG.length * 520 + 400);
    });
  }
  function finish() {
    star(); s.say('Bravo!');
    SONG.forEach((n, k) => s.later(() => sopTone(SOPN[n].f, 0.42), k * 470));
    s.later(() => { say(['n2_sopdone', 'm_love']); winStage('Sopilka star!', null, 3600); }, SONG.length * 470 + 300);
  }
  // start: meet the real sopilka, then put both thumbs on the back holes
  staff.innerHTML = sopStaff('B'); nName.textContent = 'Сопілка'; nLat.textContent = ''; nCnt.textContent = '8 holes + 2 for thumbs';
  paint(); s.say('A real sopilka!');
  say(['q2_sopilka', 'sp_real']).then(() => { if (ST !== s) return; wantThumbs = true; paint(); s.say('Thumbs on the back holes!'); say('sp_thumbs'); });
}

/* ---------- ❄️ Snow Day Cup: shovel race vs Tato → clean the Tesla → snow blower race vs Max & Kapuchino ---------- */
const SDW = 1376, SDH = 768;
function sdImg(n) { const i = new Image(); i.src = SPR(n); return i; }
function sdNoise(dur = 0.25, f = 900, q = 0.8, vol = 0.2, type = 'bandpass', f2) {
  const a = ac(); if (!a) return; const t = a.currentTime;
  const nb = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = nb; const bf = a.createBiquadFilter(); bf.type = type; bf.frequency.setValueAtTime(f, t); if (f2) bf.frequency.exponentialRampToValueAtTime(f2, t + dur); bf.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(bf).connect(g).connect(BUS.sfx); s.start(t); s.stop(t + dur + 0.02);
}
const sdScrape = () => sdNoise(0.14, rnd(1300, 2100), 1.3, 0.08);
const sdWhoosh = () => sdNoise(0.45, 380, 0.7, 0.24, 'bandpass', 2600);
const sdThump = () => { sdNoise(0.25, 320, 0.6, 0.25, 'lowpass', 110); tone(85, 0.22, 'sine', 0.2); };
const sdTinkle = () => { for (let i = 0; i < 7; i++) tone(rnd(1800, 3800), 0.28, 'sine', 0.07, i * 0.035); sdNoise(0.22, 5200, 1, 0.09, 'highpass'); };
const sdCoin = () => { tone(988, 0.1, 'square', 0.06); tone(1319, 0.3, 'square', 0.06, 0.08); };
const sdChirp = () => { tone(1250, 0.12, 'square', 0.08); tone(1250, 0.14, 'square', 0.08, 0.22); };
const sdBonk = () => { tone(140, 0.25, 'square', 0.1); sdNoise(0.2, 500, 0.8, 0.2, 'lowpass', 150); };
function sdEngine() {
  const a = ac(); if (!a) return { set() { }, stop() { } };
  const t = a.currentTime, out = a.createGain(); out.gain.value = 0; out.connect(BUS.sfx);
  const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 46;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 360;
  const lfo = a.createOscillator(); lfo.frequency.value = 11; const lg = a.createGain(); lg.gain.value = 7; lfo.connect(lg); lg.connect(o.frequency);
  const nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ns = a.createBufferSource(); ns.buffer = nb; ns.loop = true; const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.6; const ng = a.createGain(); ng.gain.value = 0.22;
  o.connect(lp).connect(out); ns.connect(bp).connect(ng).connect(out);
  [o, lfo, ns].forEach(n => n.start(t)); out.gain.linearRampToValueAtTime(0.08, t + 0.4);
  let dead = false;
  return {
    set(k) { if (dead) return; const tt = a.currentTime; o.frequency.setTargetAtTime(46 + k * 34, tt, 0.15); lp.frequency.setTargetAtTime(360 + k * 520, tt, 0.15); out.gain.setTargetAtTime(0.07 + k * 0.05, tt, 0.15); },
    stop() { if (dead) return; dead = true; const tt = a.currentTime; out.gain.setTargetAtTime(0, tt, 0.08); [o, lfo, ns].forEach(n => { try { n.stop(tt + 0.5); } catch (_) { } }); },
  };
}
// fluffy snow: shade whatever white shape is already on g (source-atop)
function sdShade(g, bx, by, bw, bh, dens = 1) {
  g.save(); g.globalCompositeOperation = 'source-atop';
  const gr = g.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(226,237,250,.25)'); gr.addColorStop(1, 'rgba(168,196,232,.8)');
  g.fillStyle = gr; g.fillRect(bx, by, bw, bh);
  const n = Math.round(bw * bh / 2400 * dens);
  for (let i = 0; i < n; i++) {
    const x = bx + Math.random() * bw, y = by + Math.random() * bh, r = rnd(16, 54), lite = Math.random() < 0.62;
    const rg = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 2, x, y, r);
    rg.addColorStop(0, lite ? 'rgba(255,255,255,.95)' : 'rgba(196,216,242,.5)'); rg.addColorStop(1, lite ? 'rgba(255,255,255,0)' : 'rgba(196,216,242,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let i = 0; i < n * 3; i++) { g.fillStyle = Math.random() < 0.55 ? 'rgba(255,255,255,.95)' : 'rgba(160,192,232,.55)'; g.beginPath(); g.arc(bx + Math.random() * bw, by + Math.random() * bh, rnd(0.8, 2.3), 0, 7); g.fill(); }
  g.restore();
}
function sdBand(g, x0, x1, y0, y1, amp = 11, step = 28) {
  g.fillStyle = '#fdfeff'; g.beginPath(); g.moveTo(x0, y0 + 4);
  for (let x = x0; x < x1; x += step) g.quadraticCurveTo(x + step / 2, y0 - rnd(amp * 0.3, amp), Math.min(x1, x + step), y0 + rnd(-2, 4));
  g.lineTo(x1 + rnd(4, 10), (y0 + y1) / 2); g.lineTo(x1, y1);
  for (let x = x1; x > x0; x -= step) g.quadraticCurveTo(x - step / 2, y1 + rnd(amp * 0.2, amp * 0.8), Math.max(x0, x - step), y1 + rnd(-3, 2));
  g.lineTo(x0 - rnd(4, 10), (y0 + y1) / 2); g.closePath(); g.fill();
}
function sdMound(g, x, y, rx, ry) {
  g.save(); g.fillStyle = 'rgba(120,150,200,.22)'; g.beginPath(); g.ellipse(x + 4, y + ry * 0.55, rx * 1.05, ry * 0.45, 0, 0, 7); g.fill(); g.restore();
  const t = document.createElement('canvas'); t.width = Math.ceil(rx * 2 + 20); t.height = Math.ceil(ry * 2 + 20); const tg = t.getContext('2d');
  tg.fillStyle = '#fdfeff'; tg.beginPath(); tg.ellipse(rx + 10, ry + 10, rx, ry, 0, 0, 7); tg.fill();
  for (let i = 0; i < 5; i++) { tg.beginPath(); tg.arc(10 + rx + rnd(-rx * 0.7, rx * 0.7), 10 + ry + rnd(-ry * 0.6, 0), rnd(ry * 0.4, ry * 0.75), 0, 7); tg.fill(); }
  sdShade(tg, 0, 0, t.width, t.height, 2.2);
  g.drawImage(t, x - rx - 10, y - ry - 10);
}

function stSnowDay() {
  const s = stage({ title: 'Snow Day Cup', icon: 'sd_cup', accent: '#2f8fe0', accent2: '#1b5fa6', bg: 'snowyard', steps: 3 });
  s.m.classList.add('sdmode');
  const scene = mk('div', 'sd-scene', s.m);
  const blur = mk('div', 'sd-blur', scene);
  const cv = mk('canvas', 'sd-cv', scene); cv.width = SDW; cv.height = SDH; const g = cv.getContext('2d');
  const hud = mk('div', 'sd-hud', scene), ui = mk('div', 'sd-ui', scene);
  const IM = {}; ['sd_tesla', 'sd_blowA', 'sd_blowR', 'sd_icicle', 'sd_coin', 'sd_brush', 'sd_shovelfull', 'sd_shovel0', 'sd_dad', 'snowball', 'p_vincent', 'dino', 'robot', 'train', 'ball', 'snowman', 'p_dad_w', 'sparkle'].forEach(n => IM[n] = sdImg(n));
  const BG = { walk: new Image(), drive: new Image() }; BG.walk.src = MINI('sd_walk'); BG.drive.src = MINI('sd_drive');
  const ready = Promise.all([...Object.values(IM), ...Object.values(BG)].map(i => i.complete && i.naturalWidth ? 0 : new Promise(r => { i.onload = r; i.onerror = r; })));
  const T = { score: 0, medals: [] };
  let raf = 0, last = 0, tick = null, alive = true, eng = null, H = {};
  const keyH = e => H.key && H.key(e);
  s.stop = () => { alive = false; cancelAnimationFrame(raf); if (eng) eng.stop(); window.removeEventListener('keydown', keyH); };
  window.addEventListener('keydown', keyH);
  const setTitle = t => { const sp = s.m.querySelector('.st-title span'); if (sp) sp.textContent = t; };
  const wt = ms => new Promise(r => s.later(r, ms));

  /* camera: the canvas covers the scene, keeping the important part (focus) in view */
  let fit = { k: 1, ox: 0, oy: 0, sw: 1, sh: 1 }, focus = { x: SDW / 2, y: SDH / 2, w: SDW, h: SDH };
  function refit() {
    const r = scene.getBoundingClientRect(), sw = r.width || 1, sh = r.height || 1;
    const k = Math.min(Math.max(sw / SDW, sh / SDH), sw / focus.w, sh / focus.h), cw = SDW * k, ch = SDH * k;
    let ox = sw / 2 - focus.x * k, oy = sh / 2 - focus.y * k;
    ox = cw >= sw ? Math.min(0, Math.max(sw - cw, ox)) : (sw - cw) / 2;
    oy = ch >= sh ? Math.min(0, Math.max(sh - ch, oy)) : (sh - ch) / 2;
    fit = { k, ox, oy, sw, sh };
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.transform = `translate(${ox}px,${oy}px)`;
  }
  const ro = new ResizeObserver(() => refit()); ro.observe(scene);
  const view = () => [-fit.ox / fit.k, (fit.sw - fit.ox) / fit.k, -fit.oy / fit.k, (fit.sh - fit.oy) / fit.k];
  const toScreen = (x, y) => [fit.ox + x * fit.k, fit.oy + y * fit.k];
  const lp = e => { const r = scene.getBoundingClientRect(); return [(e.clientX - r.left - fit.ox) / fit.k, (e.clientY - r.top - fit.oy) / fit.k, e.clientX - r.left, e.clientY - r.top, r]; };
  scene.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); try { scene.setPointerCapture(e.pointerId); } catch (_) { } H.down && H.down(...lp(e)); });
  scene.addEventListener('pointermove', e => H.move && H.move(...lp(e)));
  const upF = e => H.up && H.up(...lp(e)); scene.addEventListener('pointerup', upF); scene.addEventListener('pointercancel', upF);

  /* shared HUD bits */
  const hudScore = mk('div', 'sd-score', hud); hudScore.appendChild(sImg('sd_coin')); const scoreEl = mk('b', '', hudScore, '0');
  const coach = mk('div', 'sd-coach', hud); const coachT = mk('span', '', coach);
  function coachSay(text, vo) { coachT.textContent = text; coach.classList.remove('show'); void coach.offsetWidth; coach.classList.add('show'); if (vo) say(vo); }
  function addScore(n, x, y, cls) { T.score += n; scoreEl.textContent = T.score; hudScore.classList.remove('bump'); void hudScore.offsetWidth; hudScore.classList.add('bump'); if (x != null) floatText('+' + n, x, y, cls); }
  function floatText(txt, x, y, cls = '') { const e = mk('div', 'sd-float ' + cls, ui, txt); const p = toScreen(x, y); e.style.left = p[0] + 'px'; e.style.top = p[1] + 'px'; setTimeout(() => e.remove(), 1100); }
  function banner(big, small, ms = 1800) { const b = mk('div', 'sd-banner', ui); if (small) mk('small', '', b, small); mk('b', '', b, big); s.later(() => b.classList.add('out'), ms - 300); s.later(() => b.remove(), ms); }
  async function countdown() { for (const n of ['3', '2', '1']) { const e = mk('div', 'sd-cd', ui, n); tone(660, 0.15, 'square', 0.07); await wt(700); e.remove(); } const e = mk('div', 'sd-cd go', ui, 'GO!'); tone(1320, 0.4, 'square', 0.08); s.later(() => e.remove(), 700); }
  function raceBar(list) {
    const bar = mk('div', 'sd-race', hud), track = mk('div', 'sd-track', bar); mk('div', 'sd-finish', track);
    const M = {}; list.forEach(o => { const m = mk('div', 'sd-mk ' + (o.cls || ''), track); m.appendChild(Object.assign(new Image(), { src: o.img })); M[o.id] = m; });
    return { set(id, p) { M[id].style.left = (Math.max(0, Math.min(1, p)) * 100) + '%'; } };
  }
  function actBtn(label, icon, onTap) {
    const b = mk('button', 'sd-act', ui); mk('i', 'sd-ring', b); if (icon) b.appendChild(sImg(icon)); mk('span', '', b, label);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onTap(); b.classList.remove('kick'); void b.offsetWidth; b.classList.add('kick'); });
    return { el: b, fill(p) { b.style.setProperty('--p', Math.round(Math.max(0, Math.min(1, p)) * 100)); }, on(v) { b.classList.toggle('ready', !!v); } };
  }
  const toolEl = mk('img', 'sd-tool', ui); toolEl.draggable = false;
  function toolAt(x, y, src, ax, ay, size) { if (src && toolEl.dataset.src !== src) { toolEl.src = SPR(src); toolEl.dataset.src = src; } const p = toScreen(x, y); toolEl.style.width = size + 'px'; toolEl.style.transform = `translate(${p[0] - size * ax}px,${p[1] - size * ay}px)`; }

  /* particles + flying things + snowfall, in canvas coords (minus camX for world rounds) */
  const parts = [], flies = [];
  const flakes = Array.from({ length: 70 }, () => ({ x: rnd(0, SDW), y: rnd(0, SDH), r: rnd(1.5, 4.5), v: rnd(30, 80), w: rnd(0, 6) }));
  function puff(x, y, n = 6, spd = 160, col = '#fff', grav = 900, size = [3, 8]) { for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(spd * 0.3, spd); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spd * 0.4, g: grav, life: 0, max: rnd(0.4, 0.9), r: rnd(...size), col }); } }
  function stepDraw(dt, camX = 0) {
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life += dt; if (p.life > p.max || (p.floor && p.y > p.floor)) { if (p.land) p.land(p); parts.splice(i, 1); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = Math.min(1, (p.max - p.life) / p.max * 2); g.fillStyle = p.col; g.beginPath(); if (p.shard) { g.save(); g.translate(p.x - camX, p.y); g.rotate(p.life * 9); g.moveTo(0, -p.r); g.lineTo(p.r * 0.6, p.r); g.lineTo(-p.r * 0.6, p.r * 0.4); g.closePath(); g.fill(); g.restore(); } else { g.arc(p.x - camX, p.y, p.r, 0, 7); g.fill(); } }
    g.globalAlpha = 1;
    for (let i = flies.length - 1; i >= 0; i--) { const f = flies[i]; f.t += dt / f.dur; const t = Math.min(1, f.t), x = f.x0 + (f.x1 - f.x0) * t, y = f.y0 + (f.y1 - f.y0) * t - Math.sin(t * Math.PI) * f.arc, sz = f.size * (1 - t * 0.25);
      g.save(); g.translate(x - camX, y); g.rotate(t * 5); g.drawImage(f.img, -sz / 2, -sz / 2, sz, sz); g.restore(); if (t >= 1) { flies.splice(i, 1); f.cb && f.cb(); } }
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin((f.y + f.w * 50) / 60) * 12 * dt - (camX ? 0 : 0); if (f.y > SDH + 6) { f.y = -6; f.x = rnd(0, SDW); } g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); }
  }
  function loop(t) { if (!alive) return; const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t; try { if (tick) tick(dt, t / 1000); } catch (err) { console.error(err); } raf = requestAnimationFrame(loop); }
  function clearRound() { coach.style.top = ''; tick = null; H = {}; parts.length = 0; flies.length = 0; [...ui.children].forEach(c => { if (c !== toolEl) c.remove(); }); toolEl.style.display = 'none'; [...hud.children].forEach(c => { if (c !== hudScore && c !== coach) c.remove(); }); }
  function roundEnd(n, gold, title, lines) {
    return new Promise(res => {
      T.medals.push(gold ? 'gold' : 'silver'); s.star(n); toolEl.style.display = 'none';
      const c = mk('div', 'sd-result', ui), card = mk('div', 'sd-card', c);
      mk('small', '', card, 'Round ' + n);
      card.appendChild(sImg('sd_medal', 'sd-medal' + (gold ? '' : ' silver')));
      mk('b', '', card, title);
      lines.forEach(([k, v]) => { const r = mk('div', 'sd-line', card); mk('span', '', r, k); mk('em', '', r, v); });
      const nb = mk('button', 'sd-next', card, n < 3 ? 'Next round ▶' : 'See my cup! 🏆');
      sfx('sparkle'); chime();
      let done = false; const go = () => { if (done) return; done = true; c.remove(); res(); };
      nb.onclick = go; s.later(go, 7000);
    });
  }
  const fmt = sec => sec.toFixed(1) + 's';

  /* ================= ROUND 1 · shovel race vs Tato ================= */
  function round1() {
    return new Promise(async done => {
      clearRound(); setTitle('Round 1 · Shovel race'); blur.style.backgroundImage = `url(${MINI('sd_walk')})`;
      const SW0 = 306, SW1 = 462, AX0 = 742, AX1 = 1326, DX0 = 176, DX1 = 636, C = 8;
      { const r = scene.getBoundingClientRect(); focus = r.width / Math.max(1, r.height) > 1.15 ? { x: (DX0 + AX1) / 2 - 40, y: 372, w: AX1 - DX0 + 150, h: 400 } : { x: (AX0 + AX1) / 2 - 30, y: 360, w: AX1 - AX0 + 60, h: 380 }; } refit();
      const sn = document.createElement('canvas'); sn.width = SDW; sn.height = SDH; const sg = sn.getContext('2d');
      sdBand(sg, AX0, AX1, SW0 - 6, SW1 + 6, 14); sdBand(sg, DX0, DX1, SW0 - 6, SW1 + 6, 14); sdShade(sg, DX0 - 20, SW0 - 24, AX1 - DX0 + 40, SW1 - SW0 + 50, 1.4);
      const bank = document.createElement('canvas'); bank.width = SDW; bank.height = SDH; const bg2 = bank.getContext('2d');
      const cols = Math.floor((AX1 - AX0) / C), rows = Math.floor((SW1 - SW0) / C), grid = new Uint8Array(cols * rows).fill(1), total = cols * rows;
      let cleared = 0;
      const coins = [0, 1, 2].map(i => ({ x: AX0 + (AX1 - AX0) * (i + 0.5) / 3 + rnd(-50, 50), y: rnd(SW0 + 45, SW1 - 45), got: false }));
      const race = raceBar([{ id: 'dad', img: 'art/cast/dad.jpg', cls: 'rv' }, { id: 'me', img: 'art/cast/adrian.jpg', cls: 'me' }]);
      const MAXL = 150; let load = 0, full = false, saidToss = false, saidTato = false, tx = AX0 + 60, ty = (SW0 + SW1) / 2, down = false, lx = null, ly = null, lastS = 0, tosses = 0;
      const toss = actBtn('TOSS!', 'snowball', () => doToss());
      let dadP = 0, dadPause = 0, nextDadToss = 0.2, dadDone = false, meDone = false, winner = null, go = false, t0 = 0, el = 0, idle = 0;
      const shake = () => { toolEl.classList.remove('shake'); void toolEl.offsetWidth; toolEl.classList.add('shake'); };
      function scrapeAt(x, y) {
        if (x < AX0 - 70 || x > AX1 + 70) return;
        x = Math.max(AX0 + 10, Math.min(AX1 - 10, x)); y = Math.max(SW0 + 30, Math.min(SW1 - 30, y));
        if (load >= MAXL) { if (!full) { full = true; toss.on(true); if (!saidToss) { saidToss = true; coachSay('Shovel full! Tap TOSS!', 'sd_toss'); } } shake(); return; }
        sg.save(); sg.globalCompositeOperation = 'destination-out'; sg.beginPath(); sg.ellipse(x, y, 30, 46, 0, 0, 7); sg.fill(); sg.restore();
        let n = 0; const c0 = Math.max(0, Math.floor((x - 30 - AX0) / C)), c1 = Math.min(cols - 1, Math.floor((x + 30 - AX0) / C)), r0 = Math.max(0, Math.floor((y - 46 - SW0) / C)), r1 = Math.min(rows - 1, Math.floor((y + 46 - SW0) / C));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * cols + c; if (!grid[i]) continue; const cx = AX0 + c * C + C / 2, cy = SW0 + r * C + C / 2; if (((cx - x) / 30) ** 2 + ((cy - y) / 46) ** 2 <= 1) { grid[i] = 0; n++; } }
        if (n) { load = Math.min(MAXL, load + n); cleared += n; addScore(n); toss.fill(load / MAXL); if (Math.random() < 0.5) puff(x + 20, y, 2, 120, '#fff', 700); const now = performance.now(); if (now - lastS > 110) { lastS = now; sdScrape(); } }
      }
      function doToss() {
        if (!go || meDone) return; if (load < 10) { boop(); return; }
        const amt = load; load = 0; full = false; toss.on(false); toss.fill(0); tosses++; sdWhoosh();
        const to = [Math.max(AX0 + 40, Math.min(AX1 - 40, tx + rnd(-60, 60))), rnd(206, 262)];
        flies.push({ x0: tx, y0: ty - 20, x1: to[0], y1: to[1], t: 0, dur: 0.5, arc: 150, size: 40 + 70 * amt / MAXL, img: IM.snowball, cb: () => { sdMound(bg2, to[0], to[1], 26 + amt * 0.22, 14 + amt * 0.1); puff(to[0], to[1], 10, 200); sdThump(); } });
        if (amt >= MAXL - 2) s.later(() => { addScore(50, to[0], to[1] - 50, 'gold'); floatText('FULL TOSS!', to[0], to[1] - 90, 'big'); }, 450);
      }
      H.down = (x, y) => { down = true; lx = x; ly = y; tx = x; ty = y; if (go && !meDone) scrapeAt(x, y); };
      H.move = (x, y) => { tx = x; ty = y; if (!down || !go || meDone) { lx = x; ly = y; return; } const d = Math.hypot(x - lx, y - ly), st = Math.max(1, Math.ceil(d / 12)); for (let i = 1; i <= st; i++) scrapeAt(lx + (x - lx) * i / st, ly + (y - ly) * i / st); lx = x; ly = y; idle = 0; };
      H.up = () => { down = false; };
      H.key = e => { if (e.code === 'Space') doToss(); };
      function dadFront() { return DX0 + (DX1 - DX0) * dadP; }
      tick = (dt, now) => {
        if (go) el = now - t0;
        // Tato's AI: steady, with a rubber band so the race stays close
        const myP = cleared / total;
        if (go && !dadDone && !meDone) {
          idle += dt;
          if (dadPause > 0) dadPause -= dt;
          else {
            const diff = myP - dadP; let sp = 1 / 46; if (diff > 0.12) sp *= 1.35; else if (diff < -0.07 && idle < 5) sp *= 0.5; if (myP > 0.85 && dadP > myP - 0.03 && idle < 4) sp *= 0.6;
            dadP = Math.min(1, dadP + sp * dt);
            if (dadP >= nextDadToss && dadP < 1) { nextDadToss += 0.2; dadPause = 0.55; const fx = dadFront(); sdWhoosh(); flies.push({ x0: fx, y0: 380, x1: fx - 30, y1: rnd(210, 260), t: 0, dur: 0.5, arc: 130, size: 80, img: IM.snowball, cb: () => { sdMound(bg2, fx - 30, 236, 52, 24); puff(fx - 30, 236, 8, 180); } }); }
            sg.save(); sg.globalCompositeOperation = 'destination-out'; const fx = dadFront(); sg.fillRect(DX0 - 30, SW0 - 30, fx - DX0 + 30, SW1 - SW0 + 60); for (let y = SW0 - 10; y < SW1 + 14; y += 16) { sg.beginPath(); sg.arc(fx, y, 12, 0, 7); sg.fill(); } sg.restore();
            if (dadP >= 1) { dadDone = true; if (!winner) { winner = 'dad'; coachSay('Tato finished first! Keep going, you can still finish!'); } }
          }
          if (!saidTato && el > 8 && dadP > myP + 0.04) { saidTato = true; coachSay('Tato is catching up! Hurry!', 'sd_tato'); }
        }
        // coins reveal when the snow over them is gone
        for (const c of coins) { if (c.got) continue; let tot = 0, clr = 0; const cc = Math.floor((c.x - AX0) / C), rr = Math.floor((c.y - SW0) / C); for (let r = rr - 3; r <= rr + 3; r++) for (let q = cc - 3; q <= cc + 3; q++) { if (r < 0 || q < 0 || r >= rows || q >= cols) continue; tot++; if (!grid[r * cols + q]) clr++; } if (tot && clr / tot > 0.7) { c.got = true; sdCoin(); addScore(100, c.x, c.y - 30, 'gold'); flies.push({ x0: c.x, y0: c.y, x1: c.x + 60, y1: c.y - 260, t: 0, dur: 0.6, arc: 40, size: 70, img: IM.sd_coin }); puff(c.x, c.y, 12, 220, '#ffd84a', 400); if (coins.filter(k => k.got).length === 1) coachSay('A golden snowflake!', 'sd_gold'); } }
        if (go && !meDone && myP >= 0.965) {
          meDone = true; if (!winner) winner = 'me'; dadDone = true; toss.on(false);
          sg.clearRect(AX0 - 40, SW0 - 40, AX1 - AX0 + 80, SW1 - SW0 + 80); for (let i = 0; i < 30; i++) puff(rnd(AX0, AX1), rnd(SW0, SW1), 1, 160, '#fff');
          if (load > 10) doTossEnd();
          const meT = el; const gold = winner === 'me';
          banner(gold ? 'YOU WIN!' : 'Finished!', gold ? 'You beat Tato!' : 'Great shoveling!', 2000);
          if (gold) { say('sd_beat'); addScore(200, (AX0 + AX1) / 2, SW0 - 40, 'big'); } else say('sd_close');
          s.later(async () => { await roundEnd(1, gold, gold ? 'You beat Tato!' : 'Tato won this time!', [['Time', fmt(meT)], ['Tosses', String(tosses)], ['Golden snowflakes', coins.filter(k => k.got).length + ' / 3']]); done(); }, 2300);
        }
        race.set('me', myP / 0.965); race.set('dad', dadP);
        // draw
        g.clearRect(0, 0, SDW, SDH); g.drawImage(BG.walk, 0, 0, SDW, SDH); g.drawImage(bank, 0, 0);
        for (const c of coins) if (!c.got) { const b = Math.sin(now * 4 + c.x) * 3; g.drawImage(IM.sd_coin, c.x - 26, c.y - 28 + b, 52, 55); }
        g.drawImage(sn, 0, 0);
        // Tato
        const dw = 180, dh = dw * IM.sd_dad.naturalHeight / (IM.sd_dad.naturalWidth || 1), fx = dadFront(), bob = go && !dadDone && dadPause <= 0 ? Math.sin(now * 12) * 3 : 0;
        g.drawImage(IM.sd_dad, fx - dw * 0.86, SW1 + 22 - dh + bob, dw, dh);
        stepDraw(dt);
        // shovel cursor
        toolEl.style.display = meDone ? 'none' : '';
        const sx = Math.max(AX0 + 10, Math.min(AX1 - 10, tx)), sy = Math.max(SW0 + 30, Math.min(SW1 - 30, ty));
        toolAt(sx, sy, load > MAXL * 0.35 ? 'sd_shovelfull' : 'sd_shovel0', 0.3, 0.66, Math.max(84, 118 * fit.k));
      };
      function doTossEnd() { const amt = load; load = 0; flies.push({ x0: tx, y0: ty, x1: tx, y1: 236, t: 0, dur: 0.5, arc: 120, size: 70, img: IM.snowball, cb: () => sdMound(bg2, tx, 236, 30 + amt * 0.2, 16) }); }
      banner('Round 1', 'Shovel race with Tato!', 2600); say('sd_r1');
      await wt(2700); if (!alive) return;
      await countdown(); if (!alive) return;
      go = true; t0 = performance.now() / 1000; coachSay('Push the shovel through the snow!', 'sd_shovel');
    });
  }

  /* ================= ROUND 2 · clean the Tesla before Tato goes to work ================= */
  function round2() {
    return new Promise(async done => {
      clearRound(); setTitle('Round 2 · Clean the car'); blur.style.backgroundImage = `url(${MINI('sd_drive')})`;
      const car = IM.sd_tesla, CW = 940, CH = Math.round(CW * car.naturalHeight / (car.naturalWidth || 1)), CX = (SDW - CW) / 2 + 20, GY = 652, CY = GY - CH;
      focus = { x: CX + CW / 2, y: CY + CH / 2 - 20, w: CW + 90, h: CH + 240 }; refit();
      // snow shape = the car's silhouette (upper part) + heaped caps along the roof line
      const tmp = document.createElement('canvas'); tmp.width = SDW; tmp.height = SDH; const tg = tmp.getContext('2d');
      tg.drawImage(car, CX, CY, CW, CH); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#fdfeff'; tg.fillRect(0, 0, SDW, SDH);
      const sn = document.createElement('canvas'); sn.width = SDW; sn.height = SDH; const sg = sn.getContext('2d');
      sg.save(); sg.beginPath(); sg.moveTo(0, 0); sg.lineTo(SDW, 0); { const yb = CY + CH * 0.58; let px = SDW, py = yb; sg.lineTo(SDW, yb); for (let x = CX + CW + 30; x > CX - 40; x -= 22) { const y = yb + rnd(-4, 12) + (Math.random() < 0.18 ? 22 : 0); sg.quadraticCurveTo((px + x) / 2, Math.max(py, y) + 6, x, y); px = x; py = y; } sg.lineTo(0, yb); } sg.closePath(); sg.clip(); sg.drawImage(tmp, 0, 0); sg.restore();
      const md = tg.getImageData(CX, CY, CW, CH).data; sg.fillStyle = '#fdfeff';
      for (let x = 6; x < CW - 6; x += 12) { let top = -1; for (let y = 0; y < CH * 0.6; y++) if (md[(y * CW + x) * 4 + 3] > 120) { top = y; break; } if (top < 0) continue; const roof = x > CW * 0.22 && x < CW * 0.66; sg.beginPath(); sg.arc(CX + x, CY + top + 6, roof ? rnd(20, 30) : rnd(12, 20), 0, 7); sg.fill(); }
      sdShade(sg, CX - 30, CY - 40, CW + 60, CH * 0.65 + 40, 1.8);
      const shc = document.createElement('canvas'); shc.width = SDW; shc.height = SDH; const shg = shc.getContext('2d'); shg.filter = 'blur(7px)'; shg.drawImage(sn, 4, 7); shg.filter = 'none'; shg.globalCompositeOperation = 'source-in'; shg.fillStyle = 'rgba(70,100,150,.5)'; shg.fillRect(0, 0, SDW, SDH); shg.globalCompositeOperation = 'destination-out';
      const C = 10, gx0 = CX - 30, gy0 = CY - 40, cols = Math.ceil((CW + 60) / C), rows = Math.ceil((CH * 0.62 + 40) / C);
      const sd = sg.getImageData(gx0, gy0, cols * C, rows * C).data, grid = new Uint8Array(cols * rows);
      const SECT = [0, 0, 0], SECN = [0, 0, 0], secOf = c => { const x = gx0 + c * C - CX; return x < CW * 0.34 ? 0 : x < CW * 0.66 ? 1 : 2; };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = sd[((r * C + 5) * cols * C + c * C + 5) * 4 + 3]; if (a > 60) { grid[r * cols + c] = 1; SECN[secOf(c)]++; } }
      const ICE = [[0.67, 0.42, 58], [0.38, 0.87, 80], [0.52, 0.87, 88], [0.62, 0.87, 74], [0.055, 0.8, 70], [0.93, 0.87, 76]].map(([fx, fy, h]) => ({ x: CX + fx * CW, y: CY + fy * CH - 6, h, w: h * 0.33, fall: false, vy: 0, dy: 0, gone: false, rot: 0 }));
      window.__sdbg = { r: 2, CX, CY, CW, CH, ICE };
      const chips = mk('div', 'sd-chips', hud), CHIP = ['Trunk', 'Roof', 'Hood'].map(t => { const c = mk('div', 'sd-chip', chips); mk('i', '', c); mk('span', '', c, t); return c; });
      const iceChip = mk('div', 'sd-chip', chips); iceChip.appendChild(sImg('sd_icicle')); const iceT = mk('span', '', iceChip, '0 / ' + ICE.length);
      // Tato timer: he walks from the front door to the car
      coach.style.top = innerWidth <= 640 ? '' : '168px';
      const TOT = 75, tbar = mk('div', 'sd-race sd-timer', hud), tt = mk('div', 'sd-track', tbar); mk('em', 'sd-home', tt, '🏠'); mk('em', 'sd-car', tt, '🚗');
      const tmk = mk('div', 'sd-mk rv', tt); tmk.appendChild(Object.assign(new Image(), { src: 'art/cast/dad.jpg' })); const tlab = mk('b', 'sd-tlab', tbar, 'Tato leaves in 75');
      let go = false, t0 = 0, el = 0, down = false, lx = 0, ly = 0, tx = CX + 120, ty = CY + 40, lastS = 0, iceN = 0, saidIce = false, finished = false, helping = false, flash = 0;
      const secDone = [false, false, false];
      function brushAt(x, y) {
        sg.save(); sg.globalCompositeOperation = 'destination-out'; sg.beginPath(); sg.arc(x, y, 46, 0, 7); sg.fill(); sg.restore(); shg.beginPath(); shg.arc(x + 4, y + 7, 48, 0, 7); shg.fill();
        let n = 0; const c0 = Math.max(0, Math.floor((x - 46 - gx0) / C)), c1 = Math.min(cols - 1, Math.floor((x + 46 - gx0) / C)), r0 = Math.max(0, Math.floor((y - 46 - gy0) / C)), r1 = Math.min(rows - 1, Math.floor((y + 46 - gy0) / C));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * cols + c; if (!grid[i]) continue; const cx = gx0 + c * C + 5, cy = gy0 + r * C + 5; if ((cx - x) ** 2 + (cy - y) ** 2 <= 46 * 46) { grid[i] = 0; SECT[secOf(c)]++; n++; } }
        if (n) { addScore(Math.ceil(n / 2)); for (let i = 0; i < 3; i++) parts.push({ x: x + rnd(-30, 30), y: y + rnd(-10, 20), vx: rnd(-90, 90), vy: rnd(-120, 10), g: 1500, life: 0, max: 1.2, r: rnd(4, 10), col: '#fff', floor: GY - rnd(0, 8) }); const now = performance.now(); if (now - lastS > 120) { lastS = now; sdScrape(); } }
      }
      function knock(ic) { if (ic.fall || ic.gone) return; ic.fall = true; ic.vy = -60; tone(1800, 0.08, 'triangle', 0.08); }
      H.down = (x, y) => {
        if (!go || finished) return; tx = x; ty = y;
        const hit = ICE.find(ic => !ic.fall && x > ic.x - ic.w / 2 - 28 && x < ic.x + ic.w / 2 + 28 && y > ic.y - 24 && y < ic.y + ic.h + 24);
        if (hit) { knock(hit); return; }
        down = true; lx = x; ly = y; brushAt(x, y);
      };
      H.move = (x, y) => { tx = x; ty = y; if (!down || !go || finished) return; const d = Math.hypot(x - lx, y - ly), st = Math.max(1, Math.ceil(d / 14)); for (let i = 1; i <= st; i++) brushAt(lx + (x - lx) * i / st, ly + (y - ly) * i / st); lx = x; ly = y; };
      H.up = () => { down = false; };
      function finish() {
        finished = true; toolEl.style.display = 'none'; sg.clearRect(0, 0, SDW, SDH); shg.clearRect(0, 0, SDW, SDH); flash = 2.2; sdChirp(); say('sd_carclean'); for (let i = 0; i < 40; i++) puff(rnd(CX, CX + CW), rnd(CY, CY + CH * 0.6), 1, 220, '#fff', 600);
        const gold = !helping, left = Math.max(0, TOT - el);
        if (gold) addScore(Math.round(left * 5), CX + CW / 2, CY - 30, 'big');
        banner(gold ? 'Sparkly clean!' : 'All clean!', gold ? 'Before Tato left!' : 'Teamwork with Tato!', 2200);
        s.later(async () => { await roundEnd(2, gold, gold ? 'Car clean in time!' : 'Clean with Tato’s help!', [['Time', fmt(el)], ['Icicles', iceN + ' / ' + ICE.length], ['Time bonus', gold ? '+' + Math.round(left * 5) : '—']]); done(); }, 2500);
      }
      tick = (dt, now) => {
        if (go && !finished) el = now - t0;
        const left = Math.max(0, TOT - el); tlab.textContent = helping ? 'Tato is helping!' : 'Tato leaves in ' + Math.ceil(left); tmk.style.left = Math.min(100, el / TOT * 100) + '%'; tbar.classList.toggle('hurry', left < 15 && !helping);
        if (go && !finished && left <= 0 && !helping) { helping = true; coachSay('Tato is here! Let’s finish together!'); say('d_team'); }
        if (helping && !finished) { // Tato brushes the rest and knocks the icicles
          for (let k = 0; k < 4; k++) { const i = grid.findIndex(v => v); if (i < 0) break; brushAt(gx0 + (i % cols) * C + 5, gy0 + Math.floor(i / cols) * C + 5); }
          const ic = ICE.find(q => !q.fall); if (ic && Math.random() < dt * 2) knock(ic);
        }
        for (let k = 0; k < 3; k++) { const p = SECN[k] ? SECT[k] / SECN[k] : 1; if (!secDone[k] && p > 0.93) { secDone[k] = true; CHIP[k].classList.add('ok'); pop(); } }
        if (!saidIce && go && (secDone.some(Boolean) || el > 12) && iceN < ICE.length) { saidIce = true; coachSay('Tap the icicles to knock them down!', 'sd_ice'); }
        if (go && !finished && secDone.every(Boolean) && iceN === ICE.length) finish();
        // draw
        g.clearRect(0, 0, SDW, SDH); g.drawImage(BG.drive, 0, 0, SDW, SDH);
        g.save(); g.fillStyle = 'rgba(40,60,90,.28)'; g.beginPath(); g.ellipse(CX + CW / 2, GY - 6, CW * 0.5, 22, 0, 0, 7); g.fill(); g.restore();
        g.drawImage(car, CX, CY, CW, CH);
        if (flash > 0) { flash -= dt; const on = Math.floor(flash * 5) % 2 === 0;
          if (on) { [[0.94, 0.52, 'rgba(255,250,215,', 120], [0.05, 0.38, 'rgba(255,60,50,', 90], [0.985, 0.82, 'rgba(255,190,60,', 50]].forEach(([fx, fy, col, r]) => { const x = CX + fx * CW, y = CY + fy * CH, gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, col + '1)'); gr.addColorStop(1, col + '0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); }
          const sx = CX - 200 + (2.2 - flash) / 2.2 * (CW + 400); g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createLinearGradient(sx - 80, 0, sx + 80, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(sx - 80, CY, 160, CH * 0.85); g.restore(); }
        g.drawImage(shc, 0, 0); g.drawImage(sn, 0, 0);
        for (const ic of ICE) { if (ic.gone) continue;
          if (ic.fall) { ic.vy += 1800 * dt; ic.dy += ic.vy * dt; ic.rot += dt * 3; if (ic.y + ic.dy + ic.h > GY - 4) { ic.gone = true; iceN++; iceT.textContent = iceN + ' / ' + ICE.length; if (iceN === ICE.length) iceChip.classList.add('ok'); sdTinkle(); addScore(30, ic.x, GY - 60); for (let i = 0; i < 14; i++) parts.push({ x: ic.x, y: GY - 8, vx: rnd(-220, 220), vy: rnd(-420, -120), g: 1400, life: 0, max: rnd(0.5, 0.9), r: rnd(4, 9), col: pick(['#bfe8ff', '#e9f7ff', '#8fd3ff']), shard: true }); continue; } }
          const wig = ic.fall ? 0 : Math.sin(now * 3 + ic.x) * 0.03;
          g.save(); g.translate(ic.x, ic.y + ic.dy); g.rotate(ic.rot + wig); g.drawImage(IM.sd_icicle, -ic.w / 2, 0, ic.w, ic.h); g.restore();
          if (!ic.fall && go && !finished) { g.save(); g.globalAlpha = 0.35 + 0.25 * Math.sin(now * 5); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.ellipse(ic.x, ic.y + ic.h * 0.45, ic.w * 0.9 + 8, ic.h * 0.6, 0, 0, 7); g.stroke(); g.restore(); }
        }
        if (helping && !finished) { const dw = 170, dh = dw * IM.sd_dad.naturalHeight / (IM.sd_dad.naturalWidth || 1); g.drawImage(IM['p_dad_w'], CX - 150, GY - 300, 300 * IM.p_dad_w.naturalWidth / (IM.p_dad_w.naturalHeight || 1), 300); }
        stepDraw(dt);
        toolEl.style.display = finished || !go ? 'none' : '';
        toolAt(tx, ty, 'sd_brush', 0.84, 0.28, Math.max(96, 150 * fit.k));
      };
      banner('Round 2', 'Clean the car before Tato goes to work!', 2800); say('sd_r2');
      await wt(3600); if (!alive) return;
      await countdown(); if (!alive) return;
      go = true; t0 = performance.now() / 1000; coachSay('Brush off all the snow!', 'sd_brush');
    });
  }

  /* ================= ROUND 3 · snow blower race vs Max & Kapuchino ================= */
  function round3() {
    return new Promise(async done => {
      clearRound(); setTitle('Round 3 · Snow blower race'); blur.style.backgroundImage = `url(${MINI('sd_walk')})`;
      const SW0 = 304, SW1 = 466, LANES = [352, 422], BY = SW0 - 8, BH = SW1 - SW0 + 20;
      focus = { x: SDW / 2, y: 410, w: 780, h: 440 }; refit();
      const [v0, v1] = view(), VW = v1 - v0, BASE = Math.max(240, Math.min(340, VW * 0.3)), L = Math.round(BASE * 33), X0 = 200, FIN = X0 + L, WW = FIN + 1600;
      // the snowy sidewalk for the whole street
      const sn = document.createElement('canvas'); sn.width = WW; sn.height = BH; const sg = sn.getContext('2d');
      sg.translate(0, -BY); sdBand(sg, X0 + 120, WW, SW0 - 4, SW1 + 4, 12, 34); sg.setTransform(1, 0, 0, 1, 0, 0); sdShade(sg, 0, 0, WW, BH, 0.9);
      const drifts = []; for (let x = X0 + 700; x < FIN - 300; x += rnd(500, 800)) { const lane = Math.random() < 0.5 ? 0 : 1; drifts.push({ x, lane, got: false }); sdMound(sg, x, LANES[lane] - BY + 8, 60, 30); }
      const bank = document.createElement('canvas'); bank.width = WW; bank.height = 120; const bk = bank.getContext('2d'), BKY = 196;
      const obs = [], coins = [];
      for (let x = X0 + 1100; x < FIN - 500; x += rnd(620, 900)) { const lane = Math.random() < 0.5 ? 0 : 1; obs.push({ x, lane, kind: pick(['p_vincent', 'dino', 'robot', 'train', 'ball', 'snowman']), hit: false, fx: 0, fy: 0, vy: 0, rot: 0 }); for (let k = 0; k < 3; k++) coins.push({ x: x - 200 + k * 80, lane: 1 - lane, got: false }); }
      for (let x = X0 + 600; x < FIN - 300; x += rnd(900, 1300)) { const lane = Math.random() < 0.5 ? 0 : 1; if (!obs.some(o => Math.abs(o.x - x) < 260)) for (let k = 0; k < 3; k++) coins.push({ x: x + k * 80, lane, got: false }); }
      const race = raceBar([{ id: 'rv', img: SPR('max'), cls: 'rv' }, { id: 'me', img: 'art/cast/adrian.jpg', cls: 'me' }]);
      const turbo = actBtn('TURBO!', 'sd_coin', () => fireTurbo()); turbo.fill(0);
      const arrows = mk('div', 'sd-arrows', ui); const up = mk('button', '', arrows, '▲'), dn = mk('button', '', arrows, '▼');
      up.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); lane = 0; }); dn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); lane = 1; });
      let ax = X0, ay = LANES[1], lane = 1, v = 0, crash = 0, turboT = 0, tN = 0, saidTurbo = false, lastWatch = -9, rx = X0 - 40, rv = 0, go = false, t0 = 0, el = 0, finished = false, place = 0, rivalsIn = false, hits = 0, coinN = 0, driftN = 0, lastFront = X0, camX = 0, spin = 0;
      const steer = (sx, sy, r) => { lane = sy < r.height / 2 ? 0 : 1; };
      H.down = (x, y, sx, sy, r) => steer(sx, sy, r); H.move = (x, y, sx, sy, r) => { if (H._d) steer(sx, sy, r); };
      const d0 = H.down; H.down = (...a) => { H._d = true; d0(...a); }; H.up = () => { H._d = false; };
      H.key = e => { if (e.code === 'ArrowUp') lane = 0; if (e.code === 'ArrowDown') lane = 1; if (e.code === 'Space') fireTurbo(); };
      function fireTurbo() { if (!go || finished || tN < 3 || turboT > 0) { if (tN < 3) boop(); return; } turboT = 2.8; tN = 0; turbo.fill(0); turbo.on(false); sdWhoosh(); chime(); floatText('TURBO!', ax - camX + 40, ay - 170, 'big'); }
      const RY = 586, aw = 190, ah = aw * IM.sd_blowA.naturalHeight / (IM.sd_blowA.naturalWidth || 1), rw = 180, rh = rw * IM.sd_blowR.naturalHeight / (IM.sd_blowR.naturalWidth || 1);
      window.__sdbg = { r: 3, get rx() { return rx; }, get camX() { return camX; }, get rh() { return rh; }, get nat() { return [IM.sd_blowR.naturalWidth, IM.sd_blowR.naturalHeight, IM.sd_blowR.src.slice(0,40)]; }, get ax() { return ax; }, get lane() { return lane; }, obs, coins, LANES, get front() { return ax + aw * 0.42; } };
      tick = (dt, now) => {
        if (go && !finished) el = now - t0;
        // Adrian
        ay += (LANES[lane] - ay) * Math.min(1, dt * 10);
        const target = !go ? 0 : crash > 0 ? 0 : BASE * (turboT > 0 ? 1.75 : 1);
        v += (target - v) * Math.min(1, dt * (crash > 0 ? 12 : 3)); if (crash > 0) crash -= dt; if (turboT > 0) turboT -= dt; if (spin > 0) spin -= dt;
        if (!finished) ax += v * dt; else ax += v * dt * 0.9, v *= 0.97;
        const front = ax + aw * 0.42;
        // blow away the snow in my lane
        if (front > lastFront) { sg.save(); sg.globalCompositeOperation = 'destination-out'; sg.fillRect(lastFront, ay - 44 - BY, front - lastFront + 2, 88); sg.beginPath(); sg.arc(front, ay - BY, 44, 0, 7); sg.fill(); sg.restore(); lastFront = front; }
        if (eng) eng.set(Math.min(1.4, v / BASE));
        // plume
        if (go && v > 40) { const n = Math.ceil(dt * 70 * (v / BASE)); for (let i = 0; i < n; i++) parts.push({ x: ax + aw * 0.3 + rnd(-6, 6), y: ay - ah * 0.86 + rnd(-8, 8), vx: v * 0.35 + rnd(-140, -20), vy: rnd(-260, -120), g: 650, life: 0, max: 2, r: rnd(3, 7), col: '#fff', floor: BKY + rnd(40, 100), land: p => { if (Math.random() < 0.25) { bk.fillStyle = '#fbfdff'; bk.beginPath(); bk.ellipse(p.x, p.y - BKY, rnd(10, 22), rnd(5, 9), 0, 0, 7); bk.fill(); } } }); }
        // drifts → bonus
        for (const d of drifts) if (!d.got && Math.abs(d.x - front) < 40 && Math.abs(LANES[d.lane] - ay) < 34) { d.got = true; driftN++; addScore(40, d.x - camX, LANES[d.lane] - 50); puff(d.x, LANES[d.lane], 14, 260); sdWhoosh(); }
        // coins → score + turbo
        for (const c of coins) if (!c.got && Math.abs(c.x - front) < 44 && Math.abs(LANES[c.lane] - ay) < 34) { c.got = true; coinN++; sdCoin(); addScore(50, c.x - camX, LANES[c.lane] - 60, 'gold'); if (turboT <= 0) { tN = Math.min(3, tN + 1); turbo.fill(tN / 3); if (tN >= 3) { turbo.on(true); if (!saidTurbo) { saidTurbo = true; coachSay('Turbo is ready! Tap TURBO!', 'sd_turbo'); } } } }
        // obstacles
        for (const o of obs) {
          if (o.hit) { o.vy += 1500 * dt; o.fx += 260 * dt; o.fy += o.vy * dt; o.rot += dt * 6; continue; }
          if (Math.abs(o.x - front) < 34 && Math.abs(LANES[o.lane] - ay) < 34) {
            o.hit = true; o.vy = -620;
            if (o.kind === 'p_vincent') sfx('meow');
            if (turboT > 0) { addScore(25, o.x - camX, LANES[o.lane] - 80); sdThump(); }
            else { crash = 0.75; spin = 0.6; hits++; sdBonk(); puff(o.x, LANES[o.lane], 12, 240); if (el - lastWatch > 5) { lastWatch = el; coachSay('Whoa! Watch out!', 'sd_watch'); } }
          }
        }
        // Max & Kapuchino (rubber band keeps it close)
        if (go) { let rt = BASE * 0.93; const gap = rx - ax; if (gap > 150) rt *= 0.75; if (gap < -140) rt *= 1.6; if (turboT > 0 && gap < -60) rt *= 1.25; if (ax > X0 + L * 0.8 && gap > -80 && hits < 4) rt *= 0.78; rv += (rt - rv) * Math.min(1, dt * 2); rx += rv * dt; }
        if (!rivalsIn && rx >= FIN) rivalsIn = true;
        if (go && !finished && ax >= FIN) {
          finished = true; place = rivalsIn ? 2 : 1; turbo.on(false); arrows.remove();
          banner(place === 1 ? '1st place!' : '2nd place!', place === 1 ? 'You beat Max & Kapuchino!' : 'So close!', 2200);
          if (place === 1) { say('n_racewin'); addScore(250, SDW / 2, 300, 'big'); } else say('sd_close');
          s.later(() => { if (eng) { eng.stop(); eng = null; } }, 1200);
          s.later(async () => { await roundEnd(3, place === 1, place === 1 ? 'You won the race!' : '2nd place — great race!', [['Time', fmt(el)], ['Snowflake coins', String(coinN)], ['Bumps', String(hits)]]); done(); }, 2500);
        }
        race.set('me', (ax - X0) / L); race.set('rv', (rx - X0) / L);
        // camera
        const [vx0, vx1] = view(); camX = ax - (vx0 + (vx1 - vx0) * 0.3);
        // draw world
        g.clearRect(0, 0, SDW, SDH);
        const t0i = Math.floor(camX / SDW) - 1;
        for (let i = t0i; i <= t0i + 2; i++) { const x = i * SDW - camX; if (i % 2) { g.save(); g.translate(x + SDW, 0); g.scale(-1, 1); g.drawImage(BG.walk, 0, 0, SDW, SDH); g.restore(); } else g.drawImage(BG.walk, x, 0, SDW, SDH); }
        g.drawImage(bank, Math.max(0, camX), 0, SDW, 120, Math.max(0, camX) - camX, BKY, SDW, 120);
        g.drawImage(sn, Math.max(0, camX), 0, SDW, BH, Math.max(0, camX) - camX, BY, SDW, BH);
        // start + finish lines
        [[X0 + 90, 'start'], [FIN + aw * 0.42, 'fin']].forEach(([wx, k]) => { const x = wx - camX; if (x < -60 || x > SDW + 60) return; for (let y = SW0; y < SW1; y += 18) for (let j = 0; j < 2; j++) { g.fillStyle = ((y - SW0) / 18 + j) % 2 ? '#222' : '#fff'; g.fillRect(x + j * 14, y, 14, 18); } if (k === 'fin') { g.fillStyle = '#7a5a3a'; g.fillRect(x + 8, SW0 - 170, 8, 170); g.fillStyle = '#e8413c'; g.beginPath(); g.moveTo(x + 16, SW0 - 170); g.lineTo(x + 86, SW0 - 145); g.lineTo(x + 16, SW0 - 120); g.fill(); } });
        // coins + obstacles (lane 0 first so lane 1 overlaps nicely)
        for (const c of coins) if (!c.got) { const x = c.x - camX; if (x > -40 && x < SDW + 40) g.drawImage(IM.sd_coin, x - 22, LANES[c.lane] - 38 + Math.sin(now * 5 + c.x) * 3, 44, 47); }
        const drawOb = o => { const x = o.x - camX; if (x < -120 || x > SDW + 120 || o.fy > 600) return; const im = IM[o.kind], h = o.kind === 'snowman' ? 112 : o.kind === 'p_vincent' ? 104 : 74, w = h * im.naturalWidth / (im.naturalHeight || 1); g.save(); g.translate(x + o.fx, LANES[o.lane] + 26 + o.fy); g.rotate(o.rot); if (!o.hit) { g.fillStyle = 'rgba(60,80,120,.25)'; g.beginPath(); g.ellipse(0, -2, w * 0.45, 8, 0, 0, 7); g.fill(); } g.drawImage(im, -w / 2, -h, w, h); g.restore(); };
        obs.filter(o => o.lane === 0).forEach(drawOb);
        const drawMe = () => { g.save(); g.translate(ax - camX, ay + 46); if (spin > 0) g.rotate(Math.sin(spin * 30) * 0.12); const bob = v > 20 ? Math.sin(now * 22) * 2 : 0; g.drawImage(IM.sd_blowA, -aw * 0.55, -ah + bob, aw, ah); if (turboT > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35 + 0.2 * Math.sin(now * 30); g.drawImage(IM.sd_blowA, -aw * 0.55 - 8, -ah + bob, aw, ah); } g.restore(); if (turboT > 0) for (let i = 0; i < 2; i++) parts.push({ x: ax - aw * 0.45, y: ay + rnd(-20, 30), vx: -rnd(200, 400), vy: rnd(-40, 40), g: 0, life: 0, max: 0.4, r: rnd(3, 6), col: pick(['#ffd84a', '#fff3a0', '#ffffff']) }); };
        if (lane === 0 || ay < (LANES[0] + LANES[1]) / 2) { drawMe(); obs.filter(o => o.lane === 1).forEach(drawOb); } else { obs.filter(o => o.lane === 1).forEach(drawOb); drawMe(); }
        // Max & Kapuchino on the snowy strip next to the sidewalk
        { const x = rx - camX; if (x > -200 && x < SDW + 200) { g.save(); g.fillStyle = 'rgba(60,80,120,.22)'; g.beginPath(); g.ellipse(x, RY - 4, rw * 0.4, 10, 0, 0, 7); g.fill(); g.restore(); g.drawImage(IM.sd_blowR, x - rw * 0.5, RY - rh + Math.sin(now * 20) * 2, rw, rh); if (go && Math.random() < 0.6) parts.push({ x: rx + rw * 0.3, y: RY - rh * 0.6, vx: rnd(-60, 60), vy: rnd(-280, -160), g: 700, life: 0, max: 0.9, r: rnd(3, 6), col: '#fff' }); } }
        stepDraw(dt, camX);
      };
      banner('Round 3', 'Snow blower race with Max & Kapuchino!', 2800); say('sd_r3');
      await wt(3800); if (!alive) return;
      coachSay('Tap up or down to steer!', 'sd_steer'); await wt(2200); if (!alive) return;
      await countdown(); if (!alive) return;
      go = true; t0 = performance.now() / 1000; eng = sdEngine();
    });
  }

  /* ================= the cup ================= */
  function finale() {
    clearRound(); setTitle('Snow Day Cup');
    let best = 0; try { best = +(localStorage.getItem(sampleDay?'aq_sample_best':'adrian_sd_best') || 0); } catch (_) { }
    const rec = T.score > best; if (rec) try { localStorage.setItem(sampleDay?'aq_sample_best':'adrian_sd_best', String(T.score)); } catch (_) { }
    const c = mk('div', 'sd-result final', ui), card = mk('div', 'sd-card', c);
    card.appendChild(sImg('sd_cup', 'sd-cup')); mk('b', '', card, 'Snow Day Champion!');
    const row = mk('div', 'sd-medals', card); ['Shovel', 'Car', 'Blower'].forEach((t, i) => { const m = mk('div', '', row); m.appendChild(sImg('sd_medal', T.medals[i] === 'gold' ? '' : 'silver')); mk('span', '', m, t); });
    const sc = mk('div', 'sd-total', card); mk('span', '', sc, 'Score'); const num = mk('em', '', sc, '0');
    const br = mk('div', 'sd-best' + (rec ? ' rec' : ''), card, rec ? (best ? '★ NEW RECORD! ★' : '★ First record! ★') : 'Best: ' + best + ' — beat it next time!');
    const btns = mk('div', 'sd-btns', card); const again = mk('button', 'sd-next ghost', btns, '↻ Play again'), fin = mk('button', 'sd-next', btns, 'Done ✓');
    let n0 = 0; const tgt = T.score; const cu = setInterval(() => { if (!alive) return clearInterval(cu); n0 = Math.min(tgt, n0 + Math.ceil(tgt / 40)); num.textContent = n0; tone(500 + n0 / tgt * 600, 0.04, 'square', 0.03); if (n0 >= tgt) clearInterval(cu); }, 40);
    sfx('sparkle'); chime(); say([rec ? 'sd_record' : null, 'sd_champ']);
    let over = false; const end = () => { if (over) return; over = true; c.remove(); winStage('Snow Day Champion!', null); };
    fin.onclick = end; again.onclick = () => { if (over) return; over = true; c.remove(); T.score = 0; T.medals = []; scoreEl.textContent = '0'; s.m.querySelectorAll('.st-stars img').forEach(i => { delete i.dataset.on; i.src = SPR('ui_star0'); }); run(); };
    s.later(() => { if (!over) end(); }, 16000);
  }
  async function run() {
    const from = window.__sdStart || 1; window.__sdStart = 0;
    if (from <= 1) { await round1(); if (!alive) return; }
    if (from <= 2) { await round2(); if (!alive) return; }
    await round3(); if (!alive) return;
    finale();
  }
  (async () => {
    await ready; if (!alive) return; refit(); blur.style.backgroundImage = `url(${MINI('sd_walk')})`;
    raf = requestAnimationFrame(loop);
    banner('Snow Day Cup', '3 rounds · beat Tato, the clock, and Max & Kapuchino!', 3000); say('q_snowday'); await wt(3200); if (!alive) return;
    run();
  })();
}

/* ---------- 🏟 Toy Stadium Grand Prix: bike race vs Max & Kapuchino ---------- */
function gpCrowd() {
  const a = ac(); if (!a) return { set() { }, cheer() { }, stop() { } };
  const t = a.currentTime, out = a.createGain(); out.gain.value = 0; out.connect(BUS.sfx);
  const nb = a.createBuffer(2, a.sampleRate * 3, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = nb.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } }
  const ns = a.createBufferSource(); ns.buffer = nb; ns.loop = true;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.55;
  const am = a.createGain(); am.gain.value = 0.8; const lfo = a.createOscillator(); lfo.frequency.value = 3.2; const lg = a.createGain(); lg.gain.value = 0.18; lfo.connect(lg); lg.connect(am.gain);
  ns.connect(bp).connect(am).connect(out); ns.start(t); lfo.start(t);
  let base = 0.05, dead = false;
  out.gain.linearRampToValueAtTime(base, t + 1);
  return {
    set(k) { if (dead) return; base = 0.04 + k * 0.09; out.gain.setTargetAtTime(base, a.currentTime, 0.4); bp.frequency.setTargetAtTime(800 + k * 500, a.currentTime, 0.4); },
    cheer(k = 1) { if (dead) return; const tt = a.currentTime; out.gain.cancelScheduledValues(tt); out.gain.setTargetAtTime(base + 0.18 * k, tt, 0.08); out.gain.setTargetAtTime(base, tt + 1.1 + k * 0.6, 0.5); bp.frequency.setTargetAtTime(1500, tt, 0.1); bp.frequency.setTargetAtTime(900, tt + 1.2, 0.5); },
    stop() { if (dead) return; dead = true; const tt = a.currentTime; out.gain.setTargetAtTime(0, tt, 0.3); try { ns.stop(tt + 1.5); lfo.stop(tt + 1.5); } catch (_) { } },
  };
}
const gpHorn = () => { tone(220, 0.7, 'sawtooth', 0.07); tone(277, 0.7, 'sawtooth', 0.06); tone(330, 0.7, 'sawtooth', 0.05); };

function stStadium() {
  const s = stage({ title: 'Toy Stadium Grand Prix', icon: 'i_bike', accent: '#e8413c', accent2: '#a81f1b', bg: 'snowyard', steps: 3 });
  s.m.classList.add('sdmode', 'gpmode');
  const scene = mk('div', 'sd-scene', s.m), blur = mk('div', 'sd-blur', scene);
  const cv = mk('canvas', 'sd-cv', scene); cv.width = SDW; cv.height = SDH; const g = cv.getContext('2d');
  const hud = mk('div', 'sd-hud', scene), ui = mk('div', 'sd-ui', scene);
  const IM = {}; ['gp_adrian', 'max', 'kapu', 'gp_bear', 'gp_robot', 'gp_bull', 'gp_vincent', 'gp_giraffe', 'gp_penguin', 'gp_elephant', 'gp_bunny', 'gp_frog', 'gp_lion', 'sd_medal', 'ui_trophy'].forEach(n => IM[n] = sdImg(n));
  const BG = new Image(); BG.src = MINI('gp_stadium'); blur.style.backgroundImage = `url(${MINI('gp_stadium')})`;
  const ready = Promise.all([...Object.values(IM), BG].map(i => i.complete && i.naturalWidth ? 0 : new Promise(r => { i.onload = r; i.onerror = r; })));
  let raf = 0, last = 0, alive = true, crowd = null, H = {};
  const keyH = e => H.key && H.key(e); window.addEventListener('keydown', keyH);
  s.stop = () => { alive = false; cancelAnimationFrame(raf); if (crowd) crowd.stop(); window.removeEventListener('keydown', keyH); };
  const wt = ms => new Promise(r => s.later(r, ms));

  /* camera: whole stadium on wide screens, follow Adrian on narrow ones */
  let fit = { k: 1, ox: 0, oy: 0, sw: 1, sh: 1 }, focus = { x: SDW / 2, y: 404, w: 1330, h: 700 }, follow = false;
  function refit() {
    const r = scene.getBoundingClientRect(), sw = r.width || 1, sh = r.height || 1;
    follow = sw / sh < 1.1; scene.classList.toggle('gp-follow', follow);
    const k = Math.min(Math.max(sw / SDW, sh / SDH), sw / focus.w, sh / focus.h), cw = SDW * k, ch = SDH * k;
    let ox = sw / 2 - focus.x * k, oy = sh / 2 - focus.y * k;
    ox = cw >= sw ? Math.min(0, Math.max(sw - cw, ox)) : (sw - cw) / 2; oy = ch >= sh ? Math.min(0, Math.max(sh - ch, oy)) : (sh - ch) / 2;
    fit = { k, ox, oy, sw, sh }; cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.transform = `translate(${ox}px,${oy}px)`;
  }
  new ResizeObserver(() => refit()).observe(scene);
  const toScreen = (x, y) => [fit.ox + x * fit.k, fit.oy + y * fit.k];

  /* the track: three lanes on the oval, measured by arc length */
  const LK = [0.2, 0.48, 0.76];
  const rawP = (k, t) => { const n = 2.6, rx = 412 + 240 * k, ry = 106 + 105 * k, cy = 411 + 45 * k, c = Math.cos(t), sn = Math.sin(t); return [688 + rx * Math.sign(c) * Math.abs(c) ** (2 / n), cy + ry * Math.sign(sn) * Math.abs(sn) ** (2 / n)]; };
  const TAB = LK.map(k => { const pts = []; let L = 0, pr = null; for (let i = 0; i <= 900; i++) { const p = rawP(k, Math.PI / 2 + i / 900 * Math.PI * 2); if (pr) L += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pts.push([p[0], p[1], L]); pr = p; } return { pts, L }; });
  function at(lane, f) {
    const T = TAB[lane], d = (f - Math.floor(f)) * T.L, P = T.pts; let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][2] < d) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], u = (d - a[2]) / Math.max(1e-6, b[2] - a[2]), dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1;
    return [a[0] + dx * u, a[1] + dy * u, dx / dl];
  }
  const scl = y => Math.max(0.5, Math.min(1.05, 0.5 + 0.5 * (y - 245) / 423));

  /* racers */
  const LAPS = 3;
  const R = [
    { id: 'me', name: 'Adrian', im: IM.gp_adrian, lane: 0, p: 0, v: 0, face: 'art/cast/adrian.jpg', fin: 0 },
    { id: 'max', name: 'Max', im: IM.max, lane: 1, p: -0.014, v: 0, face: SPR('max'), fin: 0, base: 0.061, surge: 0 },
    { id: 'kapu', name: 'Kapuchino', im: IM.kapu, lane: 2, p: -0.028, v: 0, face: SPR('kapu'), fin: 0, base: 0.058, surge: 0 },
  ];
  const ME = R[0];

  /* fans: the family's toys up front in the corners, more friends along the stands */
  const FANS = [
    { k: 'gp_giraffe', x: 118, y: 318, h: 112 }, { k: 'gp_penguin', x: 312, y: 250, h: 80 }, { k: 'gp_elephant', x: 470, y: 242, h: 84 },
    { k: 'gp_bunny', x: 905, y: 242, h: 84 }, { k: 'gp_frog', x: 1065, y: 248, h: 80 }, { k: 'gp_lion', x: 1262, y: 318, h: 106 },
    // best seats in the house: the family's toys picnic in the middle of the field
    { k: 'gp_bear', x: 468, y: 492, h: 150, vip: 1 }, { k: 'gp_vincent', x: 598, y: 500, h: 112, vip: 1 },
    { k: 'gp_bull', x: 790, y: 500, h: 124, vip: 1 }, { k: 'gp_robot', x: 918, y: 494, h: 162, vip: 1 },
  ].map(f => ({ ...f, ph: rnd(0, 6), sp: rnd(5, 8) }));
  const SIGNS = [{ x: 228, y: 188, t: 'GO ADRIAN!', c: '#e8413c' }, { x: 690, y: 210, t: '♥ ADRIAN ♥', c: '#e414b4' }, { x: 1150, y: 186, t: '#1 ADRIAN', c: '#2f8fe0' }, { x: 520, y: 160, t: 'GO MAX!', c: '#f39c12', small: 1 }, { x: 870, y: 162, t: 'YAY KAPU!', c: '#16a085', small: 1 }];
  let hype = 0, excite = 0, waveT = -1, boostT = 0, flashes = [], parts = [];

  /* HUD */
  const tower = mk('div', 'gp-tower', hud); const rows = {};
  R.forEach(r => { const row = mk('div', 'gp-row' + (r.id === 'me' ? ' me' : ''), tower); mk('b', 'gp-pos', row, '1'); row.appendChild(Object.assign(new Image(), { src: r.face })); mk('span', '', row, r.name); mk('em', '', row, ''); rows[r.id] = row; });
  const posBadge = mk('div', 'gp-place', hud); const posN = mk('b', '', posBadge, '1'), posS = mk('small', '', posBadge, 'st');
  const lapBox = mk('div', 'gp-lap', hud, 'LAP 1/3');
  const meter = mk('div', 'gp-meter', hud); mk('span', '', meter, 'CROWD'); const mBar = mk('i', '', mk('div', 'gp-bar', meter));
  const gauge = mk('div', 'gp-gauge', hud); const needle = mk('i', '', gauge); const kmh = mk('b', '', gauge, '0');
  const pedal = mk('button', 'sd-act gp-pedal', ui); mk('i', 'sd-ring', pedal); pedal.appendChild(sImg('i_bike')); mk('span', '', pedal, 'PEDAL!');
  const lights = mk('div', 'gp-lights', ui); const bulbs = [0, 1, 2].map(() => mk('i', '', lights)); lights.style.display = 'none';
  const coach = mk('div', 'sd-coach', hud); const coachT = mk('span', '', coach);
  const coachSay = (t, vo) => { coachT.textContent = t; coach.classList.remove('show'); void coach.offsetWidth; coach.classList.add('show'); if (vo) say(vo); };
  function banner(big, small, ms = 1800, cls = '') { ui.querySelectorAll('.sd-banner').forEach(x => x.remove()); const b = mk('div', 'sd-banner ' + cls, ui); if (small) mk('small', '', b, small); mk('b', '', b, big); s.later(() => b.classList.add('out'), ms - 300); s.later(() => b.remove(), ms); }
  let P = 0, go = false, t0 = 0, el = 0, finished = false, myPlace = 0, finOrder = [], lastPos = 1, lastCall = -9, lapShown = 1, slow = 0, screen = 'title';
  function tapPedal() {
    pedal.classList.remove('kick'); void pedal.offsetWidth; pedal.classList.add('kick');
    if (!go || finished) return;
    P = Math.min(5.5, P + 0.9); tone(260 + P * 50, 0.05, 'triangle', 0.05);
  }
  pedal.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); tapPedal(); });
  H.key = e => { if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'Enter') { e.preventDefault(); tapPedal(); } };
  scene.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); tapPedal(); });
  const ord = n => n === 1 ? 'st' : n === 2 ? 'nd' : 'rd';
  function standings() { return [...R].sort((a, b) => (b.fin ? 10 - b.fin : b.p) - (a.fin ? 10 - a.fin : a.p)); }

  function confettiBurst(x, y, n = 40, up = 900) { for (let i = 0; i < n; i++) parts.push({ x, y, vx: rnd(-320, 320), vy: -rnd(up * 0.5, up), g: 900, life: 0, max: rnd(1.6, 2.6), r: rnd(4, 8), col: pick(['#e8413c', '#ffd23f', '#2f8fe0', '#35b84c', '#e414b4', '#ff9a1f', '#fff']), rot: rnd(0, 6), conf: true }); }
  function firework(x, y) { const col = pick(['#ffd23f', '#ff6bd0', '#7fd0ff', '#8ef07b', '#fff']); for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, v = rnd(160, 260); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 140, life: 0, max: rnd(0.9, 1.3), r: rnd(2.5, 4), col }); } tone(rnd(500, 900), 0.25, 'sine', 0.05); sdNoise(0.4, 400, 0.6, 0.12, 'lowpass', 100); }

  function drawScoreboard(now) {
    const X = 603, Y = 26, Wd = 168, Hd = 82; g.save(); g.fillStyle = '#0d2a5c'; g.beginPath(); g.roundRect ? g.roundRect(X, Y, Wd, Hd, 8) : g.rect(X, Y, Wd, Hd); g.fill();
    g.fillStyle = 'rgba(255,255,255,.05)'; for (let y = Y + 3; y < Y + Hd; y += 4) g.fillRect(X, y, Wd, 1);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (screen === 'title') { g.fillStyle = '#ffd23f'; g.font = '800 17px "Baloo 2",sans-serif'; g.fillText('TOY STADIUM', X + Wd / 2, Y + 26); g.fillStyle = '#fff'; g.font = '800 22px "Baloo 2",sans-serif'; g.fillText('GRAND PRIX', X + Wd / 2, Y + 54); }
    else if (screen === 'lights') { bulbs.forEach((b, i) => { g.fillStyle = b.className === 'red' ? '#ff3b30' : b.className === 'green' ? '#34e05a' : '#33405a'; g.beginPath(); g.arc(X + 42 + i * 42, Y + Hd / 2, 15, 0, 7); g.fill(); }); }
    else if (screen === 'race') { const fl = ME.p >= 2 && Math.floor(now * 3) % 2; g.fillStyle = fl ? '#ffd23f' : '#fff'; g.font = '800 24px "Baloo 2",sans-serif'; g.fillText(ME.p >= 2 ? 'FINAL LAP!' : `LAP ${Math.min(LAPS, Math.floor(ME.p) + 1)}/${LAPS}`, X + Wd / 2, Y + 28); g.fillStyle = '#7fd0ff'; g.font = '700 18px "Baloo 2",sans-serif'; g.fillText(standings().map((r, i) => (i + 1) + '.' + (r.id === 'me' ? 'ADRIAN' : r.id === 'max' ? 'MAX' : 'KAPU')).slice(0, 2).join('  '), X + Wd / 2, Y + 58); }
    else if (screen === 'win') { const fl = Math.floor(now * 4) % 2; g.fillStyle = fl ? '#ffd23f' : '#fff'; g.font = '800 20px "Baloo 2",sans-serif'; g.fillText(myPlace === 1 ? 'WINNER!' : 'GREAT RACE!', X + Wd / 2, Y + 28); g.font = '800 24px "Baloo 2",sans-serif'; g.fillStyle = '#ff6bd0'; g.fillText('ADRIAN', X + Wd / 2, Y + 58); }
    g.restore();
  }
  function drawSign(sg, by) { g.save(); g.translate(sg.x, sg.y + by); const fs = sg.small ? 13 : 16; g.font = `800 ${fs}px "Baloo 2",sans-serif`; const w = g.measureText(sg.t).width + 16, h = fs + 10; g.fillStyle = '#8a6a48'; g.fillRect(-2, h / 2, 4, 26); g.fillStyle = '#fff'; g.strokeStyle = sg.c; g.lineWidth = 3; g.beginPath(); g.roundRect ? g.roundRect(-w / 2, -h / 2, w, h, 5) : g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke(); g.fillStyle = sg.c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sg.t, 0, 1); g.restore(); }

  function frame(t) {
    if (!alive) return; const rdt = Math.min(0.05, (t - (last || t)) / 1000); last = t; const now = t / 1000;
    const dt = rdt * (slow > 0 ? 0.3 : 1); if (slow > 0) slow -= rdt;
    try {
      if (go && !finished) el = now - t0;
      // my bike: speed comes from tapping
      P *= Math.exp(-1.3 * dt); if (boostT > 0) boostT -= dt;
      if (go) { ME.v = (0.008 + P * 0.0195) * (boostT > 0 ? 1.55 : 1); if (!ME.fin) ME.p += ME.v * dt; else { ME.p += 0.03 * dt; } }
      // rivals: their own pace, a mid-race surge, and a rubber band that keeps it close
      for (const r of R) { if (r === ME || !go) continue;
        const gap = r.p - ME.p; let v = r.base * (1 + Math.sin(now * 0.7 + r.base * 99) * 0.05);
        if (gap > 0.05) v *= 0.82; if (gap < -0.12) v *= 1.28;
        if (r.id === 'max' && !r.surged && ME.p > 1.25 && gap < 0.02) { r.surged = true; r.surge = 3.2; }
        if (r.surge > 0) { r.surge -= dt; v *= 1.45; }
        if (ME.p > 2.35 && gap > -0.03 && P > 1.2) v *= 0.82;
        if (r.fin) v = 0.03; r.v += (v - r.v) * Math.min(1, dt * 2); r.p += r.v * dt;
      }
      // laps, places, finish
      for (const r of R) if (!r.fin && r.p >= LAPS) { r.fin = finOrder.length + 1; finOrder.push(r.id); if (r !== ME && !finished) { excite = 1; crowd && crowd.cheer(0.6); } }
      const order = standings(); const myPos = order.indexOf(ME) + 1;
      if (go && !finished) {
        if (myPos === 1 && lastPos > 1 && el - lastCall > 4) { lastCall = el; coachSay('Adrian takes the lead!', 'gp_lead'); excite = 1; crowd && crowd.cheer(0.8); }
        if (myPos > 1 && lastPos === 1 && el > 3 && el - lastCall > 4) { lastCall = el; coachSay('You got passed! Pedal faster!', 'gp_passed'); }
        const lap = Math.floor(ME.p) + 1;
        if (lap > lapShown && lap <= LAPS) { lapShown = lap; if (lap === LAPS) { banner('FINAL LAP!', '', 1600, 'gold'); sfx('bell'); say('gp_final'); crowd && crowd.cheer(1); excite = 1; } else { banner('LAP ' + lap, '', 1300); tone(880, 0.2, 'square', 0.06); } }
        // crowd power
        hype = Math.min(1, hype + (P / 5) * dt * 0.12);
        if (hype >= 1 && boostT <= 0) { hype = 0; boostT = 3; waveT = 0; crowd && crowd.cheer(1); banner('CROWD BOOST!', 'The crowd is cheering for you!', 1600, 'gold'); if (!stStadium.saidCrowd) { stStadium.saidCrowd = true; say('gp_crowd'); } }
        if (ME.fin) finish();
      }
      lastPos = myPos;
      // HUD
      order.forEach((r, i) => { const row = rows[r.id]; row.style.transform = `translateY(${i * (row.offsetHeight + 5)}px)`; row.querySelector('.gp-pos').textContent = i + 1; row.querySelector('em').textContent = i === 0 ? (r.fin ? '🏁' : '') : (r.fin ? '🏁' : '+' + ((order[0].p - r.p) / 0.06).toFixed(1) + 's'); });
      posN.textContent = myPos; posS.textContent = ord(myPos); posBadge.classList.toggle('first', myPos === 1);
      lapBox.textContent = ME.p >= 2 && !finished ? 'FINAL LAP!' : `LAP ${Math.min(LAPS, Math.floor(ME.p) + 1)}/${LAPS}`;
      mBar.style.width = (boostT > 0 ? 100 : hype * 100) + '%'; meter.classList.toggle('boost', boostT > 0);
      const spd = Math.round(ME.v * 700); kmh.textContent = spd; needle.style.transform = `rotate(${-110 + Math.min(220, spd / 90 * 220)}deg)`;
      pedal.style.setProperty('--p', Math.round(Math.min(1, P / 5) * 100));
      if (crowd) crowd.set(Math.min(1, 0.3 + hype * 0.4 + excite * 0.5 + (boostT > 0 ? 0.4 : 0)));
      excite = Math.max(0, excite - dt * 0.4);
      if (follow) { const p = at(0, ME.p); focus = { x: p[0], y: p[1] - 60, w: 620, h: 560 }; refit(); }

      // draw
      g.clearRect(0, 0, SDW, SDH); g.drawImage(BG, 0, 0, SDW, SDH);
      drawScoreboard(now);
      // camera flashes in the stands
      if (Math.random() < rdt * (finished ? 9 : 0.8 + excite * 3)) flashes.push({ x: rnd(30, 1340), y: rnd(150, 250), t: 0 });
      for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; f.t += rdt; if (f.t > 0.25) { flashes.splice(i, 1); continue; } const a = 1 - f.t / 0.25, gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 22); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y, 22, 0, 7); g.fill(); }
      // the wave travels across the stands
      if (waveT >= 0) { waveT += rdt; if (waveT > 2) waveT = -1; }
      const waveX = waveT >= 0 ? -100 + waveT / 2 * 1600 : -9999;
      const amp = 5 + hype * 8 + excite * 20 + (finished ? 22 : 0);
      const bounce = f => Math.abs(Math.sin(now * f.sp + f.ph)) * amp * (f.h / 120) + Math.max(0, 1 - Math.abs(waveX - f.x) / 160) * 46;
      SIGNS.forEach((sg, i) => drawSign(sg, -Math.abs(Math.sin(now * 4 + i)) * (4 + excite * 10) - Math.max(0, 1 - Math.abs(waveX - sg.x) / 160) * 30));
      FANS.filter(f => f.y < 400 || f.vip).forEach(f => { const im = IM[f.k], w = f.h * im.naturalWidth / (im.naturalHeight || 1); g.drawImage(im, f.x - w / 2, f.y - f.h - bounce(f), w, f.h); });
      // racers, far ones first
      const list = R.map(r => { const p = at(r.lane, r.p); return { r, x: p[0], y: p[1], dx: p[2] }; }).sort((a, b) => a.y - b.y);
      for (const q of list) {
        const sc = scl(q.y), h = 118 * sc, w = h * q.r.im.naturalWidth / (q.r.im.naturalHeight || 1), face = Math.max(0.3, Math.min(1, Math.abs(q.dx) * 2.2)) * (q.dx > 0 ? -1 : 1);
        g.save(); g.fillStyle = 'rgba(40,30,20,.25)'; g.beginPath(); g.ellipse(q.x, q.y + 2, w * 0.38, 7 * sc, 0, 0, 7); g.fill();
        g.translate(q.x, q.y + 4); const bob = go && q.r.v > 0.01 ? Math.sin(now * 18 + q.r.lane) * 2 : 0; g.scale(face, 1);
        if (q.r === ME && boostT > 0) { g.shadowColor = '#ffd23f'; g.shadowBlur = 22; }
        g.drawImage(q.r.im, -w / 2, -h + bob, w, h); g.restore();
        if (q.r === ME) { g.save(); g.fillStyle = '#3aa0ff'; g.beginPath(); const ay = q.y - h - 16 + Math.sin(now * 6) * 3; g.moveTo(q.x - 10, ay - 12); g.lineTo(q.x + 10, ay - 12); g.lineTo(q.x, ay); g.closePath(); g.fill(); g.restore(); if (boostT > 0 && Math.random() < 0.7) parts.push({ x: q.x - q.dx * 30, y: q.y - rnd(5, 40), vx: -q.dx * 120, vy: rnd(-30, 30), g: 0, life: 0, max: 0.5, r: rnd(3, 6), col: pick(['#ffd23f', '#fff3a0', '#fff']) }); }
        if (go && q.r.v > 0.03 && Math.random() < 0.25) parts.push({ x: q.x - q.dx * 26, y: q.y, vx: -q.dx * 40, vy: -rnd(10, 40), g: 60, life: 0, max: 0.5, r: rnd(2, 4) * sc, col: 'rgba(190,120,90,.6)' });
      }
      for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life += rdt; if (p.life > p.max) { parts.splice(i, 1); continue; } p.vy += p.g * rdt; p.x += p.vx * rdt; p.y += p.vy * rdt; g.globalAlpha = Math.min(1, (p.max - p.life) / p.max * 2.5); g.fillStyle = p.col; if (p.conf) { g.save(); g.translate(p.x, p.y); g.rotate(p.rot + p.life * 8); g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore(); } else { g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); } }
      g.globalAlpha = 1;
    } catch (err) { console.error(err); }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return; finished = true; myPlace = ME.fin; screen = 'win'; slow = 1.2; pedal.style.display = 'none';
    crowd && crowd.cheer(1.4); excite = 1;
    const fl = mk('div', 'gp-flash', ui); s.later(() => fl.remove(), 600); tone(1800, 0.1, 'sine', 0.06);
    banner(myPlace === 1 ? 'WINNER!' : myPlace + ord(myPlace) + ' PLACE!', myPlace === 1 ? 'Adrian wins the Grand Prix!' : 'What a race!', 2600, 'gold');
    say(myPlace === 1 ? 'gp_win' : 'gp_second');
    for (let k = 0; k < 6; k++) s.later(() => { confettiBurst(rnd(60, 200), 700, 30); confettiBurst(rnd(1180, 1320), 700, 30); firework(rnd(150, 1230), rnd(40, 130)); }, k * 420);
    s.later(podium, 3600);
  }
  function podium() {
    // let the others cross the line
    R.forEach(r => { if (!r.fin) { r.fin = finOrder.length + 1; finOrder.push(r.id); } });
    const c = mk('div', 'sd-result gp-podium-wrap', ui), card = mk('div', 'sd-card gp-card', c);
    mk('small', '', card, 'Toy Stadium Grand Prix'); mk('b', '', card, myPlace === 1 ? 'Champion: Adrian!' : 'Great race, Adrian!');
    const pod = mk('div', 'gp-podium', card);
    [2, 1, 3].forEach(place => { const r = R.find(q => q.fin === place); const col = mk('div', 'gp-step p' + place, pod); const im = Object.assign(new Image(), { src: r.im.src }); im.className = 'gp-racer'; col.appendChild(im); if (place === 1) col.appendChild(sImg('sd_medal', 'gp-pmedal')); const blk = mk('div', 'gp-block', col); mk('b', '', blk, place); mk('span', '', blk, r.name); });
    mk('div', 'gp-time', card, 'Time ' + el.toFixed(1) + 's');
    const btns = mk('div', 'sd-btns', card); const again = mk('button', 'sd-next ghost', btns, '↻ Race again'), done = mk('button', 'sd-next', btns, 'Done ✓');
    sfx('sparkle'); chime();
    let over = false; const end = () => { if (over) return; over = true; c.remove(); winStage(myPlace === 1 ? 'Grand Prix champion!' : 'Great race!', null); };
    done.onclick = end; again.onclick = () => { if (over) return; over = true; c.remove(); restart(); };
    s.later(() => { if (!over) end(); }, 15000);
    s.star(3);
  }
  function restart() {
    R.forEach((r, i) => { r.p = -0.014 * i; r.v = 0; r.fin = 0; r.surged = false; r.surge = 0; }); finOrder = []; finished = false; myPlace = 0; P = 0; hype = 0; boostT = 0; lapShown = 1; lastPos = 1; pedal.style.display = '';
    s.m.querySelectorAll('.st-stars img').forEach(i => { delete i.dataset.on; i.src = SPR('ui_star0'); });
    start(true);
  }
  async function start(quick) {
    go = false; screen = 'title';
    if (!quick) {
      banner('TOY STADIUM', 'Grand Prix', 2600); say('gp_welcome'); crowd && crowd.cheer(1); excite = 1; await wt(2900); if (!alive) return;
      for (const [r, vo] of [[R[0], 'gp_adrian'], [R[1], 'gp_max'], [R[2], 'gp_kapu']]) {
        const p = at(r.lane, r.p), sp = toScreen(p[0], p[1] - 150 * scl(p[1]));
        const card = mk('div', 'gp-namecard' + (r === ME ? ' me' : ''), ui); card.appendChild(Object.assign(new Image(), { src: r.face })); mk('span', '', card, r.name);
        card.style.left = sp[0] + 'px'; card.style.top = sp[1] + 'px';
        say(vo); crowd && crowd.cheer(r === ME ? 1.2 : 0.6); excite = r === ME ? 1 : 0.6; if (r === ME) for (let k = 0; k < 3; k++) s.later(() => firework(rnd(300, 1100), rnd(50, 120)), k * 300);
        await wt(r === ME ? 2500 : 2700); card.remove(); if (!alive) return;
      }
    }
    screen = 'lights'; lights.style.display = ''; bulbs.forEach(b => b.className = '');
    if (!quick) { say('gp_ready'); await wt(1300); }
    for (let i = 0; i < 3; i++) { bulbs[i].className = 'red'; tone(520, 0.25, 'square', 0.07); await wt(800); if (!alive) return; }
    bulbs.forEach(b => b.className = 'green'); gpHorn(); crowd && crowd.cheer(1.2); excite = 1;
    const e = mk('div', 'sd-cd go', ui, 'GO!'); s.later(() => e.remove(), 800);
    screen = 'race'; go = true; t0 = performance.now() / 1000; s.later(() => { lights.style.display = 'none'; }, 900);
    if (!quick) coachSay('Tap tap tap to pedal fast!', 'gp_tap');
    s.later(() => { if (go && !finished) s.star(1); }, 1);
  }
  // stars: start, halfway, finish
  const starWatch = setInterval(() => { if (!alive) return clearInterval(starWatch); if (ME.p >= 1.5) s.star(2); }, 500);
  (async () => {
    await ready; if (!alive) return; refit(); raf = requestAnimationFrame(frame);
    crowd = gpCrowd();
    window.__gpdbg = { R, get finished() { return finished; } };
    start(false);
  })();
}

/* =====================================================================
   LEVEL 3 — the grandparents babysit (Babysia Oksana, Dido Andrii, Nena Luli, Gjyshi Edi)
   Every grandparent speaks only their own language: the bubble shows their words with English underneath.
   ===================================================================== */
const L3TXT = {
  ok_hi: ['Йой, привіт, моє золотко! Ходи до Бусі, почитаємо Ітанкові книжечку.', "Oh, hi, my treasure! Come to Busia, let's read Ethan a little book."],
  ok_find: ['Ади, яка буква! Знайди до неї картинку.', 'Look, what a letter! Find a picture for it.'],
  ok_yes1: ['Файно, зайчику!', 'Lovely, little bunny!'], ok_yes2: ['Так! Фест розумний!', 'Yes! So clever!'], ok_yes3: ['Йой, Ітанко ся сміє! Браво!', 'Oh, Ethan is laughing! Bravo!'],
  ok_no: ['Ні-ні, ще раз спробуй.', 'No, no, try again.'],
  ok_done: ['Ти перечитав Ітанкові цілу книжечку! Буся така горда!', 'You read Ethan the whole book! Busia is so proud!'],
  ok_greet: ['Сервус, Адріанку!', 'Hello, little Adrian!'], ok_night: ['Добраніч, моє сонечко. Буся тебе дуже любить.', 'Good night, my sunshine. Busia loves you very much.'],
  ok_paint: ['Ну, будемо малювати! Буся скаже, якою фарбою.', "Let's paint! Busia will tell you which colour."], ok_p_wrong: ['Йой, то не та фарба. Послухай ще раз.', "Oh, that's not the right paint. Listen again."],
  ok_p_done: ['Яка файна картина! Повісимо її на лодівку!', "What a lovely picture! Let's hang it on the fridge!"],
  an_hi: ['Сервус, внучку! Дідо робить гойдалку. А поки що — зіграймо в копаного м\'яча!', "Hello, grandson! Grandpa is building a swing. Meanwhile, let's play football!"],
  an_kick: ["Копай м'яча!", 'Kick the ball!'], an_goal1: ['Гол! Фест удар!', 'Goal! Great shot!'], an_goal2: ['Ого, гол! Файно!', 'Wow, goal! Lovely!'],
  an_save: ['Ха! Дідо зловив! Ще раз!', 'Ha! Grandpa caught it! Again!'], an_done: ['Ти фест футболіст!', "You're a great footballer!"],
  an_swing: ['Гойдалка готова! Сідай, дідо тебе погойдає!', 'The swing is ready! Sit down, Grandpa will push you!'], an_higher: ['Вище! Ще вище!', 'Higher! Even higher!'],
  an_swingdone: ['Йой, як високо! Файно!', 'Oh, so high! Lovely!'], an_greet: ['Сервус, козаче!', 'Hello, little Cossack!'],
  an_phi: ['Ходи сюди, внучку! Нині садимо деревця. Будемо мати свій садок!', "Come here, grandson! Today we're planting little trees. We'll have our own orchard!"],
  an_pdig: ['Бери рискаль і копай ямку!', 'Grab the spade and dig a hole!'], an_pdeep: ['Ще трошки, глибше!', 'A little more, deeper!'], an_pnext: ['Тепер наступна ямка. Копай!', 'Now the next hole. Dig!'],
  an_papple: ['Подай дідові яблуньку!', 'Hand Grandpa the apple tree!'], an_pcherry: ['Подай дідові вишеньку!', 'Hand Grandpa the cherry tree!'], an_ppear: ['Подай дідові грушку!', 'Hand Grandpa the pear tree!'],
  an_pno: ['Ні-ні, то не то деревце. Послухай ще раз.', "No, no, that's not the right tree. Listen again."], an_psoil: ['Файно! Тепер засип ямку землею.', 'Lovely! Now fill the hole with soil.'],
  an_pwater: ['А тепер підлий водичкою.', 'And now give it some water.'], an_pgrow1: ['Ади, як росте!', 'Look how it grows!'], an_pgrow2: ['Йой, яке файне деревце!', 'Oh, what a lovely little tree!'],
  an_pdone: ['Маємо свій садок! Фест робота, внучку. Дідо такий гордий!', 'We have our own orchard! Great work, grandson. Grandpa is so proud!'],
  lu_hi: ['Eja, zemra e gjyshes! Sot bëjmë bakllava bashkë.', "Come, Grandma's heart! Today we make baklava together."],
  lu_butter: ['Lyeje tavën me gjalpë.', 'Brush the pan with butter.'], lu_sheet: ['Vendos petën.', 'Lay down a pastry sheet.'], lu_nuts: ['Tani hidh arrat.', 'Now sprinkle the walnuts.'],
  lu_cut: ['Tani e presim në romba.', 'Now we cut it into diamonds.'], lu_oven: ['Në furrë!', 'Into the oven!'], lu_syrup: ['Hidh sherbetin, ngadalë.', 'Pour the syrup, slowly.'],
  lu_yes1: ['Bravo, shpirt!', 'Bravo, my soul!'], lu_yes2: ['Shumë mirë!', 'Very good!'], lu_done: ['Sa bakllava e bukur! Të lumtë dora!', 'What a beautiful baklava! Well done!'],
  lu_table: ['Na ndihmo të shtrojmë tryezën.', 'Help us set the table.'], lu_plate: ['Pjata në mes.', 'Plate in the middle.'], lu_fork: ['Piruni majtas.', 'Fork on the left.'],
  lu_knife: ['Thika djathtas.', 'Knife on the right.'], lu_spoon: ['Luga djathtas.', 'Spoon on the right.'], lu_glass: ['Gota sipër.', 'Glass on top.'],
  lu_tabledone: ['Tryeza është gati! Ju bëftë mirë!', 'The table is ready! Enjoy your meal!'], lu_greet: ['Përshëndetje, shpirt!', 'Hello, my soul!'],
  ed_hi: ['Eja, ulu pranë gjyshit! Të luajmë me flamuj.', "Come, sit by Grandpa! Let's play with flags."], ed_find: ['Gjej dy flamuj njësoj.', 'Find two flags that are the same.'],
  ed_yes1: ['Bravo, djalë!', 'Bravo, boy!'], ed_yes2: ['Shumë mirë, nipi im!', 'Very good, my grandson!'], ed_no: ['Jo, provo përsëri.', 'No, try again.'],
  ed_done: ['Të gjithë flamujt! Je kampion!', "All the flags! You're a champion!"], ed_greet: ['Mirëdita, nipi im!', 'Good day, my grandson!'],
};
const L3TXTX = k => L3TXT[k] || ['', ''];
// a grandparent line in a stage game: native words in the bubble, English underneath, their real voice
function gsay(s, key, pic) { if (!s || ST !== s) return Promise.resolve(); const [n, e] = L3TXTX(key); s.say(n, pic, e); return say(key); }
const stillOn = s => ST === s;

/* shared full-screen canvas for the yard games (same "cover, keep the focus in view" camera as the Snow Day Cup) */
const L3W = 1376, L3H = 768;
function l3Scene(s, bgKey, who) {
  s.m.classList.add('sdmode', 'l3mode');
  const scene = mk('div', 'sd-scene', s.m);
  const blur = mk('div', 'sd-blur', scene); blur.style.backgroundImage = `url(${MINI(bgKey)})`;
  const cv = mk('canvas', 'sd-cv', scene); cv.width = L3W; cv.height = L3H; const g = cv.getContext('2d');
  const hud = mk('div', 'sd-hud', scene), ui = mk('div', 'sd-ui', scene);
  const bg = new Image(); bg.src = MINI(bgKey);
  const o = { scene, cv, g, hud, ui, bg, H: {}, fit: { k: 1, ox: 0, oy: 0, sw: 1, sh: 1 }, focus: { x: L3W / 2, y: L3H / 2, w: L3W, h: L3H } };
  o.refit = () => {
    const r = scene.getBoundingClientRect(), sw = r.width || 1, sh = r.height || 1, F = o.focus;
    const k = Math.min(Math.max(sw / L3W, sh / L3H), sw / F.w, sh / F.h), cw = L3W * k, ch = L3H * k;
    let ox = sw / 2 - F.x * k, oy = sh / 2 - F.y * k;
    ox = cw >= sw ? Math.min(0, Math.max(sw - cw, ox)) : (sw - cw) / 2;
    oy = ch >= sh ? Math.min(0, Math.max(sh - ch, oy)) : (sh - ch) / 2;
    o.fit = { k, ox, oy, sw, sh };
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.transform = `translate(${ox}px,${oy}px)`;
  };
  const ro = new ResizeObserver(() => o.refit()); ro.observe(scene); o.ro = ro;
  const lp = e => { const r = scene.getBoundingClientRect(); return [(e.clientX - r.left - o.fit.ox) / o.fit.k, (e.clientY - r.top - o.fit.oy) / o.fit.k]; };
  scene.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; e.preventDefault(); o.H.down && o.H.down(...lp(e)); });
  o.load = names => { const IM = {}; names.forEach(n => IM[n] = sdImg(n)); o.IM = IM; return Promise.all([bg, ...Object.values(IM)].map(i => i.complete && i.naturalWidth ? 0 : new Promise(r => { i.onload = r; i.onerror = r; }))); };
  // the grandparent talks from a round portrait in the corner
  const tk = mk('div', 'l3-talk', hud); const face = mk('img', '', tk); face.src = CASTPIC(who); const tb = mk('div', 'l3-tb', tk);
  o.talk = key => { if (!stillOn(s)) return Promise.resolve(); const [n, e] = L3TXTX(key); tb.innerHTML = ''; mk('b', '', tb, n); if (e) mk('small', '', tb, e); tk.classList.remove('show'); void tk.offsetWidth; tk.classList.add('show'); return say(key); };
  o.coach = mk('div', 'sd-coach', hud); const coachT = mk('span', '', o.coach);
  o.coachSay = (text, vo) => { coachT.textContent = text; o.coach.classList.remove('show'); void o.coach.offsetWidth; o.coach.classList.add('show'); if (vo) return say(vo); return Promise.resolve(); };
  o.banner = (big, small, cls = '', ms = 1300) => { const b = mk('div', 'sd-banner ' + cls, ui); if (small) mk('small', '', b, small); mk('b', '', b, big); s.later(() => { b.classList.add('out'); s.later(() => b.remove(), 350); }, ms); };
  return o;
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function drawSpr(g, im, x, y, h, rot = 0, ax = 0.5, ay = 1, flip = 1) {
  if (!im || !im.naturalWidth) return; const w = h * im.naturalWidth / im.naturalHeight;
  g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.scale(flip, 1); g.drawImage(im, -w * ax, -h * ay, w, h); g.restore();
}

/* ---------- 📖 Babysia Oksana: read the Ukrainian alphabet book to Ethan ---------- */
const ABC = [['А', 'a', 'car', 'авто', 'car'], ['П', 'p', 'l3_orange', 'помаранча', 'orange'], ['Б', 'b', 'r_banana', 'банан', 'banana'], ['Г', 'h', 'l3_pumpkin', 'гарбуз', 'pumpkin'], ['Д', 'd', 'house', 'дім', 'house'], ['Ж', 'zh', 'gp_giraffe', 'жираф', 'giraffe'],
  ['К', 'k', 'p_vincent', 'кіт', 'cat'], ['М', 'm', 'l3_ball', "м'яч", 'ball'], ['Р', 'r', 'fish', 'риба', 'fish'], ['С', 's', 'sun', 'сонце', 'sun'], ['Я', 'ya', 'apple', 'яблуко', 'apple']];
function stAbc() {
  const s = stage({ title: 'Read to Ethan with Grandma', icon: 'i_books', accent: '#e88a12', accent2: '#a85c00', bg: 'reading', soft: true, host: 'p_oksana', hostSide: 'left', steps: 8 });
  const book = mk('div', 'ab-book', s.play);
  const pL = mk('div', 'ab-page l', book), pR = mk('div', 'ab-page r', book);
  const letter = mk('button', 'ab-letter', pL); const word = mk('div', 'ab-word', pL);
  const pic = mk('div', 'ab-pic', pR); const eth = sImg('p_ethan', 'ab-ethan'); pR.appendChild(eth);
  const row = mk('div', 'ab-row', s.play);
  const order = [ABC[0], ABC[2]].concat(shuffle(ABC.filter((x, i) => i !== 0 && i !== 2))).slice(0, 8);
  let r = 0, lock = true;
  function round() {
    if (!stillOn(s)) return;
    const cur = order[r], [L, k, , w, en] = cur; let tries = 0; lock = false;
    letter.textContent = L; letter.classList.remove('pop'); void letter.offsetWidth; letter.classList.add('pop');
    letter.onclick = () => say('l_' + k);
    word.innerHTML = ''; mk('b', 'q', word, L + ' — ?'); pic.innerHTML = ''; row.innerHTML = '';
    const opts = shuffle([cur, ...shuffle(ABC.filter(x => x !== cur)).slice(0, 2)]);
    opts.forEach(x => {
      const b = mk('button', 'ab-card', row); b.appendChild(sImg(x[2]));
      b.onclick = () => {
        if (lock) return;
        if (x === cur) {
          lock = true; b.classList.add('ok'); pop(); r++; s.star(r);
          word.innerHTML = ''; mk('b', '', word, `${L} — ${w}`); mk('small', '', word, en);
          pic.appendChild(sImg(x[2])); eth.classList.remove('happy'); void eth.offsetWidth; eth.classList.add('happy'); setTimeout(() => sfx('giggle', 0.6), 450);
          const yes = r === 3 || r === 6 ? 'ok_yes3' : pick(['ok_yes1', 'ok_yes2']); const [yn, ye] = L3TXTX(yes);
          s.say(yn, null, ye); confetti(8, ['⭐', '💛', '✨']);
          say(['l_' + k, yes]).then(() => { if (!stillOn(s)) return; if (r === order.length) finish(); else s.later(round, 350); });
        } else {
          b.classList.add('bad'); boop(); tries++; setTimeout(() => b.classList.remove('bad'), 450);
          if (tries >= 2) { s.say(`${L} — ${w}`, null, en); say('l_' + k); [...row.children].forEach((c, i) => c.classList.toggle('hint', opts[i] === cur)); }
          else gsay(s, 'ok_no');
        }
      };
    });
    if (r === 0) gsay(s, 'ok_find'); else { const k = Math.floor(Math.random() * 3); s.say(['А то?', 'Яка то буква?', 'Далі!'][k], null, ['And this one?', 'Which letter is this?', 'Next!'][k]); }
  }
  function finish() { gsay(s, 'ok_done').then(() => { if (stillOn(s)) winStage('Ethan loved the book!', null, 2600); }); }
  letter.textContent = 'А'; mk('b', 'q', word, 'Абетка');
  gsay(s, 'ok_hi').then(() => stillOn(s) && say('n3_abc')).then(() => round());
}

/* ---------- 🍯 Nena Luli: make baklava, step by step ---------- */
function stBaklava() {
  const s = stage({ title: 'Baklava with Grandma Luli', icon: 'l3_baklava', accent: '#d9861c', accent2: '#985300', bg: 'l3_counter', host: 'p_luli', hostSide: 'left', steps: 7, tray: true });
  const wrap = mk('div', 'bk-wrap', s.play);
  const pan = mk('div', 'bk-pan', wrap); const inn = mk('div', 'bk-in', pan);
  const butter = mk('i', 'bk-butter', inn);
  const nuts = mk('div', 'bk-nuts', inn);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', '0 0 160 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('bk-cut'); inn.appendChild(svg);
  const syrup = mk('i', 'bk-syrup', inn);
  const knifeCur = sImg('l3_knife', 'bk-kcur'); wrap.appendChild(knifeCur);
  const stream = mk('i', 'bk-stream', pan);
  const tray = s.tray; let step = 0;
  const yes = () => { const k = pick(['lu_yes1', 'lu_yes2']); return gsay(s, k); };
  const done = (next, ms = 900) => { step++; s.star(step); chime(); confetti(8, ['✨', '⭐', '🍯']); yes(); s.later(next, ms + 1400); };
  const inPan = e => { const r = inn.getBoundingClientRect(); return e.clientX > r.left - 20 && e.clientX < r.right + 20 && e.clientY > r.top - 20 && e.clientY < r.bottom + 20; };
  function tool(img, label) { tray.innerHTML = ''; const t = mk('div', 'tool bk-tool', tray); t.appendChild(sImg(img)); if (label) mk('span', 'chip', t, label); const h = mk('i', 'bk-hand', t); h.textContent = '👆'; return t; }
  function intro(line, nkey) { return gsay(s, line).then(() => stillOn(s) && nkey ? say(nkey) : 0); }
  let layers = 0;
  function addLayer() { const l = sImg('l3_phyllo', 'bk-layer'); l.style.setProperty('--r', rnd(-2.5, 2.5) + 'deg'); l.style.setProperty('--x', rnd(-3, 3) + '%'); inn.insertBefore(l, layers >= 3 ? svg : nuts); layers++; sdWhoosh(); }
  // 1. butter the pan
  function sButter() {
    intro('lu_butter', 'n3_bak1'); const t = tool('l3_brush', 'Brush'); let cov = 0, lx = 0, ly = 0;
    dragger(t, () => false, e => { if (!inPan(e) || cov >= 1) return; const d = Math.hypot(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; if (d > 60) return; cov = Math.min(1, cov + d / 1400); butter.style.opacity = cov; if (Math.random() < 0.15) tone(rnd(300, 420), 0.05, 'sine', 0.04); if (cov >= 1) { tray.innerHTML = ''; done(sSheets1); } });
  }
  // 2 + 4. pastry sheets
  function sheets(n, next) {
    const t = tool('l3_phyllo', `× ${n}`); const chip = t.querySelector('.chip'); let left = n;
    dragger(t, (under, tap) => { if (tap) { place(); return false; } return false; }, null);
    t.addEventListener('pointerup', e => { if (inPan(e) && left > 0) place(); });
    function place() { if (left <= 0) return; left--; addLayer(); pop(); chip.textContent = `× ${left}`; if (!left) { tray.innerHTML = ''; done(next); } }
  }
  function sSheets1() { intro('lu_sheet', 'n3_bak2'); sheets(3, sNuts); }
  // 3. walnuts
  function sNuts() {
    intro('lu_nuts', 'n3_bak3'); const t = tool('l3_walnuts', 'Tap!'); let taps = 0;
    const sprinkle = () => { if (taps >= 3) return; taps++; sdTinkle(); for (let i = 0; i < 16; i++) { const b = mk('i', 'bk-nut', nuts); b.style.left = rnd(4, 94) + '%'; b.style.top = rnd(6, 90) + '%'; b.style.setProperty('--r', rnd(0, 360) + 'deg'); b.style.animationDelay = rnd(0, .25) + 's'; } if (taps === 3) { tray.innerHTML = ''; done(sSheets2); } };
    dragger(t, (u, tap) => { sprinkle(); return false; });
  }
  function sSheets2() { gsay(s, 'lu_sheet'); sheets(2, sCut); }
  // 5. cut into diamonds: swipe along the dashed lines
  function sCut() {
    tray.innerHTML = ''; intro('lu_cut', 'n3_bak4');
    const L = [[-40, 0, 60, 100], [20, 0, 120, 100], [80, 0, 180, 100], [80, 0, -20, 100], [140, 0, 40, 100], [200, 0, 100, 100]];
    const lines = L.map(([x1, y1, x2, y2]) => { const l = document.createElementNS(svgNS, 'line'); Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v)); l.classList.add('todo'); svg.appendChild(l); return { l, x1, y1, x2, y2, hit: new Set(), cut: false }; });
    let on = false, cuts = 0;
    const toV = e => { const r = inn.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 160, (e.clientY - r.top) / r.height * 100, e.clientX - r.left, e.clientY - r.top]; };
    const mv = e => {
      if (!on) return; const [x, y, px, py] = toV(e); knifeCur.style.transform = `translate(${px + inn.offsetLeft + pan.offsetLeft}px,${py + inn.offsetTop + pan.offsetTop}px) rotate(35deg)`;
      lines.forEach(L => { if (L.cut) return; const dx = L.x2 - L.x1, dy = L.y2 - L.y1, t = ((x - L.x1) * dx + (y - L.y1) * dy) / (dx * dx + dy * dy); if (t < 0 || t > 1) return; const d = Math.abs((x - L.x1) * dy - (y - L.y1) * dx) / Math.hypot(dx, dy); if (d > 11) return; L.hit.add(Math.floor(t * 6)); if (L.hit.size >= 3) { L.cut = true; L.l.classList.remove('todo'); L.l.classList.add('cut'); tone(900, 0.08, 'triangle', 0.08); pop(); cuts++; if (cuts === lines.length) { off(); done(sOven); } } });
    };
    const dn = e => { on = true; try { inn.setPointerCapture(e.pointerId); } catch (_) { } knifeCur.classList.add('on'); mv(e); };
    const up = () => { on = false; knifeCur.classList.remove('on'); };
    const off = () => { inn.removeEventListener('pointerdown', dn); inn.removeEventListener('pointermove', mv); inn.removeEventListener('pointerup', up); up(); };
    inn.addEventListener('pointerdown', dn); inn.addEventListener('pointermove', mv); inn.addEventListener('pointerup', up); inn.addEventListener('pointercancel', up);
  }
  // 6. bake: take it out when it's golden
  function sOven() {
    intro('lu_oven', 'n3_bak5');
    const ov = mk('div', 'bk-ovenwrap', s.play); const oimg = sImg('l3_oven', 'bk-oven'); ov.appendChild(oimg); const glow = mk('i', 'bk-glow', ov);
    pan.classList.add('inoven');
    const meter = mk('div', 'bk-meter', ov); const zone = mk('i', 'bk-zone', meter); const mark = mk('i', 'bk-mark', meter);
    const btn = mk('button', 'bk-take', ov, 'Take it out!');
    let t0 = performance.now(), raf = 0, k = 0, ok = false;
    const tick = () => { if (!stillOn(s) || ok) return; const t = (performance.now() - t0) / 1000; k = (1 - Math.cos(t * Math.PI / 3.2)) / 2; mark.style.left = (k * 100) + '%'; glow.style.opacity = 0.3 + k * 0.7; glow.style.filter = `hue-rotate(${-k * 25}deg)`; raf = requestAnimationFrame(tick); };
    const prev = s.stop; s.stop = () => { cancelAnimationFrame(raf); prev && prev(); };
    s.later(tick, 600);
    btn.onclick = () => {
      if (ok) return;
      if (k > 0.42 && k < 0.66) { ok = true; cancelAnimationFrame(raf); sfx('bell'); pan.classList.remove('inoven'); pan.classList.add('baked'); ov.classList.add('out'); s.later(() => ov.remove(), 500); done(sSyrup, 400); }
      else if (k <= 0.42) { boop(); s.say('Jo ende!', null, 'Not yet!'); }
      else { boop(); s.say('Shumë e pjekur! Edhe një herë.', null, 'Too dark! One more time.'); }
    };
  }
  // 7. syrup: hold the jug to pour
  function sSyrup() {
    intro('lu_syrup', 'n3_bak6'); const t = tool('l3_syrup', 'Hold!'); let amt = 0, pouring = false, raf = 0;
    const loop = () => { if (!stillOn(s)) return; if (pouring && amt < 1) { amt = Math.min(1, amt + 0.006); syrup.style.opacity = amt * 0.85; if (Math.random() < 0.08) tone(rnd(500, 700), 0.05, 'sine', 0.03); if (amt >= 1) { stopP(); tray.innerHTML = ''; finish(); return; } } raf = requestAnimationFrame(loop); };
    const startP = e => { e.preventDefault(); pouring = true; t.classList.add('pour'); stream.classList.add('on'); };
    const stopP = () => { pouring = false; t.classList.remove('pour'); stream.classList.remove('on'); };
    t.addEventListener('pointerdown', startP); t.addEventListener('pointerup', stopP); t.addEventListener('pointerleave', stopP); t.addEventListener('pointercancel', stopP);
    const prev = s.stop; s.stop = () => { cancelAnimationFrame(raf); prev && prev(); }; loop();
  }
  function finish() {
    step++; s.star(step); chime();
    const plate = mk('div', 'bk-plate', wrap); for (let i = 0; i < 3; i++) { const p = sImg('l3_baklava', 'bk-piece'); p.style.animationDelay = (i * 0.18) + 's'; plate.appendChild(p); }
    gsay(s, 'lu_done').then(() => { if (stillOn(s)) winStage('Baklava!', null, 2600); });
  }
  gsay(s, 'lu_hi').then(() => stillOn(s) && sButter());
}

/* ---------- ⚽ Dido Andrii: penalty kicks while the swing glue dries ---------- */
function stSoccer() {
  const s = stage({ title: 'Soccer with Grandpa Andrii', icon: 'l3_ball', accent: '#2c9a4a', accent2: '#1b6a30', bg: 'l3_soccer', steps: 5 });
  const o = l3Scene(s, 'l3_soccer', 'andrii'); const g = o.g;
  o.focus = { x: 688, y: 470, w: 760, h: 600 }; o.refit();
  const GL = 470, GR = 930, GT = 250, GB = 545, BALL0 = [688, 665];
  let alive = true, raf = 0, goals = 0, kicks = 0, lastSave = false, streak = 0, phase = 'intro', t0 = performance.now();
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); };
  const K = { x: 700, tx: 700, lean: 0, dive: 0, lift: 0 };
  const B = { x: BALL0[0], y: BALL0[1], sc: 1, rot: 0, fly: null };
  let aimT = 0, net = 0, flash = 0;
  const score = mk('div', 'sd-score l3-goals', o.hud); score.appendChild(sImg('l3_ball')); const scT = mk('b', '', score, '0 / 5');
  const aim = () => { const x = (GL + GR) / 2 + Math.sin(aimT * 1.7) * (GR - GL - 70) / 2, y = (GT + GB) / 2 + Math.sin(aimT * 1.13 + 1) * (GB - GT - 80) / 2; return [x, y]; };
  function kick() {
    if (phase !== 'aim') return; phase = 'fly'; kicks++;
    const [tx, ty] = aim(); sdThump();
    const dist = Math.abs(tx - K.x);
    let p = 0.42 + Math.min(0.45, dist / 380); if (lastSave || kicks <= 1) p = 1; if (streak >= 2) p -= 0.3;
    const goal = Math.random() < p;
    B.fly = { t: 0, x0: B.x, y0: B.y, tx, ty, goal };
    const dir = Math.sign(tx - K.x) || 1; K.tx = goal ? Math.max(GL + 20, Math.min(GR - 20, tx - dir * rnd(170, 230))) : tx; if (goal && Math.abs(K.tx - tx) < 150) K.tx = tx + (tx > 700 ? -190 : 190); K.dive = goal ? 0.7 : 1;
  }
  function land(goal) {
    phase = 'after';
    if (goal) {
      goals++; streak++; lastSave = false; net = 1; flash = 1; scT.textContent = `${goals} / 5`; score.classList.remove('bump'); void score.offsetWidth; score.classList.add('bump'); s.star(goals);
      chime(); sfx('sparkle'); confetti(16, ['⚽', '⭐', '🎉']); o.banner('GOAL!', goals === 5 ? null : `${goals} / 5`, 'gold');
      const line = goals === 5 ? 'an_done' : (goals % 2 ? 'an_goal1' : 'an_goal2');
      o.talk(line).then(() => { if (!alive) return; if (goals === 5) winStage('Soccer star!', null, 2600); else reset(); });
    } else {
      streak = 0; lastSave = true; sdBonk(); o.talk('an_save').then(() => alive && reset());
    }
  }
  function reset() { s.later(() => { B.x = BALL0[0]; B.y = BALL0[1]; B.sc = 1; B.fly = null; B.drop = 0; K.tx = 700; K.dive = 0; phase = 'aim'; }, 300); }
  o.H.down = () => kick();
  function draw(now) {
    if (!alive) return; const dt = 1 / 60;
    if (phase === 'aim') aimT += dt;
    // keeper: sways in goal, dives on a kick
    K.x += (K.tx - K.x) * (phase === 'fly' ? 0.16 * K.dive + 0.02 : 0.05);
    if (phase === 'aim') K.tx = 700 + Math.sin(now / 900) * 120;
    const diving = phase !== 'aim' && Math.abs(K.tx - 700) > 40 && K.dive;
    K.lean += ((diving ? Math.sign(K.tx - 700) * 0.75 * K.dive : 0) - K.lean) * 0.15; K.lift += ((diving ? 40 * K.dive : 0) - K.lift) * 0.15;
    // ball
    if (B.fly) {
      const f = B.fly; f.t = Math.min(1, f.t + dt / 0.55); const e = ease(f.t);
      B.x = f.x0 + (f.tx - f.x0) * e; B.y = f.y0 + (f.ty - f.y0) * e - Math.sin(f.t * Math.PI) * 90; B.sc = 1 - 0.55 * e; B.rot += 0.25;
      if (!f.goal && f.t > 0.82) { B.fly = null; B.drop = 1; B.vx = (B.x - K.x) * 0.05 + rnd(-3, 3); B.vy = -6; land(false); }
      else if (f.t >= 1) { B.fly = null; land(f.goal); }
    } else if (B.drop) { B.x += B.vx; B.y += B.vy; B.vy += 0.6; B.rot += 0.1; if (B.y > GB + 20) { B.y = GB + 20; B.vy *= -0.4; B.vx *= 0.8; } }
    net *= 0.94; flash *= 0.92;
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    // net bulge after a goal
    if (net > 0.02) { g.save(); g.globalAlpha = net * 0.6; g.strokeStyle = '#fff'; g.lineWidth = 3; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(B.x, B.y, 30 + i * 22 * (1 - net * 0.4), 20 + i * 14, 0, 0, Math.PI * 2); g.stroke(); } g.restore(); }
    // keeper shadow + keeper
    g.save(); g.fillStyle = 'rgba(0,40,0,.25)'; g.beginPath(); g.ellipse(K.x, GB + 8, 70, 14, 0, 0, Math.PI * 2); g.fill(); g.restore();
    drawSpr(g, o.IM.p_andrii_gk, K.x, GB + 6 - K.lift, 255, K.lean, 0.5, 1);
    // the ball behind the keeper's hands when saved, in front otherwise
    const bs = 92 * B.sc; g.save(); g.fillStyle = 'rgba(0,40,0,.22)'; g.beginPath(); g.ellipse(B.x, (B.fly ? B.fly.y0 + 42 + (GB + 12 - B.fly.y0 - 42) * ease(B.fly.t) : B.y + bs * 0.45), bs * 0.5, bs * 0.14, 0, 0, Math.PI * 2); g.fill(); g.restore();
    drawSpr(g, o.IM.l3_ball, B.x, B.y, bs, B.rot, 0.5, 0.5);
    // aim
    if (phase === 'aim') {
      const [ax, ay] = aim(); const pulse = 1 + Math.sin(now / 120) * 0.08;
      g.save(); g.setLineDash([10, 12]); g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(B.x, B.y - 30); g.quadraticCurveTo((B.x + ax) / 2, Math.min(B.y, ay) - 120, ax, ay); g.stroke(); g.setLineDash([]);
      g.lineWidth = 8; g.strokeStyle = '#ffd23f'; g.beginPath(); g.arc(ax, ay, 34 * pulse, 0, Math.PI * 2); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(ax - 50, ay); g.lineTo(ax + 50, ay); g.moveTo(ax, ay - 50); g.lineTo(ax, ay + 50); g.stroke(); g.restore();
    }
    if (flash > 0.02) { g.fillStyle = `rgba(255,255,220,${flash * 0.35})`; g.fillRect(0, 0, L3W, L3H); }
    raf = requestAnimationFrame(draw);
  }
  o.load(['p_andrii_gk', 'l3_ball']).then(() => {
    if (!alive) return; raf = requestAnimationFrame(draw);
    o.talk('an_hi').then(() => alive && o.coachSay('Tap to kick when the target is where you want!', 'n3_kick')).then(() => { if (!alive) return; phase = 'aim'; o.talk('an_kick'); });
  });
}

/* ---------- 🌳 Dido's new swing: tap at the top to swing higher ---------- */
function stSwing() {
  const s = stage({ title: "Grandpa's new swing", icon: 'l3_adrswing', accent: '#2f8fe0', accent2: '#1b5fa6', bg: 'l3_swing', steps: 5 });
  const o = l3Scene(s, 'l3_swing', 'andrii'); const g = o.g;
  o.focus = { x: 688, y: 420, w: 820, h: 700 }; o.refit();
  const PX = 688, PY = 128, LEN = 395, AMAX = 1.08;
  let alive = true, raf = 0, ph = 0, A = 0.12, got = 0, lastHigher = 0, goodPumps = 0, phase = 'intro', ring = 0, sparks = [];
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); };
  const STARS = [0.36, -0.5, 0.64, -0.78, 0.92];
  const seatAt = th => [PX + Math.sin(th) * LEN, PY + Math.cos(th) * LEN];
  function pump() {
    if (phase !== 'play') return;
    const peak = Math.abs(Math.sin(ph));
    if (peak > 0.78) {
      A = Math.min(AMAX, A + 0.1); goodPumps++; ring = 1; tone(520 + A * 500, 0.16, 'sine', 0.12); sdWhoosh();
      const [x, y] = seatAt(A * Math.sin(ph)); for (let i = 0; i < 8; i++) sparks.push({ x, y, vx: rnd(-4, 4), vy: rnd(-5, 1), t: 1 });
      if (goodPumps % 3 === 1 && performance.now() - lastHigher > 5000) { lastHigher = performance.now(); o.talk('an_higher'); }
    } else { A = Math.min(AMAX, A + 0.015); tone(300, 0.08, 'triangle', 0.05); }
  }
  o.H.down = () => pump();
  function frame(g2) {
    // A-frame swing set (wood) that Dido built
    const wood = (x1, y1, x2, y2, w) => { g2.strokeStyle = '#7a4a24'; g2.lineWidth = w + 6; g2.lineCap = 'round'; g2.beginPath(); g2.moveTo(x1, y1); g2.lineTo(x2, y2); g2.stroke(); g2.strokeStyle = '#b07a45'; g2.lineWidth = w; g2.beginPath(); g2.moveTo(x1, y1); g2.lineTo(x2, y2); g2.stroke(); };
    wood(300, 118, 210, 735, 26); wood(330, 118, 420, 735, 26); wood(1046, 118, 956, 735, 26); wood(1076, 118, 1166, 735, 26);
    wood(270, 118, 1106, 118, 34); wood(258, 470, 392, 470, 14); wood(1004, 470, 1138, 470, 14);
  }
  function draw(now) {
    if (!alive) return; const dt = 1 / 60;
    ph += dt * Math.PI * 2 / 2.7; A *= Math.exp(-dt * (phase === 'play' ? 0.035 : 0)); if (phase === 'push' && A < 0.3) A += dt * 0.05;
    const th = A * Math.sin(ph);
    // stars to collect, one at a time
    const ti = STARS[got]; if (phase === 'play' && ti !== undefined && Math.sign(th) === Math.sign(ti) && Math.abs(th) >= Math.abs(ti) - 0.03) {
      got++; s.star(got); sdCoin(); chime(); const [x, y] = seatAt(ti); for (let i = 0; i < 14; i++) sparks.push({ x, y: y - 120, vx: rnd(-6, 6), vy: rnd(-7, 2), t: 1, gold: 1 });
      if (got === STARS.length) { phase = 'end'; confetti(20, ['⭐', '🌟', '✨']); o.talk('an_swingdone').then(() => alive && winStage('Up to the sky!', null, 2600)); }
    }
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    frame(g);
    // next star
    if (ti !== undefined && phase !== 'intro') { const [sx, sy] = seatAt(ti); const p = 1 + Math.sin(now / 160) * 0.1; drawSpr(g, o.IM.ui_star, sx, sy - 150, 86 * p, Math.sin(now / 300) * 0.2, 0.5, 0.5); }
    // Dido standing by the swing
    drawSpr(g, o.IM.p_andrii, 1175, 750, 300, 0, 0.5, 1, -1);
    // ropes + Adrian (sprite pivots where its ropes meet the bar)
    const im = o.IM.l3_adrswing; if (im && im.naturalWidth) { const h = LEN / 0.86, w = h * im.naturalWidth / im.naturalHeight; g.save(); g.translate(PX, PY); g.rotate(-th + 0.2); g.drawImage(im, -w * 0.16, 0, w, h); g.restore(); }
    // "tap now" ring at the top of the swing
    const peak = Math.abs(Math.sin(ph)); if (phase === 'play' && peak > 0.78) { const [x, y] = seatAt(th); g.save(); g.globalAlpha = (peak - 0.78) / 0.22; g.strokeStyle = '#ffd23f'; g.lineWidth = 10; g.beginPath(); g.arc(x, y - 110, 120, 0, Math.PI * 2); g.stroke(); g.restore(); }
    if (ring > 0.02) { const [x, y] = seatAt(th); g.save(); g.globalAlpha = ring; g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.arc(x, y - 110, 120 + (1 - ring) * 90, 0, Math.PI * 2); g.stroke(); g.restore(); ring *= 0.9; }
    sparks = sparks.filter(p => (p.t -= dt * 1.4) > 0); sparks.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.25; g.fillStyle = p.gold ? `rgba(255,210,63,${p.t})` : `rgba(255,255,255,${p.t})`; g.beginPath(); g.arc(p.x, p.y, 7 * p.t + 2, 0, Math.PI * 2); g.fill(); });
    raf = requestAnimationFrame(draw);
  }
  o.load(['p_andrii', 'l3_adrswing', 'ui_star']).then(() => {
    if (!alive) return; phase = 'push'; raf = requestAnimationFrame(draw);
    o.talk('an_swing').then(() => alive && o.coachSay('Tap when the swing is way up high!', 'n3_swing')).then(() => { if (alive) phase = 'play'; });
  });
}

/* ---------- 🌱 Dido Andrii: plant three fruit trees (dig, hand him the tree he names, fill the hole, water) ---------- */
const PLANT_KINDS = { apple: ['an_papple', 'Яблунька', 'apple tree', '🍎'], cherry: ['an_pcherry', 'Вишенька', 'cherry tree', '🍒'], pear: ['an_ppear', 'Грушка', 'pear tree', '🍐'] };
function stPlant() {
  const s = stage({ title: 'Plant trees with Grandpa Andrii', icon: 'l3_tree_apple', accent: '#3d9a3f', accent2: '#256a2a', bg: 'l3_garden', steps: 3 });
  const o = l3Scene(s, 'l3_garden', 'andrii'); const g = o.g;
  o.focus = { x: 712, y: 430, w: 980, h: 660 }; o.refit();
  const SY = 592, XS = [430, 650, 870], DIG = 4, FILL = 3, WATER = 4, DIDO_X = 1092, SAP_H = 244;
  const KINDS = ['apple', 'cherry', 'pear'], order = shuffle(KINDS);
  const T = XS.map((x, i) => ({ x, kind: order[i], dig: 0, fill: 0, water: 0, sap: 0, sc: 1, grown: 0, pop: 0, hole: 0, mound: 0, pile: 0 }));
  let alive = true, raf = 0, cur = 0, phase = 'intro', tries = 0, cards = [], cardIn = 0, fly = null, parts = [], drops = [], dido = 0;
  const adr = { x: XS[0], dig: 0 }, can = { tilt: 0, show: 0 };
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); };
  const score = mk('div', 'sd-score l3-goals', o.hud); score.appendChild(sImg('l3_tree_apple')); const scT = mk('b', '', score, '0 / 3');
  // on short screens (a phone held sideways) the speech bubble would sit on the holes, so it steps aside once the line is said
  const tkEl = o.hud.querySelector('.l3-talk'); let talkN = 0;
  const talk = k => { dido = 1; const n = ++talkN, t0 = performance.now(), p = o.talk(k); p.then(() => s.later(() => { if (n === talkN && tkEl && o.scene.clientHeight < 520) tkEl.classList.remove('show'); }, Math.max(900, 2600 - (performance.now() - t0)))); return p; };
  // a line that always gets a moment on screen, even with the sound off
  const tell = k => Promise.all([talk(k), new Promise(r => s.later(r, 900))]);
  const dirt = (x, y, n, vx0, vx1, up) => { for (let i = 0; i < n; i++) parts.push({ x: x + rnd(-24, 24), y, vx: rnd(vx0, vx1), vy: -rnd(up * 0.5, up), t: 1, r: rnd(5, 10), c: pick(['#7b4a2d', '#5e3620', '#8d5a36']) }); };
  const sparkle = (x, y, n) => { for (let i = 0; i < n; i++) parts.push({ x: x + rnd(-70, 70), y: y + rnd(-110, 60), vx: rnd(-4, 4), vy: rnd(-6, 1), t: 1, r: rnd(4, 8), c: pick(['#ffd23f', '#ffffff', '#9be36b']), glow: 1 }); };
  const ask = () => { if (!alive || phase !== 'pick') return; if (!cards.length) { cards = shuffle(KINDS).map((kind, i) => ({ kind, x: XS[i], y: 300, sh: 0 })); cardIn = 0; sdWhoosh(); } talk(PLANT_KINDS[T[cur].kind][0]); };

  function dig(t) {
    t.dig++; adr.dig = 1; dirt(t.x, SY - 4, 9, 3, 9, 11); sdNoise(0.18, 520, 0.8, 0.18, 'lowpass', 160); tone(96 + t.dig * 14, 0.14, 'sine', 0.14);
    if (t.dig === 2 && cur === 0) talk('an_pdeep');
    if (t.dig < DIG) return;
    phase = 'pick'; tries = 0; cards = []; pop();
    if (cur === 0) o.coachSay('Tap the tree Grandpa asks for!', 'n3_ppick').then(ask); else s.later(ask, 350);
  }
  function choose(c) {
    const t = T[cur], K = PLANT_KINDS[t.kind];
    if (c.kind !== t.kind) {
      c.sh = 1; boop(); tries++;
      talk('an_pno').then(() => { if (alive && phase === 'pick') talk(K[0]); });
      return;
    }
    phase = 'plant'; sdCoin(); fly = { kind: c.kind, x0: c.x, y0: c.y + 104, t: 0 }; cards = cards.filter(k => k !== c);
    o.banner(K[1], K[2], 'gold', 1300);
  }
  function planted(t) {
    fly = null; t.sap = 1; cards = []; sdThump(); dirt(t.x, SY, 6, -5, 5, 7);
    phase = 'fill'; const first = cur === 0;
    talk('an_psoil').then(() => { if (alive && first && phase === 'fill') o.coachSay('Tap the soil to fill the hole!', 'n3_pfill'); });
  }
  function fill(t) {
    t.fill++; adr.dig = 1; dirt(t.x + 108, SY - 6, 8, -9, -3, 9); sdNoise(0.2, 700, 0.8, 0.16, 'lowpass', 220); tone(150 + t.fill * 20, 0.12, 'sine', 0.12);
    if (t.fill < FILL) return;
    phase = 'water'; pop(); const first = cur === 0;
    talk('an_pwater').then(() => { if (alive && first && phase === 'water') o.coachSay('Tap the watering can!', 'n3_pwater'); });
  }
  function pour(t) {
    if (can.tilt > 0.45) return; // one pour at a time
    t.water++; can.tilt = 1; sdNoise(0.55, 3200, 0.7, 0.07, 'highpass'); for (let i = 0; i < 4; i++) tone(rnd(900, 1500), 0.12, 'sine', 0.05, 0.1 + i * 0.09);
    for (let i = 0; i < 14; i++) drops.push({ x: t.x - 42 + rnd(-8, 8), y: SY - 286 + rnd(-6, 6), vx: rnd(0.8, 2.4), vy: rnd(1, 3), d: i * 0.03 });
    s.later(() => { if (alive) sparkle(t.x, SY - 150, 5); }, 380);
    if (t.water < WATER) return;
    phase = 'grow';
    s.later(() => {
      if (!alive) return; const K = PLANT_KINDS[t.kind], last = cur === T.length - 1;
      t.grown = 1; t.pop = 1; sparkle(t.x, SY - 150, 26); sdTinkle(); chime(); sfx('sparkle'); confetti(14, [K[3], '⭐', '🌿']);
      scT.textContent = `${cur + 1} / 3`; score.classList.remove('bump'); void score.offsetWidth; score.classList.add('bump'); s.star(cur + 1);
      tell(last ? 'an_pdone' : cur ? 'an_pgrow2' : 'an_pgrow1').then(() => {
        if (!alive) return;
        if (last) { phase = 'end'; winStage('A little orchard!', null, 2800); return; }
        cur++; phase = 'dig'; talk('an_pnext');
      });
    }, 750);
  }
  o.H.down = (x, y) => {
    const t = T[cur]; if (!t) return;
    const atSpot = Math.abs(x - t.x) < 170 && y > SY - 250;
    if (phase === 'dig') { if (atSpot) dig(t); }
    else if (phase === 'pick') {
      const c = cards.find(k => Math.abs(x - k.x) < 96 && Math.abs(y - k.y) < 126);
      if (c && cardIn > 0.6) choose(c); else if (x > DIDO_X - 110 && y > 340 && cards.length) talk(PLANT_KINDS[t.kind][0]); // tap Dido to hear it again
    }
    else if (phase === 'fill') { if (atSpot) fill(t); }
    else if (phase === 'water') { if (Math.abs(x - t.x + 40) < 230 && y > SY - 420) pour(t); }
  };

  const soil = (x, y, rx, ry, c, a0 = 0, a1 = Math.PI * 2) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, a0, a1); g.fill(); };
  const back = k => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
  function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function ring(x, y, rx, ry, now) { const p = 1 + Math.sin(now / 140) * 0.07; g.save(); g.strokeStyle = '#ffd23f'; g.lineWidth = 9; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 8; g.beginPath(); g.ellipse(x, y, rx * p, ry * p, 0, 0, Math.PI * 2); g.stroke(); g.restore(); }
  function pips(x, y, n, k) { for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + (i - (n - 1) / 2) * 30, y, 10, 0, Math.PI * 2); g.fillStyle = i < k ? '#ffd23f' : 'rgba(255,255,255,.75)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(60,35,20,.55)'; g.stroke(); } }

  function drawSpot(t, i, now) {
    const IM = o.IM;
    t.hole += (Math.min(1, t.dig / DIG) - t.hole) * 0.25; t.mound += (t.fill / FILL - t.mound) * 0.2;
    t.pile += (Math.min(1, t.dig / DIG) * (1 - t.fill / FILL) - t.pile) * 0.2; t.sc += ((1 + 0.1 * t.water) - t.sc) * 0.12;
    if (t.grown) {
      t.pop = Math.max(0, t.pop - 1 / 60 / 0.55); const k = 1 - t.pop;
      g.fillStyle = 'rgba(40,20,10,.28)'; g.beginPath(); g.ellipse(t.x, SY + 24, 104, 20, 0, 0, Math.PI * 2); g.fill();
      drawSpr(g, IM['l3_tree_' + t.kind], t.x, SY + 34, 292 * (0.35 + 0.65 * back(k)), Math.sin(now / 900 + i) * 0.012);
      return;
    }
    const d = t.hole, rx = 26 + 56 * d, ry = 8 + 18 * d;
    if (t.pile > 0.02) { const z = t.pile; soil(t.x + 112, SY + 14, 50 * z, 34 * z, '#7b4a2d', Math.PI, Math.PI * 2); soil(t.x + 100, SY + 8, 22 * z, 14 * z, '#8d5a36', Math.PI, Math.PI * 2); soil(t.x + 112, SY + 14, 50 * z, 8 * z, '#6a3e25'); }
    if (d > 0.02) { soil(t.x, SY, rx + 12, ry + 7, '#7b4a2d'); soil(t.x, SY + 2, rx, ry, '#2e1a10'); soil(t.x, SY + 6, rx * 0.8, ry * 0.62, '#1f110a'); }
    if (t.sap) {
      g.save(); g.beginPath(); g.rect(0, 0, L3W, SY + 2); g.moveTo(t.x + rx, SY + 2); g.ellipse(t.x, SY + 2, rx, ry, 0, 0, Math.PI); g.clip();
      drawSpr(g, IM['l3_sap_' + t.kind], t.x, SY + 40, SAP_H * t.sc, Math.sin(now / 500 + i) * 0.015 + can.tilt * 0.02 * (i === cur ? 1 : 0)); g.restore();
    }
    if (t.mound > 0.02) { const m = t.mound; soil(t.x, SY + 3, (rx + 4) * Math.min(1, m * 1.3), ry + 2, '#6a3e25'); soil(t.x, SY + 5, (rx + 14) * (0.5 + 0.5 * m), 30 * m, '#7b4a2d', Math.PI, Math.PI * 2); soil(t.x - 16, SY - 2, 26 * m, 13 * m, '#8d5a36', Math.PI, Math.PI * 2); soil(t.x, SY + 5, (rx + 14) * (0.5 + 0.5 * m), 9 * m, '#6a3e25'); }
  }
  function draw(now) {
    if (!alive) return; const dt = 1 / 60, IM = o.IM, t = T[cur];
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    T.forEach((q, i) => drawSpot(q, i, now));
    // where to tap next
    if (t && phase === 'dig') { ring(t.x, SY + 2, 104, 40, now); pips(t.x, SY + 78, DIG, t.dig); }
    if (t && phase === 'fill') { ring(t.x + 20, SY + 2, 150, 46, now); pips(t.x, SY + 78, FILL, t.fill); }
    // Adrian kneels by the hole he is working on (the spade tip is the pivot)
    adr.x += (XS[cur] - adr.x) * 0.08; adr.dig = Math.max(0, adr.dig - dt / 0.3);
    const sw = Math.sin(adr.dig * Math.PI);
    g.fillStyle = 'rgba(40,20,10,.25)'; g.beginPath(); g.ellipse(adr.x - 108, SY + 26, 70, 13, 0, 0, Math.PI * 2); g.fill();
    drawSpr(g, IM.l3_adrdig, adr.x - 92, SY + 26 - sw * 16, 218, -sw * 0.16, 0.56, 0.99);
    // Dido with his spade
    dido = Math.max(0, dido - dt / 0.5);
    g.fillStyle = 'rgba(0,40,0,.25)'; g.beginPath(); g.ellipse(DIDO_X, 744, 96, 16, 0, 0, Math.PI * 2); g.fill();
    drawSpr(g, IM.p_andrii_spade, DIDO_X, 748 - Math.sin(dido * Math.PI) * 14, 392, Math.sin(now / 700) * 0.01);
    // watering can + water
    can.show += ((phase === 'water' || (phase === 'grow' && t && !t.grown) ? 1 : 0) - can.show) * 0.18; can.tilt = Math.max(0, can.tilt - dt / 0.85);
    if (t && can.show > 0.03) {
      const cx = t.x - 118, cy = SY - 312 + Math.sin(now / 300) * 6 + (1 - can.show) * -60, tilt = Math.min(1, can.tilt * 2.2) * Math.min(1, (1 - can.tilt) * 6 + 0.2);
      g.save(); g.globalAlpha = can.show; const halo = g.createRadialGradient(cx, cy, 20, cx, cy, 118); halo.addColorStop(0, 'rgba(255,255,255,.85)'); halo.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, 118, 0, Math.PI * 2); g.fill();
      drawSpr(g, IM.wcan, cx, cy, 128, 0.12 + tilt * 0.5, 0.5, 0.5); g.restore();
      if (phase === 'water' && can.tilt < 0.05) { ring(cx, cy, 92, 82, now); pips(t.x, SY + 78, WATER, t.water); }
    }
    drops = drops.filter(p => p.y < SY - 6); drops.forEach(p => { if ((p.d -= dt) > 0) return; p.x += p.vx; p.y += p.vy; p.vy += 0.55; g.fillStyle = 'rgba(120,200,255,.92)'; g.beginPath(); g.ellipse(p.x, p.y, 5, 9, -0.2, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(p.x - 1.5, p.y - 3, 1.8, 0, Math.PI * 2); g.fill(); });
    // the three saplings to choose from
    if (cards.length) {
      cardIn = Math.min(1, cardIn + dt / 0.35); const e = back(cardIn);
      cards.forEach((c, i) => {
        c.sh = Math.max(0, c.sh - dt / 0.45); const bob = Math.sin(now / 420 + i * 1.7) * 6, x = c.x + Math.sin(c.sh * Math.PI * 5) * 14 * c.sh, y = c.y + bob + (1 - e) * -40;
        g.save(); g.globalAlpha = Math.min(1, cardIn * 1.6); g.translate(x, y); g.scale(0.88 * (0.6 + 0.4 * e), 0.88 * (0.6 + 0.4 * e));
        g.shadowColor = 'rgba(30,60,20,.35)'; g.shadowBlur = 18; g.shadowOffsetY = 8; g.fillStyle = '#fffdf6'; rr(-96, -132, 192, 264, 30); g.fill();
        g.shadowColor = 'transparent'; g.lineWidth = 7; g.strokeStyle = tries >= 2 && t && c.kind === t.kind ? '#ffd23f' : c.sh > 0 ? '#e8423a' : '#bfe3a8'; g.stroke();
        if (tries >= 2 && t && c.kind === t.kind) { g.globalAlpha = 0.5 + 0.5 * Math.sin(now / 130); g.lineWidth = 12; g.strokeStyle = '#ffd23f'; rr(-106, -142, 212, 284, 36); g.stroke(); g.globalAlpha = 1; }
        drawSpr(g, IM['l3_sap_' + c.kind], 0, 118, 232); g.restore();
      });
    }
    if (fly) {
      const f = fly, q = T[cur]; f.t = Math.min(1, f.t + dt / 0.6); const e = ease(f.t);
      drawSpr(g, IM['l3_sap_' + f.kind], f.x0 + (q.x - f.x0) * e, f.y0 + (SY + 40 - f.y0) * e - Math.sin(f.t * Math.PI) * 70, 204 + (SAP_H - 204) * e, Math.sin(f.t * Math.PI) * -0.12);
      if (f.t >= 1) planted(q);
    }
    parts = parts.filter(p => (p.t -= dt * (p.glow ? 1.3 : 1.7)) > 0); parts.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += p.glow ? 0.2 : 0.7; g.globalAlpha = Math.min(1, p.t * 1.6); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r * (p.glow ? p.t : 1), 0, Math.PI * 2); g.fill(); }); g.globalAlpha = 1;
    raf = requestAnimationFrame(draw);
  }
  o.load(['l3_sap_apple', 'l3_sap_cherry', 'l3_sap_pear', 'l3_tree_apple', 'l3_tree_cherry', 'l3_tree_pear', 'p_andrii_spade', 'l3_adrdig', 'wcan']).then(() => {
    if (!alive) return; raf = requestAnimationFrame(draw);
    tell('an_phi').then(() => { if (!alive) return; phase = 'dig'; return o.coachSay('Tap the ground to dig a hole!', 'n3_pdig'); }).then(() => { if (alive && phase === 'dig' && cur === 0 && T[0].dig < 2) talk('an_pdig'); });
  });
}

/* ---------- 🎨 Cousin Daniela (speaks Albanian): the color lab — color wheel, in-between colors, light & dark, paint a picture, opposites ---------- */
// paint mixes like real paint (red-yellow-blue), not like light: drops of r/y/b/white/black -> [R,G,B]
const CL_RYB = [[1, 1, 1], [0.93, 0.23, 0.23], [1, 0.85, 0.18], [0.16, 0.43, 0.88], [1, 0.54, 0.12], [0.54, 0.25, 0.82], [0.18, 0.69, 0.29], [0.35, 0.23, 0.13]]; // white, R, Y, B, R+Y, R+B, Y+B, mud
const clFull = p => Object.assign({ r: 0, y: 0, b: 0, w: 0, k: 0 }, p);
const clTotal = p => p.r + p.y + p.b + p.w + p.k;
function clMix(p) {
  const m = Math.max(p.r, p.y, p.b), tot = clTotal(p); if (!tot) return null;
  const L = (a, b, t) => a + (b - a) * t, C = CL_RYB; let c = [1, 1, 1];
  if (m) { const r = p.r / m, y = p.y / m, b = p.b / m; c = [0, 1, 2].map(i => L(L(L(C[0][i], C[1][i], r), L(C[2][i], C[4][i], r), y), L(L(C[3][i], C[5][i], r), L(C[6][i], C[7][i], r), y), b)); }
  const hue = p.r + p.y + p.b, wt = hue + p.w ? p.w / (hue + p.w) : 0, dk = 1 - 0.8 * p.k / tot;
  return c.map(v => Math.round(L(v, 1, wt) * dk * 255));
}
const clMatch = (a, b) => !a || !b ? 0 : Math.max(0, 1 - Math.sqrt(2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2) / 765 * 2.4);
const clCss = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clShade = (c, k) => c.map(v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))));
Object.assign(L3TXT, {
  da_hi: ['Hej Adrian! Eja të përziejmë ngjyrat!', "Hey Adrian! Come, let's mix colors!"],
  da_wheel: ['Ky është rrethi i ngjyrave. Përziej dy ngjyra!', 'This is the color wheel. Mix two colors!'],
  da_orange: ['E kuqja dhe e verdha bëjnë portokalli!', 'Red and yellow make orange!'],
  da_green: ['E verdha dhe bluja bëjnë jeshile!', 'Yellow and blue make green!'],
  da_purple: ['E kuqja dhe bluja bëjnë vjollcë!', 'Red and blue make purple!'],
  da_between: ['Tani ngjyrat në mes: dy pika nga njëra, një nga tjetra.', 'Now the in-between colors: two drops of one, one of the other.'],
  da_light: ['Shto të bardhë për ta zbardhur, të zezë për ta errësuar.', 'Add white to make it lighter, black to make it darker.'],
  da_paint: ['Tani pikturojmë! Gjej ngjyrën e duhur.', 'Now we paint! Find the right color.'],
  da_pop: ['Ngjyrat e kundërta shkëlqejnë bashkë. Cila e bën yllin të shkëlqejë?', 'Opposite colors shine together. Which one makes the star pop?'],
  da_yes1: ['Bravo!', 'Bravo!'], da_yes2: ['Shumë bukur!', 'So pretty!'], da_yes3: ['Të lumtë!', 'Well done!'],
  da_no: ['Gati! Provo përsëri.', 'Almost! Try again.'], da_wash: ['E lajmë tasin dhe provojmë prapë.', "Let's wash the bowl and try again."],
  da_done: ['Je artist i vërtetë, Adrian!', 'You are a real artist, Adrian!'], da_greet: ['Hej, kushëri!', 'Hey, cousin!'],
});
// styles for the three cousin games live here (keeps index.html untouched)
function l3xStyle() {
  if (document.getElementById('l3x-css')) return; const st = document.createElement('style'); st.id = 'l3x-css';
  st.textContent = `.clmode .l3-talk{left:auto;right:12px;bottom:auto;top:76px;flex-direction:row-reverse;align-items:flex-start;max-width:min(370px,62vw)}
.clmode .l3-talk>img{width:clamp(54px,7vw,76px);height:clamp(54px,7vw,76px)}
@media (orientation:portrait){.clmode .l3-talk{top:auto;bottom:12px;max-width:92vw;align-items:flex-end}}
.trmode .l3-talk,.spmode .l3-talk{max-width:min(420px,70vw)}
@media (orientation:landscape) and (max-height:520px){.spmode .l3-talk{flex-direction:column;align-items:flex-start;max-width:22vw;bottom:8px;gap:4px}.spmode .l3-talk>img{width:48px;height:48px}.spmode .l3-tb b{font-size:13px}.spmode .sd-coach{top:auto;bottom:8px}}`;
  document.head.appendChild(st);
}
function stColorLab() {
  const s = stage({ title: "Daniela's Color Lab", icon: 'l3_brush', accent: '#d9479b', accent2: '#8f2a6a', bg: 'l3_studio', steps: 5 });
  const o = l3Scene(s, 'l3_studio', 'daniela'); const g = o.g; l3xStyle(); s.m.classList.add('clmode');
  o.focus = { x: 716, y: 400, w: 824, h: 740 }; o.refit();
  let alive = true, raf = 0, T = 0, lastT = performance.now();
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); };
  const BX = 372, BY = 84, BW = 496, BH = 440, CX = BX + BW / 2, CY = BY + BH / 2, IX = BX + 18, IY = BY + 18, IW = BW - 36, IH = BH - 36;
  const BOWL = [990, 584], TGT = [990, 392], WASH = [990, 706];
  const W12 = [{ r: 1 }, { r: 2, y: 1 }, { r: 1, y: 1 }, { r: 1, y: 2 }, { y: 1 }, { y: 2, b: 1 }, { y: 1, b: 1 }, { y: 1, b: 2 }, { b: 1 }, { b: 2, r: 1 }, { b: 1, r: 1 }, { r: 2, b: 1 }].map(clFull);
  const WC = W12.map(clMix);
  const POTS = [['r', 'RED', WC[0]], ['y', 'YELLOW', WC[4]], ['b', 'BLUE', WC[8]], ['w', 'WHITE', [250, 250, 250]], ['k', 'BLACK', [38, 38, 46]]].map(([k, n, c], i) => ({ k, n, c, x: 414 + i * 104, y: 668, pop: 0 }));
  const LAD = [[{ r: 1, w: 2 }, { r: 1, w: 1 }, { r: 1 }, { r: 2, k: 1 }, { r: 1, k: 1 }], [{ b: 1, w: 2 }, { b: 1, w: 1 }, { b: 1 }, { b: 2, k: 1 }, { b: 1, k: 1 }], [{ y: 1, b: 1, w: 4 }, { y: 1, b: 1, w: 2 }, { y: 1, b: 1 }, { y: 1, b: 1, k: 1 }, { y: 1, b: 1, k: 2 }]].map(col => col.map(p => clMix(clFull(p))));
  const HZ = IY + IH * 0.62;
  const REG = {
    sky: { c: [CX, IY + 120], R: 330, path: () => { g.rect(IX, IY, IW, HZ - IY); } },
    mtn: { c: [IX + 190, HZ - 60], R: 260, path: () => { g.moveTo(IX, HZ); g.lineTo(IX, HZ - 40); g.lineTo(IX + 92, HZ - 152); g.lineTo(IX + 168, HZ - 74); g.lineTo(IX + 252, HZ - 196); g.lineTo(IX + 372, HZ); g.closePath(); } },
    sea: { c: [CX, HZ + 60], R: 320, path: () => { g.rect(IX, HZ, IW, IY + IH - HZ); } },
    hill: { c: [IX + 300, IY + IH - 30], R: 360, path: () => { const b = IY + IH; g.moveTo(IX, b); g.lineTo(IX, b - 74); g.quadraticCurveTo(IX + 150, b - 128, IX + 290, b - 62); g.quadraticCurveTo(IX + 380, b - 26, IX + IW, b - 84); g.lineTo(IX + IW, b); g.closePath(); [[0, 150, 46], [0, 118, 38], [0, 88, 30]].forEach(([, h, w]) => { g.moveTo(IX + 96 - w, b - h + 34); g.lineTo(IX + 96, b - h - 30); g.lineTo(IX + 96 + w, b - h + 34); g.closePath(); }); } },
  };
  const ROUNDS = [
    { say: 'da_wheel', coach: ['Tap two paints to mix a new color!', 'n3_c1'], pots: 3, tasks: [{ rec: W12[2], w: 2, name: 'ORANGE', eq: 'RED + YELLOW', vo: 'da_orange' }, { rec: W12[6], w: 6, name: 'GREEN', eq: 'YELLOW + BLUE', vo: 'da_green' }, { rec: W12[10], w: 10, name: 'PURPLE', eq: 'RED + BLUE', vo: 'da_purple' }] },
    { say: 'da_between', coach: ['Two drops of one color, one drop of the other!', 'n3_c2'], pots: 3, tasks: [{ rec: W12[3], w: 3, name: 'AMBER', eq: '2 YELLOW + 1 RED' }, { rec: W12[7], w: 7, name: 'TEAL', eq: '2 BLUE + 1 YELLOW' }, { rec: W12[11], w: 11, name: 'MAGENTA', eq: '2 RED + 1 BLUE' }] },
    { say: 'da_light', coach: ['Add white to go lighter, or black to go darker!', 'n3_c3'], pots: 5, tasks: [{ rec: { r: 1, w: 2 }, lad: [0, 0], name: 'PINK', eq: 'RED + 2 WHITE' }, { rec: { b: 1, w: 1 }, lad: [1, 1], name: 'SKY BLUE', eq: 'BLUE + WHITE' }, { rec: { y: 1, b: 1, k: 1 }, lad: [2, 3], name: 'FOREST GREEN', eq: 'YELLOW + BLUE + BLACK' }] },
    { say: 'da_paint', coach: ['Mix the color you see, and paint the picture!', 'n3_c4'], pots: 5, tasks: [{ rec: { r: 1, y: 1, w: 2 }, reg: 'sky', name: 'SUNSET PEACH', eq: 'RED + YELLOW + 2 WHITE' }, { rec: { r: 1, b: 1, w: 1 }, reg: 'mtn', name: 'LAVENDER', eq: 'RED + BLUE + WHITE' }, { rec: { b: 2, y: 1, w: 1 }, reg: 'sea', name: 'SEA TEAL', eq: '2 BLUE + YELLOW + WHITE' }, { rec: { y: 1, b: 1, k: 1 }, reg: 'hill', name: 'PINE GREEN', eq: 'YELLOW + BLUE + BLACK' }] },
    { say: 'da_pop', coach: ['Tap the color that makes the star pop!', 'n3_c5'], quiz: true, tasks: [{ star: 0, opts: [2, 6, 10], ok: 6, name: 'RED + GREEN', eq: 'OPPOSITES POP!' }, { star: 8, opts: [10, 2, 6], ok: 2, name: 'BLUE + ORANGE', eq: 'OPPOSITES POP!' }, { star: 4, opts: [6, 10, 2], ok: 10, name: 'YELLOW + PURPLE', eq: 'OPPOSITES POP!' }] },
  ];
  ROUNDS.forEach(R => R.tasks.forEach(t => { if (t.rec) { t.rec = clFull(t.rec); t.tc = clMix(t.rec); t.need = clTotal(t.rec); } }));
  const wheel = W12.map((_, i) => i % 4 === 0 ? 1 : 0), ladDone = {}, regF = { sky: 0, mtn: 0, sea: 0, hill: 0 }, regC = {};
  let round = -1, task = 0, lock = true, mix = clFull({}), bowlC = null, bowlA = 0, fails = 0, hint = false, idle = 0, match = 0, shake = 0, talkT = 0, washP = 0, quizBad = {}, quizOk = -1, quizPop = 0;
  const drops = [], sparks = [], fly = [];
  const cur = () => ROUNDS[round] && ROUNDS[round].tasks[task];
  const tell = k => { talkT = T + 1.6; return o.talk(k); };
  const beat = (p, ms) => Promise.all([p, new Promise(r => s.later(r, ms))]);
  const spark = (x, y, c, n = 14) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(80, 300); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t: 0, c, r: rnd(4, 9) }); } };
  function wash(quiet) { mix = clFull({}); washP = 1; match = 0; if (!quiet) sdNoise(0.5, 1800, 0.6, 0.12, 'bandpass', 500); }
  function startRound(r) {
    round = r; task = 0; lock = true; fails = 0; hint = false; wash(true);
    const R = ROUNDS[r];
    beat(tell(R.say), 900).then(() => { if (!alive) return; lock = false; idle = 0; return o.coachSay(...R.coach); });
  }
  function nextTask() {
    if (!alive) return; const R = ROUNDS[round]; task++; fails = 0; hint = false; idle = 0; quizBad = {}; quizOk = -1;
    if (task < R.tasks.length) { wash(true); lock = false; return; }
    s.star(round + 1); sdTinkle();
    if (round === 1) [1, 5, 9].forEach((w, i) => s.later(() => { wheel[w] = 0.01; tone(660 + i * 110, 0.3, 'sine', 0.14); }, 250 + i * 260));
    if (round === ROUNDS.length - 1) { lock = true; confetti(30, ['🎨', '⭐', '💖', '✨']); beat(tell('da_done'), 1500).then(() => { if (alive) winStage('You are a real artist!', null, 3000); }); return; }
    lock = true; s.later(() => startRound(round + 1), round === 1 ? 1500 : 900);
  }
  function success() {
    const tk = cur(); lock = true; chime(); spark(BOWL[0], BOWL[1] - 20, clCss(tk.tc)); o.banner(tk.name, tk.eq, 'gold', 1500);
    let to = TGT; if (tk.w != null) { const a = (tk.w * 30 - 90) * Math.PI / 180; to = [CX + Math.cos(a) * 130, CY + Math.sin(a) * 130]; } else if (tk.lad) to = [IX + 117 + tk.lad[0] * 150, IY + 67 + tk.lad[1] * 72]; else if (tk.reg) to = REG[tk.reg].c;
    fly.push({ x0: BOWL[0], y0: BOWL[1] - 20, x1: to[0], y1: to[1], t: 0, c: tk.tc, done: () => { if (tk.w != null) wheel[tk.w] = 0.01; else if (tk.lad) ladDone[tk.lad.join()] = 0.01; else if (tk.reg) { regC[tk.reg] = tk.tc; regF[tk.reg] = 0.01; } sdWhoosh(); spark(to[0], to[1], clCss(tk.tc), 10); } });
    beat(tell(tk.vo || pick(['da_yes1', 'da_yes2', 'da_yes3'])), 1700).then(nextTask);
  }
  function landed() {
    const tk = cur(); if (!tk || !tk.rec) return; match = clMatch(clMix(mix), tk.tc);
    if (match >= 0.9) return success();
    if (clTotal(mix) >= tk.need) {
      lock = true; fails++; hint = true; shake = 1; boop();
      beat(tell(fails % 2 ? 'da_no' : 'da_wash'), 1100).then(() => { if (!alive) return; wash(); s.later(() => { lock = false; idle = 0; }, 450); });
    }
  }
  function addDrop(p) {
    if (lock || drops.length > 1) return; idle = 0; p.pop = 1; pop();
    drops.push({ p, t: 0 });
  }
  o.H.down = (x, y) => {
    ac(); const R = ROUNDS[round]; if (!R || lock) return;
    if (R.quiz) {
      const tk = cur(); for (let i = 0; i < 3; i++) { const cx = CX - 160 + i * 160, cy = BY + 330; if (Math.abs(x - cx) < 72 && Math.abs(y - cy) < 100) {
        if (tk.opts[i] === tk.ok) { quizOk = i; quizPop = 0.01; lock = true; chime(); spark(cx, cy, clCss(WC[tk.ok]), 22); spark(CX, BY + 120, clCss(WC[tk.star]), 16); o.banner(tk.name, tk.eq, 'gold', 1400); beat(tell(pick(['da_yes1', 'da_yes2', 'da_yes3'])), 1700).then(nextTask); }
        else if (!quizBad[i]) { quizBad[i] = 1; shake = 1; boop(); tell('da_no'); }
        return; } }
      return;
    }
    if (Math.hypot(x - WASH[0], y - WASH[1]) < 64 && clTotal(mix)) { wash(); return; }
    for (let i = 0; i < R.pots; i++) { const p = POTS[i]; if (Math.hypot(x - p.x, y - p.y + 20) < 58) { addDrop(p); return; } }
  };
  s.dbg = () => ({ round, task, lock, mix });
  /* ---- drawing ---- */
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const starPath = (x, y, R, r, rot = -Math.PI / 2) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5, q = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };
  const label = (t, x, y, px, col = '#5b4636', al = 'center') => { g.font = `800 ${px}px "Baloo 2",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, x, y); };
  function board() {
    g.save(); g.shadowColor = 'rgba(60,30,0,.35)'; g.shadowBlur = 26; g.shadowOffsetY = 12; rr(BX - 12, BY - 12, BW + 24, BH + 24, 18); g.fillStyle = '#c58f55'; g.fill(); g.restore();
    rr(BX - 12, BY - 12, BW + 24, BH + 24, 18); g.lineWidth = 4; g.strokeStyle = '#9a6a38'; g.stroke();
    rr(BX, BY, BW, BH, 8); g.fillStyle = '#fffdf8'; g.fill();
  }
  function drawWheel() {
    const tk = cur(), R1 = 196, R0 = 64;
    for (let i = 0; i < 12; i++) {
      const a0 = (i * 30 - 105) * Math.PI / 180, a1 = a0 + Math.PI / 6, f = wheel[i], big = i % 2 === 0, ro = big ? R1 : R1 - 34;
      if (!big && round < 1) continue;
      g.beginPath(); g.arc(CX, CY, ro, a0, a1); g.arc(CX, CY, R0, a1, a0, true); g.closePath();
      if (f) { const k = 0.6 + 0.4 * ease(Math.min(1, f)); g.save(); g.translate(CX, CY); g.scale(k, k); g.translate(-CX, -CY); g.beginPath(); g.arc(CX, CY, ro, a0, a1); g.arc(CX, CY, R0, a1, a0, true); g.closePath(); g.fillStyle = clCss(WC[i]); g.fill(); g.lineWidth = 4; g.strokeStyle = '#fffdf8'; g.stroke(); g.restore(); }
      else { const on = tk && tk.w === i && !lock; g.fillStyle = on ? `rgba(255,214,90,${0.35 + 0.25 * Math.sin(T * 6)})` : '#efe9df'; g.fill(); g.setLineDash([8, 7]); g.lineWidth = 3; g.strokeStyle = on ? '#e9a400' : '#cfc6b8'; g.stroke(); g.setLineDash([]); const am = (a0 + a1) / 2, rm = (ro + R0) / 2; label('?', CX + Math.cos(am) * rm, CY + Math.sin(am) * rm + 2, big ? 44 : 30, on ? '#c98a00' : '#c2b8a8'); }
    }
    g.beginPath(); g.arc(CX, CY, R0 - 8, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#e6dccd'; g.stroke();
    label('COLOR', CX, CY - 12, 20, '#b79d7c'); label('WHEEL', CX, CY + 12, 20, '#b79d7c');
  }
  function drawLadder() {
    const tk = cur(), names = ['RED', 'BLUE', 'GREEN'];
    label('LIGHT', IX + 4, IY + 67, 15, '#b79d7c', 'left'); label('DARK', IX + 4, IY + 67 + 4 * 72, 15, '#b79d7c', 'left');
    for (let c = 0; c < 3; c++) {
      label(names[c], IX + 117 + c * 150, IY + 18, 20, '#8a6f55');
      for (let r = 0; r < 5; r++) {
        const x = IX + 62 + c * 150, y = IY + 36 + r * 72, key = c + ',' + r, isT = ROUNDS[2].tasks.some(t => t.lad.join() === key), f = ladDone[key];
        rr(x, y, 110, 62, 12);
        if (!isT || f) { g.save(); if (f) { const k = 0.7 + 0.3 * ease(Math.min(1, f)); g.translate(x + 55, y + 31); g.scale(k, k); g.translate(-x - 55, -y - 31); rr(x, y, 110, 62, 12); } g.fillStyle = clCss(LAD[c][r]); g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.12)'; g.stroke(); g.restore(); }
        else { const on = round === 2 && tk && tk.lad && tk.lad.join() === key && !lock; g.fillStyle = on ? `rgba(255,214,90,${0.35 + 0.25 * Math.sin(T * 6)})` : '#f1ebe1'; g.fill(); g.setLineDash([8, 7]); g.lineWidth = 3; g.strokeStyle = on ? '#e9a400' : '#cfc6b8'; g.stroke(); g.setLineDash([]); label('?', x + 55, y + 33, 34, on ? '#c98a00' : '#c2b8a8'); }
      }
    }
  }
  function drawPicture() {
    const tk = cur();
    g.save(); rr(IX, IY, IW, IH, 6); g.clip();
    const reg = k => {
      const f = regF[k], R = REG[k]; g.beginPath(); R.path(); g.fillStyle = '#fff'; g.fill();
      if (f) { g.save(); g.clip(); g.beginPath(); g.arc(R.c[0], R.c[1], R.R * ease(Math.min(1, f)) * 1.5, 0, 7); g.fillStyle = clCss(regC[k]); g.fill(); g.restore(); }
      g.beginPath(); R.path(); g.lineWidth = 3.5; g.lineJoin = 'round'; const on = round === 3 && tk && tk.reg === k && !lock;
      if (on) { g.strokeStyle = '#e9a400'; g.setLineDash([12, 9]); g.lineDashOffset = -T * 30; g.lineWidth = 6; } else g.strokeStyle = f ? clCss(clShade(regC[k], -0.3)) : '#b9b2a6';
      g.stroke(); g.setLineDash([]);
    };
    reg('sky');
    if (regF.sky >= 1) { g.fillStyle = 'rgba(255,255,255,.75)'; [[IX + 60, IY + 60, 1], [IX + 330, IY + 96, 0.8]].forEach(([x, y, k]) => { g.beginPath(); g.arc(x, y, 20 * k, 0, 7); g.arc(x + 26 * k, y - 8 * k, 26 * k, 0, 7); g.arc(x + 56 * k, y, 20 * k, 0, 7); g.fill(); }); }
    g.save(); g.beginPath(); g.rect(IX, IY, IW, HZ - IY); g.clip(); g.beginPath(); g.arc(IX + IW * 0.74, HZ, 50, 0, 7); g.fillStyle = '#ffd92e'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#e0a800'; g.stroke(); g.restore();
    reg('mtn'); reg('sea');
    if (regF.sea >= 1) { g.strokeStyle = 'rgba(255,240,170,.8)'; g.lineWidth = 4; g.lineCap = 'round'; [[0, 46], [16, 30], [32, 18]].forEach(([dy, w]) => { g.beginPath(); g.moveTo(IX + IW * 0.74 - w, HZ + 14 + dy); g.lineTo(IX + IW * 0.74 + w, HZ + 14 + dy); g.stroke(); }); }
    reg('hill');
    g.restore();
  }
  function drawQuiz() {
    const tk = cur(); if (!tk) return; const sc = WC[tk.star];
    label('WHICH COLOR MAKES THE STAR POP?', CX, BY + 34, 21, '#8a6f55');
    const pk = quizOk >= 0 ? 1 + 0.25 * Math.sin(Math.min(1, quizPop) * Math.PI) : 1 + 0.03 * Math.sin(T * 3);
    if (quizOk >= 0) { g.beginPath(); g.arc(CX, BY + 132, 84 * ease(Math.min(1, quizPop)), 0, 7); g.fillStyle = clCss(WC[tk.ok]); g.fill(); }
    starPath(CX, BY + 132, 66 * pk, 30 * pk); g.fillStyle = clCss(sc); g.fill(); g.lineWidth = 4; g.strokeStyle = clCss(clShade(sc, -0.25)); g.lineJoin = 'round'; g.stroke();
    for (let i = 0; i < 3; i++) {
      const cx = CX - 160 + i * 160 + (quizBad[i] && shake ? Math.sin(T * 50) * 6 * shake : 0), cy = BY + 330, c = WC[tk.opts[i]], ok = quizOk === i, k = ok ? 1.08 : 1;
      g.save(); g.translate(cx, cy); g.scale(k, k); g.globalAlpha = quizBad[i] ? 0.3 : 1;
      g.shadowColor = 'rgba(0,0,0,.22)'; g.shadowBlur = 12; g.shadowOffsetY = 6; rr(-66, -94, 132, 188, 18); g.fillStyle = clCss(c); g.fill(); g.shadowColor = 'transparent';
      g.lineWidth = ok ? 7 : 4; g.strokeStyle = ok ? '#ffd23f' : '#fff'; g.stroke();
      starPath(0, 0, 42, 19); g.fillStyle = clCss(sc); g.fill(); g.restore();
    }
  }
  function pot(p, on) {
    const k = 1 + 0.16 * Math.sin(p.pop * Math.PI), x = p.x, y = p.y;
    g.save(); g.translate(x, y); g.scale(k, k);
    if (on) { g.beginPath(); g.arc(0, -22, 62 + 4 * Math.sin(T * 6), 0, 7); g.fillStyle = 'rgba(255,214,90,.45)'; g.fill(); }
    g.beginPath(); g.ellipse(0, 26, 44, 12, 0, 0, 7); g.fillStyle = 'rgba(70,40,10,.22)'; g.fill();
    rr(-40, -44, 80, 70, 14); g.fillStyle = clCss(p.c); g.fill(); g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.28)'; rr(-30, -36, 12, 52, 6); g.fill();
    g.beginPath(); g.ellipse(0, -44, 42, 13, 0, 0, 7); g.fillStyle = clCss(clShade(p.c, p.k === 'k' ? 0.18 : -0.12)); g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.ellipse(-12, -47, 12, 4, -0.2, 0, 7); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill();
    g.restore();
    label(p.n, x, y + 56, 19, '#5b4636');
  }
  function bowl() {
    const [bx, by] = BOWL, sx = shake ? Math.sin(T * 60) * 9 * shake : 0, tk = cur();
    g.save(); g.translate(bx + sx, by);
    g.beginPath(); g.ellipse(0, 44, 104, 22, 0, 0, 7); g.fillStyle = 'rgba(70,40,10,.25)'; g.fill();
    g.beginPath(); g.moveTo(-108, -8); g.quadraticCurveTo(-96, 62, 0, 62); g.quadraticCurveTo(96, 62, 108, -8); g.closePath(); g.fillStyle = '#e9eef5'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#c3cedb'; g.stroke();
    g.beginPath(); g.ellipse(0, -8, 108, 40, 0, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#c3cedb'; g.stroke();
    g.beginPath(); g.ellipse(0, -6, 92, 31, 0, 0, 7); g.fillStyle = '#eef2f7'; g.fill();
    if (bowlC && bowlA > 0.01) {
      g.save(); g.globalAlpha = Math.min(1, bowlA); g.beginPath(); g.ellipse(0, -6, 92 * Math.min(1, bowlA + 0.2), 31 * Math.min(1, bowlA + 0.2), 0, 0, 7); g.fillStyle = clCss(bowlC); g.fill(); g.clip();
      g.strokeStyle = clCss(clShade(bowlC, 0.35), 0.55); g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (let a = 0; a < 9; a += 0.25) { const r = 6 + a * 8; g.lineTo(Math.cos(a + T * 1.6) * r, -6 + Math.sin(a + T * 1.6) * r * 0.34); } g.stroke();
      g.restore();
    }
    if (washP > 0) { g.globalAlpha = washP; for (let i = 0; i < 9; i++) { const a = i * 0.7 + T * 5; g.beginPath(); g.arc(Math.cos(a) * 70 * (1 - washP * 0.4), -6 + Math.sin(a) * 22, 9, 0, 7); g.fillStyle = 'rgba(190,230,255,.9)'; g.fill(); } g.globalAlpha = 1; }
    g.restore();
    if (tk && tk.rec && round >= 2 && clTotal(mix)) { // how close is the mix?
      const m = match; g.lineCap = 'round'; g.lineWidth = 11; g.strokeStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(bx, by - 6, 128, Math.PI * 0.8, Math.PI * 2.2); g.stroke();
      g.strokeStyle = m >= 0.9 ? '#3bbf5a' : m > 0.7 ? '#f2a33a' : '#e5687a'; g.beginPath(); g.arc(bx, by - 6, 128, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * m)); g.stroke();
      rr(bx + 86, by - 138, 78, 36, 18); g.fillStyle = '#fff'; g.fill(); label(Math.round(m * 100) + '%', bx + 125, by - 119, 21, '#5b4636');
    }
  }
  function target() {
    const tk = cur(); if (!tk || !tk.rec) return; const [x, y] = TGT, pu = 1 + 0.04 * Math.sin(T * 4);
    rr(x - 70, y - 104, 140, 34, 17); g.fillStyle = '#fff'; g.fill(); label('MIX THIS', x, y - 86, 20, '#d9479b');
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 12; g.shadowOffsetY = 6; g.beginPath(); g.arc(x, y, 54 * pu, 0, 7); g.fillStyle = clCss(tk.tc); g.fill(); g.restore(); g.lineWidth = 7; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 54 * pu, 0, 7); g.stroke();
    if (hint || idle > 14) { // the recipe, one dot per drop
      const dots = []; POTS.forEach(p => { for (let i = 0; i < tk.rec[p.k]; i++) dots.push(p); }); const w = dots.length * 34 + 14;
      rr(x - w / 2, y + 68, w, 40, 20); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
      dots.forEach((p, i) => { const done = mix[p.k] > dots.slice(0, i).filter(q => q === p).length; g.beginPath(); g.arc(x - w / 2 + 24 + i * 34, y + 88, 12, 0, 7); g.fillStyle = clCss(p.c); g.fill(); g.lineWidth = 3; g.strokeStyle = done ? '#3bbf5a' : '#b8ad9e'; g.stroke(); });
    }
    // wash button
    const on = clTotal(mix) > 0 && !lock; g.globalAlpha = on ? 1 : 0.45; rr(WASH[0] - 62, WASH[1] - 24, 124, 48, 24); g.fillStyle = '#58b7f0'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); label('WASH', WASH[0] + 12, WASH[1] + 2, 22, '#fff');
    g.beginPath(); g.moveTo(WASH[0] - 36, WASH[1] - 13); g.quadraticCurveTo(WASH[0] - 24, WASH[1] + 4, WASH[0] - 36, WASH[1] + 11); g.quadraticCurveTo(WASH[0] - 48, WASH[1] + 4, WASH[0] - 36, WASH[1] - 13); g.fillStyle = '#fff'; g.fill(); g.globalAlpha = 1;
  }
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; T += dt; if (!lock) idle += dt;
    const R = ROUNDS[round];
    // animate
    POTS.forEach(p => { if (p.pop > 0) p.pop = Math.max(0, p.pop - dt * 4); });
    for (const k in regF) if (regF[k] > 0 && regF[k] < 1) regF[k] = Math.min(1, regF[k] + dt * 1.4);
    for (const k in ladDone) if (ladDone[k] < 1) ladDone[k] = Math.min(1, ladDone[k] + dt * 3);
    wheel.forEach((f, i) => { if (f > 0 && f < 1) wheel[i] = Math.min(1, f + dt * 3); });
    if (quizPop > 0 && quizPop < 1) quizPop = Math.min(1, quizPop + dt * 2.2); if (quizOk < 0) quizPop = 0;
    shake = Math.max(0, shake - dt * 2.4); washP = Math.max(0, washP - dt * 2);
    const mc = clMix(mix);
    if (mc) { bowlC = bowlC ? bowlC.map((v, i) => v + (mc[i] - v) * Math.min(1, dt * 7)) .map(Math.round) : mc; bowlA = Math.min(1, bowlA + dt * 4); } else { bowlA = Math.max(0, bowlA - dt * 3); if (bowlA <= 0) bowlC = null; }
    for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; d.t += dt / 0.36; if (d.t >= 1) { drops.splice(i, 1); mix[d.p.k]++; sdNoise(0.12, 500, 1.2, 0.16, 'lowpass', 220); if (!bowlC) bowlC = d.p.c.slice(); landed(); } }
    for (let i = fly.length - 1; i >= 0; i--) { const f = fly[i]; f.t += dt / 0.55; if (f.t >= 1) { fly.splice(i, 1); f.done(); } }
    for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; if (p.t > 0.9) sparks.splice(i, 1); }
    // draw
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    const bob = Math.sin(T * 2) * 4 + (talkT > T ? Math.abs(Math.sin(T * 9)) * 10 : 0);
    drawSpr(g, o.IM.p_daniela, 1214, 756 - bob, 440);
    board();
    if (round <= 1) drawWheel(); else if (round === 2) drawLadder(); else if (round === 3) drawPicture(); else drawQuiz();
    if (R && !R.quiz) {
      const tk = cur();
      for (let i = 0; i < R.pots; i++) pot(POTS[i], !lock && tk && (hint || idle > 14) && tk.rec[POTS[i].k] > mix[POTS[i].k]);
      bowl(); target();
    }
    drops.forEach(d => { const e = d.t, x = d.p.x + (BOWL[0] - d.p.x) * e, y = d.p.y - 44 + (BOWL[1] - 10 - d.p.y + 44) * e - Math.sin(e * Math.PI) * 170; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fillStyle = clCss(d.p.c); g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke(); });
    fly.forEach(f => { const e = ease(f.t), x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(e * Math.PI) * 120; g.beginPath(); g.arc(x, y, 26 - 8 * e, 0, 7); g.fillStyle = clCss(f.c); g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); });
    sparks.forEach(p => { g.globalAlpha = 1 - p.t / 0.9; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fillStyle = p.c; g.fill(); }); g.globalAlpha = 1;
  }
  o.load(['p_daniela']).then(() => {
    if (!alive) return; raf = requestAnimationFrame(frame);
    beat(tell('da_hi'), 1200).then(() => { if (alive) startRound(0); });
  });
}

/* ---------- ⚽ Cousin Aert: real soccer training — juggling, cone dribbling, one-two passes, skill moves and a finish ---------- */
Object.assign(L3TXT, {
  ae_hi: ['Yo Adrian! Ready for real soccer training?', ''], ae_jug: ['First, juggling! Tap when the ball drops to your foot.', ''],
  ae_drib: ['Now dribble! Weave through the cones.', ''], ae_pass: ["One-two! Pass when I'm right in front of you.", ''],
  ae_skill: ['Time for cool moves! Follow the arrows to beat the dummy.', ''], ae_shoot: ["You're through! Shoot!", ''],
  ae_yes1: ['Nice touch!', ''], ae_yes2: ["That's it!", ''], ae_yes3: ['Sweet move!', ''], ae_oops: ['No worries, go again!', ''], ae_wait: ["Wait till I'm open!", ''],
  ae_step: ['Step-over!', ''], ae_spin: ['Roulette spin!', ''], ae_rain: ['Rainbow flick!', ''],
  ae_done: ["Goal! You're a baller, little cousin!", ''], ae_greet: ["What's up, little cousin!", ''],
});
function stTrain() {
  const s = stage({ title: 'Soccer training with Aert', icon: 'l3_ball', accent: '#2c9a4a', accent2: '#1b6a30', bg: 'l3_pitch', steps: 5 });
  const o = l3Scene(s, 'l3_pitch', 'aert'); const g = o.g; l3xStyle(); s.m.classList.add('trmode');
  o.focus = { x: 688, y: 430, w: 900, h: 680 }; o.refit();
  const HY = 332, BOT = 824, MX = 688, LW = 250, PD = 1.25, FOOT = [752, 600];
  const proj = (lx, d) => [MX + lx * LW / d, HY + (BOT - HY) / d, 1 / d];
  let alive = true, raf = 0, T = 0, lastT = performance.now(), drill = 'intro', lock = true, speed = 0, vTo = 0, scroll = 0, ts = 1, talkT = 0, zoom = 1;
  const score = mk('div', 'sd-score l3-goals', o.hud); score.appendChild(sImg('l3_ball')); const scT = mk('b', '', score, '');
  const setScore = t => { scT.textContent = t; score.classList.remove('bump'); void score.offsetWidth; score.classList.add('bump'); };
  const P = { lx: 0, tl: 0, y: 0, flip: 1, spin: 0, hit: 0 };           // Adrian
  const B = { mode: 'feet', x: 0, y: 0, vy: 0, sc: 1, rot: 0, t: 0, from: null, to: null, dur: 1, arc: 0, done: null }; // the ball
  const A = { lx: 2.2, d: 2.6, show: 0, cheer: 0 };                      // Aert out on the pitch
  let objs = [], sparks = [], count = 0, need = 0, rowsLeft = 0, nextRow = 0, freeLane = 0;
  let jug = { live: false, miss: 0, perfect: 0 }, pass = { busy: false, miss: 0 }, mv = null, mvIdx = 0, shot = null, hintT = 0;
  const MOVES = [{ id: 'step', name: 'STEP-OVER', seq: ['L', 'R'], vo: 'ae_step' }, { id: 'spin', name: 'ROULETTE', seq: ['R', 'D', 'L'], vo: 'ae_spin' }, { id: 'rain', name: 'RAINBOW FLICK', seq: ['D', 'U'], vo: 'ae_rain' }];
  const tell = k => { talkT = T + 1.5; return o.talk(k); };
  const beat = (p, ms) => Promise.all([p, new Promise(r => s.later(r, ms))]);
  const spark = (x, y, c, n = 12) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(90, 320); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, t: 0, c, r: rnd(4, 9) }); } };
  const key = e => { const k = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D', ' ': 'T' }[e.key]; if (!k || !alive) return; e.preventDefault(); if (k === 'T') act(MX, 500); else arrow(k); };
  window.addEventListener('keydown', key);
  let sw = null; const swDown = e => { sw = [e.clientX, e.clientY]; }, swUp = e => { if (!sw) return; const dx = e.clientX - sw[0], dy = e.clientY - sw[1]; sw = null; if (Math.hypot(dx, dy) < 34) return; arrow(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'), true); };
  o.scene.addEventListener('pointerdown', swDown); o.scene.addEventListener('pointerup', swUp);
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); window.removeEventListener('keydown', key); };
  function ballTo(from, to, dur, arc, done, sc1 = 1) { B.mode = 'fly'; B.t = 0; B.from = from; B.to = to; B.dur = dur; B.arc = arc; B.done = done; B.sc0 = B.sc; B.sc1 = sc1; }
  /* ---- drill 1: juggling ---- */
  function serve() { B.mode = 'air'; B.x = FOOT[0]; B.y = 250; B.vy = 60; B.sc = 1; jug.live = true; }
  function startJuggle() {
    drill = 'jug'; count = 0; need = 6; setScore('0 / 6');
    beat(tell('ae_jug'), 900).then(() => { if (!alive) return; lock = false; serve(); o.coachSay('Tap when the ball is by your foot!', 'n3_t1'); });
  }
  function juggleTap() {
    if (!jug.live || B.mode !== 'air') return; const dy = B.y - FOOT[1];
    if (B.vy > 0 && dy > -130 && dy < 44) {
      const perfect = Math.abs(dy) < 46; B.vy = -(perfect ? 860 : 780) - rnd(0, 40); B.y = Math.min(B.y, FOOT[1]); sdThump(); P.hit = 1; count++; setScore(count + ' / 6'); tone(440 + count * 60, 0.18, 'sine', 0.14, 0.05);
      spark(FOOT[0], FOOT[1], perfect ? '#ffd23f' : '#fff', perfect ? 12 : 6);
      if (count === 3) tell(pick(['ae_yes1', 'ae_yes2']));
      if (count >= need) { jug.live = false; lock = true; s.star(1); chime(); o.banner('6 JUGGLES!', 'DRILL 1 DONE', 'gold', 1300); s.later(startDribble, 1500); }
    }
  }
  /* ---- drill 2: dribble through the cones ---- */
  function startDribble() {
    drill = 'drib'; B.mode = 'feet'; B.sc = 1; count = 0; need = 10; rowsLeft = 10; nextRow = 1.2; freeLane = 0; objs = []; P.lx = P.tl = 0; setScore('0 / 10'); vTo = 2.5;
    beat(tell('ae_drib'), 700).then(() => { if (!alive) return; lock = false; o.coachSay('Tap left or right to dodge the cones!', 'n3_t2'); });
  }
  function spawnRow() {
    const nf = Math.max(-1, Math.min(1, freeLane + pick([-1, 1, 1, -1, 0]))); freeLane = nf === freeLane && Math.random() < 0.6 ? (nf <= 0 ? nf + 1 : nf - 1) : nf;
    const block = [-1, 0, 1].filter(l => l !== freeLane); if (rowsLeft > 6 || Math.random() < 0.35) block.splice(Math.floor(Math.random() * 2), 1);
    block.forEach(l => objs.push({ k: 'cone', lx: l, d: 9, row: 1 })); objs.push({ k: 'gate', lx: freeLane, d: 9, star: Math.random() < 0.7 });
    rowsLeft--;
  }
  /* ---- drill 3: one-two passes ---- */
  function startPass() {
    drill = 'pass'; count = 0; need = 4; setScore('0 / 4'); objs = []; P.tl = 0; vTo = 2.0; A.show = 1; A.lx = 2.2; pass = { busy: false, miss: 0 };
    beat(tell('ae_pass'), 700).then(() => { if (!alive) return; lock = false; o.coachSay('Tap to pass when Aert is in front of you!', 'n3_t3'); });
  }
  function doPass() {
    if (pass.busy || B.mode !== 'feet') return; pass.busy = true; sdThump();
    const pf = proj(0, PD), pa = proj(0, A.d);
    ballTo([pf[0], pf[1] - 10], [pa[0], pa[1] - 12], 0.36, 30, () => {
      if (Math.abs(A.lx) < 0.5) {
        sdThump(); A.cheer = 1; A.hold = 0.45; B.mode = 'aert';
        s.later(() => { if (!alive) return; const p2 = proj(P.lx, PD), a2 = proj(A.lx, A.d); sdThump(); ballTo([a2[0], a2[1] - 12], [p2[0], p2[1] - 10], 0.42, 40, () => { B.mode = 'feet'; B.sc = 1; pass.busy = false; count++; setScore(count + ' / 4'); chime(); spark(p2[0], p2[1] - 20, '#ffd23f'); if (count === 2) tell(pick(['ae_yes1', 'ae_yes2'])); if (count >= need) { lock = true; s.star(3); o.banner('ONE-TWO!', 'DRILL 3 DONE', 'gold', 1300); s.later(startSkills, 1500); } }, 1); }, 450);
      } else {
        boop(); pass.miss++; if (pass.miss % 2 === 1) tell('ae_wait');
        ballTo([pa[0], pa[1] - 12], [pa[0] + (A.lx > 0 ? -260 : 260), HY + 30, ], 0.5, 10, () => { B.mode = 'gone'; s.later(() => { B.mode = 'feet'; B.sc = 1; pass.busy = false; }, 500); }, 0.2);
      }
    }, PD / A.d);
  }
  /* ---- drill 4: skill moves past the training dummy ---- */
  function startSkills() {
    drill = 'skill'; count = 0; need = 3; setScore('0 / 3'); objs = []; A.show = 0; vTo = 3; mvIdx = 0; mv = null;
    beat(tell('ae_skill'), 700).then(() => { if (!alive) return; lock = false; o.coachSay('Swipe the arrows to do the move!', 'n3_t4'); spawnDummy(); });
  }
  function spawnDummy() { objs.push({ k: 'dummy', lx: 0, d: 9 }); mv = { m: MOVES[mvIdx], i: 0, on: false, go: 0, bad: 0 }; }
  function arrow(k, swiped) {
    if (lock) return; ac();
    if (drill === 'drib' && swiped) return;
    if (drill === 'drib' && (k === 'L' || k === 'R')) { P.tl = Math.max(-1, Math.min(1, P.tl + (k === 'L' ? -1 : 1))); sdNoise(0.08, 900, 1, 0.06); return; }
    if (drill === 'skill' && mv && mv.on && !mv.go) {
      if (mv.m.seq[mv.i] === k) { mv.i++; tone(520 + mv.i * 130, 0.16, 'square', 0.07); if (mv.i >= mv.m.seq.length) { mv.go = 0.001; ts = 1; sdWhoosh(); tell(mv.m.vo); } }
      else { mv.i = 0; mv.bad = 1; boop(); }
    }
  }
  /* ---- finale: shoot ---- */
  function startShot() {
    drill = 'shot'; objs = []; vTo = 0; setScore('SHOOT!'); shot = { pw: 0, go: 0 };
    beat(tell('ae_shoot'), 500).then(() => { if (!alive) return; lock = false; o.coachSay('Tap to shoot!', 'n3_t5'); });
  }
  function shoot() {
    if (!shot || shot.go) return; lock = true; shot.go = 0.001; const top = Math.abs(Math.sin(T * 3.2)) > 0.72; sdThump(); sdWhoosh();
    const pf = proj(0, PD); ballTo([pf[0], pf[1] - 10], [MX + (top ? 46 : 14), top ? 284 : 312], 0.75, 170, () => {
      B.mode = 'net'; sdNoise(0.4, 1400, 0.7, 0.2, 'bandpass', 500); sfx('sparkle'); s.star(5); confetti(34, ['⚽', '⭐', '🎉', '✨']); o.banner(top ? 'TOP CORNER!' : 'GOAL!', 'WHAT A FINISH', 'gold', 1800); A.cheer = 1;
      beat(tell('ae_done'), 2000).then(() => { if (alive) winStage('Soccer star!', null, 3000); });
    }, 0.13);
  }
  function act(x, y) { // a tap
    if (lock) return; ac();
    if (drill === 'jug') return juggleTap();
    if (drill === 'drib') { const px = proj(P.lx, PD)[0]; return arrow(x < px ? 'L' : 'R'); }
    if (drill === 'pass') return doPass();
    if (drill === 'skill') { for (const [k, dx, dy] of PADS) if (Math.hypot(x - PADC[0] - dx, y - PADC[1] - dy) < 52) return arrow(k); return; }
    if (drill === 'shot') return shoot();
  }
  o.H.down = act;
  s.dbg = () => ({ drill, lock, P, B, A, objs, mv, FOOT, act, arrow, count, PD });
  const PADC = [1010, 590], PADS = [['L', -82, 0], ['R', 82, 0], ['U', 0, -82], ['D', 0, 82]], ANG = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
  /* ---- drawing ---- */
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const label = (t, x, y, px, col = '#fff', al = 'center') => { g.font = `800 ${px}px "Baloo 2",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, x, y); };
  const arrowGlyph = (x, y, r, k, col) => { g.save(); g.translate(x, y); g.rotate(ANG[k]); g.beginPath(); g.moveTo(r * 0.55, 0); g.lineTo(-r * 0.1, -r * 0.5); g.lineTo(-r * 0.1, -r * 0.2); g.lineTo(-r * 0.55, -r * 0.2); g.lineTo(-r * 0.55, r * 0.2); g.lineTo(-r * 0.1, r * 0.2); g.lineTo(-r * 0.1, r * 0.5); g.closePath(); g.fillStyle = col; g.fill(); g.restore(); };
  const shadow = (x, y, w, a = 0.22) => { g.beginPath(); g.ellipse(x, y, w, w * 0.26, 0, 0, 7); g.fillStyle = `rgba(0,40,0,${a})`; g.fill(); };
  function ground() {
    g.save(); g.beginPath(); g.rect(0, HY + 6, L3W, L3H - HY); g.clip();
    for (let k = 0; k < 9; k++) { const d0 = k * 1.6 - (scroll % 1.6) + 0.1; if (d0 + 0.8 < 0.62) continue; const y1 = HY + (BOT - HY) / (d0 + 0.8), y2 = HY + (BOT - HY) / Math.max(0.62, d0); g.fillStyle = `rgba(10,70,10,${0.13 * Math.min(1, 2.4 / (d0 + 0.8))})`; g.fillRect(0, y1, L3W, y2 - y1); }
    if (drill !== 'jug' && drill !== 'intro') { g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 5; [-1.5, -0.5, 0.5, 1.5].forEach(l => { g.beginPath(); const a = proj(l, 9), b = proj(l, 0.6); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }); }
    g.restore();
  }
  function drawBall(x, y, size, rot) { shadow(x, y + size * 0.42, size * 0.5, 0.2); drawSpr(g, o.IM.l3_ball, x, y, size, rot, 0.5, 0.5); }
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const rdt = Math.min(0.05, (now - lastT) / 1000); lastT = now; const dt = rdt * ts; T += rdt;
    speed += (vTo - speed) * Math.min(1, rdt * 3); scroll += speed * dt; P.lx += (P.tl - P.lx) * Math.min(1, rdt * 11); P.hit = Math.max(0, P.hit - rdt * 4);
    A.cheer = Math.max(0, A.cheer - rdt * 0.8);
    // --- game state ---
    if (drill === 'jug' && B.mode === 'air') {
      B.vy += 1500 * rdt; B.y += B.vy * rdt; B.rot += rdt * 5;
      if (B.y > 706) { if (jug.live) { jug.live = false; boop(); jug.miss++; if (jug.miss % 2 === 1) tell('ae_oops'); B.x += 34; s.later(() => { if (alive && drill === 'jug') serve(); }, 900); } B.y = 706; B.vy *= -0.45; if (Math.abs(B.vy) < 60) B.vy = 0; }
    }
    if (drill === 'drib' && !lock) {
      nextRow -= speed * dt; if (nextRow <= 0 && rowsLeft > 0) { spawnRow(); nextRow = rowsLeft > 5 ? 3.2 : 2.7; }
    }
    if (drill === 'pass') { A.t = (A.t || 0) + rdt; if (A.hold > 0) A.hold -= rdt; else A.lx = Math.sin(A.t * 1.35) * 1.25; }
    for (let i = objs.length - 1; i >= 0; i--) {
      const ob = objs[i]; ob.d -= speed * dt;
      if (ob.fly) { ob.fly += rdt; ob.fx += ob.fvx * rdt; ob.fy += ob.fvy * rdt; ob.fvy += 1400 * rdt; if (ob.fly > 1) objs.splice(i, 1); continue; }
      if (ob.k === 'cone' && Math.abs(ob.d - PD) < 0.16 && Math.abs(ob.lx - P.lx) < 0.5) { const p = proj(ob.lx, ob.d); ob.fly = 0.001; ob.fx = p[0]; ob.fy = p[1]; ob.fvx = (ob.lx - P.lx >= 0 ? 1 : -1) * rnd(200, 380); ob.fvy = -520; sdBonk(); speed *= 0.45; P.hit = 1; if (Math.random() < 0.5) tell('ae_oops'); continue; }
      if (ob.k === 'gate' && ob.d < PD) { if (ob.star && Math.abs(ob.lx - P.lx) < 0.5) { sdCoin(); const p = proj(ob.lx, PD); spark(p[0], p[1] - 90, '#ffd23f', 9); } objs.splice(i, 1); count++; setScore(Math.min(count, need) + ' / 10'); if (count === 5) tell(pick(['ae_yes1', 'ae_yes2'])); if (count >= need && drill === 'drib') { lock = true; s.star(2); chime(); o.banner('SUPER DRIBBLE!', 'DRILL 2 DONE', 'gold', 1300); s.later(startPass, 1500); } continue; }
      if (ob.k === 'dummy' && mv) {
        if (!mv.on && ob.d < 3.6) { mv.on = true; ts = 0.13; sdChirp(); }
        if (mv.go) { if (ob.d0 == null) ob.d0 = ob.d; mv.go += rdt / 1.05; ob.d = ob.d0 + (PD - 0.62 - ob.d0) * Math.min(1, mv.go); if (mv.go >= 1) { objs.splice(i, 1); ts = 1; count++; setScore(count + ' / 3'); chime(); const p = proj(0, PD); spark(p[0], p[1] - 120, '#ffd23f', 16); mvIdx++; mv = null; P.tl = 0; if (count >= need) { lock = true; s.star(4); o.banner('SKILLS!', 'DRILL 4 DONE', 'gold', 1300); s.later(startShot, 1500); } else s.later(() => { if (alive && drill === 'skill') spawnDummy(); }, 900); continue; } }
        else if (ob.d < PD + 0.22) { ts = 1; sdBonk(); P.hit = 1; speed = 0; const p = proj(0, ob.d); ob.fly = 0.001; ob.fx = p[0]; ob.fy = p[1]; ob.fvx = rnd(-120, 120); ob.fvy = -420; ob.k = 'dummyf'; mv = null; tell('ae_oops'); s.later(() => { if (alive && drill === 'skill') spawnDummy(); }, 1100); continue; }
      }
      if (ob.d < 0.55) objs.splice(i, 1);
    }
    if (mv && mv.bad) mv.bad = Math.max(0, mv.bad - rdt * 3);
    if (B.mode === 'fly') { B.t += rdt / B.dur; if (B.t >= 1) { B.t = 1; const d = B.done; B.done = null; B.mode = 'held'; B.x = B.to[0]; B.y = B.to[1]; B.sc = B.sc1; d && d(); } else { const e = B.t; B.x = B.from[0] + (B.to[0] - B.from[0]) * e; B.y = B.from[1] + (B.to[1] - B.from[1]) * e - Math.sin(e * Math.PI) * B.arc; B.sc = B.sc0 + (B.sc1 - B.sc0) * e; B.rot += rdt * 14; } }
    if (shot && shot.go) { shot.go = Math.min(1, shot.go + rdt / 0.9); zoom = 1 + 1.25 * ease(shot.go); }
    for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.t += rdt; p.x += p.vx * rdt; p.y += p.vy * rdt; p.vy += 700 * rdt; if (p.t > 0.9) sparks.splice(i, 1); }
    // --- draw ---
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, L3W, L3H);
    if (zoom > 1) { g.translate(MX, 330); g.scale(zoom, zoom); g.translate(-MX, -330); }
    if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    ground();
    const run = speed > 0.3 ? Math.abs(Math.sin(T * 10)) : 0;
    if (drill === 'intro' || drill === 'jug') {
      // Aert coaches from the side, Adrian faces us and juggles
      const ab = talkT > T ? Math.abs(Math.sin(T * 9)) * 10 : Math.sin(T * 2) * 3;
      shadow(1010, 712, 90); drawSpr(g, o.IM.p_aert, 1010, 716 - ab, 430);
      shadow(MX, 716, 80); drawSpr(g, o.IM.l3_adrjug, MX, 720 - P.hit * 10, 360);
      if (drill === 'jug' && B.mode === 'air') {
        const dy = B.y - FOOT[1], inwin = B.vy > 0 && dy > -130 && dy < 44;
        if (jug.live) { g.lineWidth = 7; g.strokeStyle = inwin ? '#3bdc6a' : 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(FOOT[0], FOOT[1], 44 + Math.max(0, -dy) * 0.42, 0, 7); g.stroke(); if (inwin) { g.fillStyle = 'rgba(59,220,106,.25)'; g.fill(); } }
        drawBall(B.x, Math.min(B.y, 706) - 30, 62, B.rot);
      }
    } else {
      // far to near
      const list = objs.slice().sort((a, b) => b.d - a.d);
      const drawObj = ob => {
        if (ob.fly) { g.save(); g.globalAlpha = Math.max(0, 1 - ob.fly); drawSpr(g, ob.k === 'cone' ? o.IM.l3_cone : o.IM.l3_dummy, ob.fx, ob.fy, ob.k === 'cone' ? 120 : 280, ob.fly * 5, 0.5, 0.6); g.restore(); return; }
        const [x, y, k] = proj(ob.lx, ob.d); g.globalAlpha = Math.min(1, (9.2 - ob.d) * 1.2);
        if (ob.k === 'cone') { shadow(x, y, 62 * k); drawSpr(g, o.IM.l3_cone, x, y + 6 * k, 150 * k); }
        else if (ob.k === 'gate' && ob.star) { const yy = y - 150 * k + Math.sin(T * 5) * 8 * k; g.save(); g.translate(x, yy); g.rotate(Math.sin(T * 3) * 0.2); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = (i % 2 ? 20 : 46) * k; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 5 * k; g.strokeStyle = '#fff'; g.stroke(); g.restore(); }
        else if (ob.k === 'dummy') { shadow(x, y, 90 * k); drawSpr(g, o.IM.l3_dummy, x, y + 6 * k, 400 * k); }
        g.globalAlpha = 1;
      };
      const drawAert = () => { if (!A.show) return; const [x, y, k] = proj(A.lx, A.d), open = drill === 'pass' && Math.abs(A.lx) < 0.5; shadow(x, y, 70 * k); if (open && !pass.busy) { g.beginPath(); g.ellipse(x, y, 90 * k, 26 * k, 0, 0, 7); g.strokeStyle = '#3bdc6a'; g.lineWidth = 7 * k; g.stroke(); } drawSpr(g, o.IM.l3_aertback, x, y - Math.abs(Math.sin(T * 10 + 1)) * 12 * k - A.cheer * 20 * k, 400 * k, 0, 0.5, 1, Math.cos(A.t * 1.35 || 0) >= 0 ? 1 : -1); };
      if (drill === 'pass' && !pass.busy && !lock) { const a = proj(0, A.d), b = proj(0, PD), open = Math.abs(A.lx) < 0.5; g.beginPath(); g.moveTo(a[0] - 60 / A.d, a[1]); g.lineTo(a[0] + 60 / A.d, a[1]); g.lineTo(b[0] + 60 / PD, b[1] - 30); g.lineTo(b[0] - 60 / PD, b[1] - 30); g.closePath(); g.fillStyle = open ? 'rgba(59,220,106,.4)' : 'rgba(255,255,255,.2)'; g.fill(); }
      list.filter(ob => ob.d >= A.d).forEach(drawObj); drawAert(); list.filter(ob => ob.d < A.d && ob.d >= PD).forEach(drawObj);
      // Adrian (from behind) and the ball at his feet
      let [px, py] = proj(P.lx, PD), jump = 0, flip = 1, ballDx = Math.sin(T * 10) * 24 * Math.min(1, speed), ballUp = 0;
      if (mv && mv.go) { const e = Math.min(1, mv.go), sn = Math.sin(e * Math.PI), side = Math.min(1, e / 0.2) * Math.min(1, (1 - e) / 0.2); if (mv.m.id === 'step') { const fake = e < 0.14 ? Math.sin(e / 0.14 * Math.PI) : 0, go = Math.max(0, Math.min(1, (e - 0.1) / 0.14)) * Math.min(1, (1 - e) / 0.2); px += -90 * fake + 185 * go; ballDx = Math.sin(e * Math.PI * 5) * 40; } else if (mv.m.id === 'spin') { px += side * 190; flip = Math.cos(Math.min(1, e / 0.6) * Math.PI * 2); ballDx = side * 30; } else { px += side * 60; jump = sn * 80; ballUp = Math.sin(Math.min(1, e / 0.75) * Math.PI) * 360; ballDx = -side * 60; } }
      const lean = (P.tl - P.lx) * 0.16 + (P.hit ? Math.sin(T * 40) * 0.08 * P.hit : 0);
      shadow(px, py, 74);
      if (B.mode === 'feet' && ballUp < 5) drawBall(px + ballDx, py - 40 + 14, 54, T * 9 * Math.min(1, speed));
      drawSpr(g, o.IM.l3_adrback, px, py - run * 12 - jump, 300, lean, 0.5, 1, Math.abs(flip) < 0.12 ? 0.12 : flip);
      if (B.mode === 'feet' && ballUp >= 5) drawBall(px + ballDx, py - 40 - ballUp, 54, T * 14);
      list.filter(ob => ob.d < PD).forEach(drawObj);
      if (B.mode === 'fly' || B.mode === 'held' || B.mode === 'net') { if (B.mode !== 'held' || drill === 'shot') drawBall(B.x, B.y - 24 * B.sc, 54 * B.sc, B.rot); }
      if (B.mode === 'aert') { const [x, y, k] = proj(A.lx, A.d); drawBall(x + 30 * k, y - 20 * k, 54 * k, 0); }
      if (B.mode === 'net') { g.fillStyle = `rgba(255,255,255,${0.5 * Math.abs(Math.sin(T * 12))})`; g.fillRect(MX - 55, 264, 124, 66); }
    }
    sparks.forEach(p => { g.globalAlpha = 1 - p.t / 0.9; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fillStyle = p.c; g.fill(); }); g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // --- overlays: move card, arrow pad, power bar ---
    if (drill === 'skill' && mv && mv.on && !mv.go) {
      const m = mv.m, n = m.seq.length, w = Math.max(300, n * 96 + 60), x0 = MX - w / 2 + (mv.bad ? Math.sin(T * 60) * 10 * mv.bad : 0), y0 = 192;
      g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 18; g.shadowOffsetY = 8; rr(x0, y0, w, 170, 26); g.fillStyle = '#fff'; g.fill(); g.restore();
      label(m.name, x0 + w / 2, y0 + 36, 30, '#1b6a30');
      m.seq.forEach((k, i) => { const cx = x0 + w / 2 + (i - (n - 1) / 2) * 96, cy = y0 + 108, done = i < mv.i, cur = i === mv.i; g.beginPath(); g.arc(cx, cy, 40 + (cur ? Math.sin(T * 8) * 4 : 0), 0, 7); g.fillStyle = done ? '#3bbf5a' : cur ? '#ffd23f' : '#e6edf2'; g.fill(); arrowGlyph(cx, cy, 44, k, done ? '#fff' : cur ? '#6a4a00' : '#9fb0bd'); });
      PADS.forEach(([k, dx, dy]) => { const cx = PADC[0] + dx, cy = PADC[1] + dy, want = mv.m.seq[mv.i] === k; g.beginPath(); g.arc(cx, cy, 46, 0, 7); g.fillStyle = want ? 'rgba(255,210,63,.95)' : 'rgba(255,255,255,.82)'; g.fill(); g.lineWidth = 5; g.strokeStyle = want ? '#fff' : 'rgba(27,106,48,.5)'; g.stroke(); arrowGlyph(cx, cy, 48, k, want ? '#6a4a00' : '#1b6a30'); });
    }
    if (drill === 'shot' && shot && !shot.go && !lock) {
      const v = Math.abs(Math.sin(T * 3.2)), x0 = MX - 190, y0 = 376; rr(x0, y0, 380, 40, 20); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill();
      rr(x0 + 380 * 0.72, y0 + 5, 380 * 0.28 - 5, 30, 15); g.fillStyle = '#3bdc6a'; g.fill(); rr(x0 + 6 + v * 356, y0 - 6, 12, 52, 6); g.fillStyle = '#e414b4'; g.fill();
      g.save(); g.shadowColor = 'rgba(0,50,0,.6)'; g.shadowBlur = 8; g.shadowOffsetY = 3; label('TAP TO SHOOT!', MX, y0 - 34, 36, '#fff'); g.restore();
    }
  }
  o.load(['p_aert', 'l3_adrjug', 'l3_adrback', 'l3_aertback', 'l3_cone', 'l3_dummy', 'l3_ball']).then(() => {
    if (!alive) return; raf = requestAnimationFrame(frame);
    beat(tell('ae_hi'), 1300).then(() => { if (alive) startJuggle(); });
  });
}

/* ---------- 🚀 Cousin Eraldi: "Star Cadets 64" — a real low-poly console game on the playroom TV.
   Mission 1 dodge the asteroid belt · Mission 2 blast the aliens + mothership · Mission 3 repair the ship and lift off.
   The game is rendered in true 3D at 352x240 (like a 64-bit console) and shown on the TV screen of the background art. ---------- */
Object.assign(L3TXT, {
  er_hi: ["Adrian! Grab a controller. Let's play Star Cadets!", ''], er_l1: ['Mission one! Dodge the asteroids!', ''], er_l2: ['Aliens! Blast them!', ''],
  er_l3: ["Uh-oh, your ship is broken. Let's fix it!", ''], er_nice1: ['Nice flying!', ''], er_nice2: ['Got one!', ''], er_ouch: ['Watch out!', ''],
  er_boss: ["It's the mothership!", ''], er_fix: ['Good as new!', ''], er_done: ["We beat the game! You're the best co-pilot!", ''], er_greet: ['Hey Adrian! Wanna play?', ''],
});
function stSpace() {
  const s = stage({ title: 'Space game with Eraldi', icon: 'rocket', accent: '#5b3fd6', accent2: '#2a1a7a', bg: 'l3_tvroom', steps: 3 });
  const o = l3Scene(s, 'l3_tvroom', 'eraldi'); const g = o.g; l3xStyle(); s.m.classList.add('spmode');
  const GW = 352, GH = 240, SCR = { x: 409, y: 104, w: 549, h: 375 }, XB = 4.6, YB = 2.6;
  const FW = { x: 683, y: 404, w: 920, h: 716 }, FT = { x: 683, y: 291, w: 650, h: 500 };
  let zf = 0, zTo = 0;
  o.refit = () => { // the camera can sit back (kids on the rug) or lean in until the TV fills the screen
    const r = o.scene.getBoundingClientRect(), sw = r.width || 1, sh = r.height || 1, e = ease(zf), F = { x: FW.x + (FT.x - FW.x) * e, y: FW.y + (FT.y - FW.y) * e, w: FW.w + (FT.w - FW.w) * e, h: FW.h + (FT.h - FW.h) * e };
    const k = Math.min(sw / F.w, sh / F.h), cw = L3W * k, ch = L3H * k; let ox = sw / 2 - F.x * k, oy = sh / 2 - F.y * k;
    ox = cw >= sw ? Math.min(0, Math.max(sw - cw, ox)) : (sw - cw) / 2; oy = ch >= sh ? Math.min(0, Math.max(sh - ch, oy)) : (sh - ch) / 2;
    o.fit = { k, ox, oy, sw, sh }; o.cv.style.width = cw + 'px'; o.cv.style.height = ch + 'px'; o.cv.style.transform = `translate(${ox}px,${oy}px)`;
  };
  o.refit();
  /* ---- the console: a tiny WebGL frame + a tiny HUD canvas ---- */
  const gl = document.createElement('canvas'), hc = document.createElement('canvas'); gl.width = hc.width = GW; gl.height = hc.height = GH; const H = hc.getContext('2d');
  let R3 = null; try { R3 = new THREE.WebGLRenderer({ canvas: gl, antialias: false, powerPreference: 'low-power' }); R3.setPixelRatio(1); R3.setSize(GW, GH, false); } catch (e) { R3 = null; }
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x060822); sc.fog = new THREE.Fog(0x060822, 45, 115);
  const cam = new THREE.PerspectiveCamera(58, GW / GH, 0.1, 500); cam.position.set(0, 1.3, 7);
  sc.add(new THREE.AmbientLight(0x8f96c8, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(3, 6, 5); sc.add(sun);
  const M = (c, em = 0) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, emissive: em });
  const MB = c => new THREE.MeshBasicMaterial({ color: c, fog: false });
  const mesh = (geo, mat, x = 0, y = 0, z = 0, par) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (par) par.add(m); return m; };
  function mkShip(body, trim) {
    const G = new THREE.Group(), parts = { wing: [], eng: [], ant: [] }, flames = [];
    const fus = mesh(new THREE.ConeGeometry(0.46, 2.6, 6), M(body), 0, 0, -0.2, G); fus.rotation.x = -Math.PI / 2; fus.scale.z = 0.6;
    const cp = mesh(new THREE.SphereGeometry(0.27, 6, 4), M(0x49c3ff, 0x0a3a66), 0, 0.2, 0.1, G); cp.scale.set(1, 0.7, 1.7);
    mesh(new THREE.BoxGeometry(0.07, 0.55, 0.7), M(trim), 0, 0.3, 0.95, G);
    [-1, 1].forEach(sd => {
      const w = mesh(new THREE.BoxGeometry(1.7, 0.07, 0.75), M(trim), sd * 1.0, -0.05, 0.55, G); w.rotation.set(0, sd * -0.32, sd * 0.14);
      const tip = mesh(new THREE.BoxGeometry(0.1, 0.5, 1.0), M(body), sd * 1.85, 0.12, 0.75, G);
      const en = mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.6, 6), M(0x8d93a6), sd * 0.42, -0.02, 1.2, G); en.rotation.x = Math.PI / 2;
      const fl = mesh(new THREE.ConeGeometry(0.15, 1.0, 5), MB(0xffa52a), sd * 0.42, -0.02, 2.0, G); fl.rotation.x = Math.PI / 2; flames.push(fl);
      if (sd === 1) { parts.wing.push(w, tip); parts.eng.push(en, fl); }
    });
    const mast = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 4), M(0x8d93a6), 0, 0.5, -0.35, G), dish = mesh(new THREE.ConeGeometry(0.2, 0.14, 6), M(0xffd23f), 0, 0.74, -0.35, G); dish.rotation.x = Math.PI; parts.ant.push(mast, dish);
    sc.add(G); return { g: G, parts, flames };
  }
  const ship = mkShip(0xf3f5fa, 0x2f6de0), wing = mkShip(0xe5383b, 0xffd23f);
  // star field, planets
  const SN = 260, sp = new Float32Array(SN * 3); for (let i = 0; i < SN; i++) { sp[i * 3] = rnd(-70, 70); sp[i * 3 + 1] = rnd(-40, 40); sp[i * 3 + 2] = rnd(-200, 10); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })); sc.add(stars);
  const planet = mesh(new THREE.IcosahedronGeometry(36, 1), new THREE.MeshLambertMaterial({ color: 0xf08a3c, flatShading: true, fog: false }), -70, 34, -260, sc);
  const pring = mesh(new THREE.TorusGeometry(54, 3.4, 3, 18), new THREE.MeshBasicMaterial({ color: 0xffe2a8, fog: false }), -70, 34, -260, sc); pring.rotation.set(1.25, 0.3, 0);
  const moon2 = mesh(new THREE.IcosahedronGeometry(9, 1), new THREE.MeshLambertMaterial({ color: 0x7fb6e8, flatShading: true, fog: false }), 60, -18, -230, sc);
  // pools
  const pool = (n, make) => { const a = []; for (let i = 0; i < n; i++) { const m = make(i); m.visible = false; sc.add(m); a.push(m); } return a; }, free = a => a.find(m => !m.visible);
  const RG = [new THREE.IcosahedronGeometry(1, 0), new THREE.DodecahedronGeometry(1, 0), new THREE.OctahedronGeometry(1, 1)], RM = [M(0x8f6f52), M(0x7c7872), M(0xa2805c)];
  const rocks = pool(26, i => new THREE.Mesh(RG[i % 3], RM[i % 3]));
  const rings = pool(5, () => new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.17, 4, 10), M(0xffd23f, 0x7a5a00)));
  const lasers = pool(14, () => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.8), MB(0x7dff7a)));
  const orbs = pool(8, () => new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), MB(0xff4d6d)));
  const bits = pool(44, i => new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), MB([0xffd23f, 0xff8a2a, 0xffffff, 0xff4d6d][i % 4])));
  const mkUfo = big => { const G = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.75, 1.35, 0.34, 8), M(big ? 0x6b4bd6 : 0x9aa3c2), 0, 0, 0, G); mesh(new THREE.CylinderGeometry(1.35, 0.8, 0.22, 8), M(big ? 0x4a2fa8 : 0x6f7896), 0, -0.26, 0, G); G.userData.dome = mesh(new THREE.SphereGeometry(0.62, 6, 4, 0, 6.3, 0, 1.6), M(0x68f08a, 0x1c7a3a), 0, 0.12, 0, G); for (let i = 0; i < 4; i++) mesh(new THREE.SphereGeometry(0.13, 4, 3), MB(big ? 0xff4d6d : 0xffd23f), Math.cos(i * 1.57) * 1.08, -0.1, Math.sin(i * 1.57) * 1.08, G); return G; };
  const ufos = pool(5, () => mkUfo(false)), boss = mkUfo(true); boss.scale.setScalar(3.2); boss.visible = false; sc.add(boss);
  // mission 3: a little moon to land on
  const moon = new THREE.Group(); moon.visible = false; sc.add(moon);
  { const pg = new THREE.PlaneGeometry(90, 90, 14, 14), p = pg.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getY(i)); p.setZ(i, d < 7 ? 0 : rnd(-0.5, 0.9) + (d > 26 ? rnd(0, 4) : 0)); } pg.computeVertexNormals(); const gr = mesh(pg, M(0x666b84), 0, 0, 0, moon); gr.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.4, d = rnd(6, 13), r = mesh(RG[i % 3], RM[1], Math.cos(a) * d, 0.2, Math.sin(a) * d, moon); r.scale.setScalar(rnd(0.4, 1.3)); }
    [[-5, -6, 2.4], [6, -9, 3.2], [-9, 3, 1.8]].forEach(([x, z, r]) => { const c = mesh(new THREE.TorusGeometry(r, 0.3, 4, 9), M(0x767b90), x, 0.05, z, moon); c.rotation.x = Math.PI / 2; }); }
  /* ---- state ---- */
  let alive = true, raf = 0, T = 0, lastT = performance.now(), mode = 'wait', mt = 0, lvl = 0, score = 0, shown = 0, shield = 3, inv = 0, sx = 0, sy = 0, tx = 0, ty = 0, vx = 0, shake = 0, flash = 0, msg = null, msgT = 0;
  let dist = 0, spawnT = 0, ringT = 2, fireT = 0, kills = 0, spawned = 0, bossOn = false, bossHp = 0, bossT = 0, bossFlash = 0, saidBoss = false, hitsSaid = 0;
  let parts = [], drag = null, wires = [], wR = [], power = 0, musT = 0, step = 0, fade = 0, fadeTo = 0;
  const D1 = 1150, SPD = 36, KILLS = 10, keys = {}, ptr = { down: false, x: 0, y: 0, hx: 0, hy: 0 };
  const tell = k => o.talk(k), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const boom = (x, y, z, n = 10, v = 9) => { for (let i = 0; i < n; i++) { const b = free(bits); if (!b) break; b.position.set(x, y, z); b.userData.v = [rnd(-v, v), rnd(-v, v), rnd(-v, v)]; b.userData.l = rnd(0.35, 0.7); b.scale.setScalar(rnd(0.6, 1.5)); b.visible = true; } sdNoise(0.35, 500, 0.7, 0.22, 'lowpass', 90); };
  const say2 = (t, ms = 1600) => { msg = t; msgT = ms / 1000; };
  const hideAll = () => { [rocks, rings, lasers, orbs, ufos].forEach(a => a.forEach(m => m.visible = false)); boss.visible = false; };
  function go(m) {
    mode = m; mt = 0;
    if (m === 'title') { zTo = 1; ship.g.position.set(0, -0.35, 0); wing.g.visible = false; }
    if (m === 'brief') { hideAll(); lvl++; fade = 1; fadeTo = 0; tell(['er_l1', 'er_l2', 'er_l3'][lvl - 1]); [784, 988, 1175].forEach((f, i) => tone(f, 0.14, 'square', 0.06, i * 0.12));
      if (lvl < 3) { sx = sy = tx = ty = 0; shield = 3; inv = 0; dist = 0; kills = spawned = 0; bossOn = false; saidBoss = false; wing.g.visible = true; moon.visible = false; sc.background.set(lvl === 1 ? 0x060822 : 0x1a0626); sc.fog.color.copy(sc.background); planet.material.color.set(lvl === 1 ? 0xf08a3c : 0x58c9a0); }
      else setupMoon(); }
    if (m === 'play') o.coachSay(...[['Drag to fly your ship!', 'n3_s1'], ['Fly in front of the aliens. Your lasers fire by themselves!', 'n3_s2']][lvl - 1]);
    if (m === 'fixA') o.coachSay('Drag each part to the glowing spot!', 'n3_s3');
    if (m === 'clear') { s.star(lvl); chime(); score += 1000; tell(lvl === 1 ? 'er_nice1' : 'er_nice2'); }
    if (m === 'crash') { say2('WARNING! ENGINE HIT!', 2600); sdBonk(); shake = 1; }
    if (m === 'fixB') { wires = [0, 1, 2, 3].map(() => false); wR = shuffle([0, 1, 2, 3]); o.coachSay('Connect the wires that match!', 'n3_s4'); }
    if (m === 'fixC') { power = 0; o.coachSay('Tap fast to power up!', 'n3_s5'); tell('er_fix'); }
    if (m === 'launch') { s.star(3); sdWhoosh(); say2('LIFT OFF!', 2200); score += 2000; }
    if (m === 'end') { zTo = 0; confetti(30, ['🚀', '⭐', '🎮', '✨']); tell('er_done').then(() => 0); s.later(() => { if (alive) winStage('Space heroes!', null, 3000); }, 4200); }
  }
  function setupMoon() {
    hideAll(); wing.g.visible = true; moon.visible = true; sc.background.set(0x04040c); sc.fog.color.set(0x04040c); sc.fog.near = 30; sc.fog.far = 70; planet.position.set(-34, 30, -120); pring.position.copy(planet.position); planet.scale.setScalar(0.5); pring.scale.setScalar(0.5);
    ship.g.position.set(0, 0.85, 0); ship.g.rotation.set(0.02, -0.75, 0.06); wing.g.position.set(-7.5, 0.85, -5); wing.g.rotation.set(0, 0.5, 0); wing.flames.forEach(f => f.visible = false); ship.flames.forEach(f => f.visible = false);
    for (const k in ship.parts) ship.parts[k].forEach(m => m.visible = false);
    cam.position.set(2.7, 1.75, 4.1); cam.lookAt(0, 0.8, 0);
    parts = ['wing', 'eng', 'ant'].map((k, i) => ({ k, hx: 0, hy: 0, x: 0, y: 0, home: [112 + i * 64, 208], done: false })); shuffle(parts.map(p => p.home)).forEach((h, i) => { parts[i].home = h; parts[i].x = h[0]; parts[i].y = h[1]; });
  }
  const proj = (v) => { v.project(cam); return [(v.x * 0.5 + 0.5) * GW, (-v.y * 0.5 + 0.5) * GH]; }, V = new THREE.Vector3();
  function hurt() {
    if (inv > 0) return; shield--; inv = 1.3; shake = 1; flash = 1; sdBonk(); boom(sx, sy, 0, 6, 6); if (hitsSaid++ % 3 === 0) tell('er_ouch');
    if (shield <= 0) { shield = 3; say2('SHIELD RECHARGED!', 1500); if (lvl === 1) dist = Math.max(0, dist - D1 * 0.12); }
  }
  /* ---- input ---- */
  const lp = e => { const r = o.scene.getBoundingClientRect(); return [(e.clientX - r.left - o.fit.ox) / o.fit.k, (e.clientY - r.top - o.fit.oy) / o.fit.k]; };
  const setH = (x, y) => { ptr.hx = (x - SCR.x) / SCR.w * GW; ptr.hy = (y - SCR.y) / SCR.h * GH; };
  function press() { // a tap / the START button
    if (mode === 'title' && mt > 0.6) { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.07, i * 0.07)); go('brief'); }
    else if (mode === 'fixC') { power = Math.min(1, power + 0.085); tone(300 + power * 600, 0.08, 'square', 0.06); if (power >= 1) go('launch'); }
  }
  const pd = e => { ac(); const [x, y] = lp(e); ptr.down = true; ptr.x = x; ptr.y = y; setH(x, y); press();
    if (mode === 'fixA') { drag = parts.filter(p => !p.done).sort((a, b) => Math.hypot(a.x - ptr.hx, a.y - ptr.hy) - Math.hypot(b.x - ptr.hx, b.y - ptr.hy))[0]; if (drag && Math.hypot(drag.x - ptr.hx, drag.y - ptr.hy) > 30) drag = null; if (drag) pop(); }
    if (mode === 'fixB') { drag = null; for (let i = 0; i < 4; i++) if (!wires[i] && Math.hypot(92 - ptr.hx, 78 + i * 30 - ptr.hy) < 22) { drag = { i }; pop(); } } };
  const pm = e => { if (!ptr.down) return; const [x, y] = lp(e), dx = x - ptr.x, dy = y - ptr.y; ptr.x = x; ptr.y = y; setH(x, y); if (mode === 'play' && lvl < 3) { tx = clamp(tx + dx / SCR.w * XB * 2.7, -XB, XB); ty = clamp(ty - dy / SCR.h * YB * 2.7, -YB, YB); } if (mode === 'fixA' && drag) { drag.x = ptr.hx; drag.y = ptr.hy; } };
  const pu = () => { ptr.down = false;
    if (mode === 'fixA' && drag) { const p = drag; drag = null; if (Math.hypot(p.x - p.hx, p.y - p.hy) < 30) { p.done = true; ship.parts[p.k].forEach(m => m.visible = p.k !== 'eng' || m !== ship.flames[1]); sdThump(); tone(880, 0.2, 'square', 0.07); score += 500; flash = 0.5; if (parts.every(q => q.done)) s.later(() => go('fixB'), 700); } else { p.x = p.home[0]; p.y = p.home[1]; boop(); } }
    if (mode === 'fixB' && drag) { const i = drag.i; drag = null; for (let j = 0; j < 4; j++) if (Math.hypot(260 - ptr.hx, 78 + j * 30 - ptr.hy) < 24) { if (wR[j] === i) { wires[i] = true; sdCoin(); score += 250; if (wires.every(Boolean)) s.later(() => go('fixC'), 700); } else boop(); } } };
  const kd = e => { if (!alive) return; if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(e.key)) e.preventDefault(); if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { ac(); press(); } keys[e.key] = 1; }, ku = e => { keys[e.key] = 0; };
  o.scene.addEventListener('pointerdown', pd); o.scene.addEventListener('pointermove', pm); o.scene.addEventListener('pointerup', pu); o.scene.addEventListener('pointercancel', pu);
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); applyVolumes(); if (R3) { R3.dispose(); try { R3.forceContextLoss(); } catch (e) {} } };
  s.dbg = () => ({ mode, lvl, sx, sy, tx, ty, dist, D1, kills, bossOn, bossHp, rocks, ufos, boss, orbs, parts, wR, wires, power, score, shield, SCR, GW, GH, set: (x, y) => { tx = x; ty = y; }, press, jump: n => { lvl = n - 1; go('brief'); } });
  /* ---- the game ---- */
  function flyShip(dt) {
    const kx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), ky = (keys.ArrowUp || keys.w ? 1 : 0) - (keys.ArrowDown || keys.s ? 1 : 0);
    tx = clamp(tx + kx * 9 * dt, -XB, XB); ty = clamp(ty + ky * 6 * dt, -YB, YB);
    const ox = sx; sx += (tx - sx) * Math.min(1, dt * 9); sy += (ty - sy) * Math.min(1, dt * 9); vx = (sx - ox) / Math.max(dt, 0.001);
    ship.g.position.set(sx, sy, 0); ship.g.rotation.set((ty - sy) * 0.12, 0, clamp(-vx * 0.06, -0.7, 0.7)); ship.g.visible = inv <= 0 || Math.floor(T * 14) % 2 === 0;
    const wx = sx * 0.55 - 3.1, wy = sy * 0.6 + 0.7 + Math.sin(T * 1.7) * 0.4; wing.g.position.x += (wx - wing.g.position.x) * Math.min(1, dt * 3); wing.g.position.y += (wy - wing.g.position.y) * Math.min(1, dt * 3); wing.g.position.z = -3.5; wing.g.rotation.set(0, 0, Math.sin(T * 1.3) * 0.25);
    cam.position.set(sx * 0.4 + (shake ? rnd(-0.25, 0.25) * shake : 0), 1.3 + sy * 0.32 + (shake ? rnd(-0.2, 0.2) * shake : 0), 7); cam.lookAt(sx * 0.55, sy * 0.5, -22);
    [ship, wing].forEach(sh => sh.flames.forEach((f, i) => { f.visible = true; f.scale.y = 0.7 + Math.abs(Math.sin(T * 30 + i)) * 0.6; }));
    const p = sg.attributes.position; for (let i = 0; i < SN; i++) { let z = p.getZ(i) + SPD * 1.4 * dt; if (z > 10) z -= 210; p.setZ(i, z); } p.needsUpdate = true;
  }
  function playL1(dt) {
    dist += SPD * dt; spawnT -= dt; ringT -= dt; const pr = dist / D1;
    if (spawnT <= 0) { spawnT = 0.45 - pr * 0.18; const a = free(rocks); if (a) { const aim = Math.random() < 0.38; a.position.set(aim ? sx + rnd(-1, 1) : rnd(-6.5, 6.5), aim ? sy + rnd(-0.8, 0.8) : rnd(-3.6, 3.6), -105); a.userData.r = rnd(0.8, 1.7); a.scale.set(a.userData.r, a.userData.r * rnd(0.7, 1), a.userData.r); a.userData.w = [rnd(-2, 2), rnd(-2, 2)]; a.visible = true; } }
    if (ringT <= 0) { ringT = 3.2; const r = free(rings); if (r) { r.position.set(rnd(-3.6, 3.6), rnd(-1.8, 1.8), -105); r.visible = true; } }
    rocks.forEach(a => { if (!a.visible) return; a.position.z += SPD * dt; a.rotation.x += a.userData.w[0] * dt; a.rotation.y += a.userData.w[1] * dt; if (Math.abs(a.position.z) < 1.3 && Math.hypot(a.position.x - sx, a.position.y - sy) < a.userData.r * 0.8 + 0.6) { hurt(); a.visible = false; boom(a.position.x, a.position.y, 0, 8); } if (a.position.z > 9) a.visible = false; });
    rings.forEach(r => { if (!r.visible) return; r.position.z += SPD * dt; r.rotation.z += dt * 2; if (Math.abs(r.position.z) < 1.4 && Math.hypot(r.position.x - sx, r.position.y - sy) < 1.5) { r.visible = false; score += 100; sdCoin(); flash = 0.25; } if (r.position.z > 9) r.visible = false; });
    if (dist >= D1) go('clear');
  }
  function playL2(dt) {
    fireT -= dt; if (fireT <= 0) { fireT = 0.19; const l = free(lasers); if (l) { l.position.set(sx + (step % 2 ? 0.5 : -0.5), sy, -1.6); l.visible = true; tone(1250, 0.06, 'square', 0.022); } const w = free(lasers); if (w && Math.random() < 0.35) { w.position.set(wing.g.position.x, wing.g.position.y, -5); w.visible = true; } step++; }
    const act = ufos.filter(u => u.visible).length;
    if (!bossOn && act < 3 && spawned < KILLS && (spawnT -= dt) <= 0) { spawnT = 0.8; const u = free(ufos); if (u) { spawned++; u.position.set(rnd(-9, 9), rnd(4, 7), -85); u.userData.h = [rnd(-3.6, 3.6), rnd(-1.6, 2), rnd(0, 6)]; u.userData.t = 0; u.userData.hp = 2; u.userData.f = rnd(2, 3.5); u.scale.setScalar(1.3); u.visible = true; } }
    if (!bossOn && kills >= KILLS && !act) { bossOn = true; bossHp = 30; bossT = 0; boss.visible = true; boss.position.set(0, 9, -90); say2('MOTHERSHIP!', 1800); tell('er_boss'); sdChirp(); }
    const shoot = (x, y, z) => { const b = free(orbs); if (!b) return; b.position.set(x, y, z); const d = Math.hypot(sx - x, sy - y, z); b.userData.v = [(sx - x) / d * 17, (sy - y) / d * 17, -z / d * 17]; b.visible = true; tone(190, 0.2, 'sawtooth', 0.05); };
    ufos.forEach(u => { if (!u.visible) return; const d = u.userData; d.t += dt; const [hx, hy, ph] = d.h, k = Math.min(1, d.t / 1.3), wxp = hx + Math.sin(d.t * 1.3 + ph) * 1.7, wyp = hy + Math.cos(d.t * 1.7 + ph) * 0.7; u.position.x += (wxp - u.position.x) * Math.min(1, dt * 4); u.position.y += (wyp - u.position.y) * Math.min(1, dt * 4); u.position.z = -85 + 64 * ease(k); u.rotation.y += dt * 3; u.rotation.z = Math.sin(d.t * 2) * 0.15; d.dome.material.emissive.setHex(d.fl > 0 ? 0xffffff : 0x1c7a3a); if (d.fl > 0) d.fl -= dt; if (k >= 1 && (d.f -= dt) <= 0) { d.f = rnd(2.6, 4.2); shoot(u.position.x, u.position.y, u.position.z); } });
    if (bossOn && boss.visible) { bossT += dt; const k = Math.min(1, bossT / 2); boss.position.set(Math.sin(bossT * 0.8) * 3.4, 0.7 + Math.sin(bossT * 1.25) * 1.3 + (1 - ease(k)) * 9, -90 + 54 * ease(k)); boss.rotation.y += dt * 1.6; boss.userData.dome.material.emissive.setHex(bossFlash > 0 ? 0xffffff : 0x1c7a3a); bossFlash -= dt; if (k >= 1 && (spawnT -= dt) <= 0) { spawnT = 1.9; shoot(boss.position.x - 2, boss.position.y - 0.6, boss.position.z); shoot(boss.position.x + 2, boss.position.y - 0.6, boss.position.z); } }
    lasers.forEach(l => { if (!l.visible) return; l.position.z -= 120 * dt; if (l.position.z < -95) { l.visible = false; return; }
      for (const u of ufos) if (u.visible && Math.abs(l.position.z - u.position.z) < 3.2 && Math.abs(l.position.x - u.position.x) < 1.45 && Math.abs(l.position.y - u.position.y) < 0.95) { l.visible = false; u.userData.fl = 0.08; if (--u.userData.hp <= 0) { u.visible = false; kills++; score += 200; boom(u.position.x, u.position.y, u.position.z, 12, 12); if (kills === 4) tell('er_nice2'); } else tone(700, 0.05, 'square', 0.05); return; }
      if (bossOn && boss.visible && Math.abs(l.position.z - boss.position.z) < 3.4 && Math.abs(l.position.x - boss.position.x) < 4.2 && Math.abs(l.position.y - boss.position.y) < 1.6) { l.visible = false; bossFlash = 0.07; bossHp--; score += 50; tone(520, 0.05, 'square', 0.05); if (bossHp <= 0) { boss.visible = false; score += 1500; for (let i = 0; i < 4; i++) s.later(() => boom(boss.position.x + rnd(-3, 3), boss.position.y + rnd(-1, 1), boss.position.z, 11, 16), i * 160); orbs.forEach(b => b.visible = false); shake = 1; flash = 1; s.later(() => { if (alive) go('clear'); }, 900); } } });
    orbs.forEach(b => { if (!b.visible) return; const v = b.userData.v; b.position.x += v[0] * dt; b.position.y += v[1] * dt; b.position.z += v[2] * dt; b.rotation.y += dt * 6; if (Math.abs(b.position.z) < 1 && Math.hypot(b.position.x - sx, b.position.y - sy) < 1.0) { b.visible = false; hurt(); } if (b.position.z > 8) b.visible = false; });
  }
  function update(dt) {
    mt += dt; if (inv > 0) inv -= dt; shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 3); if (msgT > 0) msgT -= dt; fade += (fadeTo - fade) * Math.min(1, dt * 5); shown += (score - shown) * Math.min(1, dt * 8);
    bits.forEach(b => { if (!b.visible) return; const v = b.userData.v; b.position.x += v[0] * dt; b.position.y += v[1] * dt; b.position.z += v[2] * dt; b.rotation.x += dt * 9; if ((b.userData.l -= dt) <= 0) b.visible = false; });
    if (mode === 'boot') { if (mt > 0.9) go('title'); }
    else if (mode === 'title') { ship.g.rotation.set(0.25, T * 0.9, Math.sin(T) * 0.2); ship.flames.forEach(f => f.visible = false); cam.position.set(0, 0.5, 8); cam.lookAt(0, 0.6, 0); const p = sg.attributes.position; for (let i = 0; i < SN; i++) { let z = p.getZ(i) + 14 * dt; if (z > 10) z -= 210; p.setZ(i, z); } p.needsUpdate = true; }
    else if (mode === 'brief') { if (lvl < 3) flyShip(dt); else cam.lookAt(0, 0.8, 0); if (mt > 2.6) go(lvl < 3 ? 'play' : 'fixA'); }
    else if (mode === 'play') { flyShip(dt); if (lvl === 1) playL1(dt); else playL2(dt); }
    else if (mode === 'clear') { flyShip(dt); rocks.forEach(a => { if (a.visible) a.position.z += SPD * dt; }); if (mt > 2.6) { if (lvl === 2) go('crash'); else go('brief'); } }
    else if (mode === 'crash') { tx += Math.sin(T * 9) * 0.3; ty -= dt * 0.9; flyShip(dt); ship.g.rotation.z += Math.sin(T * 14) * 0.25; if (Math.random() < 0.5) { const b = free(bits); if (b) { b.position.set(sx + 0.4, sy, 1.4); b.userData.v = [rnd(-1, 1), rnd(0, 2), 12]; b.userData.l = 0.5; b.visible = true; } } if (mt > 1.9) fadeTo = 1; if (mt > 2.8) go('brief'); }
    else if (mode === 'fixA' || mode === 'fixB' || mode === 'fixC') {
      cam.position.set(2.7 + Math.sin(T * 0.4) * 0.35, 1.75, 4.1); cam.lookAt(0, 0.8, 0);
      parts.forEach(p => { if (p.done) return; ship.parts[p.k][p.k === 'eng' ? 0 : 1].getWorldPosition(V); [p.hx, p.hy] = proj(V); });
      if (mode === 'fixC') { power = Math.max(0, power - dt * 0.13); ship.flames.forEach(f => { f.visible = power > 0.15; f.scale.y = power * (0.6 + Math.random() * 0.5); }); }
    }
    else if (mode === 'launch') { const a = mt * mt * 5; ship.g.position.y = 0.85 + a; ship.g.rotation.x = -Math.min(0.5, mt * 0.25); ship.flames.forEach(f => { f.visible = true; f.scale.y = 1.6 + Math.random(); }); shake = 0.5; cam.position.set(2.7 + rnd(-0.08, 0.08), 1.75 + rnd(-0.08, 0.08), 4.1); cam.lookAt(0, 0.8 + a * 0.75, 0); if (Math.random() < 0.6) { const b = free(bits); if (b) { b.position.set(rnd(-1, 1), 0.3, rnd(-1, 1) + 1); b.userData.v = [rnd(-5, 5), rnd(0, 2), rnd(-5, 5)]; b.userData.l = 0.6; b.visible = true; } } if (mt > 1.8) fadeTo = 1; if (mt > 2.6) go('end'); }
    // chiptune
    if (mode !== 'wait' && mode !== 'boot' && mode !== 'end') { musT -= dt; if (musT <= 0) { musT = mode === 'play' && lvl === 2 ? 0.14 : 0.17; const i = step++ % 16, B = [110, 110, 165, 110, 131, 131, 196, 131, 98, 98, 147, 98, 123, 123, 185, 147], Ld = [440, 0, 523, 659, 0, 523, 440, 0, 392, 0, 494, 587, 0, 494, 392, 330]; tone(B[i], 0.13, 'square', 0.03); if (Ld[i] && mode !== 'fixB') tone(Ld[i] * (lvl === 2 ? 0.75 : 1), 0.12, 'square', 0.022); if (i % 4 === 2) sdNoise(0.04, 6000, 1, 0.025, 'highpass'); } }
  }
  /* ---- HUD (drawn at console resolution, so the text is chunky like the real thing) ---- */
  const txt = (t, x, y, c = '#fff', px = 10, al = 'left') => { H.font = `bold ${px}px "Courier New",monospace`; H.textAlign = al; H.textBaseline = 'top'; H.fillStyle = '#000'; H.fillText(t, x + 1, y + 1); H.fillStyle = c; H.fillText(t, x, y); };
  const bar = (x, y, w, h, f, c) => { H.fillStyle = '#000'; H.fillRect(x - 1, y - 1, w + 2, h + 2); H.fillStyle = '#2a2f4a'; H.fillRect(x, y, w, h); H.fillStyle = c; H.fillRect(x, y, Math.round(w * clamp(f, 0, 1)), h); };
  const WC = ['#ff4d6d', '#ffd23f', '#49a6ff', '#68f08a'];
  function hud() {
    H.clearRect(0, 0, GW, GH); const blink = Math.floor(T * 2.5) % 2 === 0, sc6 = String(Math.round(shown)).padStart(6, '0');
    if (mode === 'title') {
      const lt = 'STAR CADETS', cols = ['#ff4d6d', '#ffd23f', '#68f08a', '#49a6ff']; H.font = 'bold 34px "Courier New",monospace'; H.textAlign = 'center'; H.textBaseline = 'top'; let x = GW / 2 - lt.length * 10 + 10;
      for (let i = 0; i < lt.length; i++) { const y = 34 + Math.round(Math.sin(T * 3 + i * 0.6) * 3); H.fillStyle = '#1a1040'; H.fillText(lt[i], x + 2, y + 3); H.fillStyle = cols[i % 4]; H.fillText(lt[i], x, y); x += 20; }
      txt('64', GW / 2, 70, '#fff', 30, 'center'); if (blink) txt('PRESS START', GW / 2, 192, '#fff', 14, 'center'); txt('2 PLAYERS   (C) COUSIN SOFT', GW / 2, 220, '#9aa3ff', 9, 'center');
    } else if (mode === 'brief') {
      H.fillStyle = 'rgba(0,0,30,.55)'; H.fillRect(0, 84, GW, 72); txt('MISSION ' + lvl, GW / 2, 92, '#ffd23f', 20, 'center'); txt(['ASTEROID BELT', 'ALIEN ATTACK', 'SHIP REPAIR'][lvl - 1], GW / 2, 118, '#fff', 14, 'center'); txt(['DRAG OR ARROW KEYS TO FLY', 'AUTO LASERS: JUST AIM!', 'FIX IT AND LIFT OFF'][lvl - 1], GW / 2, 138, '#9aa3ff', 9, 'center');
    } else if (mode === 'clear') { txt('MISSION ' + lvl + ' CLEAR!', GW / 2, 96, blink ? '#ffd23f' : '#fff', 20, 'center'); txt('BONUS 1000', GW / 2, 124, '#68f08a', 12, 'center'); }
    else if (mode === 'end') { H.fillStyle = '#060822'; H.fillRect(0, 0, GW, GH); txt('MISSION COMPLETE!', GW / 2, 60, '#ffd23f', 22, 'center'); txt('SCORE ' + sc6, GW / 2, 100, '#fff', 16, 'center'); txt('PILOTS: ADRIAN + ERALDI', GW / 2, 132, '#68f08a', 11, 'center'); txt('THE END', GW / 2, 170, blink ? '#ff4d6d' : '#fff', 18, 'center'); return; }
    if (mode === 'play' || mode === 'clear' || mode === 'crash' || (mode === 'brief' && lvl < 3)) {
      txt('SHIELD', 8, 8, '#9aa3ff', 9); for (let i = 0; i < 3; i++) { H.fillStyle = '#000'; H.fillRect(48 + i * 14, 7, 12, 10); H.fillStyle = i < shield ? '#68f08a' : '#3a3f5a'; H.fillRect(49 + i * 14, 8, 10, 8); }
      txt(sc6, GW - 8, 8, '#fff', 12, 'right');
      if (lvl === 1) { txt('DISTANCE', 8, GH - 18, '#9aa3ff', 9); bar(60, GH - 17, GW - 70, 7, dist / D1, '#ffd23f'); }
      if (lvl === 2 && mode === 'play') { if (bossOn) { txt('MOTHERSHIP', 8, GH - 18, '#ff4d6d', 9); bar(72, GH - 17, GW - 82, 7, bossHp / 30, '#ff4d6d'); } else txt('ALIENS ' + kills + '/' + KILLS, 8, GH - 18, '#68f08a', 10);
        V.set(sx, sy, -21); const [rx, ry] = proj(V); H.strokeStyle = '#7dff7a'; H.lineWidth = 1; H.strokeRect(Math.round(rx) - 6.5, Math.round(ry) - 6.5, 13, 13); H.fillStyle = '#7dff7a'; H.fillRect(Math.round(rx) - 1, Math.round(ry) - 1, 2, 2); }
    }
    if (mode === 'fixA' || mode === 'fixB' || mode === 'fixC' || mode === 'launch') {
      txt(sc6, GW - 8, 8, '#fff', 12, 'right'); txt('MISSION 3', 8, 8, '#ffd23f', 10);
      if (mode === 'fixA') {
        txt('1/3 PUT THE PARTS BACK', GW / 2, 30, '#fff', 11, 'center'); H.fillStyle = 'rgba(0,0,30,.6)'; H.fillRect(72, 186, 208, 46);
        parts.forEach(p => { if (p.done) return; const r = 12 + Math.round(Math.sin(T * 6) * 2); H.strokeStyle = drag === p ? '#fff' : '#ffd23f'; H.lineWidth = 2; H.strokeRect(Math.round(p.hx) - r, Math.round(p.hy) - r, r * 2, r * 2); });
        parts.forEach(p => { if (p.done) return; const x = Math.round(p.x), y = Math.round(p.y); H.fillStyle = '#000'; H.fillRect(x - 17, y - 17, 34, 34); H.fillStyle = drag === p ? '#fff' : '#cfd6f5'; H.fillRect(x - 16, y - 16, 32, 32);
          if (p.k === 'wing') { H.fillStyle = '#2f6de0'; H.beginPath(); H.moveTo(x - 12, y + 9); H.lineTo(x + 12, y + 3); H.lineTo(x + 12, y - 9); H.lineTo(x - 2, y - 2); H.closePath(); H.fill(); }
          else if (p.k === 'eng') { H.fillStyle = '#6f7896'; H.fillRect(x - 7, y - 11, 14, 16); H.fillStyle = '#ffa52a'; H.fillRect(x - 4, y + 5, 8, 7); }
          else { H.fillStyle = '#6f7896'; H.fillRect(x - 1, y - 4, 3, 14); H.fillStyle = '#ffd23f'; H.beginPath(); H.moveTo(x - 10, y - 10); H.lineTo(x + 10, y - 10); H.lineTo(x, y - 2); H.closePath(); H.fill(); } });
      } else if (mode === 'fixB') {
        H.fillStyle = 'rgba(8,10,40,.88)'; H.fillRect(60, 46, 232, 164); H.strokeStyle = '#9aa3ff'; H.lineWidth = 2; H.strokeRect(61, 47, 230, 162); txt('2/3 CONNECT THE WIRES', GW / 2, 52, '#fff', 11, 'center');
        for (let i = 0; i < 4; i++) { const y = 78 + i * 30, j = wR.indexOf(i); H.lineWidth = 4; if (wires[i]) { H.strokeStyle = WC[i]; H.beginPath(); H.moveTo(92, y); H.lineTo(176, (y + 78 + j * 30) / 2); H.lineTo(260, 78 + j * 30); H.stroke(); } else if (drag && drag.i === i) { H.strokeStyle = WC[i]; H.beginPath(); H.moveTo(92, y); H.lineTo(ptr.hx, ptr.hy); H.stroke(); } }
        for (let i = 0; i < 4; i++) { const y = 78 + i * 30; H.fillStyle = '#000'; H.fillRect(80, y - 10, 22, 20); H.fillRect(250, y - 10, 22, 20); H.fillStyle = WC[i]; H.fillRect(82, y - 8, 18, 16); H.fillStyle = WC[wR[i]]; H.fillRect(252, y - 8, 18, 16); }
      } else if (mode === 'fixC') {
        txt('3/3 POWER UP!', GW / 2, 30, '#fff', 11, 'center'); bar(96, 196, 160, 12, power, power > 0.7 ? '#68f08a' : '#ffd23f'); txt('ENGINE', 52, 198, '#9aa3ff', 9);
        const r = blink ? 17 : 15; H.fillStyle = '#000'; H.beginPath(); H.arc(GW / 2, 160, r + 2, 0, 7); H.fill(); H.fillStyle = '#3d8bfd'; H.beginPath(); H.arc(GW / 2, 160, r, 0, 7); H.fill(); txt('A', GW / 2, 152, '#fff', 16, 'center'); txt('TAP! TAP! TAP!', GW / 2, 124, blink ? '#ffd23f' : '#fff', 13, 'center');
      }
    }
    if (msgT > 0 && msg) txt(msg, GW / 2, 60, Math.floor(T * 6) % 2 ? '#ff4d6d' : '#fff', 16, 'center');
    if (flash > 0) { H.fillStyle = `rgba(255,255,255,${flash * 0.6})`; H.fillRect(0, 0, GW, GH); }
    if (fade > 0.01) { H.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`; H.fillRect(0, 0, GW, GH); }
  }
  const scan = document.createElement('canvas'); scan.width = 4; scan.height = 3; { const c = scan.getContext('2d'); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, 2, 4, 1); } let scanP = null;
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; T += dt;
    if (Math.abs(zTo - zf) > 0.002) { zf += (zTo - zf) * Math.min(1, dt * 2.6); o.refit(); }
    update(dt); if (R3 && mode !== 'wait') R3.render(sc, cam); hud();
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    if (mode !== 'wait') {
      const on = mode === 'boot' ? ease(Math.min(1, mt / 0.5)) : 1, hh = Math.max(4, SCR.h * on);
      g.save(); g.beginPath(); g.roundRect(SCR.x, SCR.y + (SCR.h - hh) / 2, SCR.w, hh, 16); g.clip();
      g.imageSmoothingEnabled = false; if (R3) g.drawImage(gl, SCR.x, SCR.y, SCR.w, SCR.h); else { g.fillStyle = '#060822'; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h); } g.drawImage(hc, SCR.x, SCR.y, SCR.w, SCR.h); g.imageSmoothingEnabled = true;
      scanP = scanP || g.createPattern(scan, 'repeat'); g.fillStyle = scanP; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
      const vg = g.createRadialGradient(SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, SCR.h * 0.35, SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, SCR.w * 0.72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = vg; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
      const gg = g.createLinearGradient(SCR.x, SCR.y, SCR.x + SCR.w * 0.5, SCR.y + SCR.h * 0.6); gg.addColorStop(0, 'rgba(255,255,255,.10)'); gg.addColorStop(0.5, 'rgba(255,255,255,0)'); g.fillStyle = gg; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
      if (mode === 'boot') { g.fillStyle = `rgba(255,255,255,${1 - on})`; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h); }
      g.restore();
    }
    // the two players on the rug
    const hop = mode === 'end' || mode === 'clear' ? Math.abs(Math.sin(T * 7)) * 14 : 0, lean = mode === 'play' ? clamp(vx * 0.004, -0.06, 0.06) : 0;
    drawSpr(g, o.IM.p_eraldi, 292, 776 - hop - Math.sin(T * 2.1) * 3, 310, lean * 0.6); drawSpr(g, o.IM.l3_adrpad, 1084, 776 - hop - Math.sin(T * 2.4 + 1) * 3, 292, lean);
  }
  o.load(['p_eraldi', 'l3_adrpad']).then(() => {
    if (!alive) return; raf = requestAnimationFrame(frame);
    try { if (BUS.music) BUS.music.gain.setTargetAtTime(0, ac().currentTime, 0.4); } catch (e) {}
    if (!R3) { tell('er_hi'); s.later(() => winStage('Space heroes!', null, 2500), 2500); return; }
    Promise.all([tell('er_hi'), new Promise(r => s.later(r, 2200))]).then(() => { if (!alive) return; zTo = 1; s.later(() => { sdChirp(); mode = 'boot'; mt = 0; }, 700); });
  });
}

/* ---------- 🎮 Break time (Level 1): "Drako's Quest" — a retro side-scroller on the playroom TV.
   Stage 1 meadow run + giant hedgehog boss · Stage 2 underwater swim (mermaid clues, seahorse ride) + octopus boss ·
   Stage 3 forest maze (berries, hedgehogs) that ends at the princess's tower. Drawn at 352x240 like a real console game. ---------- */
const DG_MAZE = ['###############', '#D....#...o..T#', '#.##.##.#.###.#', '#.#...H...#...#', '#.#.##.##.#.#.#', '#...#...#...#.#', '#.#.#.#.###.#.#', '#o#...#.....H.#', '###############'];
function stDragon() {
  const s = stage({ title: 'Break time: video game', icon: 'dg_dragon', accent: '#3aa655', accent2: '#1f6a34', bg: 'l3_tvroom', steps: 3 });
  const o = l3Scene(s, 'l3_tvroom', 'adrian'); const g = o.g; l3xStyle(); s.m.classList.add('spmode');
  const GW = 352, GH = 240, SCR = { x: 409, y: 104, w: 549, h: 375 }, GY = 196;
  const FW = { x: 683, y: 404, w: 920, h: 716 }, FT = { x: 683, y: 291, w: 650, h: 500 };
  let zf = 0, zTo = 0;
  o.refit = () => {
    const r = o.scene.getBoundingClientRect(), sw = r.width || 1, sh = r.height || 1, e = ease(zf), F = { x: FW.x + (FT.x - FW.x) * e, y: FW.y + (FT.y - FW.y) * e, w: FW.w + (FT.w - FW.w) * e, h: FW.h + (FT.h - FW.h) * e };
    const k = Math.min(sw / F.w, sh / F.h), cw = L3W * k, ch = L3H * k; let ox = sw / 2 - F.x * k, oy = sh / 2 - F.y * k;
    ox = cw >= sw ? Math.min(0, Math.max(sw - cw, ox)) : (sw - cw) / 2; oy = ch >= sh ? Math.min(0, Math.max(sh - ch, oy)) : (sh - ch) / 2;
    o.fit = { k, ox, oy, sw, sh }; o.cv.style.width = cw + 'px'; o.cv.style.height = ch + 'px'; o.cv.style.transform = `translate(${ox}px,${oy}px)`;
  };
  o.refit();
  const hc = document.createElement('canvas'); hc.width = GW; hc.height = GH; const H = hc.getContext('2d'); H.imageSmoothingEnabled = false;
  /* ---- tiny hand-made pixel art ---- */
  const PAL = { k: '#1b1b2a', w: '#ffffff', r: '#e5383b', y: '#ffd23f', o: '#ff8a2a', g: '#3bbf5a', G: '#1f7a3a', b: '#49a6ff', p: '#f58ac0', P: '#9b5de5', n: '#8a5a33', N: '#5b3a1e', s: '#b9bcc4', S: '#6f7896', c: '#fff3c4' };
  const pix = (rows, swap) => { const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const x = c.getContext('2d'); rows.forEach((r, j) => [...r].forEach((ch, i) => { ch = (swap && swap[ch]) || ch; if (PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, j, 1, 1); } })); return c; };
  const APPLE = ['....N...', '...NG...', '.rr.rr..', 'rrrrrrr.', 'rwrrrrr.', 'rrrrrrr.', '.rrrrr..', '..r.r...'];
  const PX = {
    flower: pix(['..p.p..', '.ppypp.', '..pyp..', '.ppypp.', '..p.p..', '...G...', '.G.G...', '..GG...']), apple: pix(APPLE), gold: pix(APPLE, { r: 'y', w: 'c' }),
    cherry: pix(['....G...', '...G.G..', '..G...G.', '.rr...rr', 'rwrr.rwr', 'rrrr.rrr', '.rr...rr']), banana: pix(['......yN', '.....yy.', '....yyy.', 'y..yyyy.', 'yyyyyy..', '.yyyy...']),
    rock: pix(['....ssss....', '..sssssSs...', '.sswsssSSs..', 'sswssssSSSs.', 'sssssssSSSSs', 'ssssssSSSSSs', 'SsssSSSSSSSS', '.SSSSSSSSSS.']), heart: pix(['.rr.rr.', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...']),
    pepper: pix(['....GG.', '...G...', '..rr...', '.rrrr..', '.rwrr..', '..rrrr.', '...rrr.', '....rr.']), pearl: pix(['.wwww.', 'wwwwcw', 'wwwccw', 'wwcccS', 'wccccS', '.cSSS.']),
    shell: pix(['..ppp..', '.pwpwp.', 'pwpwpwp', 'pwpwpwp', '.ppppp.', '..ccc..']), berry: pix(['..G..', '.PP..', 'PwPP.', 'PPPP.', '.PP..']),
  };
  /* ---- state ---- */
  let alive = true, raf = 0, T = 0, lastT = performance.now(), mode = 'wait', mt = 0, lvl = 0, score = 0, shown = 0, hearts = 3, inv = 0, flash = 0, shake = 0, msg = null, msgT = 0, musT = 0, step = 0;
  const D = { x: 70, y: GY, vy: 0, air: false, jumps: 0, ty: 120, face: 1 };
  let cx = 0, objs = [], shots = [], foe = [], puffs = [], skill = null, skT = 0, fireT = 0, boss = null, nextX = 0, hold = false, trapped = null, ride = 0, clue = null, clueN = 0, bT = 0, pT = 0;
  let mz = null, IM = null;
  const LEN1 = 2500, LEN2 = 2300, keys = {}, ptr = { down: false, x: 0, y: 0, sx: 0, sy: 0 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), say2 = (t, ms = 1500) => { msg = t; msgT = ms / 1000; };
  const puff = (x, y, c = '#fff', n = 7) => { for (let i = 0; i < n; i++) puffs.push({ x, y, vx: rnd(-50, 50), vy: rnd(-70, 10), t: 0, c }); };
  const add = (n, x, y) => { score += n; puffs.push({ x, y, vx: 0, vy: -26, t: 0, txt: '+' + n }); };
  function hurt() {
    if (inv > 0 || skill === 'star') return; hearts--; inv = 1.6; shake = 1; flash = 0.6; sdBonk(); D.vy = -120;
    if (hearts <= 0) { hearts = 3; inv = 2.6; say2('TRY AGAIN! HEARTS REFILLED'); score = Math.max(0, score - 100); }
  }
  function go(m) {
    mode = m; mt = 0;
    if (m === 'title') zTo = 1;
    if (m === 'card') { lvl++; objs = []; shots = []; foe = []; boss = null; skill = null; trapped = null; ride = 0; clue = null; cx = 0; nextX = 260; hearts = 3; inv = 0; [784, 988, 1175].forEach((f, i) => tone(f, 0.14, 'square', 0.06, i * 0.12)); }
    if (m === 'run') { D.x = 70; D.y = GY; D.vy = 0; D.air = false; o.coachSay('Tap to jump! Hold to jump higher.'); }
    if (m === 'boss1') { objs = []; foe = []; shots = []; boss = { x: GW + 60, y: GY, hp: 5, fl: 0 }; bT = 1.6; pT = 2.2; say2('GIANT HEDGEHOG!', 1800); sdChirp(); o.coachSay('Jump the needles. Grab a pepper to breathe fire!'); }
    if (m === 'swim') { D.x = 80; D.y = D.ty = 120; clueN = 0; clue = { l: ['PSST, DRAKO!', 'THE OCTOPUS IS', 'AFRAID OF PEARLS!'], t: 0 }; o.coachSay('Drag up and down to swim!'); }
    if (m === 'boss2') { objs = []; foe = []; shots = []; boss = { x: GW + 70, y: 118, hp: 5, fl: 0 }; bT = 1.8; pT = 1.5; say2('BIG OCTOPUS!', 1800); sdChirp(); o.coachSay('Dodge the ink. Catch a pearl to throw it!'); }
    if (m === 'clear') { s.star(lvl); chime(); score += 1000; }
    if (m === 'maze') { setupMaze(); o.coachSay('Swipe to walk. Eat all the berries!'); }
    if (m === 'ending') { s.star(3); chime(); score += 2000; say('dg_thanks'); }
    if (m === 'end') { zTo = 0; confetti(30, ['🐲', '👑', '⭐', '💖']); s.later(() => { if (alive) winStage('You found the princess!', null, 3000); }, 3600); }
  }
  /* ---- stage 1: the meadow ---- */
  function spawn1() {
    while (nextX < cx + GW + 60 && nextX < LEN1 - 120) {
      const x = nextX, r = Math.random(), easy = x < 520;
      if (x % 640 < 100 && x > 300) objs.push({ k: 'box', x, y: 146, sk: pick(['wing', 'star', 'fire']) });
      else if (r < (easy ? 0.2 : 0.34)) foe.push({ k: 'hog', x, vx: -16 });
      else if (r < (easy ? 0.4 : 0.58)) foe.push({ k: 'rock', x, vx: 0 });
      else { const kind = pick(['flower', 'apple', 'cherry', 'banana']), up = Math.random() < 0.45; for (let i = 0; i < 3; i++) objs.push({ k: 'it', kind, x: x + i * 16, y: up ? 158 - Math.sin(i / 2 * Math.PI) * 14 : 186 }); }
      nextX += rnd(easy ? 105 : 84, easy ? 130 : 118);
    }
  }
  function jump() {
    if (mode !== 'run' && mode !== 'boss1') return;
    if (!D.air || (skill === 'wing' && D.jumps < 2)) { D.vy = -212; D.air = true; D.jumps++; tone(420, 0.1, 'square', 0.05); tone(640, 0.1, 'square', 0.05, 0.06); }
  }
  function land(dt) { // gravity, shared by the run and its boss
    if (D.air) { D.vy += (hold && D.vy < 0 ? 330 : 560) * dt; if (skill === 'wing' && D.vy > 60 && hold) D.vy = 60; D.y += D.vy * dt; if (D.y >= GY) { D.y = GY; D.air = false; D.vy = 0; D.jumps = 0; } }
  }
  const fire = () => { shots.push({ x: D.x + 14, y: D.y - 15, vx: 200, k: 'fire' }); tone(240, 0.15, 'sawtooth', 0.05); };
  function play1(dt) {
    const v = 62; cx += v * dt; spawn1(); land(dt);
    if (skill === 'fire' && (fireT -= dt) <= 0) { fireT = 0.85; fire(); }
    foe.forEach(f => { f.x += f.vx * dt; const sx = f.x - cx; if (Math.abs(sx - D.x) < 15 && D.y > GY - (f.k === 'hog' ? 16 : 12)) { if (skill === 'star') { f.dead = 1; puff(sx, GY - 8); add(50, sx, GY - 20); } else if (inv <= 0) { hurt(); if (f.k === 'rock') f.dead = 1; } } });
    objs.forEach(ob => { const sx = ob.x - cx;
      if (ob.k === 'it' && Math.abs(sx - D.x) < 12 && ob.y < D.y + 2 && ob.y > D.y - 34) { ob.dead = 1; add(ob.kind === 'flower' ? 20 : 50, sx, ob.y - 6); sdCoin(); }
      if (ob.k === 'box' && Math.abs(sx - D.x) < 13 && D.y - 30 < ob.y + 7 && D.y > ob.y) { ob.dead = 1; skill = ob.sk; skT = 9; fireT = 0; puff(sx, ob.y, '#ffd23f', 10); sdTinkle(); say2({ wing: 'WINGS! DOUBLE JUMP', star: 'STAR SHIELD!', fire: 'FIRE BREATH!' }[ob.sk], 1500); } });
    shots.forEach(sh => { sh.x += sh.vx * dt; foe.forEach(f => { if (!f.dead && Math.abs(f.x - cx - sh.x) < 10) { f.dead = 1; sh.dead = 1; puff(sh.x, GY - 8, '#ff8a2a'); add(50, sh.x, GY - 20); } }); if (sh.x > GW + 10) sh.dead = 1; });
    if (cx >= LEN1) go('boss1');
  }
  function bossFight(dt, swim) { // both bosses: dodge what they throw, grab the helper item to hit back
    if (swim) { D.y += (D.ty - D.y) * Math.min(1, dt * 7); boss.y = 118 + Math.sin(T * 1.3) * 34; } else land(dt);
    boss.x += ((swim ? 276 : 292) - boss.x) * Math.min(1, dt * 2); boss.fl = Math.max(0, boss.fl - dt);
    if (boss.hp > 0 && (bT -= dt) <= 0) { bT = rnd(1.2, 1.9);
      if (swim) { const dy = D.y - boss.y, d = Math.hypot(200, dy); foe.push({ k: 'ink', x: boss.x - 34, y: boss.y, vx: -92 * 200 / d, vy: 92 * dy / d }); }
      else foe.push({ k: 'needle', x: boss.x - 30, y: Math.random() < 0.72 ? GY - 9 : GY - 46, vx: -128, vy: 0 });
      tone(180, 0.12, 'sawtooth', 0.05); }
    if (boss.hp > 0 && (pT -= dt) <= 0) { pT = rnd(2.6, 3.4); objs.push({ k: 'help', x: GW + 10, y: swim ? rnd(50, 190) : GY - 44, vx: -58 }); }
    foe.forEach(f => { f.x += f.vx * dt; f.y += (f.vy || 0) * dt; if (f.x < -20) f.dead = 1; const hit = swim ? Math.hypot(f.x - D.x, f.y - D.y) < 13 : Math.abs(f.x - D.x) < 12 && f.y < D.y + 1 && f.y > D.y - 30; if (hit && inv <= 0) { f.dead = 1; hurt(); } });
    objs.forEach(ob => { ob.x += ob.vx * dt; if (ob.x < -20) ob.dead = 1; const got = swim ? Math.hypot(ob.x - D.x, ob.y - D.y) < 17 : Math.abs(ob.x - D.x) < 14 && ob.y < D.y + 4 && ob.y > D.y - 36; if (got) { ob.dead = 1; sdCoin(); shots.push({ x: D.x + 14, y: swim ? D.y : D.y - 15, vx: 210, k: swim ? 'pearl' : 'fire', ty: boss.y - (swim ? 0 : 40) }); } });
    shots.forEach(sh => { sh.x += sh.vx * dt; if (sh.ty != null) sh.y += (sh.ty - sh.y) * Math.min(1, dt * 5); if (sh.x > boss.x - 26 && boss.hp > 0) { sh.dead = 1; boss.hp--; boss.fl = 0.25; shake = 0.6; sdThump(); puff(boss.x - 20, sh.y, '#ffd23f', 9); add(200, boss.x - 20, sh.y - 20);
      if (boss.hp <= 0) { for (let i = 0; i < 5; i++) s.later(() => { puff(boss.x + rnd(-30, 30), boss.y - (swim ? 0 : 40) + rnd(-30, 30), pick(['#ffd23f', '#ff8a2a', '#fff']), 10); sdNoise(0.3, 500, 0.7, 0.2, 'lowpass', 90); }, i * 170); foe = []; s.later(() => { if (alive) go('clear'); }, 1100); } } });
  }
  /* ---- stage 2: under the sea ---- */
  function spawn2() {
    while (nextX < cx + GW + 60 && nextX < LEN2 - 140) {
      const x = nextX, r = Math.random();
      if (r < 0.34) foe.push({ k: 'puff', x, y0: rnd(60, 180), ph: rnd(0, 6) });
      else if (r < 0.56) foe.push({ k: 'bub', x: x + rnd(0, 40), y: GH + 20, vy: -rnd(20, 30) });
      else if (r < 0.64 && !ride) objs.push({ k: 'sea', x, y: rnd(80, 170) });
      else { const y = rnd(50, 190), kind = pick(['pearl', 'shell']); for (let i = 0; i < 3; i++) objs.push({ k: 'it', kind, x: x + i * 16, y: y + Math.sin(i) * 8 }); }
      nextX += rnd(78, 112);
    }
  }
  function play2(dt) {
    if (clue) { clue.t += dt; D.y += (120 + Math.sin(T * 2) * 5 - D.y) * Math.min(1, dt * 4); return; }
    const v = ride > 0 ? 112 : 54; cx += v * dt; spawn2(); if (ride > 0) ride -= dt;
    if (clueN === 0 && cx > LEN2 * 0.45) { clueN = 1; clue = { l: ['A SEAHORSE SWIMS', 'FASTER THAN FINS.', 'HOP ON ONE!'], t: 0 }; objs.push({ k: 'sea', x: cx + GW + 30, y: 120 }); }
    if (trapped) { trapped.y -= 16 * dt; D.y = trapped.y; trapped.x += v * dt; if (trapped.y < 30) { trapped.dead = 1; trapped = null; hurt(); } }
    else D.y += (D.ty - D.y) * Math.min(1, dt * 7);
    foe.forEach(f => { const sx = f.x - cx;
      if (f.k === 'puff') { f.y = f.y0 + Math.sin(T * 1.5 + f.ph) * 26; f.big = Math.abs(sx - D.x) < 78; if (Math.hypot(sx - D.x, f.y - D.y) < (f.big ? 16 : 11) && inv <= 0) hurt(); }
      if (f.k === 'bub' && f !== trapped) { f.y += f.vy * dt; if (f.y < -20) f.dead = 1; if (!trapped && ride <= 0 && inv <= 0 && Math.hypot(sx - D.x, f.y - D.y) < 17) { trapped = f; f.taps = 4; tone(300, 0.2, 'sine', 0.08); say2('TAP TO POP THE BUBBLE!', 1600); } } });
    objs.forEach(ob => { const sx = ob.x - cx; if (Math.hypot(sx - D.x, ob.y - D.y) < 15) { ob.dead = 1; if (ob.k === 'sea') { ride = 6.5; sdTinkle(); say2('SEAHORSE RIDE!', 1400); if (trapped) { trapped.dead = 1; trapped = null; } } else { add(ob.kind === 'pearl' ? 50 : 20, sx, ob.y - 6); sdCoin(); } } });
    if (cx >= LEN2) { if (trapped) { trapped.dead = 1; trapped = null; } ride = 0; go('boss2'); }
  }
  /* ---- stage 3: the forest maze ---- */
  const TS = 22, MX0 = 11, MY0 = 38;
  function setupMaze() {
    mz = { g: DG_MAZE.map(r => [...r]), berries: 0, eaten: 0, open: false, scare: 0, want: null, foes: [], p: null };
    mz.g.forEach((row, r) => row.forEach((ch, c) => { if (ch === '.') mz.berries++; if (ch === 'D') { mz.p = { c, r, tc: c, tr: r, p: 1, d: [0, 0], sp: 62 }; row[c] = ' '; } if (ch === 'H') { mz.foes.push({ c, r, tc: c, tr: r, p: 1, d: [0, 0], sp: 34, c0: c, r0: r }); row[c] = '.'; mz.berries++; } }));
  }
  const mzFree = (c, r) => { const ch = mz.g[r] && mz.g[r][c]; return ch != null && ch !== '#' && (ch !== 'T' || mz.open); };
  const mzPos = e => [MX0 + (e.c + (e.tc - e.c) * e.p) * TS + TS / 2, MY0 + (e.r + (e.tr - e.r) * e.p) * TS + TS / 2];
  function playMaze(dt) {
    const P = mz.p; mz.scare = Math.max(0, mz.scare - dt);
    const kx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), ky = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0); if (kx || ky) mz.want = kx ? [kx, 0] : [0, ky];
    P.p += P.sp * dt / TS;
    if (P.p >= 1) { P.c = P.tc; P.r = P.tr; P.p = 0; const ch = mz.g[P.r][P.c];
      if (ch === '.') { mz.g[P.r][P.c] = ' '; mz.eaten++; score += 10; tone(700 + (mz.eaten % 2) * 180, 0.05, 'square', 0.04); if (mz.eaten >= mz.berries) { mz.open = true; say2('THE TOWER GATE IS OPEN!', 2200); sdTinkle(); } }
      if (ch === 'o') { mz.g[P.r][P.c] = ' '; mz.scare = 6.5; score += 100; sdTinkle(); say2('GOLDEN APPLE! CHASE THEM!', 1500); }
      if (ch === 'T') { go('ending'); return; }
      if (mz.want && mzFree(P.c + mz.want[0], P.r + mz.want[1])) P.d = mz.want; else if (!mzFree(P.c + P.d[0], P.r + P.d[1])) P.d = [0, 0];
      P.tc = P.c + P.d[0]; P.tr = P.r + P.d[1]; if (!P.d[0] && !P.d[1]) P.p = 1; if (P.d[0]) D.face = P.d[0]; }
    const [px, py] = mzPos(P);
    mz.foes.forEach(f => { f.p += (mz.scare > 0 ? 22 : f.sp) * dt / TS;
      if (f.p >= 1) { f.c = f.tc; f.r = f.tr; f.p = 0; let opt = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(d => mzFree(f.c + d[0], f.r + d[1]) && mz.g[f.r + d[1]][f.c + d[0]] !== 'T'); const fwd = opt.filter(d => d[0] !== -f.d[0] || d[1] !== -f.d[1]); if (fwd.length) opt = fwd;
        const dist = d => Math.abs(f.c + d[0] - P.c) + Math.abs(f.r + d[1] - P.r); f.d = Math.random() < 0.6 ? opt.slice().sort((a, b) => (dist(a) - dist(b)) * (mz.scare > 0 ? -1 : 1))[0] : pick(opt); f.tc = f.c + f.d[0]; f.tr = f.r + f.d[1]; }
      const [fx, fy] = mzPos(f); if (Math.hypot(fx - px, fy - py) < 13) { if (mz.scare > 0) { add(200, fx, fy - 8); puff(fx, fy); sdCoin(); Object.assign(f, { c: f.c0, r: f.r0, tc: f.c0, tr: f.r0, p: 1, d: [0, 0] }); } else if (inv <= 0) { hurt(); Object.assign(P, { c: 1, r: 1, tc: 1, tr: 1, p: 1, d: [0, 0] }); mz.want = null; } } });
  }
  /* ---- input ---- */
  const lp = e => { const r = o.scene.getBoundingClientRect(); return [(e.clientX - r.left - o.fit.ox) / o.fit.k, (e.clientY - r.top - o.fit.oy) / o.fit.k]; };
  function press() {
    if (mode === 'title' && mt > 0.6) { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.07, i * 0.07)); go('card'); }
    else if (clue && clue.t > 0.9) { clue = null; pop(); }
    else if (trapped) { tone(500 + (4 - trapped.taps) * 120, 0.07, 'square', 0.06); if (--trapped.taps <= 0) { puff(D.x, D.y, '#bfe9ff', 10); trapped.dead = 1; trapped = null; inv = 1.2; pop(); } }
    else jump();
  }
  const pd = e => { ac(); const [x, y] = lp(e); Object.assign(ptr, { down: true, x, y, sx: x, sy: y }); hold = true; press(); };
  const pm = e => { if (!ptr.down) return; const [x, y] = lp(e), dy = y - ptr.y; ptr.x = x; ptr.y = y; if (mode === 'swim' || mode === 'boss2') D.ty = clamp(D.ty + dy / SCR.h * GH * 1.25, 36, 196); };
  const pu = () => { if (!ptr.down) return; ptr.down = false; hold = false;
    if (mode === 'maze' && mz) { let dx = ptr.x - ptr.sx, dy = ptr.y - ptr.sy; if (Math.hypot(dx, dy) < 26) { const [px, py] = mzPos(mz.p); dx = (ptr.x - SCR.x) / SCR.w * GW - px; dy = (ptr.y - SCR.y) / SCR.h * GH - py; } mz.want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; } };
  const kd = e => { if (!alive) return; if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(e.key)) e.preventDefault(); if ((e.key === ' ' || e.key === 'Enter' || (e.key === 'ArrowUp' && (mode === 'run' || mode === 'boss1'))) && !e.repeat) { ac(); hold = true; press(); } keys[e.key] = 1; }, ku = e => { keys[e.key] = 0; if (e.key === ' ' || e.key === 'ArrowUp') hold = false; };
  o.scene.addEventListener('pointerdown', pd); o.scene.addEventListener('pointermove', pm); o.scene.addEventListener('pointerup', pu); o.scene.addEventListener('pointercancel', pu);
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  s.stop = () => { alive = false; cancelAnimationFrame(raf); o.ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); applyVolumes(); };
  s.dbg = () => ({ mode, lvl, D, cx, foe, objs, boss, mz, clue, trapped, hearts, score, SCR, GW, GH, press, setY: y => { D.ty = y; }, want: d => { mz.want = d; }, jump: n => { lvl = n - 1; go('card'); }, mzPos, mzFree });
  function update(dt) {
    mt += dt; if (inv > 0) inv -= dt; shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 3); if (msgT > 0) msgT -= dt; shown += (score - shown) * Math.min(1, dt * 8);
    if (skill && (skT -= dt) <= 0) skill = null;
    if ((mode === 'swim' || mode === 'boss2') && !ptr.down) D.ty = clamp(D.ty + ((keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0)) * 150 * dt, 36, 196);
    if (mode === 'boot') { if (mt > 0.9) go('title'); }
    else if (mode === 'card') { if (mt > 2.4) go(['run', 'swim', 'maze'][lvl - 1]); }
    else if (mode === 'run') play1(dt); else if (mode === 'boss1') bossFight(dt, false);
    else if (mode === 'swim') play2(dt); else if (mode === 'boss2') bossFight(dt, true);
    else if (mode === 'clear') { if (lvl === 1) land(dt); if (mt > 2.6) go('card'); }
    else if (mode === 'maze') playMaze(dt);
    else if (mode === 'ending') { if (mt > 6.5) go('end'); }
    objs = objs.filter(x => !x.dead && (x.x - (mode === 'run' || mode === 'swim' ? cx : 0)) > -40); foe = foe.filter(x => !x.dead && (x.x - (mode === 'run' || mode === 'swim' ? cx : 0)) > -40); shots = shots.filter(x => !x.dead);
    puffs.forEach(p => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; }); puffs = puffs.filter(p => p.t < (p.txt ? 0.8 : 0.45));
    if (mode !== 'wait' && mode !== 'boot' && mode !== 'end') { musT -= dt; if (musT <= 0) { musT = 0.18; const i = step++ % 16, B = [131, 131, 196, 131, 175, 175, 262, 175, 147, 147, 220, 147, 196, 196, 247, 196], Ld = [523, 659, 784, 0, 698, 0, 880, 784, 587, 0, 740, 880, 0, 784, 659, 587]; tone(B[i] * (lvl === 2 ? 0.84 : 1), 0.13, 'square', 0.028); if (Ld[i] && mode !== 'ending') tone(Ld[i] * (lvl === 2 ? 0.84 : 1), 0.12, 'square', 0.02); if (i % 4 === 2) sdNoise(0.04, 6000, 1, 0.02, 'highpass'); } }
  }
  /* ---- drawing (all at console resolution) ---- */
  const txt = (t, x, y, c = '#fff', px = 10, al = 'left') => { H.font = `bold ${px}px "Courier New",monospace`; H.textAlign = al; H.textBaseline = 'top'; H.fillStyle = '#000'; H.fillText(t, x + 1, y + 1); H.fillStyle = c; H.fillText(t, x, y); };
  const spr = (im, x, y, h, flip = 1, rot = 0) => { if (!im || !im.naturalWidth) return; const w = Math.round(h * im.naturalWidth / im.naturalHeight); H.save(); H.translate(Math.round(x), Math.round(y)); if (rot) H.rotate(rot); H.scale(flip, 1); H.drawImage(im, -w / 2, -h, w, h); H.restore(); };
  const bgScroll = (im, off) => { if (!im || !im.naturalWidth) return; const w = Math.round(GH * im.naturalWidth / im.naturalHeight), b = Math.floor(off / w); for (let k = 0; k < 3; k++) { const i = b + k, x = Math.round(i * w - off); H.save(); if (i % 2) { H.translate(x + w, 0); H.scale(-1, 1); H.drawImage(im, 0, 0, w, GH); } else H.drawImage(im, x, 0, w, GH); H.restore(); } };
  function ground() { const off = Math.round(cx) % 16; H.fillStyle = '#8a5a33'; H.fillRect(0, GY, GW, GH - GY); H.fillStyle = '#6e4526'; for (let x = -off; x < GW; x += 16) { H.fillRect(x + 3, GY + 14, 3, 2); H.fillRect(x + 11, GY + 26, 3, 2); H.fillRect(x + 6, GY + 36, 2, 2); } H.fillStyle = '#3bbf5a'; H.fillRect(0, GY, GW, 7); H.fillStyle = '#1f7a3a'; for (let x = -off; x < GW; x += 8) H.fillRect(x, GY + 6, 4, 2); H.fillStyle = '#7be08f'; for (let x = -off; x < GW; x += 16) H.fillRect(x + 5, GY, 3, 2); }
  function dragon(x, y, h = 40, swim) {
    if (inv > 0 && Math.floor(T * 16) % 2) return; const bob = swim ? 0 : (D.air ? 0 : Math.floor(T * 9) % 2);
    if (ride > 0) spr(IM.dg_sea, x - 2, y + 24, 36);
    spr(IM.dg_dragon, x, y + (swim ? h / 2 : 0) + bob, h, D.face, swim ? clamp((D.ty - D.y) * 0.02, -0.4, 0.4) : D.air ? clamp(D.vy * 0.0012, -0.25, 0.25) : 0);
    if (skill === 'star') for (let i = 0; i < 5; i++) { const a = T * 4 + i * 1.256; H.fillStyle = i % 2 ? '#fff' : '#ffd23f'; H.fillRect(Math.round(x + Math.cos(a) * 24), Math.round(y - (swim ? 0 : 19) + Math.sin(a) * 22), 3, 3); }
    if (skill === 'wing') { H.fillStyle = '#fff'; const f = Math.floor(T * 10) % 2 * 3; H.fillRect(x - 9, y - 30 - f, 6, 3); H.fillRect(x - 12, y - 27 - f, 6, 3); }
  }
  function drawBoss(swim) {
    if (!boss || (boss.hp <= 0 && Math.floor(T * 12) % 2)) return; H.save(); if (boss.fl > 0) H.filter = 'brightness(2.2)';
    spr(swim ? IM.dg_octo : IM.dg_bigh, boss.x + 10, swim ? boss.y + 50 : boss.y + 2, swim ? 100 : 86); H.restore();
    txt(swim ? 'OCTOPUS' : 'BOSS', GW - 96, 22, '#ff4d6d', 9); for (let i = 0; i < 5; i++) { H.fillStyle = '#000'; H.fillRect(GW - 50 + i * 8, 22, 7, 8); H.fillStyle = i < boss.hp ? '#ff4d6d' : '#3a3f5a'; H.fillRect(GW - 49 + i * 8, 23, 5, 6); }
  }
  const item = ob => { const im = PX[ob.kind]; H.drawImage(im, Math.round(ob.sx - im.width), Math.round(ob.y - im.height + Math.sin(T * 4 + ob.x) * 1.5), im.width * 2, im.height * 2); };
  function render() {
    H.setTransform(1, 0, 0, 1, 0, 0); H.clearRect(0, 0, GW, GH); const blink = Math.floor(T * 2.5) % 2 === 0, sc6 = String(Math.round(shown)).padStart(6, '0');
    if (shake > 0) H.translate(Math.round(rnd(-2, 2) * shake), Math.round(rnd(-2, 2) * shake));
    const scroll = mode === 'run' || mode === 'swim'; objs.forEach(ob => ob.sx = ob.x - (scroll ? cx : 0)); foe.forEach(f => f.sx = f.x - (scroll ? cx : 0));
    if (mode === 'boot' || mode === 'title') {
      bgScroll(IM.dg_bg1, T * 14); ground(); spr(IM.dg_dragon, 176, GY + Math.floor(T * 6) % 2, 48); spr(IM.dg_hog, 250 + Math.sin(T) * 20, GY, 18); H.drawImage(PX.apple, 110, GY - 12);
      const lt = "DRAKO'S QUEST", cols = ['#ffd23f', '#ff8a2a', '#ff4d6d', '#7be08f']; H.font = 'bold 30px "Courier New",monospace'; H.textAlign = 'center'; H.textBaseline = 'top'; let x = GW / 2 - lt.length * 9 + 9;
      for (let i = 0; i < lt.length; i++) { const y = 30 + Math.round(Math.sin(T * 3 + i * 0.6) * 3); H.fillStyle = '#1a1040'; H.fillText(lt[i], x + 2, y + 3); H.fillStyle = cols[i % 4]; H.fillText(lt[i], x, y); x += 18; }
      txt('FIND THE PRINCESS IN THE TOWER', GW / 2, 70, '#fff', 10, 'center'); if (blink) txt('PRESS START', GW / 2, 104, '#fff', 14, 'center');
    } else if (mode === 'card') {
      H.fillStyle = ['#2b7a3d', '#12407a', '#1f4a2a'][lvl - 1]; H.fillRect(0, 0, GW, GH); txt('STAGE ' + lvl, GW / 2, 84, '#ffd23f', 22, 'center'); txt(['THE MEADOW', 'UNDER THE SEA', 'THE FOREST MAZE'][lvl - 1], GW / 2, 114, '#fff', 14, 'center'); spr(IM.dg_dragon, GW / 2, 190 + Math.floor(T * 6) % 2, 36);
    } else if (lvl === 1 && mode !== 'ending') {
      bgScroll(IM.dg_bg1, cx * 0.35); ground();
      objs.forEach(ob => { if (ob.k === 'it') item(ob); else if (ob.k === 'help') H.drawImage(PX.pepper, Math.round(ob.sx - 7), Math.round(ob.y - 8 + Math.sin(T * 5) * 2), 14, 16); else if (ob.k === 'box') { const y = Math.round(ob.y + Math.sin(T * 3) * 2); H.fillStyle = '#000'; H.fillRect(ob.sx - 8, y - 8, 16, 16); H.fillStyle = '#ffd23f'; H.fillRect(ob.sx - 7, y - 7, 14, 14); H.fillStyle = '#ff8a2a'; H.fillRect(ob.sx - 7, y + 5, 14, 2); txt({ wing: 'W', star: '*', fire: 'F' }[ob.sk], ob.sx, y - 6, '#a11d2a', 12, 'center'); } });
      foe.forEach(f => { if (f.k === 'hog') spr(IM.dg_hog, f.sx, GY + Math.floor(T * 7 + f.x) % 2, 24); else if (f.k === 'rock') H.drawImage(PX.rock, Math.round(f.sx - 12), GY - 15, 24, 16); else { H.fillStyle = '#5b3a1e'; H.fillRect(Math.round(f.sx), Math.round(f.y) - 1, 18, 3); H.fillStyle = '#fff'; H.fillRect(Math.round(f.sx) - 3, Math.round(f.y), 4, 1); } });
      drawBoss(false); dragon(D.x, D.y);
    } else if (lvl === 2) {
      bgScroll(IM.dg_bg2, cx * 0.4); H.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 5; i++) H.fillRect((i * 83 - Math.round(cx * 0.2) % 83 + 415) % 415 - 30, 0, 12, GH);
      objs.forEach(ob => { if (ob.k === 'it') item(ob); else if (ob.k === 'help') H.drawImage(PX.pearl, Math.round(ob.sx - 6), Math.round(ob.y - 6), 12, 12); else if (ob.k === 'sea') spr(IM.dg_sea, ob.sx, ob.y + 18 + Math.sin(T * 3) * 3, 36); });
      foe.forEach(f => { if (f.k === 'puff') spr(IM.dg_puff, f.sx, f.y + (f.big ? 17 : 12), f.big ? 34 : 24); else if (f.k === 'bub') { H.strokeStyle = '#bfe9ff'; H.lineWidth = 2; H.beginPath(); H.arc(Math.round(f === trapped ? D.x : f.sx), Math.round(f.y), 16, 0, 7); H.stroke(); H.fillStyle = 'rgba(190,233,255,.25)'; H.fill(); H.fillStyle = '#fff'; H.fillRect(Math.round(f === trapped ? D.x : f.sx) - 8, Math.round(f.y) - 9, 4, 3); } else { H.fillStyle = '#1b1b2a'; H.beginPath(); H.arc(f.sx, f.y, 6, 0, 7); H.fill(); H.fillStyle = '#4a3f7a'; H.fillRect(f.sx - 2, f.y - 3, 3, 2); } });
      drawBoss(true); dragon(D.x, D.y, 40, true);
      if (clue) { spr(IM.dg_mer, 262, 168 + Math.sin(T * 2) * 4, 62); H.fillStyle = '#000'; H.fillRect(60, 54, 162, 58); H.fillStyle = '#fff'; H.fillRect(62, 56, 158, 54); H.fillRect(222, 80, 8, 6); clue.l.forEach((l, i) => { H.font = 'bold 11px "Courier New",monospace'; H.textAlign = 'center'; H.textBaseline = 'top'; H.fillStyle = '#12407a'; H.fillText(l, 141, 62 + i * 14); }); if (clue.t > 0.9 && blink) txt('TAP!', 141, 116, '#ffd23f', 11, 'center'); }
    } else if (mode === 'maze' && mz) {
      H.fillStyle = '#c9a66b'; H.fillRect(0, 0, GW, GH);
      mz.g.forEach((row, r) => row.forEach((ch, c) => { const x = MX0 + c * TS, y = MY0 + r * TS;
        if (ch === '#') { H.fillStyle = '#1f7a3a'; H.fillRect(x, y, TS, TS); H.fillStyle = '#3bbf5a'; H.fillRect(x + 2, y + 2, 8, 6); H.fillRect(x + 12, y + 11, 7, 6); H.fillStyle = '#16602c'; H.fillRect(x + 11, y + 3, 6, 4); H.fillRect(x + 3, y + 13, 6, 5); }
        else if (ch === '.') H.drawImage(PX.berry, x + 8, y + 8); else if (ch === 'o') H.drawImage(PX.gold, x + 7, y + 7 + (blink ? 1 : 0));
        else if (ch === 'T') { H.fillStyle = mz.open ? '#ffd23f' : '#6f7896'; H.fillRect(x + 3, y + 2, TS - 6, TS - 2); H.fillStyle = '#b9bcc4'; H.fillRect(x + 5, y - 6, TS - 10, 8); H.fillStyle = '#e5383b'; H.fillRect(x + 7, y - 11, TS - 14, 5); H.fillStyle = mz.open ? '#5b3a1e' : '#1b1b2a'; H.fillRect(x + 8, y + 9, 6, 11); } }));
      mz.foes.forEach(f => { const [fx, fy] = mzPos(f); H.save(); if (mz.scare > 0 && (mz.scare > 1.5 || blink)) H.filter = 'hue-rotate(170deg) brightness(1.3)'; spr(IM.dg_hog, fx, fy + 8, 16, f.d[0] > 0 ? -1 : 1); H.restore(); });
      const [px, py] = mzPos(mz.p); dragon(px, py + 9, 19);
      txt('BERRIES ' + mz.eaten + '/' + mz.berries, GW / 2, 22, mz.open ? '#ffd23f' : '#fff', 10, 'center');
    } else if (mode === 'ending' || mode === 'end') {
      bgScroll(IM.dg_bg1, 40); ground(); spr(IM.dg_tower, 294, GY + 2, 176);
      const k = clamp((mt - 1) / 2.2, 0, 1), px = 296 - 104 * ease(k), py = mode === 'end' ? GY : 74 + (GY - 74) * ease(k); if (mode === 'end' || mt > 0.5) spr(IM.dg_prin, px, py, 36);
      D.face = 1; inv = 0; spr(IM.dg_dragon, 120, GY + Math.floor(T * 6) % 2 - (k >= 1 ? Math.abs(Math.sin(T * 6)) * 6 : 0), 40);
      if (k >= 1 || mode === 'end') { for (let i = 0; i < 4; i++) H.drawImage(PX.heart, 140 + i * 12 + Math.round(Math.sin(T * 2 + i) * 4), 150 - ((T * 22 + i * 17) % 50)); txt('THANK YOU,', 130, 30, '#fff', 14, 'center'); txt('BRAVE DRAKO!', 130, 46, '#fff', 14, 'center'); txt('YOU FOUND ME!', 130, 66, '#ffd23f', 12, 'center'); }
      if (mode === 'end') { txt('THE END', 130, 90, blink ? '#ff4d6d' : '#fff', 18, 'center'); txt('SCORE ' + sc6, 130, 112, '#fff', 12, 'center'); }
    }
    shots.forEach(sh => { if (sh.k === 'fire') { H.fillStyle = '#ff8a2a'; H.beginPath(); H.arc(sh.x, sh.y, 5, 0, 7); H.fill(); H.fillStyle = '#ffd23f'; H.fillRect(sh.x - 2, sh.y - 2, 4, 4); } else H.drawImage(PX.pearl, Math.round(sh.x - 6), Math.round(sh.y - 6), 12, 12); });
    puffs.forEach(p => { if (p.txt) txt(p.txt, p.x, p.y, '#ffd23f', 9, 'center'); else { H.fillStyle = p.c; H.fillRect(Math.round(p.x), Math.round(p.y), 3, 3); } });
    H.setTransform(1, 0, 0, 1, 0, 0);
    if (['run', 'boss1', 'swim', 'boss2', 'maze', 'clear'].includes(mode)) {
      for (let i = 0; i < 3; i++) { H.globalAlpha = i < hearts ? 1 : 0.25; H.drawImage(PX.heart, 8 + i * 16, 7, 14, 12); } H.globalAlpha = 1; txt(sc6, GW - 8, 7, '#fff', 12, 'right');
      if (mode === 'run' || mode === 'swim') { H.fillStyle = '#000'; H.fillRect(119, 9, 114, 6); H.fillStyle = '#2a2f4a'; H.fillRect(120, 10, 112, 4); H.fillStyle = '#ffd23f'; H.fillRect(120, 10, Math.round(112 * clamp(cx / (lvl === 1 ? LEN1 : LEN2), 0, 1)), 4); }
      if (skill) { txt({ wing: 'WINGS', star: 'SHIELD', fire: 'FIRE' }[skill], 8, 24, '#ffd23f', 9); H.fillStyle = '#ffd23f'; H.fillRect(48, 26, Math.round(skT * 5), 4); }
      if (ride > 0) { txt('SEAHORSE', 8, 24, '#ffd23f', 9); H.fillStyle = '#ffd23f'; H.fillRect(60, 26, Math.round(ride * 6), 4); }
      if (mode === 'clear') { txt('STAGE ' + lvl + ' CLEAR!', GW / 2, 90, blink ? '#ffd23f' : '#fff', 20, 'center'); txt('BONUS 1000', GW / 2, 116, '#7be08f', 12, 'center'); }
    }
    if (msgT > 0 && msg) txt(msg, GW / 2, 44, Math.floor(T * 6) % 2 ? '#ffd23f' : '#fff', 13, 'center');
    if (flash > 0) { H.fillStyle = `rgba(255,255,255,${flash * 0.6})`; H.fillRect(0, 0, GW, GH); }
  }
  const scan = document.createElement('canvas'); scan.width = 4; scan.height = 3; { const c = scan.getContext('2d'); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 2, 4, 1); } let scanP = null;
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; T += dt;
    if (Math.abs(zTo - zf) > 0.002) { zf += (zTo - zf) * Math.min(1, dt * 2.6); o.refit(); }
    update(dt); if (mode !== 'wait') render();
    g.clearRect(0, 0, L3W, L3H); if (o.bg.naturalWidth) g.drawImage(o.bg, 0, 0, L3W, L3H);
    if (mode !== 'wait') {
      const on = mode === 'boot' ? ease(Math.min(1, mt / 0.5)) : 1, hh = Math.max(4, SCR.h * on);
      g.save(); g.beginPath(); g.roundRect(SCR.x, SCR.y + (SCR.h - hh) / 2, SCR.w, hh, 16); g.clip();
      g.imageSmoothingEnabled = false; g.drawImage(hc, SCR.x, SCR.y, SCR.w, SCR.h); g.imageSmoothingEnabled = true;
      scanP = scanP || g.createPattern(scan, 'repeat'); g.fillStyle = scanP; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
      const vg = g.createRadialGradient(SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, SCR.h * 0.35, SCR.x + SCR.w / 2, SCR.y + SCR.h / 2, SCR.w * 0.72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.34)'); g.fillStyle = vg; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h);
      if (mode === 'boot') { g.fillStyle = `rgba(255,255,255,${1 - on})`; g.fillRect(SCR.x, SCR.y, SCR.w, SCR.h); }
      g.restore();
    }
    const hop = mode === 'end' || mode === 'clear' ? Math.abs(Math.sin(T * 7)) * 14 : 0;
    drawSpr(g, IM.l3_adrpad, 1084, 776 - hop - Math.sin(T * 2.4) * 3, 292);
  }
  o.load(['l3_adrpad', 'dg_dragon', 'dg_hog', 'dg_bigh', 'dg_mer', 'dg_sea', 'dg_puff', 'dg_octo', 'dg_prin', 'dg_tower', 'dg_bg1', 'dg_bg2']).then(() => {
    if (!alive) return; IM = o.IM; raf = requestAnimationFrame(frame);
    try { if (BUS.music) BUS.music.gain.setTargetAtTime(0, ac().currentTime, 0.4); } catch (e) {}
    s.later(() => { if (!alive) return; zTo = 1; s.later(() => { sdChirp(); mode = 'boot'; mt = 0; }, 700); }, 900);
  });
}

/* ---------- 🚩 Gjyshi Edi: flag memory, names in Albanian ---------- */
const L3FLAGS = [['al', 'ed_al', 'Shqipëria', 'Albania'], ['ua', 'ed_ua', 'Ukraina', 'Ukraine'], ['us', 'ed_us', 'Amerika', 'America'], ['it', 'ed_it', 'Italia', 'Italy'], ['gr', 'ed_gr', 'Greqia', 'Greece'], ['de', 'ed_de', 'Gjermania', 'Germany'], ['fr', 'ed_fr', 'Franca', 'France']];
function stFlagMem() {
  const s = stage({ title: 'Flag memory with Grandpa Edi', icon: 'l3_flagal', accent: '#d22f2f', accent2: '#8e1616', bg: 'l3_dining', soft: true, host: 'p_edi', hostSide: 'left', steps: 6 });
  const set = [L3FLAGS[0], L3FLAGS[1], ...shuffle(L3FLAGS.slice(2)).slice(0, 4)];
  const grid = mk('div', 'fm-grid', s.play);
  let open = [], got = 0, lock = true;
  shuffle([...set, ...set]).forEach((f, i) => {
    const c = mk('button', 'fm-card', grid); c.style.animationDelay = (i * 0.05) + 's'; const inn = mk('div', 'fm-in', c);
    const back = mk('div', 'fm-back', inn); mk('b', '', back, '?');
    const fr = mk('div', 'fm-front', inn); const fl = mk('div', 'fm-flag', fr); fl.style.backgroundImage = `url("${FLAG(f[0])}")`; const nm = mk('span', '', fr, f[2]); mk('small', '', nm, f[3]);
    c.onclick = () => {
      if (lock || c.classList.contains('up') || open.length >= 2) return;
      c.classList.add('up'); tone(520 + open.length * 160, 0.08, 'sine', 0.1); say(f[1]); open.push([c, f]);
      if (open.length < 2) return;
      const [[a, fa], [b, fb]] = open; lock = true;
      if (fa === fb) {
        s.later(() => {
          a.classList.add('done'); b.classList.add('done'); pop(); chime(); got++; s.star(got); open = []; lock = false;
          if (got === set.length) { lock = true; s.later(() => gsay(s, 'ed_done').then(() => stillOn(s) && winStage('Flag champion!', null, 2600)), 900); }
          else if (got % 2) s.later(() => gsay(s, pick(['ed_yes1', 'ed_yes2'])), 1300);
        }, 600);
      } else s.later(() => { a.classList.remove('up'); b.classList.remove('up'); open = []; lock = false; }, 1400);
    };
  });
  gsay(s, 'ed_hi').then(() => stillOn(s) && gsay(s, 'ed_find')).then(() => { lock = false; if (stillOn(s) && !open.length) say('n3_mem'); });
}

/* ---------- 🍽️ Nena Luli: set the table (fork left, knife & spoon right, glass on top) ---------- */
function stTable() {
  const s = stage({ title: 'Set the table with Grandma Luli', icon: 'plate', accent: '#c2453a', accent2: '#842a22', bg: 'l3_dining', soft: true, host: 'p_luli', hostSide: 'left', steps: 6, tray: true });
  const ITEMS = [['plate', 'plate', 50, 54, 34, 'lu_plate'], ['fork', 'l3_fork', 22, 54, 8, 'lu_fork'], ['knife', 'l3_knife', 76, 54, 6.5, 'lu_knife'], ['spoon', 'l3_spoon', 86.5, 54, 6.5, 'lu_spoon'], ['glass', 'l3_glass', 82, 14, 12, 'lu_glass'], ['napkin', 'l3_napkin', 8, 56, 13, null]];
  const mat = mk('div', 'tb-mat', s.play); const SP = {};
  ITEMS.forEach(([k, im, x, y, w]) => { const sp = mk('div', 'tb-spot', mat); sp.dataset.k = k; sp.style.left = x + '%'; sp.style.top = y + '%'; sp.style.width = w + '%'; sp.appendChild(sImg(im, 'ghost')); SP[k] = sp; });
  let got = 0; const heard = new Set();
  const line = it => { if (it[5]) return gsay(s, it[5]); s.say('Peceta majtas.', null, 'Napkin on the far left.'); return Promise.resolve(); };
  shuffle(ITEMS).forEach(it => {
    const [k, im] = it; const t = mk('div', 'tool tb-item', s.tray); t.appendChild(sImg(im));
    t.addEventListener('pointerdown', () => { if (!heard.has(k)) { heard.add(k); line(it); } SP[k].classList.add('glow'); });
    dragger(t, under => {
      SP[k].classList.remove('glow');
      const sp = within(under, '.tb-spot');
      if (sp && sp.dataset.k === k && !sp.classList.contains('set')) {
        sp.classList.add('set'); sp.appendChild(sImg(im, 'real')); t.remove(); pop(); chime(); got++; s.star(got);
        if (got === ITEMS.length) { s.later(() => gsay(s, 'lu_tabledone').then(() => stillOn(s) && winStage('Table is ready!', null, 2600)), 500); }
        else if (got % 2 === 0) s.later(() => gsay(s, pick(['lu_yes1', 'lu_yes2'])), 300);
        return true;
      }
      if (sp || within(under, '.tb-mat')) { boop(); line(it); SP[k].classList.add('pulse'); setTimeout(() => SP[k].classList.remove('pulse'), 1200); }
      return false;
    });
  });
  gsay(s, 'lu_table').then(() => stillOn(s) && say('n3_table'));
}

/* ---------- 🎨 Babysia Oksana: paint the picture — every colour and every thing named in Ukrainian ---------- */
const PAINT_UK = { red: ['червоний', '#e8423a'], yellow: ['жовтий', '#ffd23f'], blue: ['синій', '#4aa3ef'], green: ['зелений', '#5cc16a'], brown: ['брунатний', '#9a5b2c'], pink: ['рожевий', '#ff8fc4'], orange: ['помаранчевий', '#ff9a2e'] };
const PAINT_REG = ['sky', 'sun', 'roof', 'wall', 'door', 'window', 'leaves', 'trunk', 'flower', 'center', 'stem', 'grass', 'mouth'];
function stPaintUk() {
  const s = stage({ title: 'Paint with Grandma Oksana', icon: 'sunflower', accent: '#e44c8a', accent2: '#a3245c', bg: 'artstudio', soft: true, host: 'p_oksana', hostSide: 'left', steps: 8, tray: true });
  const TASKS = [['sun', 'yellow', 'ok_p_sun', 'Сонечко — жовте!', 'The sun is yellow!'], ['sky', 'blue', 'ok_p_sky', 'Небо — синє!', 'The sky is blue!'], ['grass', 'green', 'ok_p_grass', 'Трава — зелена!', 'The grass is green!'],
    ['roof', 'red', 'ok_p_roof', 'Дах — червоний!', 'The roof is red!'], ['door', 'orange', 'ok_p_door', 'Двері — помаранчеві!', 'The door is orange!'], ['trunk', 'brown', 'ok_p_trunk', 'Стовбур — брунатний!', 'The tree trunk is brown!'],
    ['leaves', 'green', 'ok_p_leaves', 'Листя — зелене!', 'The leaves are green!'], ['flower', 'pink', 'ok_p_flower', 'Квітка — рожева!', 'The flower is pink!']];
  const frame = mk('div', 'pu-frame', s.play); const cv = mk('canvas', 'pu-cv', frame); const PW = 1168, PH = 880; cv.width = PW; cv.height = PH; const g = cv.getContext('2d');
  const fill = document.createElement('canvas'); fill.width = PW; fill.height = PH; const fg = fill.getContext('2d'); fg.fillStyle = '#fff'; fg.fillRect(0, 0, PW, PH);
  const line = new Image(), map = new Image(); line.src = SPR('l3_paintline'); map.src = SPR('l3_paintmap');
  let M = null; // region index per pixel
  const draw = () => { g.drawImage(fill, 0, 0); if (line.naturalWidth) g.drawImage(line, 0, 0, PW, PH); };
  Promise.all([line, map].map(i => i.complete && i.naturalWidth ? 0 : new Promise(r => { i.onload = r; i.onerror = r; }))).then(() => {
    const c = document.createElement('canvas'); c.width = PW; c.height = PH; const cg = c.getContext('2d'); cg.drawImage(map, 0, 0, PW, PH);
    const d = cg.getImageData(0, 0, PW, PH).data; M = new Uint8Array(PW * PH); for (let i = 0; i < M.length; i++) M[i] = Math.round(d[i * 4] / 16); draw();
  });
  function paint(reg, col, x, y, ms = 420) {
    const idx = PAINT_REG.indexOf(reg) + 1, mc = document.createElement('canvas'); mc.width = PW; mc.height = PH; const mg = mc.getContext('2d'); const id = mg.createImageData(PW, PH);
    const r = parseInt(col.slice(1, 3), 16), gg = parseInt(col.slice(3, 5), 16), b = parseInt(col.slice(5, 7), 16);
    for (let i = 0; i < M.length; i++) if (M[i] === idx) { id.data[i * 4] = r; id.data[i * 4 + 1] = gg; id.data[i * 4 + 2] = b; id.data[i * 4 + 3] = 255; }
    mg.putImageData(id, 0, 0); const t0 = performance.now(), R = Math.hypot(PW, PH);
    const step = () => { if (!stillOn(s)) return; const k = Math.min(1, (performance.now() - t0) / ms); fg.save(); fg.beginPath(); fg.arc(x, y, R * ease(k), 0, Math.PI * 2); fg.clip(); fg.drawImage(mc, 0, 0); fg.restore(); draw(); if (k < 1) requestAnimationFrame(step); };
    step();
  }
  // the paint pots, labelled in Ukrainian
  let cur = null, ti = 0, lock = true, misses = 0; const pots = {};
  Object.entries(PAINT_UK).forEach(([k, [uk, hex]]) => {
    const b = mk('button', 'pu-pot', s.tray); b.style.setProperty('--c', hex); mk('i', 'pu-blob', b); mk('span', '', b, uk); pots[k] = b;
    b.onclick = () => { cur = k; Object.values(pots).forEach(p => p.classList.toggle('on', p === b)); tone(500 + Object.keys(PAINT_UK).indexOf(k) * 60, 0.1, 'sine', 0.1); say('ok_c_' + k); };
  });
  const ask = () => { const t = TASKS[ti]; s.say(t[3], null, t[4]); return say(t[2]); };
  cv.addEventListener('pointerdown', e => {
    if (lock || !M) return; const r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * PW, y = (e.clientY - r.top) / r.height * PH;
    const t = TASKS[ti]; let reg = PAINT_REG[(M[Math.floor(y) * PW + Math.floor(x)] || 0) - 1];
    if (!reg) { // tapped a line: look a few pixels around
      for (let d = 4; d < 30 && !reg; d += 4) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const v = M[Math.floor(y + dy) * PW + Math.floor(x + dx)]; if (v) { reg = PAINT_REG[v - 1]; break; } }
    }
    if (!cur) { boop(); s.say('Вибери фарбу!', null, 'Pick a paint first!'); pots.red.parentElement.classList.remove('nudge'); void s.tray.offsetWidth; s.tray.classList.add('nudge'); return; }
    if (reg !== t[0]) { boop(); misses++; ask(); if (misses >= 2) { frame.classList.remove('hint'); void frame.offsetWidth; frame.classList.add('hint'); hintAt(t[0]); } return; }
    if (cur !== t[1]) { boop(); gsay(s, 'ok_p_wrong'); return; }
    lock = true; misses = 0; paint(reg, PAINT_UK[cur][1], x, y); sdTinkle(); pop(); ti++; s.star(ti); confetti(6, ['🎨', '✨', '⭐']);
    const yes = pick(['ok_yes1', 'ok_yes2']); const [yn, ye] = L3TXTX(yes); s.say(yn, null, ye);
    say(yes).then(() => { if (!stillOn(s)) return; if (ti === TASKS.length) finish(); else { lock = false; ask(); } });
  });
  // after two misses, briefly flash the place to paint
  function hintAt(reg) {
    const idx = PAINT_REG.indexOf(reg) + 1; let n = 0, sx = 0, sy = 0; for (let i = 0; i < M.length; i += 7) if (M[i] === idx) { n++; sx += i % PW; sy += Math.floor(i / PW); }
    if (!n) return; const h = mk('i', 'pu-hint', frame); h.style.left = (sx / n / PW * 100) + '%'; h.style.top = (sy / n / PH * 100) + '%'; s.later(() => h.remove(), 2200);
  }
  function finish() {
    [['wall', '#fbe3c0'], ['window', '#bfe6ff'], ['center', '#ffd23f'], ['stem', '#5cc16a'], ['mouth', '#e8423a']].forEach(([r, c], i) => s.later(() => paint(r, c, PW / 2, PH / 2, 600), i * 160));
    s.later(() => { const copy=document.createElement('canvas');copy.width=400;copy.height=300;copy.getContext('2d').drawImage(cv,0,0,400,300);S.grandmaArt=copy.toDataURL();unlock(S.pictures,'grandma');save();frame.classList.add('done'); chime(); gsay(s, 'ok_p_done').then(() => stillOn(s) && winStage('Файна картина!', null, 2600)); }, 1000);
  }
  gsay(s, 'ok_paint').then(() => stillOn(s) && say('n3_paint')).then(() => { if (!stillOn(s)) return; lock = false; ask(); });
}

const STAGE_GAMES = { paint3: stPaintUk, abc: stAbc, baklava: stBaklava, soccer: stSoccer, swing: stSwing, plant: stPlant, colorlab: stColorLab, train: stTrain, space: stSpace, dragon: stDragon, flagmem: stFlagMem, table: stTable, stadium: stStadium, snowday: stSnowDay, sopilka: stSopilka, snowman: stSnowman, paint: stPaint, mix: stMix, tetris: stTetris, snake: stSnake, calm: stCalm, water: stWater, flags: stFlags, recycle: stRecycle, socks: stSocks, add: stAdd, stack: stStack, decorate: stDecorate, readpic: stBuild, cook2: () => stCook(true), 'lesson:sq': () => stLesson('sq'), 'scrub:window': () => stScrub('window'), 'scrub:snow': () => stScrub('snow'), piano: stPiano, 'scrub:rug': () => stScrub('rug'), 'scrub:plate': () => stScrub('plate'), 'scrub:leaves': () => stScrub('leaves'), sort: stSort, count: stCount, 'lesson:uk': () => stLesson('uk'), read: stFinish, catplay: stCat, peek: stPeek, moves: stMoves, cook: stCook, teeth: stTeeth };

/* ---------------- input: tap to walk, drag to orbit/tilt, pinch to zoom ---------------- */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
const ptrs = new Map(); let drag = null, pinch = null;
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  ac(); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
  else { drag = null; pinch = null; }
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom = Math.max(0.5, Math.min(2.8, zoom * pinch / d)); pinch = d; return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) drag.moved = true;
  if (drag.moved) { cam.yaw -= dx * 0.008; cam.yawGoal = cam.yaw; cam.pitch = Math.max(PMIN, Math.min(PMAX, cam.pitch + dy * 0.006)); cam.pitchGoal = cam.pitch; hideHint(); }
});
const endPtr = e => {
  const had = ptrs.delete(e.pointerId);
  if (had && drag && !drag.moved && ptrs.size === 0 && e.type === 'pointerup' && !busy) handleTap(e);
  if (ptrs.size === 0) drag = null; if (ptrs.size < 2) pinch = null;
};
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr); cv.addEventListener('pointerleave', endPtr);
function handleTap(e) {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera);
  const hitObj = (obj) => ray.intersectObject(obj, true).length > 0;
  if(zone.telescope&&hitObj(zone.telescope)){album.telescope();return}
  if(zone.orchard&&(S.harvest||S.done.includes('plant'))&&hitObj(zone.orchard)){album.harvest();return}
  if(zone.gallery&&hitObj(zone.gallery)){album.gallery();return}
  for (const m of markers) if (m.sp && hitObj(m.sp)) { startQuest(m.q); return; }
  for (const c of collectibles) if (hitObj(c.obj)) { walkTo(zone.id, W(c.p[0], c.p[1])); return; }
  if(zone.stool && !player.bikeOn && hitObj(zone.stool)){
    walkTo('floor1',W(27.8,13.75),()=>{
      if(zone.id==='floor1' && player.g.position.distanceTo(W(27.8,13.75))<.43){
        player.g.position.copy(W(27.8,12.35));player.g.rotation.y=Math.PI;
      }
    });return;
  }
  for (const id in npcs) { const n = npcs[id]; if (n.zone === zone.id && n.g.visible && hitObj(n.g)) { tapNPC(n); return; } }
  if (hitObj(player.g)) { say(pick(AD.tap)); act(player, 'cheer', 1200); return; }
  for (const p of zone.portals) if (hitObj(p.sprite)) { walkTo(zone.id, p.pos); return; }
  const pt = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt)) {
    if (pt.distanceTo(player.g.position) > 40) return;
    walkTo(zone.id, pt);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.18, 24), new THREE.MeshBasicMaterial({ color: 0xe414b4, transparent: true }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(pt).setY(0.03); zone.group.add(ring); taps.push({ m: ring, t: 0 });
  }
}
const taps = [];
let zoom = 1.1; const ZOOM = { floor1: 1.09, floor2: 1.07, backyard: 1.75, circle: 2.0 };
cv.addEventListener('wheel', e => { zoom = Math.max(0.5, Math.min(2.8, zoom * (e.deltaY > 0 ? 1.08 : 0.92))); }, { passive: true });
function tapNPC(n) {
  const q = QUESTS.find(q => questAvailable(q) && stepOf(q) && stepOf(q).npc === n.id && (!stepOf(q).give || player.hold));
  if (q) { startQuest(q); return; }
  const hi = { mama: pick([['m_hi', 'Адріянчику, привіт!', 'Hi, little Adrian!'], ['m_hug', 'Come here, my sunshine. Big hug!', ''], ['m_help', 'Adrian, can you help me?', '']]), sofiya: pick([['s_hi', 'Привіт, Адріане!', 'Hi, Adrian!'], ['s_play', 'Hi Adrian! Want to play with me?', ''], ['s_hug', 'Give me a hug, sunshine!', '']]), dad: ['d_hi', 'Hey buddy! Ready to help?', ''], giorgio: ['g_hi', 'Ciao, Adrian!', ''] }[n.id];
  const ad = AD.hi[n.id] && pickNew(AD.hi[n.id], tapNPC.last); tapNPC.last = ad && ad[0];
  if (ad) { bubble(player.g, ad[1], '', 2000); act(player, 'talk', 1500); }
  if (hi) { if (ad) { say(ad[0]).then(() => talk(n.id, hi[0], hi[1], hi[2])); } else talk(n.id, hi[0], hi[1], hi[2]); setTimeout(() => act(n, 'wave', 1600), 100); }
  else if (n.id === 'vincent') { const f = () => { bubble(n.g, 'Mrrrow?'); sfx('meow'); }; ad ? say(ad[0]).then(f) : f(); }
  else if (n.id === 'ethan') { const f = () => { bubble(n.g, 'Ba-ba-ba! 👶'); sfx('babble'); }; ad ? say(ad[0]).then(f) : f(); }
}
$('bZone').onclick = () => {
  const order = ['floor1', 'floor2', 'backyard', 'circle']; const next = order[(order.indexOf(zone.id) + 1) % order.length];
  const spawn = { floor1: [34, 16.4], floor2: [23, 12.2], backyard: [39.5, 41.2], circle: [64, 16] }[next];
  cancelDelivery();travelVersion++; player.path=[]; player.arrive=player.portalGoal=pending=null; switchZone(next, spawn);
};

/* ---------------- camera: orbit + tilt (look up at the sky) ---------------- */
const PDEF = 0.73, PMIN = 0.03, PMAX = 1.3, YDEF = 0.6;
const cam = { yaw: YDEF, pitch: PDEF, yawGoal: YDEF, pitchGoal: PDEF };
const camTarget = new THREE.Vector3();
function camOffset() { const d = 12.33 * zoom * Math.min(1.28,Math.max(1,.82/camera.aspect)); return new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch) * d, Math.sin(cam.pitch) * d, Math.cos(cam.yaw) * Math.cos(cam.pitch) * d); }
function lookY() { const out = zone && (zone.id === 'backyard' || zone.id === 'circle'); return 0.4 + Math.max(0, 0.36 - cam.pitch) / 0.33 * (out ? 9.5 : 2.6); }
const LDIR = new THREE.Vector3(6, 12, 4).normalize();
const LQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(LDIR, new THREE.Vector3(), UP)), LQI = LQ.clone().invert();
function snapSun(tgt) {
  const v = tgt.clone().applyQuaternion(LQI), ts = 28 / sun.shadow.mapSize.x;
  v.x = Math.round(v.x / ts) * ts; v.y = Math.round(v.y / ts) * ts; v.applyQuaternion(LQ);
  sun.target.position.copy(v); sun.position.copy(v).addScaledVector(LDIR, 15);
}
function snapCam() { camTarget.copy(player.g.position); camera.position.copy(camTarget).add(camOffset()); camera.position.y = Math.max(0.45, camera.position.y); camera.lookAt(camTarget.clone().setY(lookY())); }
$('cLeft').onclick = () => { cam.yawGoal += Math.PI / 4; hideHint(); };
$('cRight').onclick = () => { cam.yawGoal -= Math.PI / 4; hideHint(); };
$('cUp').onclick = () => { cam.pitchGoal = cam.pitchGoal > 0.2 ? PMIN : PDEF; hideHint(); };
$('cZoom').onclick = () => { const z0 = ZOOM[zone.id]; zoom = zoom > z0 * 0.8 ? z0 * 0.6 : zoom < z0 * 0.7 ? z0 * 1.35 : z0; };
$('cHome').onclick = () => { cam.yawGoal = YDEF + Math.round((cam.yaw - YDEF) / (2 * Math.PI)) * 2 * Math.PI; cam.pitchGoal = PDEF; zoom = ZOOM[zone.id]; };
let hintT = 0; function hideHint() { $('hint').style.opacity = 0; }

/* ---------------- painted backdrops: neighborhood panorama outside, soft sky inside ---------------- */
const texLoader = new THREE.TextureLoader();
const PANO = {}; function panoTex(name) { if (!PANO[name]) { const t = texLoader.load('art/' + name + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 2; t.anisotropy = 4; PANO[name] = t; } return PANO[name]; }
const indoorSkyTex = canvasTex(64, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#8fc3f0'); gr.addColorStop(0.45, '#cfe6fb'); gr.addColorStop(0.75, '#fff3e4'); gr.addColorStop(1, '#fff3e4'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const SKY_R = 110, SKY_H = 73.3;
const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
const sky = new THREE.Mesh(new THREE.CylinderGeometry(SKY_R, SKY_R, SKY_H, 72, 1, true), skyMat); sky.renderOrder = -2; sky.frustumCulled = false; scene.add(sky);
const capMat = new THREE.MeshBasicMaterial({ color: 0x6aaee6, fog: false, side: THREE.DoubleSide, depthWrite: false });
const skyCap = new THREE.Mesh(new THREE.CircleGeometry(SKY_R + 1, 72), capMat); skyCap.rotation.x = Math.PI / 2; skyCap.renderOrder = -2; scene.add(skyCap);
const skirtMat = new THREE.MeshStandardMaterial({ color: 0x7fae55, roughness: 1 });
const skirt = new THREE.Mesh(new THREE.CircleGeometry(SKY_R - 2, 72), skirtMat); skirt.rotation.x = -Math.PI / 2; skirt.receiveShadow = true; scene.add(skirt);
// faded garden around the inside views (Higgsfield aerial art), fades out into the cream backdrop
const yardTex = texLoader.load('art/yard_top.jpg'); yardTex.colorSpace = THREE.SRGBColorSpace; yardTex.anisotropy = 4;
const yardMask = canvasTex(256, 256, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.5); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const yardMat = new THREE.MeshBasicMaterial({ map: yardTex, alphaMap: yardMask, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
const yard = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), yardMat); yard.rotation.x = -Math.PI / 2; yard.renderOrder = -1; yard.visible = false; scene.add(yard);
let yardTexW = null;
function yardFor() { if (season() === 1 && L2P && L2P.mini.yard_top_w) { if (!yardTexW) { yardTexW = texLoader.load(L2P.mini.yard_top_w); yardTexW.colorSpace = THREE.SRGBColorSpace; yardTexW.anisotropy = 4; } return yardTexW; } return yardTex; }
L2P_P.then(() => { if (zone) setBackdrop(zone.id); });
function setBackdrop(id) {
  const outside = id === 'backyard' || id === 'circle';
  yard.visible = !outside; const yt = yardFor(); if (yardMat.map !== yt) { yardMat.map = yt; yardMat.needsUpdate = true; }
  if (!outside) { const c = id === 'floor2' ? W(23, 11) : W(25, 19); yard.position.set(c.x, id === 'floor2' ? -2.8 : -0.06, c.z); }
  if (outside) {
    skyMat.map = panoTex(['pano_fall', 'pano_winter', 'pano_summer'][season()]); skyMat.color.set(0xffffff);
    sky.position.y = -17.5 + SKY_H / 2; capMat.color.set(season() === 1 ? 0x9cc4e6 : 0x5aa4e4); skyCap.position.y = -17.5 + SKY_H - 0.01;
    skirt.visible = true; skirtMat.color.set(groundColor()); scene.background = new THREE.Color(capMat.color);
  } else {
    skyMat.map = indoorSkyTex; sky.position.y = 8; capMat.color.set(0x8fc3f0); skyCap.position.y = 8 + SKY_H / 2 - 0.01;
    skirt.visible = false; scene.background = new THREE.Color(0xfff3e4);
  }
  skyMat.needsUpdate = true; scene.fog = null;
}

/* ---------------- cozy details: windows, curtains, art, lamps, plants ---------------- */
let winTex = null, winTexS = null; // window views per season: fall, winter, spring
function makeWinTex(img) {
  return canvasTex(256, 320, (g, w, h) => {
    if (img) g.drawImage(img, 0, 0, img.width, img.height, 0, 0, w, h); else { g.fillStyle = '#bfe0ff'; g.fillRect(0, 0, w, h); }
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(0, h * 0.15); g.lineTo(w * 0.55, 0); g.lineTo(w * 0.8, 0); g.lineTo(0, h * 0.4); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16); g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke();
  });
}
function panel(z, x1, y1, x2, y2, side, h0, h1, material, off = 0.3) {
  const horiz = y1 === y2, len = (horiz ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) * FT, hh = h1 - h0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, hh), material);
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, o = off * side;
  m.position.copy(W(horiz ? cx : cx + o, horiz ? cy + o : cy, (h0 + h1) / 2));
  if (!horiz) m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; else if (side < 0) m.rotation.y = Math.PI;
  let best = null, bd = 1e9; z.walls.forEach(w => { const d = distSeg(m.position.x, m.position.z, w.a, w.b); if (d < bd) { bd = d; best = w; } });
  if (best && bd < 0.5) best.mesh.attach(m); else z.group.add(m);
  return m;
}
const curtainMats = {};
const sheerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
function windowAt(z, x1, y1, x2, y2, side, curtain = 0xf4d9e6, h0 = 0.8, h1 = 2.05, floorLen = false) {
  panel(z, x1, y1, x2, y2, side, h0, h1, new THREE.MeshBasicMaterial({ map: (winTexS && winTexS[season()]) || winTex, toneMapped: false }), 0.3);
  panel(z, x1 - (y1 === y2 ? 0.3 : 0), y1 - (y1 === y2 ? 0 : 0.3), x2 + (y1 === y2 ? 0.3 : 0), y2 + (y1 === y2 ? 0 : 0.3), side, h0 - 0.06, h0, mat(0xffffff, 0.5), 0.34); // sill
  if (curtain) {
    const cm = curtain === 'sheer' ? sheerMat : (curtainMats[curtain] || (curtainMats[curtain] = new THREE.MeshStandardMaterial({ color: curtain, roughness: 1, side: THREE.DoubleSide })));
    const c0 = floorLen ? 0.02 : h0 - 0.15;
    const horiz = y1 === y2, cw = 1.4;
    const A = horiz ? [x1 - cw * 0.6, y1, x1 + cw * 0.4, y1] : [x1, y1 - cw * 0.6, x1, y1 + cw * 0.4];
    const B = horiz ? [x2 - cw * 0.4, y2, x2 + cw * 0.6, y2] : [x2, y2 - cw * 0.4, x2, y2 + cw * 0.6];
    panel(z, ...A, side, c0, h1 + 0.2, cm, 0.4); panel(z, ...B, side, c0, h1 + 0.2, cm, 0.4);
    panel(z, horiz ? x1 - 0.8 : x1, horiz ? y1 : y1 - 0.8, horiz ? x2 + 0.8 : x2, horiz ? y2 : y2 + 0.8, side, h1 + 0.2, h1 + 0.26, mat(curtain === 'sheer' && floorLen ? 0x1b1b1b : 0xc9a479, 0.6), 0.43); // rod
  }
}
const ART = {
  mono: (g, w, h) => { g.fillStyle = '#efe9dd'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(w * 0.28, h * 0.32, w * 0.3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#efe9dd'; g.beginPath(); g.arc(w * 0.28, h * 0.32, w * 0.12, 0, Math.PI * 2); g.fill(); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(w * 0.9, h * 0.75, w * 0.42, Math.PI, Math.PI * 1.5); g.lineTo(w * 0.9, h * 0.75); g.fill(); g.fillStyle = '#c9b79c'; g.beginPath(); g.arc(w * 0.25, h * 0.92, w * 0.32, Math.PI, 0); g.fill(); },
  sun: (g, w, h) => { g.fillStyle = '#bfe3ff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd25b'; g.beginPath(); g.arc(w * 0.72, h * 0.3, h * 0.16, 0, 7); g.fill(); g.fillStyle = '#8bd36b'; g.beginPath(); g.ellipse(w * 0.3, h * 1.05, w * 0.55, h * 0.45, 0, 0, 7); g.fill(); g.fillStyle = '#5fae5a'; g.beginPath(); g.ellipse(w * 0.85, h * 1.1, w * 0.5, h * 0.4, 0, 0, 7); g.fill(); },
  blobs: (g, w, h) => { g.fillStyle = '#f6efe2'; g.fillRect(0, 0, w, h); [['#e8913a', .3, .35, .22], ['#a9b89c', .65, .55, .26], ['#e85b9b', .45, .75, .14], ['#4a8fe0', .78, .25, .12]].forEach(([c, x, y, r]) => { g.fillStyle = c; g.beginPath(); g.arc(w * x, h * y, h * r, 0, 7); g.fill(); }); },
  family: (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineWidth = 5; g.lineCap = 'round'; const fig = (x, s, c) => { g.strokeStyle = c; g.beginPath(); g.arc(x, h * 0.35 - s * 10, 12 * s, 0, 7); g.moveTo(x, h * 0.42); g.lineTo(x, h * 0.7); g.moveTo(x - 16 * s, h * 0.5); g.lineTo(x + 16 * s, h * 0.5); g.moveTo(x, h * 0.7); g.lineTo(x - 12 * s, h * 0.88); g.moveTo(x, h * 0.7); g.lineTo(x + 12 * s, h * 0.88); g.stroke(); }; fig(w * 0.18, 1.2, '#4a8fe0'); fig(w * 0.38, 1.1, '#e85b9b'); fig(w * 0.56, 0.8, '#47b35f'); fig(w * 0.72, 0.6, '#f39b33'); g.fillStyle = '#ffd25b'; g.beginPath(); g.arc(w * 0.88, h * 0.18, 18, 0, 7); g.fill(); g.fillStyle = '#e414b4'; g.font = 'bold 26px sans-serif'; g.fillText('ADRIAN', w * 0.08, h * 0.15); },
  abc: (g, w, h) => { g.fillStyle = '#fff7ec'; g.fillRect(0, 0, w, h); g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; [['A', '#ef5b5b'], ['B', '#4a8fe0'], ['C', '#47b35f']].forEach(([t, c], i) => { g.fillStyle = c; g.fillText(t, w * (0.22 + i * 0.28), h * 0.62); }); },
  rocket: (g, w, h) => { g.fillStyle = '#253a66'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let i = 0; i < 30; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 3); g.fillStyle = '#ef5b5b'; g.beginPath(); g.moveTo(w * 0.5, h * 0.12); g.lineTo(w * 0.62, h * 0.55); g.lineTo(w * 0.38, h * 0.55); g.fill(); g.fillStyle = '#eee'; g.fillRect(w * 0.4, h * 0.45, w * 0.2, h * 0.3); g.fillStyle = '#ffd25b'; g.beginPath(); g.moveTo(w * 0.42, h * 0.75); g.lineTo(w * 0.5, h * 0.95); g.lineTo(w * 0.58, h * 0.75); g.fill(); },
  boat: (g, w, h) => { g.fillStyle = '#e8f3fb'; g.fillRect(0, 0, w, h); g.fillStyle = '#7fb8e6'; g.fillRect(0, h * 0.65, w, h * 0.35); g.fillStyle = '#c99b6a'; g.beginPath(); g.moveTo(w * 0.25, h * 0.62); g.lineTo(w * 0.75, h * 0.62); g.lineTo(w * 0.65, h * 0.75); g.lineTo(w * 0.35, h * 0.75); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w * 0.5, h * 0.2); g.lineTo(w * 0.5, h * 0.6); g.lineTo(w * 0.7, h * 0.6); g.fill(); },
};
function artAt(z, x1, y1, x2, y2, side, h0, h1, kind, frame = 0xffffff) {
  const t = canvasTex(256, Math.round(256 * (h1 - h0) / Math.max(0.2, (y1 === y2 ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) * FT)), (g, w, h) => { ART[kind](g, w, h); g.strokeStyle = '#' + frame.toString(16).padStart(6, '0'); g.lineWidth = 14; g.strokeRect(0, 0, w, h); });
  panel(z, x1, y1, x2, y2, side, h0, h1, new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), 0.31);
}
function lampAt(z, x, y, h = 1.5, shade = 0xfbf3e2, light = true) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 16), mat(0x2b2a2a, 0.5)); g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, h, 8), mat(0x2b2a2a, 0.5)); pole.position.y = h / 2; g.add(pole);
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.24, 20, 1, true), new THREE.MeshStandardMaterial({ color: shade, emissive: 0xffd9a0, emissiveIntensity: 0.55, side: THREE.DoubleSide })); sh.position.y = h; g.add(sh);
  z.group.add(g); z.obstacles.push([g.position.x - 0.15, g.position.z - 0.15, g.position.x + 0.15, g.position.z + 0.15]);
  return g;
}
function pendantAt(z, x, y, h = 2.0, color = 0xf2e6d0) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 2.5 - h, 6), mat(0x222222)); cord.position.y = h + (2.5 - h) / 2; g.add(cord);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), new THREE.MeshStandardMaterial({ color, emissive: 0xffe2b0, emissiveIntensity: 0.9 })); b.position.y = h; g.add(b);
  z.group.add(g); return g;
}
function plantAt(z, x, y, s = 1, pot = 0xd98c5f) {
  const g = new THREE.Group(); g.position.copy(W(x, y));
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.12 * s, 0.28 * s, 16), mat(pot, 0.8)); p.position.y = 0.14 * s; g.add(p);
  for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.1, 0.16) * s, 10, 8), mat(pick([0x4f9a52, 0x5fae5a, 0x3f8a48]), 0.9)); l.position.set(rnd(-0.12, 0.12) * s, (0.35 + rnd(0, 0.35)) * s, rnd(-0.12, 0.12) * s); l.scale.y = 1.3; g.add(l); }
  g.traverse(o => { if (o.isMesh) o.receiveShadow = true; }); z.group.add(g); z.obstacles.push([g.position.x - 0.18 * s, g.position.z - 0.18 * s, g.position.x + 0.18 * s, g.position.z + 0.18 * s]);
}
function stoolAt(z, x, y, c = 0xc99b6a) { const s = cylF(x, y, 0.55, 0.06, c, 0.62); z.group.add(s); z.group.add(cylF(x, y, 0.08, 0.62, 0x2b2a2a)); z.obstacles.push([(x - 0.6) * FT, (y - 0.6) * FT, (x + 0.6) * FT, (y + 0.6) * FT]); }
function decorFloor1(z) {
  // windows with real outdoor views + curtains
  daylight(z,41.45,0,49.1,0,1,0xfff7e7,.12);   // dining (back): floor-length sheer curtains
  daylight(z,0,4,0,9.6,1,0x99ac8d);               // playroom (west)
  windowAt(z, 9, 38, 15, 38, -1, 0xcfe3f4);               // art room (front)
  // art
  artAt(z, 31.5, 22.2, 31.5, 26.8, 1, 0.95, 2.0, 'mono', 0x1b1b1b);
  if(!MODELS.kitchen){
  const bowl = cylF(25.5, 9.75, 0.55, 0.12, 0xffffff, 0.9); z.group.add(bowl);
  [[0xef5b5b, -0.2, 0], [0xffd25b, 0.15, 0.1], [0x8bd36b, 0, -0.18], [0xf39b33, 0.1, 0.25]].forEach(([c, dx, dy]) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), mat(c, 0.5)); f.position.copy(W(25.5 + dx, 9.75 + dy, 1.06)); z.group.add(f); });
  z.group.add(cylF(27.6, 1.2, 0.6, 0.22, 0xd94f3a, 0.97)); z.group.add(cylF(27.6, 1.2, 0.62, 0.03, 0x222222, 1.19)); // pot on the stove
  z.group.add(cylF(29.5, 1.1, 0.35, 0.25, 0x9fd8c9, 0.95)); // kettle
  z.group.add(cylF(31.6, 9.6, 0.32, 0.26, 0x3f6fd8, 0.9)); z.group.add(cylF(31.6, 9.6, 0.33, 0.04, 0xffffff, 1.0)); // checkered-ish canister
  const vb = cylF(30.2, 10.2, 0.6, 0.1, 0xffffff, 0.9); z.group.add(vb);
  for (let i = 0; i < 6; i++) { const v = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(pick([0x8bd36b, 0x6cbf4a]), 0.5)); v.position.copy(W(30.2 + rnd(-0.25, 0.25), 10.2 + rnd(-0.25, 0.25), 1.04)); z.group.add(v); }
  }
  if (MODELS.stepstool) z.stool=prop(z,'stepstool',27.8,12.35,.42,0);
  // living room
  lampAt(z, 37, 21.6, 1.45);
  plantAt(z, 49, 1.4, 1.3); plantAt(z, 36.8, 36.6, 1.1, 0xf1ece2); plantAt(z, 1.5, 18.5, 1.0, 0xe8c21a);
  // Keep the interactive toy chest at its original quest location.
  z.group.add(boxF(15,16.4,18.6,18.6,0.45,0x609953,0,0.7));
  z.group.add(boxF(15,16.4,18.6,18.6,0.04,0xfff9ed,0.45));
  z.obstacles.push([15 * FT, 16.3 * FT, 18.7 * FT, 18.7 * FT]);
}
function decorFloor2(z) {
  daylight(z,46,12.6,46,16.6,-1,0xc6c9ad);
  daylight(z,31.6,22,35,22,-1,0xfff6e9);
  daylight(z,46,2.6,46,8.5,-1,0xb6bfa9,.68);
  windowAt(z, 4, 22, 10, 22, -1, 0xe9e2f3);                // primary (front)
  daylight(z,0,9,0,13.5,1,0xf5ead8);                 // primary (west)
  artAt(z, 31.2, 11, 34.2, 11, 1, 1.2, 1.9, 'abc', 0xffd25b);
  artAt(z, 38.6, 11, 41.6, 11, 1, 1.1, 2.0, 'rocket', 0xffffff);
  artAt(z, 31, 0, 33.8, 0, 1, 1.2, 1.8, 'boat');
  artAt(z, 12, 0, 16, 0, 1, 1.1, 1.8, 'blobs', 0x2b2a2a);
  // glow stars on Adrian's green wall
  for (let i = 0; i < 9; i++) { const s = panel(z, 42 + (i % 3) * 1.1, 11, 42.5 + (i % 3) * 1.1, 11, 1, 1.4 + Math.floor(i / 3) * 0.3 + rnd(0, .1), 1.55 + Math.floor(i / 3) * 0.3 + rnd(0, .1), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }), 0.32); s.rotation.z = rnd(0, 1); }
  lampAt(z, 45.3, 19.4, 0.9, 0xcfe3f4);
  lampAt(z, 11, 7.5, 0.9);
  // nursery mobile over the crib
  const mob = new THREE.Group(); mob.position.copy(W(41, 2.6, 1.75));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 6, 32), mat(0xffffff)); ring.rotation.x = Math.PI / 2; mob.add(ring);
  [0xffd25b, 0x9cc3e6, 0xf6c9d8, 0xa7c49a].forEach((c, i) => { const a = i / 4 * Math.PI * 2; const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.2), mat(0xffffff)); st.position.set(Math.cos(a) * 0.22, -0.1, Math.sin(a) * 0.22); mob.add(st); const sh = new THREE.Mesh(i % 2 ? new THREE.SphereGeometry(0.05, 12, 10) : new THREE.OctahedronGeometry(0.06), mat(c, 0.5)); sh.position.set(Math.cos(a) * 0.22, -0.23, Math.sin(a) * 0.22); mob.add(sh); });
  z.group.add(mob); z.decor.push({ obj: mob, spin: 0.5 });
  // bath: rubber duck + towel
  const duck = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), mat(0xffd25b, 0.4)); duck.position.copy(W(22.5, 1.7, 0.62)); z.group.add(duck);
  const dh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), mat(0xffd25b, 0.4)); dh.position.copy(W(22.6, 1.55, 0.7)); z.group.add(dh);
  panel(z, 18, 4.5, 18, 6, 1, 0.9, 1.5, mat(0x9cc3e6, 1), 0.32);
  plantAt(z, 16.8, 20.6, 1.2); plantAt(z, 28.8, 20.6, 0.9, 0xf1ece2);
}
function tintModel(g, hex) { const c = new THREE.Color(hex); g.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.multiply(c); } }); }

/* ---------------- camera + loop ---------------- */
const clock = new THREE.Clock();
function npcMode(n, now) {
  if (n.anim.until > now) return n.anim.mode;
  if ((n.id === 'mama' || n.id === 'luli') && n.zone === 'floor1' && n.g.position.distanceTo(player.g.position) > 3.2) return 'stir';
  if (n.id === 'andrii' && !S.done.includes('swing') && n.g.position.distanceTo(player.g.position) > 3.2) return 'rake';
  if (n.id === 'dad' && season() !== 2 && n.g.position.distanceTo(player.g.position) > 3.2) return 'rake';
  return 'idle';
}
let frameN = 0;
const stageEl = document.getElementById('stage');
function loop() {
  if (album.dialog.open || $('settings').classList.contains('on') || stageEl.classList.contains('on')) { clock.getDelta(); return; } // the full-screen mini-game covers the 3D world: don't draw it
  frameN++;
  if (started && !S.ending && performance.now() - lastMumble > mumbleGap) { lastMumble = performance.now(); mumble(player.path.length ? 'walk' : (Math.random() < 0.6 ? 'think' : 'walk')); }
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime, now = performance.now();
  // player movement
  const P = player.g;
  if (player.path.length && !busy) {
    const last=player.path.at(-1);
    const distance=Math.hypot(last.x-P.position.x,last.z-P.position.z);
    const desired=player.speed*Math.min(1,.38+distance*1.65);
    player.velocity=THREE.MathUtils.damp(player.velocity||0,desired,15,dt);
    let remaining=player.velocity*dt;
    while(player.path.length && remaining>0){
      const target=player.path[0],dx=target.x-P.position.x,dz=target.z-P.position.z,L=Math.hypot(dx,dz);
      if(L<.001){player.path.shift();continue}
      const step=Math.min(remaining,L);
      P.position.x+=dx*step/L;P.position.z+=dz*step/L;
      P.rotation.y+=wrapA(Math.atan2(dx,dz)-P.rotation.y)*(1-Math.exp(-14*dt));
      player.t+=step/2.3;remaining-=step;
      if(step===L)player.path.shift();
    }
    if(!player.path.length&&!player.portalGoal)onPathEnd();
  }else player.velocity=0;
  if (RACE) raceTick(dt);
  const moving = player.path.length > 0 && !busy;
  const pmode = player.bikeOn ? 'bike' : moving ? 'walk' : (player.anim && player.anim.until > now ? player.anim.mode : 'idle');
  poseRig(player.rig, pmode, pmode === 'walk' || pmode === 'bike' ? player.t * 11 : t * (pmode === 'cheer' ? 3 : 1.4));
  for (const k in player.looks) { const m = player.looks[k]; m.position.y = moving && !player.bikeOn ? Math.abs(Math.sin(player.t * 11)) * 0.045 : (player.bikeOn ? 0.2 : (pmode === 'cheer' ? Math.abs(Math.sin(t * 6)) * 0.12 : 0)); m.rotation.z = 0; }
  if(zone.stool && !player.bikeOn){
    const dist=Math.hypot(P.position.x-27.8*FT,P.position.z-12.35*FT);
    const rise=.42*THREE.MathUtils.smoothstep(.43-dist,0,.34);
    if(rise>0)for(const look of Object.values(player.looks))look.position.y+=rise;
  }
  // portals
  if (!busy) for (const p of zone.portals) {
    if (p.pos.distanceTo(P.position) < 0.5 && player.portalGoal === p) { player.portalGoal = null; player.path = []; switchZone(p.to, p.spawn); break; }
  }
  // collectibles
  for (let i = collectibles.length - 1; i >= 0; i--) {
    const c = collectibles[i]; c.obj.position.y = 0.45 + Math.sin(t * 3 + i) * 0.06;
    const dd = c.obj.position.clone().setY(0).distanceTo(P.position.clone().setY(0));
    const st = stepOf(c.q); if (!st || !st.collect || !st.collect.left) continue; if (st.collect.bike && !player.bikeOn) continue;
    if (dd < 0.55) {
      clearHint(c.obj); collectibles.splice(i, 1); pop(); sfx('sparkle', 0.6);
      st.collect.left = st.collect.left.filter(p => p !== c.p);
      if (!st.collect.left.length) { delete st.collect.left; activeQ = c.q; if (st.collect.bike) { setBike(false); sfx('bell'); talk('player', 'n_ride', 'What a ride!'); } nextStep(c.q); }
      else if (c.q === activeQ) setTimeout(() => goToQuest(c.q), 150);
    }
  }
  markers.forEach((m, i) => { if (m.sp) m.sp.position.y += Math.sin(t * 3 + i) * 0.003; });
  zone.decor.forEach(d => { if (d.spin) d.obj.rotation.y += d.spin * dt; if (d.swing) d.obj.rotation.x = Math.sin(t * 1.6) * (S.done.includes('swing') ? 0.12 : 0.03); });
  if (zone.spruce && zone.spruce.userData.lights) { zone.spruce.userData.lights.forEach(m => { if (m.userData.tw) m.material.emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 3 + m.userData.tw); }); zone.spruce.userData.star.rotation.y += dt; }
  // NPCs
  for (const id in npcs) {
    const n = npcs[id]; if (n.zone !== zone.id) continue; n.t += dt;
    const inner = n.g.children[0];
    if (id === 'vincent') {
      if(n.trail && n.g.position.distanceTo(n.goal)<.12)n.trail=false;
      let walking = false;
      if (!n.goal || n.g.position.distanceTo(n.goal) < 0.1) { if (Math.random() < 0.01) n.goal = W(rnd(35, 47), rnd(30, 35)); }
      else { walking = true; const d = n.goal.clone().sub(n.g.position); d.y = 0; n.g.position.addScaledVector(d.normalize(), dt * 0.5); n.g.rotation.y += wrapA(Math.atan2(d.x, d.z) - n.g.rotation.y) * 0.1; }
      inner.position.y = walking ? Math.abs(Math.sin(n.t * 9)) * 0.03 : 0; inner.scale.y = 1 + Math.sin(n.t * 2.5) * 0.015;
    } else if (id === 'ethan') {
      inner.position.y = 0; inner.scale.setScalar(1); if(n.soothe>now)inner.rotation.x=.12*Math.sin(t*4);else inner.rotation.x=0; inner.scale.y = 1 + Math.sin(n.t * 2.2) * 0.012; inner.rotation.z = Math.sin(n.t * 1.3) * 0.03;
    } else {
      const mode = npcMode(n, now);
      if ((frameN + n.id.length) % 2 === 0 && n.g.position.distanceTo(camera.position) < 26) poseRig(n.rig, mode, mode === 'idle' ? n.t * 1.3 : n.t * 2);
      inner.position.y = mode === 'cheer' ? Math.abs(Math.sin(n.t * 6)) * 0.1 : 0;
      if (n.tick) n.tick();
      if (mode === 'stir' || mode === 'rake') n.g.rotation.y += wrapA(n.rot0 - n.g.rotation.y) * 0.05;
      else if (n.g.position.distanceTo(P.position) < 3.2) facePlayer(n); else n.g.rotation.y += wrapA(n.rot0 - n.g.rotation.y) * 0.03;
    }
  }
  // camera: ease toward goals
  cam.yaw += (cam.yawGoal - cam.yaw) * Math.min(1, dt * 6); cam.pitch += (cam.pitchGoal - cam.pitch) * Math.min(1, dt * 5);
  $('cUp').classList.toggle('on', cam.pitchGoal < 0.2);
  // cutaway walls between camera and player
  const camDir = new THREE.Vector3(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
  zone.walls.forEach(w => {
    const ab = w.b.clone().sub(w.a), L2 = ab.lengthSq() || 1; let k = P.position.clone().sub(w.a).dot(ab) / L2; k = Math.max(0, Math.min(1, k));
    const cp = w.a.clone().addScaledVector(ab, k); const v = cp.sub(P.position); v.y = 0;
    const front = v.dot(camDir) > 0.35;
    const goal = front ? 0.14 : 1; w.cur += (goal - w.cur) * Math.min(1, dt * 8);
    if (w.header) w.mesh.visible = w.cur > 0.6; else { w.mesh.scale.y = w.cur; w.mesh.position.y = w.h * w.cur / 2; }
  });
  for (let i = taps.length - 1; i >= 0; i--) { const tp = taps[i]; tp.t += dt; tp.m.scale.setScalar(1 + tp.t * 4); tp.m.material.opacity = 1 - tp.t * 2; if (tp.t > 0.5) { clearHint(tp.m); taps.splice(i, 1); } }
  camTarget.lerp(P.position, Math.min(1, dt * 4));
  const want = camTarget.clone().add(camOffset()); want.y = Math.max(0.45, want.y);
  camera.position.lerp(want, Math.min(1, dt * (drag && drag.moved ? 14 : 5))); camera.lookAt(camTarget.clone().setY(lookY()));
  sky.position.x = skyCap.position.x = skirt.position.x = camera.position.x; sky.position.z = skyCap.position.z = skirt.position.z = camera.position.z;
  snapSun(camTarget);
  const now2 = performance.now();
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    if (now2 > b.until || !b.target.parent) { b.el.remove(); bubbles.splice(i, 1); continue; }
    const p = new THREE.Vector3(); b.target.getWorldPosition(p); p.y += (b.target === P ? 1.5 : 2.0);
    if (b.target === npcs.ethan?.g) p.y -= 1.0; if (b.target === npcs.vincent?.g) p.y -= 1.2;
    p.project(camera); b.el.style.left = (p.x * 0.5 + 0.5) * innerWidth + 'px'; b.el.style.top = (-p.y * 0.5 + 0.5) * innerHeight + 'px';
    b.el.style.display = p.z > 1 ? 'none' : '';
  }
  renderer.render(scene, camera);
}
function onPathEnd() {
  if (player.arrive) { const f = player.arrive; player.arrive = null; f(); return; }
  for (const m of markers) { const d = m.obj.position.clone().setY(0).distanceTo(player.g.position.clone().setY(0)); if (d < 1.0) { arriveStep(m.q); return; } }
}

/* ---------------- world build ---------------- */
function moveNPC(id, zoneId, x, y, rot = 0) {
  const n = npcs[id]; if (!n) return;
  zones[zoneId].group.add(n.g); n.g.position.set(x * FT, n.base, y * FT); n.g.rotation.y = rot; n.rot0 = rot; n.zone = zoneId; n.home = n.g.position.clone();
}
function bedtimeMama() {
  const bed = QUESTS.find(q => q.id === 'bed'), h = HOST();
  if (S.short && activeQ?.id!=='bed')return;
  if (bed && questAvailable(bed) && npcs[h] && npcs[h].zone !== 'floor2') {
    if (npcs[h].rig) npcs[h].rig.sit = false; npcs[h].base = 0; setGhost(npcs[h], true);
    moveNPC(h, 'floor2', 12.5, 16.5, 0.6);
    // Ethan stays near Mama: sitting on the big bed next to her
    if (npcs.ethan) { npcs.ethan.base = 0.5; moveNPC('ethan', 'floor2', 9, 13.2, 0.5); }
    refreshMarkers();
  }
}
function sitNPC(n, seatH) {
  if (!n || !n.rig || !n.rig.bones.LeftUpLeg) return;
  n.rig.sit = true; n.base = seatH + 0.04 - n.rig.bones.LeftUpLeg.pos.y; n.g.position.y = n.base; n.home.y = n.base;
  setGhost(n, false); // legs tucked into the seat would otherwise glow through it as a pink silhouette
}
// Eraldi sits on the playroom floor with a game controller in his lap
function floorSit(n) {
  if (!n || !n.rig || !n.rig.bones.LeftUpLeg) return;
  const hip = n.rig.bones.LeftUpLeg.pos.y; n.rig.sit = 'floor'; n.base = 0.16 - hip; n.g.position.y = n.base; n.home.y = n.base; setGhost(n, false);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.09), mat(0xb9bcc4, 0.5)); pad.position.set(0, hip + 0.15, 0.27); pad.rotation.x = -0.5; n.g.add(pad);
  [[-0.055, 0x333333], [0.05, 0xe5484d], [0.07, 0x3d8bfd]].forEach(([dx, c], i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), mat(c)); b.position.set(dx, 0.02, i === 2 ? -0.015 : 0.01); pad.add(b); });
}
// Aert keeps a soccer ball on his hand: it follows the hand bone every frame
let BALL_TEX = null;
function giveBall(n) {
  if (!n || !n.rig || !n.rig.bones.RightHand) return;
  BALL_TEX = BALL_TEX || canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#fbfbfb'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1f24'; for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) { const x = (k + (r % 2) * 0.5) * w / 6, y = h * (0.2 + r * 0.3); g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 12); } g.fill(); } });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 14), new THREE.MeshStandardMaterial({ map: BALL_TEX, roughness: 0.55 })); ball.castShadow = true; n.g.add(ball);
  n.rig.carry = true; const hb = n.rig.bones.RightHand.b, v = new THREE.Vector3();
  n.tick = () => { hb.getWorldPosition(v); n.g.worldToLocal(v); ball.position.copy(v); ball.position.y += 0.13; ball.rotation.y += 0.004; };
}
function setGhost(n, on) { if (n && n.g) n.g.traverse(o => { if (o.userData.ghost) o.visible = on; }); }
function placeNPCs() {
  for (const k in npcs) { const n = npcs[k]; n.g.parent && n.g.parent.remove(n.g); delete npcs[k]; }
  for (const k in CHAR_CACHE) { if (CHAR_CACHE[k].rig) { CHAR_CACHE[k].rig.sit = false; CHAR_CACHE[k].rig.carry = false; } CHAR_CACHE[k].g.traverse(o => { if (o.userData.ghost) o.visible = true; }); }
  if (S.level >= 3) {
    // the grandparents babysit: Babysia reads on the sofa with Ethan, Nena bakes, Dido builds the swing, Gjyshi waits at the table
    sitNPC(makeNPC('oksana', 'floor1', 41.2, 24.6, 0), 0.58);
    makeNPC('ethan', 'floor1', 39.1, 23.9, 0.35, 0.44);
    setGhost(makeNPC('luli', 'floor1', 29.1, 7.03, 0),false);
    sitNPC(makeNPC('edi', 'floor1', 41.0, 7.5, Math.PI / 2), 0.47);
    makeNPC('andrii', 'backyard', 49.5, 12.5, -2.2);
    makeNPC('daniela', 'floor1', 5.6, 30.6, 0.55); floorSit(makeNPC('eraldi', 'floor1', 5.6, 12.5, -Math.PI / 2)); giveBall(makeNPC('aert', 'backyard', 53, 30.5, -0.45));
    makeNPC('vincent', 'floor1', 43.5, 31, 0.5);
    return;
  }
  setGhost(makeNPC('mama', 'floor1', 29.1, 7.03, 0),false);           // facing the mixing pot
  makeNPC('ethan', 'floor1', 32.7, 6, 0.15, ETHAN_SEAT);           // in the high chair, right next to Mama
  makeNPC('giorgio', 'floor1', 12.6, 4.6, -0.4);
  makeNPC('vincent', 'floor1', 43.5, 31, 0.5);
  makeNPC('dad', 'backyard', 46, 21, -1.2);
  makeNPC('sofiya', 'floor1', 44, 34.5, -0.6);
}
let firstRoom=null,worldReady = false;
function rebuildWorld() {
  if(S.level>=3&&!grandReady())throw Error('Family models unavailable');
  transitionVersion++;travelVersion++;pending=player.arrive=player.portalGoal=null;
  $('fade').style.opacity=0;player.path=[];player.velocity=0;
  clearMarkers();taps.length=0;
  for(const b of bubbles)b.el.remove();bubbles.length=0;
  const oldWorld=Object.values(zones).map(z=>z.group);
  for (const k in zones) { scene.remove(zones[k].group); delete zones[k]; }
  for (const k in npcs) delete npcs[k];
  if(firstRoom){zones.floor1=firstRoom;scene.add(firstRoom.group);firstRoom=null}else buildFloor1();
  batchTrim(zones.floor1);
  buildFloor2(); buildBackyard(); buildCircle();
  placeNPCs();
  for (const k in zones) buildGrid(zones[k]);
  QUESTS = questsFor(S.level);
  if(S.done.includes('ukr'))unlock(S.words,'uk');
  if(S.done.includes('alb'))unlock(S.words,'sq');
  if(S.done.includes('cook'))unlock(S.recipes,S.level===1?'pancakes':'varenyky');
  if(S.done.includes('bak'))unlock(S.recipes,'baklava');
  if(S.done.includes('paint'))for(const i of S.level===1?[0,1]:[2,0])unlock(S.pictures,String(i));
  qstate = {}; activeQ = null; setHold(null); setBike(false);
  QUESTS.forEach(q => { if (S.done.includes(q.id)) qstate[q.id] = q.steps.length; });
  zone = null; setLook('adrian_home');
  switchZoneNow('floor1', [38, 35]);
  renderHUD();
  bedtimeMama();
  hangPicture();releaseWorld(oldWorld);
  if (worldReady&&started&&!S.done.includes('bed')&&S.level<4) greet();
  worldReady = true;
}
function greet() {
  if (npcs.oksana) { setTimeout(() => { talk('oksana', 'ok_greet', ...L3TXTX('ok_greet')); const q = currentQuest(); setTimeout(() => say(['n3_welcome'].concat(q ? [q.vo] : [])), 2000); }, 700); return; }
  setTimeout(() => { talk('mama', 'm_hi', 'Адріянчику, привіт!', 'Hi, little Adrian!'); const q = currentQuest(); setTimeout(() => say(['n_welcome'].concat(q ? [q.vo] : [])), 2300); }, 700);
}
function switchZoneNow(id, spawn) {
  zone = zones[id]; for (const k in zones) zones[k].group.visible = (k === id);
  setBackdrop(id);
  player.g.position.copy(W(spawn[0], spawn[1])); zone.group.add(player.g); player.path = [];
  $('zTx').textContent = 'Downstairs'; $('zIc').src = 'art/spr/i_stairs.webp'; zoom = ZOOM[id]; refreshMarkers(); snapCam();
}

/* ---------------- screens: home + settings ---------------- */
let started = false, settingsFrom = 'game';
function openSettings(from) {
  try{$('restore').hidden=!localStorage.getItem(SAVE_KEY+'_rollback')}catch{$('restore').hidden=true}
  settingsFrom = from; ['music', 'voice', 'sfx'].forEach(k => { $('v' + k[0].toUpperCase() + k.slice(1)).value = S.vol[k]; });
  showScreen('settings');
}
['music', 'voice', 'sfx'].forEach(k => {
  const el = $('v' + k[0].toUpperCase() + k.slice(1));
  el.oninput = () => { S.vol[k] = +el.value; ac(); applyVolumes(); save(); };
  el.onchange = () => { if (k === 'voice') say('n_yes4'); if (k === 'sfx') sfx('sparkle'); };
});
$('bGear').onclick = () => { ac(); openSettings('game'); };
$('lvlchip').onclick = () => { ac(); openSettings('game'); };
$('tSettings').onclick = () => { ac(); music('title'); openSettings('title'); };
$('sBack').onclick = () => { showScreen('settings', false); if (settingsFrom === 'title') showScreen('title'); else showScreen('title', false); };
$('sHome').onclick = () => { showScreen('settings', false); goHome(); };
$('gRestart').onclick=()=>adult('restart');
$('gSkip').onclick=()=>adult('skip');
$('gReset').onclick=()=>adult('reset');

function goHome() { cancelDelivery();travelVersion++;pending=player.arrive=player.portalGoal=null;player.path=[];hush(); closeCard(); showScreen('title'); music('title'); updatePlayLabel(); }
function setupTitle() {
  // bouncy letters
  document.querySelectorAll('#title h1 .ln').forEach((ln, j) => { const t = ln.textContent; ln.textContent = ''; [...t].forEach((ch, i) => { const b = document.createElement('b'); b.textContent = ch; b.style.animationDelay = (j * 0.5 + i * 0.09) + 's'; ln.appendChild(b); }); });
  // drifting stars, hearts, ice cream and leaves
  const fl = $('floaties'); const wint = season() === 1, E = wint ? ['i_snow'] : ['leaf1', 'leaf2', 'leaf3', 'leaf4'];
  for (let i = 0; i < 9; i++) { const e = new Image(); e.src = `art/spr/${E[i % E.length]}.webp`; e.alt = ''; e.style.left = (innerWidth > innerHeight ? rnd(24, 58) : i % 2 ? rnd(80, 96) : rnd(1, 14)) + '%'; e.style.width = rnd(22, 38) + 'px'; e.style.opacity = .75; e.style.animationDuration = rnd(11, 20) + 's'; e.style.animationDelay = -rnd(0, 20) + 's'; fl.appendChild(e); }
  buildCast();
}
function buildCast() {
  $('cast').innerHTML = ''; buildCast.lvl = S.level >= 3;
  // meet the family (level 3: the grandparents are in charge)
  const CAST = S.level >= 3 ? [['adrian', 'Adrian', () => say(pick(['ad_tada', 'ad_whee', 'ad_yeah']))], ['oksana', 'Oksana', () => say('ok_greet')], ['andrii', 'Andrii', () => say('an_greet')], ['luli', 'Luli', () => say('lu_greet')], ['edi', 'Edi', () => say('ed_greet')], ['ethan', 'Ethan', () => sfx('giggle')], ['vincent', 'Vincent', () => sfx('meow')]] : [['adrian', 'Adrian', () => say(pick(['ad_tada', 'ad_whee', 'ad_yeah']))], ['mama', 'Mama', () => say('m_hi')], ['dad', 'Tato', () => say('d_hi')], ['ethan', 'Ethan', () => sfx('giggle')], ['sofiya', 'Aunt Sofiya', () => say('s_hi')], ['giorgio', 'Giorgio', () => say('g_hi')], ['vincent', 'Vincent', () => sfx('meow')]];
  CAST.forEach(([id, name, hi], i) => {
    const b = document.createElement('button'); b.className = 'pal'; b.style.animationDelay = (i * 0.3) + 's';
    b.innerHTML = `<img src="art/cast/${id}.jpg" alt=""><span></span>`; b.querySelector('span').textContent = name;
    b.onclick = () => { ac(); if (!musicNow) music('title'); hi(); b.classList.remove('talk'); void b.offsetWidth; b.classList.add('talk'); confetti(6, ['💖', '✨']); };
    $('cast').appendChild(b);
  });
}
setupTitle();
function updatePlayLabel() {
  if (buildCast.lvl !== (S.level >= 3)) { buildCast.lvl = S.level >= 3; buildCast(); }
  $('title').classList.toggle('winter', season() === 1);
  $('tBadgeTx').textContent = `Level ${S.level}`; $('tBadgeIc').src = `art/spr/${SEASON_IMG[season()]}.webp`;
  $('playTx').dataset.startLevel = S.level === 1 && !S.done.length && !sampleDay ? $('tBadgeTx').textContent : '';
  const st = $('tStats'); st.innerHTML = '';
  if (S.star + S.heart + S.ice > 0) [['star', S.star], ['heart', S.heart], ['thumb', S.thumb], ['ice', S.ice]].forEach(([e, v]) => { const c = document.createElement('div'); c.className = 'chip rew'; c.appendChild(rwIcon(e)); c.appendChild(document.createTextNode(v)); st.appendChild(c); }); $('playTx').textContent = (S.level > 1 || S.done.length) ? `Continue · Level ${S.level}` : 'Play'; $('tNew').style.display = (S.level > 1 || S.done.length) ? '' : 'none'; }
$('title').addEventListener('pointerdown', () => { ac(); if (!musicNow) music('title'); });
$('wake').addEventListener('pointerdown', () => unlockMusic());
$('tNew').onclick=()=>adult('reset');
function zoneMusic(id) { music(id === 'backyard' || id === 'circle' ? 'out' : 'home'); }

// A short day counts one caring act, one learning activity and any other quest.
const careIds=['cat','ethan','calm','plants','plant','table','laundry','trash','recycle','cook','bak','vacuum'];
const learnIds=['piano','paint','mix','homework','ukr','reading','flags','alb','sopilka','abc','colorlab','paint3','flags3','socks'];
function dayProgress(){
  const done=QUESTS.filter(q=>q.id!=='bed'&&S.done.includes(q.id));
  return Number(done.some(q=>careIds.includes(q.id)))+Number(done.some(q=>learnIds.includes(q.id)))+Number(done.length>=3);
}
function shortReady(){return dayProgress()===3}
function newDay(level){
  S.lastFavorite=S.favorite||S.lastFavorite;S.level=level;S.done=[];S.memories=[];
  delete S.ending;delete S.invitation;delete S.favorite;
}
function unlock(list,key){if(!list.includes(key))list.push(key)}
function rememberPicture(i){unlock(S.pictures,String(i));save()}
function recordQuest(q){
  if(q.id==='cook')unlock(S.recipes,S.level===1?'pancakes':'varenyky');
  if(q.id==='bak')unlock(S.recipes,'baklava');
  if(q.id==='ukr'||q.id==='alb')unlock(S.words,q.id==='ukr'?'uk':'sq');
  if(q.id==='plant')S.harvest=true;
  if(['ethan','calm','abc'].includes(q.id))S.lullaby=true;
  if(q.id==='piano')unlock(S.discoveries,'music');
  if(q.id==='cat')unlock(S.discoveries,'trail');
  S.memories=[...S.memories.filter(k=>k!==q.id),q.id].slice(-3);
  if(['cat','piano','paint','paint3','ukr','alb','cook','bak','plant','ethan','calm','abc'].includes(q.id)){
    $('albumButton').classList.add('newStory');
    setTimeout(()=>{if(!busy&&!album.dialog.open&&S.done.includes(q.id)&&!S.ending)toast('📖','New in Family time!')},1900);
  }
}
function pictureCanvas(id){
  const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,400,300);
  if(id==='grandma'&&S.grandmaArt){
    const img=new Image();img.onload=()=>{ctx.drawImage(img,0,0,400,300);canvas.onpaint?.()};img.src=S.grandmaArt;
  }else for(const [c,path] of PICTURES[Number(id)]?.regions||[]){
    const p=new Path2D(path);ctx.fillStyle=PAINT_COL[c];ctx.fill(p);ctx.strokeStyle='#433765';ctx.lineWidth=2;ctx.stroke(p)
  }
  return canvas;
}
function hangPicture(){
  const frame=zones.floor1.gallery;if(!frame)return;
  const material=frame.material;
  if(material.map?.userData.childArt)material.map.dispose();
  if(S.pictures.includes(S.frame)){
    const c=pictureCanvas(S.frame),map=new THREE.CanvasTexture(c);
    map.colorSpace=THREE.SRGBColorSpace;map.userData.childArt=true;c.onpaint=()=>map.needsUpdate=true;material.map=map;
  }else material.map=kidArt('kid2');
  material.needsUpdate=true;
}
function batchTrim(z){
  // Only direct, stationary primitives. Never combine cutaway walls or interactive props.
  const groups=new Map(),keep=new Set([...z.walls.map(w=>w.mesh),...z.decor.map(d=>d.obj),z.stool]);
  for(const o of z.group.children){
    if(!o.userData.batch||keep.has(o)||!o.visible||o.children.length||o.material.transparent)continue;
    const key=[o.material.uuid,Math.floor(o.position.x/5),Math.floor(o.position.z/5),o.castShadow,o.receiveShadow].join('/');
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o)
  }
  for(const parts of groups.values()){
    if(parts.length<3)continue;
    const geo=mergeGeometries(parts.map(o=>{o.updateMatrix();return o.geometry.applyMatrix4(o.matrix)}));
    const first=parts[0],mesh=new THREE.Mesh(geo,first.material);
    mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
    z.group.add(mesh);for(const o of parts){z.group.remove(o);o.geometry.dispose()}
  }
}
function releaseWorld(roots){
  if(!roots.length)return;
  const keep=new Set([...Object.values(matCache),...Object.values(KIDART),...Object.values(curtainMats),...winTexS,winTex,trimMat,baseMat,sheerMat,hexTex,oakTex]);
  function visit(root,fn){
    root.traverse(o=>{
      if(o.isInstancedMesh)fn(o);
      if(o.geometry&&!o.isSprite)fn(o.geometry);
      for(const m of [o.material].flat())if(m){
        fn(m);for(const v of Object.values(m))if(v?.isTexture)fn(v);
      }
    });
  }
  for(const root of [scene,...Object.values(MODELS),...Object.values(CHAR_CACHE).map(c=>c.g)])if(root)visit(root,v=>keep.add(v));
  for(const root of roots)visit(root,v=>{if(!keep.has(v)){keep.add(v);v.dispose()}});
}
function clearHint(o){
  o.removeFromParent();o.traverse(m=>{if(m.isSprite)m.material.map?.dispose();else m.geometry?.dispose();m.material?.dispose()});
}
function graphics(){
  renderer.setPixelRatio(S.smooth?1:Math.min(devicePixelRatio,TOUCH?1.5:2));
  const n=S.smooth?512:TOUCH?1024:2048;
  if(sun.shadow.mapSize.x!==n){sun.shadow.mapSize.set(n,n);sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.needsUpdate=true}
}
function adult(action){
  album.confirm(action,async ()=>{
    const key=SAVE_KEY+'_rollback';
    try{
      const raw=localStorage.getItem(key);
      if(action==='restore'&&!raw){toast('📖','There is no backup yet.');return}
      const restored=action==='restore'?validated(raw):null;
      if(action==='skip'&&S.level>=2||restored?.level>=3){
        await loadGrand();if(!grandReady()){GRAND_P=null;throw Error('Missing models')};
      }
      localStorage.setItem(key,JSON.stringify(S));
      const prior=S;S=validated(JSON.stringify(S));
      if(restored)S=restored;
      else if(action==='reset')S={...FRESH(),vol:S.vol,smooth:S.smooth};
      else newDay(S.level+Number(action==='skip'));
      if(!save()){S=prior;return}
      showScreen('settings',false);showScreen('title');started=false;
      graphics();album.labels();rebuildWorld();updatePlayLabel();music('title');
    }catch{storageWarning('Could not prepare this change. Check the backup, storage and connection. Your current day is unchanged.')}
  });
}
function grandReady(){return ['oksana','andrii','luli','edi','daniela','aert','eraldi'].every(k=>MODELS[k])}
function cancelDelivery(){
  if(player.hold==='💌')setBike(false);
  if(['💌','🍎'].includes(player.hold))setHold(null);
}
function visitPlace(id,x,y,fn){
  activeQ=null;player.arrive=null;refreshMarkers();
  walkTo(id,W(x,y),fn);
}
const album=createAlbum({
  state:()=>S,quests:()=>QUESTS,available:questAvailable,careIds,learnIds,save,say,sfx,ac,tone,pnPlay,pnLoad,LANG,
  art:SPR,cast:CASTPIC,visit:visitPlace,icon:qIcon,refresh(){save();renderHUD();refreshMarkers()},
  launch:startQuest,graphics,adult,pictureCanvas,hangPicture,paintNames:PICTURES.map(p=>p.name),
  follow(){
    const cat=npcs.vincent;cat.goal=W(46,34);cat.trail=true;cat.g.position.copy(W(43.5,31));
    bubble(cat.g,'Follow my paws!');sfx('meow');
    const marks=[[44,31.8],[44.9,32.8],[45.7,34]].map(([x,y])=>{
      const paw=emojiSprite('🐾',.31,'#fff5dd');paw.position.copy(W(x,y,.19));zone.group.add(paw);return paw;
    });
    const source=zone;
    visitPlace('floor1',45.7,34,()=>{
      const version=travelVersion;
      const wait=()=>{if(version!==travelVersion||zone!==source)return;
        if(cat.trail){setTimeout(wait,100);return}
        sfx('purr');album.found()
      };wait();
    });
    setTimeout(()=>marks.forEach(clearHint),3200);
  },
  soothe(){npcs.ethan.soothe=performance.now()+5200;bubble(npcs.ethan.g,'💤');sfx('babble')},
  locked:()=>busy||!!ST||!!RACE,
  pauseTrip(){
    cancelDelivery();travelVersion++;pending=player.arrive=player.portalGoal=null;player.path=[];
  },
  baby:()=>{const n=npcs.ethan;return [n.zone,n.g.position.x/FT,n.g.position.z/FT+2]},
  cycle:on=>{setBike(on);setHold(on?'💌':null)},
  carry:setHold,toast,notice:(msg)=>bubble(player.g,msg),night:()=>S.ending==='night'
});
graphics();

/* ---------------- boot ---------------- */
const CHAR = ['adrian_home', 'adrian_outdoor', 'adrian_pj', 'mama', 'ethan', 'dad', 'sofiya', 'giorgio', 'vincent'];
const PROPS = ['kitchen','lounge', 'piano', 'rockinghorse', 'easel', 'soderhamn', 'boucle', 'teddy', 'fig', 'washer', 'crib', 'tent', 'shelf', 'tree', 'bike', 'vacuum', 'highchair', 'neighbor', 'mower', 'pouf', 'dtable', 'dchair', 'chandelier', 'stepstool'];
(async function boot() {
  const later=['crib','tent','shelf','tree','bike','mower','neighbor','adrian_outdoor','adrian_pj','dad'];
  const all = [...CHAR,...PROPS];let n=0;
  const fetchModel=async name=>{
    const key=CHAR.includes(name)?name:'p_'+name;
    const start=performance.now();
    for(let attempt=0;attempt<3;attempt++){
      try{MODELS[name]=await loadModel(key);break}
      catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,200*(attempt+1)))}
    }
    performance.measure('model '+name,{start,end:performance.now()});
    $('loadfill').style.width=++n/all.length*100+'%';
  };
  const ldImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); const winImg = ldImg('art/window.jpg'), winImgs = Promise.all(['art/window_fall.jpg', 'art/window_winter.jpg', 'art/window.jpg'].map(ldImg));
  async function loadBatch(names){
    const work=names.slice();
    await Promise.all(Array.from({length:4},async()=>{while(work.length)await fetchModel(work.shift())}));
  }
  await loadBatch(all.filter(k=>!later.includes(k)));
  const warming=loadBatch(later);
  warming.catch(()=>{}); // the boot handler below reports failures after the room is built
  winTex=makeWinTex(await winImg);winTexS=(await winImgs).map(im=>im?makeWinTex(im):winTex);
  const roomStart=performance.now();buildFloor1();firstRoom=zones.floor1;delete zones.floor1;scene.remove(firstRoom.group);
  performance.measure('build first room',{start:roomStart,end:performance.now()});
  let entered=false,ready=false;
  if(!document.body.dataset.preview&&!document.body.hasAttribute('data-tour')&&!sampleDay){
    $('play').style.display='';$('loadbar').style.display='none';updatePlayLabel();$('tNew').style.display='none';
    $('play').onclick=()=>{
      ac();unlockMusic();preloadAudio();
      playIntro(()=>{if(ready)enterGame();else{entered=true;$('play').style.display='none';$('loadbar').style.display=''}});
    };
  }
  await warming;
  // winter outfits + bike racers load in the background (waited for only when the game opens in winter)
  const EXTRA = ['adrian_winter', 'dad_winter', 'max', 'kapu'];
  const extrasP = EXTRAS_P = Promise.all(EXTRA.map(async name => { try { MODELS[name] = await loadModel(name === 'max' || name === 'kapu' ? 'p_' + name : name); } catch (e) { console.warn('missing model', name); } })).then(() => {
    if (MODELS.adrian_winter && !player.looks.adrian_winter) { const m = fit(MODELS.adrian_winter, 1.12, false); player.rigs.adrian_winter = makeRig(m); addGhost(m); m.visible = false; player.looks.adrian_winter = m; player.g.add(m); }
  });
  if (season() === 1) await extrasP;
  if (S.level >= 3){await loadGrand();if(!grandReady())throw Error('Family models unavailable')}
  ['adrian_home', 'adrian_outdoor', 'adrian_pj'].forEach(k => { if (MODELS[k]) { const m = fit(MODELS[k], 1.12, false); player.rigs[k] = makeRig(m); addGhost(m); player.looks[k] = m; player.g.add(m); } });
  player.anim = { mode: 'idle', until: 0 };
  rebuildWorld();
  if(document.body.hasAttribute('data-tour')){
    player.g.userData.previewAdrian=true;
    player.g.position.copy(W(27.8,12.35,.42));player.g.rotation.y=Math.PI;
    const {tour}=await import('./tour.js');
    tour({THREE,scene,renderer,zones,sun,W,FT,camera});return;
  }
  renderer.setAnimationLoop(loop);
  ['adrian_home', 'adrian_outdoor', 'adrian_pj'].forEach(k => {});
  $('loadbar').style.display = 'none'; $('play').style.display = ''; $('tSettings').style.display = ''; updatePlayLabel();
  const enterGame = () => {
    showScreen('title', false); zoneMusic(zone.id);
    if(S.done.includes('bed')){started=true;S.ending==='reward'?levelComplete():goodNight();return}
    if(S.level>=4&&!S.invitation&&!S.done.length)album.replay();
    if (!started) { started = true; greet(); $('hint').style.opacity = 1; setTimeout(hideHint, 7000); }
  };
  ready=true;if(entered)enterGame();
  if(sampleDay){
    $('playTx').textContent='Family preview';$('tNew').style.display='none';
    $('play').onclick=()=>{ac();unlockMusic();started=true;enterGame();album.home()};
  }
  if(document.body.dataset.preview){
    const kitchen=document.body.dataset.preview==='kitchen';
    switchZoneNow('floor1',kitchen?[27.8,12.35]:[38.7,26.4]);
    cam.yaw=cam.yawGoal=kitchen?-.58:-.47;cam.pitch=cam.pitchGoal=kitchen?.36:.53;
    zoom=kitchen?.68:.55;snapCam();showScreen('title',false);started=true;renderHUD();
    if(kitchen) player.g.rotation.y=Math.PI;
  }
  window.__game = { rinfo: () => { const i = renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, programs: i.programs.length }; }, sceneStats: () => { let meshes = 0, skinned = 0, verts = 0; scene.traverse(o => { if (o.isMesh) { meshes++; if (o.isSkinnedMesh) skinned++; verts += o.geometry.attributes.position?.count || 0; } }); return { meshes, skinned, verts }; }, cheat: () => { if (ST) stopStage(); finishCard(true); }, get activeQ() { return activeQ; }, findPath, cellOf, nearestFree, W, S, zones, get zone() { return zone; }, player, npcs, QUESTS: () => QUESTS, arriveStep, switchZone, runMini, rebuildWorld, setBike, cam, say, music, act, startQuest, levelComplete, goodNight, startRace, get RACE() { return RACE; }, loadBuf, get zoom() { return zoom; }, set zoom(v) { zoom = v; } };
})().catch(error=>{
  console.error(error);$('introVid').pause();$('intro').classList.remove('on');
  $('loadbar').style.display='none';$('playTx').textContent='Retry loading';$('play').style.display='';
  $('play').onclick=()=>location.reload();
  storageWarning('Some game files did not load. Check your connection and try again.');
});
