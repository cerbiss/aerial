// The 3D car: scene, materials, boost trail, scroll choreography and the little suspension model.
// Ported from the old index.html script with the same numbers, so it looks and moves the same. What changed:
// it is a module started by startScene() (after the page has painted), it takes its canvas as a parameter,
// it tells the page when the car is ready or cannot run, and it undoes everything it set up when disposed.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * @param {{ canvas: HTMLCanvasElement, onReady: () => void, onFail: () => void }} o
 * @returns {() => void} dispose
 */
export function startScene({ canvas, onReady, onFail }) {
  let alive = true, raf = 0;
  const offs = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); };

  /* ------------------------------------------------------------------
     Car model — Octane by Jako (Sketchfab), CC BY 4.0: meshopt + WebP .glb, 420 KB.
     url:    the .glb; if it does not load, the placeholder car takes its place
     rotY:   turns the model so its nose faces +Z
     wheels: top-level wheel nodes, spun around the axle
     paint:  materials that take the paint swatches
     nozzles/vent: boost thrusters and their opening size (car is 4.3 long, nose at +Z)
     ------------------------------------------------------------------ */
  const MODEL = {
    url: '/octane.glb',
    rotY: -Math.PI / 2,
    length: 4.3,
    wheels: /^Dieci[ _]-[ _](FR|FL|BR|BL)[ _]\(Octane\)$/,   // three.js turns spaces in node names into _
    paint: /^Octane_Body$/,
    // the Octane's two rectangular rear thrusters (normalised car space, nose at +Z)
    nozzles: [{ x: -0.285, y: 0.86, z: -1.84 }, { x: 0.285, y: 0.86, z: -1.84 }],
    vent: { w: 0.2, h: 0.74 },                  // rear exhaust, in normalised car space
  };

  const $ = s => document.querySelector(s);

  const isTouch = matchMedia('(pointer:coarse)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { onFail(); return () => {}; }   // the page works without the 3D car (the still image stays)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production';   // reading the compiler's log makes the page wait for the GPU
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // VSM darkened the whole light frustum and left a hard edge under the car

  let stale = true, shown = false;   // stale: draw the next frame even if the car is still; shown: the car was in the last one drawn

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const LOOK = new THREE.Vector3(0, 0.6, 0);
  const sky = new THREE.HemisphereLight(0xffffff, 0xc9ced8, 0.55); scene.add(sky);

  const paintTarget = new THREE.Color(0x1E63FF);

  /* ---------------- placeholder car (original design) ----------------
     Shown when the model does not load, and only then built: it takes
     a tenth of a second.                                                 */
  function buildPlaceholder() {
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x1E63FF, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035 });
    const MAT = {
      paint,
      carbon: new THREE.MeshPhysicalMaterial({ color: 0x1b1e25, metalness: 0.25, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.12 }),
      trim:   new THREE.MeshStandardMaterial({ color: 0x2a2e36, metalness: 0.1, roughness: 0.7 }),
      tire:   new THREE.MeshStandardMaterial({ color: 0x1a1c20, metalness: 0, roughness: 0.92 }),
      rim:    new THREE.MeshStandardMaterial({ color: 0xd8dce2, metalness: 1, roughness: 0.28 }),
      brake:  new THREE.MeshStandardMaterial({ color: 0xff6a1a, metalness: 0.2, roughness: 0.45 }),
      glass:  new THREE.MeshPhysicalMaterial({ color: 0x0c1018, metalness: 0.2, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 }),
      head:   new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf1ff, emissiveIntensity: 2.2, roughness: 0.2 }),
      tail:   new THREE.MeshStandardMaterial({ color: 0xff2d4a, emissive: 0xff1e3c, emissiveIntensity: 1.6, roughness: 0.3 }),
      nozzle: new THREE.MeshStandardMaterial({ color: 0xffa65a, emissive: 0xff6a1a, emissiveIntensity: 0.6, roughness: 0.4 }),
    };

    function sideExtrude(shape, width, bevel) {
      let g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 48 });
      g.translate(0, 0, -width / 2);
      g.rotateY(-Math.PI / 2);
      try { g = toCreasedNormals(g, Math.PI / 5); } catch (e) {}
      return g;
    }
    const mk = (g, m, p = [0, 0, 0], r = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); o.castShadow = true; return o; };

    const car = new THREE.Group(), spins = [];
    const s = new THREE.Shape();
    s.moveTo(-1.95, 0.3);
    s.lineTo(1.75, 0.3);
    s.quadraticCurveTo(2.14, 0.3, 2.13, 0.5);
    s.quadraticCurveTo(2.1, 0.66, 1.74, 0.71);
    s.quadraticCurveTo(1.05, 0.83, 0.55, 0.93);
    s.lineTo(-1.62, 0.99);
    s.quadraticCurveTo(-2.07, 0.99, -2.1, 0.72);
    s.lineTo(-2.08, 0.44);
    s.quadraticCurveTo(-2.06, 0.3, -1.95, 0.3);
    car.add(mk(sideExtrude(s, 1.56, 0.14), MAT.paint));

    const c = new THREE.Shape();
    c.moveTo(0.62, 0.9);
    c.quadraticCurveTo(0.12, 1.31, -0.32, 1.41);
    c.lineTo(-1.24, 1.43);
    c.quadraticCurveTo(-1.7, 1.41, -1.83, 0.98);
    c.lineTo(0.62, 0.9);
    car.add(mk(sideExtrude(c, 1.18, 0.11), MAT.glass));

    car.add(mk(new RoundedBoxGeometry(1.1, 0.08, 1.02, 4, 0.04), MAT.paint, [0, 1.55, -0.78]));
    car.add(mk(new RoundedBoxGeometry(0.36, 0.08, 0.44, 4, 0.035), MAT.carbon, [0, 1.62, -0.66]));
    [-0.36, 0.36].forEach(x => car.add(mk(new RoundedBoxGeometry(0.32, 0.05, 0.55, 4, 0.024), MAT.carbon, [x, 0.92, 1.2], [-0.13, 0, 0])));

    car.add(mk(new RoundedBoxGeometry(1.96, 0.06, 0.34, 4, 0.03), MAT.carbon, [0, 0.17, 1.99]));
    car.add(mk(new RoundedBoxGeometry(1.6, 0.18, 0.16, 4, 0.06), MAT.carbon, [0, 0.32, -2.12]));
    [-1, 1].forEach(sx => {
      car.add(mk(new RoundedBoxGeometry(0.12, 0.1, 2.1, 4, 0.045), MAT.carbon, [sx * 0.95, 0.25, 0]));
      car.add(mk(new RoundedBoxGeometry(0.42, 0.06, 0.07, 3, 0.028), MAT.head, [sx * 0.53, 0.6, 2.13], [-0.25, 0, 0]));
      car.add(mk(new RoundedBoxGeometry(0.52, 0.06, 0.06, 3, 0.025), MAT.tail, [sx * 0.48, 0.86, -2.2]));
    });
    car.add(mk(new RoundedBoxGeometry(2.0, 0.07, 0.5, 5, 0.034), MAT.carbon, [0, 1.42, -1.95], [0.1, 0, 0]));
    [-0.55, 0.55].forEach(x => car.add(mk(new RoundedBoxGeometry(0.06, 0.42, 0.16, 3, 0.028), MAT.trim, [x, 1.17, -1.92])));
    [-1, 1].forEach(sx => car.add(mk(new RoundedBoxGeometry(0.04, 0.22, 0.6, 3, 0.018), MAT.paint, [sx * 1.0, 1.42, -1.95])));

    car.add(mk(new THREE.CylinderGeometry(0.17, 0.21, 0.26, 40), MAT.trim, [0, 0.56, -2.18], [Math.PI / 2, 0, 0]));
    car.add(mk(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 40), MAT.nozzle, [0, 0.56, -2.31], [Math.PI / 2, 0, 0]));

    const prof = [new THREE.Vector2(0.25, -0.19), new THREE.Vector2(0.34, -0.19)];
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI / 2; prof.push(new THREE.Vector2(0.34 + Math.cos(a) * 0.085, -0.105 + Math.sin(a) * 0.085)); }
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; prof.push(new THREE.Vector2(0.34 + Math.cos(a) * 0.085, 0.105 + Math.sin(a) * 0.085)); }
    prof.push(new THREE.Vector2(0.25, 0.19));
    const tireG = new THREE.LatheGeometry(prof, 64); tireG.rotateZ(Math.PI / 2);
    const barrelG = new THREE.CylinderGeometry(0.255, 0.255, 0.32, 48, 1, true); barrelG.rotateZ(Math.PI / 2);
    const discG = new THREE.CylinderGeometry(0.2, 0.2, 0.02, 40); discG.rotateZ(Math.PI / 2);
    const faceG = new THREE.RingGeometry(0.2, 0.255, 48); faceG.rotateY(Math.PI / 2);
    const hubG = new THREE.CylinderGeometry(0.06, 0.07, 0.05, 24); hubG.rotateZ(Math.PI / 2);
    const spokeG = new RoundedBoxGeometry(0.035, 0.19, 0.045, 2, 0.015); spokeG.translate(0, 0.11, 0);
    const caliperG = new RoundedBoxGeometry(0.08, 0.16, 0.12, 2, 0.03);
    const archG = new THREE.TorusGeometry(0.57, 0.06, 18, 64, Math.PI); archG.rotateY(Math.PI / 2);

    [[1.32, 1], [1.32, -1], [-1.3, 1], [-1.3, -1]].forEach(([z, sx]) => {
      const hub = new THREE.Group(); hub.position.set(sx * 1.0, 0.43, z);
      const spin = new THREE.Group(); hub.add(spin);
      spin.add(mk(tireG, MAT.tire));
      spin.add(mk(barrelG, MAT.trim));
      spin.add(mk(discG, MAT.trim, [sx * 0.11, 0, 0]));
      spin.add(mk(faceG, MAT.rim, [sx * 0.15, 0, 0]));
      spin.add(mk(hubG, MAT.rim, [sx * 0.15, 0, 0]));
      for (let k = 0; k < 10; k++) spin.add(mk(spokeG, MAT.rim, [sx * 0.15, 0, 0], [k * Math.PI / 5 + (k % 2) * 0.12, 0, 0]));
      hub.add(mk(caliperG, MAT.brake, [sx * 0.07, 0.12, -0.13], [0.6, 0, 0]));
      car.add(hub); spins.push(spin);
      car.add(mk(archG, MAT.carbon, [sx * 0.975, 0.43, z]));
    });
    return { car, wheels: spins, paint, nozzle: MAT.nozzle };
  }

  /* soft contact blob + real shadow */
  function blob() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(18,22,30,.78)'); g.addColorStop(.45, 'rgba(18,22,30,.4)'); g.addColorStop(1, 'rgba(18,22,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.3), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = 0.004;
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.2 });
  floorMat.onBeforeCompile = sh => {   // radial fade: no visible edge wherever the shadow reaches
    sh.vertexShader = 'varying vec2 vFloor;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFloor = position.xy;');
    sh.fragmentShader = 'varying vec2 vFloor;\n' + sh.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(2.4, 4.6, length(vFloor));\n#include <fog_fragment>');
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;

  // air: the car's centre of mass (suspension, jumps and flips turn around it); carSpace: car space, wheels on y = 0
  const COG = 0.7;
  const air = new THREE.Group(); air.position.y = COG;
  const carSpace = new THREE.Group(); carSpace.position.y = -COG; air.add(carSpace);
  const pivot = new THREE.Group(); pivot.add(air, ao);
  const rig = new THREE.Group(); rig.add(pivot, floor);
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(1.4, 10, 2.2);
  key.castShadow = true; key.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -5.5, right: 5.5, top: 5.5, bottom: -5.5, near: 1, far: 22 });
  key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
  rig.add(key, key.target);
  const rimL = new THREE.DirectionalLight(0xdfe7ff, 1.1); rimL.position.set(-6, 4, -6); scene.add(rimL);
  scene.add(rig);

  // Dark theme: less light from the room, more on the edges, so the car stands out from the dark instead of
  // looking cut out, and the dark paints and tyres keep an outline.
  const edge = new THREE.DirectionalLight(0xbfd2ff, 0); edge.position.set(6, 5, -5); scene.add(edge);
  function relight(theme) {
    const dark = theme === 'dark';
    sky.groundColor.set(dark ? 0x3a4658 : 0xc9ced8); sky.intensity = dark ? 0.7 : 0.55;
    key.intensity = dark ? 1.8 : 2.0;
    rimL.intensity = dark ? 2.6 : 1.1; edge.intensity = dark ? 2.0 : 0;
    floorMat.opacity = dark ? 0.45 : 0.2;
    stale = true;
  }
  relight(document.documentElement.dataset.theme);
  on(window, 'theme', e => relight(e.detail));

  /* ---------------- boost (Rocket League "Standard" style) ----------------
     A short hot jet at the exhaust, then a stream of soft puffs that leave
     the car, billow out and fade, like the in-game default boost. Colours
     follow the paint, the way boost follows team colour in the game.      */
  const BOOST_COLORS = {                    // paint → core / body / smoke
    '#1E63FF': ['#EAF6FF', '#2E8BFF', '#A9C2EE'],
    '#FF6A1A': ['#FFF5D6', '#FF7A1A', '#EDB892'],
    '#C9CDD3': ['#FFFFFF', '#E6EAF0', '#C3C9D3'],
    '#2B2F37': ['#D5D9E0', '#454B57', '#6B717C'],
    '#6C4CF5': ['#F2ECFF', '#8C66FF', '#BBAAEA'],
  };
  const bCore = new THREE.Color('#EAF6FF'), bBody = new THREE.Color('#2E8BFF'), bSmoke = new THREE.Color('#A9C2EE');
  const tCore = bCore.clone(), tBody = bBody.clone(), tSmoke = bSmoke.clone();
  function setBoostColors(hex) {
    const c = BOOST_COLORS[(hex || '').toUpperCase()] || BOOST_COLORS['#FF6A1A'];
    tCore.set(c[0]); tBody.set(c[1]); tSmoke.set(c[2]);
  }

  // --- hot jet at the nozzle ---
  const NOISE = `
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }`;
  const jetUniforms = { uTime: { value: 0 }, uBoost: { value: 0 }, uCore: { value: bCore }, uBody: { value: bBody } };
  function jetMaterial(inner) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: jetUniforms,
      vertexShader: `
        varying vec2 vUv; varying float vFacing;
        void main(){
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime, uBoost; uniform vec3 uCore, uBody; varying vec2 vUv; varying float vFacing;
        ${NOISE}
        void main(){
          float t = vUv.y;
          float flick = n(vec2(vUv.x * 8.0, t * 6.0 - uTime * 14.0));
          float body = 1.0 - smoothstep(${inner ? '0.2' : '0.3'}, 1.0, t + (flick - 0.5) * 0.5);
          float edge = pow(vFacing, ${inner ? '0.6' : '1.3'});
          vec3 c = ${inner ? 'mix(vec3(1.0), uCore, smoothstep(0.0, 0.6, t))' : 'mix(uCore, uBody, smoothstep(0.0, 0.5, t))'};
          float a = body * edge * uBoost;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
        }`
    });
  }
  function jetGeometry(len, r0, bulge) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, r = (r0 + bulge * Math.sin(t * Math.PI * 0.8)) * Math.pow(1 - t, 0.7);
      pts.push(new THREE.Vector2(Math.max(0.002, r), -t * len));
    }
    const g = new THREE.LatheGeometry(pts, 40);
    g.rotateX(Math.PI / 2);                     // points out of the back (−Z)
    return g;
  }
  function ventTexture() {
    // rounded-rectangle glow that fills the thruster opening
    const W = 64, H = 192, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0.15)');
    x.fillStyle = g; const r = 22;
    x.beginPath(); x.moveTo(r, 2); x.arcTo(W - 2, 2, W - 2, H - 2, r); x.arcTo(W - 2, H - 2, 2, H - 2, r); x.arcTo(2, H - 2, 2, 2, r); x.arcTo(2, 2, W - 2, 2, r); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const jetGeoOuter = jetGeometry(1, 0.17, 0.06), jetGeoInner = jetGeometry(0.6, 0.09, 0.02);
  const jetMatOuter = jetMaterial(false), jetMatInner = jetMaterial(true);
  const ventMat = new THREE.MeshBasicMaterial({ map: ventTexture(), transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
  ventMat.color = bBody;                                   // shares the live boost colour
  const thrusters = [];                                    // { flame, vent, pos }
  let VENT = { w: 0.26, h: 0.26 };
  function setNozzles(list, vent) {
    thrusters.forEach(t => { carSpace.remove(t.flame); carSpace.remove(t.vent); });
    thrusters.length = 0;
    VENT = vent || VENT;
    list.forEach(p => {
      const pos = new THREE.Vector3(p.x, p.y, p.z);
      const flame = new THREE.Group();
      const o = new THREE.Mesh(jetGeoOuter, jetMatOuter); o.renderOrder = 3;
      const i = new THREE.Mesh(jetGeoInner, jetMatInner); i.renderOrder = 4;
      flame.add(o, i); flame.position.copy(pos);
      const vt = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ventMat);
      vt.rotation.y = Math.PI; vt.scale.set(VENT.w * 0.9, VENT.h * 0.92, 1);
      vt.position.copy(pos).add(new THREE.Vector3(0, 0, 0.012)); vt.renderOrder = 2;
      carSpace.add(flame, vt);
      thrusters.push({ flame, vent: vt, pos });
    });
  }
  setNozzles([{ x: 0, y: 0.56, z: -2.32 }], { w: 0.26, h: 0.26 });   // placeholder car: one round nozzle

  // --- puff trail ---
  function cloudTexture() {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    // a lumpy puff: several soft blobs, lit from the top-left
    const blobs = [[64, 64, 40], [46, 54, 26], [82, 50, 24], [56, 80, 24], [80, 78, 22], [64, 40, 20]];
    blobs.forEach(([bx, by, r]) => {
      const g = x.createRadialGradient(bx - r * .25, by - r * .25, 0, bx, by, r);
      g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(0.5, 'rgba(230,230,230,0.42)'); g.addColorStop(1, 'rgba(205,205,205,0)');
      x.fillStyle = g; x.beginPath(); x.arc(bx, by, r, 0, Math.PI * 2); x.fill();
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const N = 220;
  const fGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(N * 3), fLife = new Float32Array(N).fill(1), fSize = new Float32Array(N), fRot = new Float32Array(N);
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  fGeo.setAttribute('aLife', new THREE.BufferAttribute(fLife, 1));
  fGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1));
  fGeo.setAttribute('aRot', new THREE.BufferAttribute(fRot, 1));
  const fMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 400 }, uTex: { value: cloudTexture() }, uCore: { value: bCore }, uBody: { value: bBody }, uSmoke: { value: bSmoke } },
    vertexShader: `
      attribute float aLife, aSize, aRot; varying float vLife, vRot; uniform float uScale;
      void main(){ vLife = aLife; vRot = aRot; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min(aSize * uScale / -mv.z, 512.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform vec3 uCore, uBody, uSmoke; varying float vLife, vRot;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
        p = mat2(c, -s, s, c) * p;
        vec4 tx = texture2D(uTex, p + 0.5);
        vec3 col = mix(uCore, uBody, smoothstep(0.0, 0.16, vLife));
        col = mix(col, uSmoke, smoothstep(0.2, 0.85, vLife));
        col *= mix(0.86, 1.06, tx.r);                       // a little volume from the texture's lighting
        float a = tx.a * smoothstep(0.0, 0.05, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a * 0.85);
      }`
  });
  // the trail lives in the car's own space, so it always streams straight out of the exhaust
  // however the layout moves or turns the car — no stray puffs left around the page
  const puffs = new THREE.Points(fGeo, fMat); puffs.frustumCulled = false; puffs.renderOrder = 2; carSpace.add(puffs);
  const fVel = Array.from({ length: N }, () => new THREE.Vector3());
  const fMax = new Float32Array(N), fBase = new Float32Array(N), fSpin = new Float32Array(N);
  let fAcc = 0, fI = 0;
  const back = new THREE.Vector3(0, 0, -1), up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), jit = new THREE.Vector3();
  function flameStep(dt, amt, s, t) {
    // colours glide to the new paint's boost colours
    const ck = 1 - Math.exp(-dt * 6);
    bCore.lerp(tCore, ck); bBody.lerp(tBody, ck); bSmoke.lerp(tSmoke, ck);
    // jet
    // flames take the shape of the opening: narrow and tall for the Octane's thrusters
    const bx = VENT.w / 0.34, by = Math.min(1.6, VENT.h / 0.34), w = 0.8 + amt * 0.3;
    thrusters.forEach((th, k) => {
      const flick = 1 + Math.sin(t * 53 + k * 1.7) * 0.06 + Math.sin(t * 31.7 + k * 2.3) * 0.05;
      th.vent.visible = amt > 0.001; th.flame.visible = amt > 0.02;
      th.flame.scale.set(bx * w, by * w, (0.25 + amt * 0.75) * flick);
    });
    ventMat.opacity = Math.min(1, amt * 1.6);
    jetUniforms.uTime.value = t; jetUniforms.uBoost.value = Math.min(1, amt * 1.5);
    // puffs leave the nozzle, billow and fall behind as if the car were flying forward
    fAcc += amt * 70 * thrusters.length * dt;
    while (fAcc >= 1) {
      fAcc -= 1; const i = fI; fI = (fI + 1) % N;
      const th = thrusters[(Math.random() * thrusters.length) | 0];
      tmp.copy(th.pos);
      tmp.x += (Math.random() - .5) * VENT.w * 0.6; tmp.y += (Math.random() - .5) * VENT.h * 0.45;
      tmp.z -= 0.12 + Math.random() * 0.18;
      fPos[i * 3] = tmp.x; fPos[i * 3 + 1] = tmp.y; fPos[i * 3 + 2] = tmp.z;
      jit.set((Math.random() - .5) * .3, (Math.random() - .5) * .3, (Math.random() - .5) * .3);
      fVel[i].copy(back).multiplyScalar((6.5 + Math.random() * 2.5) * (0.6 + amt * 0.4)).add(jit);
      fLife[i] = 0; fMax[i] = 0.6 + Math.random() * 0.4;
      fBase[i] = (thrusters.length > 1 ? 0.25 : 0.26) * (1 + Math.random() * 0.5) * s; fRot[i] = Math.random() * 6.283; fSpin[i] = (Math.random() - .5) * 1.5;
    }
    // a puff at the end of its life shrinks to nothing, or the GPU would keep filling its square; with none left
    // the whole trail is skipped and nothing is uploaded
    const slow = Math.pow(0.2, dt); let flying = false;
    for (let i = 0; i < N; i++) {
      if (fLife[i] >= 1) continue;
      flying = true;
      fLife[i] = Math.min(1, fLife[i] + dt / fMax[i]);
      fPos[i * 3] += fVel[i].x * dt; fPos[i * 3 + 1] += fVel[i].y * dt; fPos[i * 3 + 2] += fVel[i].z * dt;
      fVel[i].multiplyScalar(slow); fVel[i].addScaledVector(up, 0.3 * dt);
      fSize[i] = fLife[i] < 1 ? fBase[i] * (0.4 + 1.2 * Math.sqrt(fLife[i])) : 0;
      fRot[i] += fSpin[i] * dt;
    }
    puffs.visible = flying;
    if (flying) for (const k in fGeo.attributes) fGeo.attributes[k].needsUpdate = true;
  }

  /* ---------------- model loading ---------------- */
  let customPaint = [], wheels = [], nozzle = null, body = null;   // body: the visible car, used to keep it clear of text
  const AXIS_X = new THREE.Vector3(1, 0, 0);
  const isAncestor = (a, o) => { while (o) { if (o === a) return true; o = o.parent; } return false; };
  function useModel(root) {
    root.rotation.y = MODEL.rotY;
    const wrap = new THREE.Group(); wrap.add(root);
    wrap.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(wrap), size = box.getSize(new THREE.Vector3());
    wrap.scale.setScalar(MODEL.length / Math.max(size.x, size.z));
    wrap.updateMatrixWorld(true);
    box.setFromObject(wrap);
    const ctr = box.getCenter(new THREE.Vector3());
    wrap.position.set(-ctr.x, -box.min.y, -ctr.z);
    wrap.updateMatrixWorld(true);
    box.setFromObject(wrap);

    const found = []; customPaint = [];
    root.traverse(o => {
      if (MODEL.wheels.test(o.name) && !found.some(w => isAncestor(w, o))) found.push(o);
      if (o.isMesh) {
        o.castShadow = true;
        [].concat(o.material).forEach(m => {
          if (!m) return;
          m.envMapIntensity = 1.1;
          if ((MODEL.paint.test(m.name || '') || /Body/.test(o.name)) && !customPaint.includes(m) && !m.map) {
            // swap to a deeper car-paint finish with a proper clear coat
            customPaint.push(m);
            if (m.isMeshPhysicalMaterial || 'clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.03; }
            m.metalness = 0.45; m.roughness = 0.3; m.color.copy(paintTarget);
          }
        });
      }
    });
    // spin each wheel about its own axle: wrap it in a holder at its centre
    const q = new THREE.Quaternion();
    wheels = found.map(w => {
      const c = new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3());
      const parent = w.parent; parent.worldToLocal(c);
      const holder = new THREE.Group(); holder.position.copy(c); parent.add(holder);
      w.position.sub(c); holder.add(w);
      holder.userData.axis = AXIS_X.clone().applyQuaternion(parent.getWorldQuaternion(q).invert()).normalize();
      return holder;
    });
    setNozzles(MODEL.nozzles, MODEL.vent);
    carSpace.add(wrap); body = wrap;
  }
  function usePlaceholder() {
    const p = buildPlaceholder();
    p.paint.color.copy(paintTarget); customPaint = [p.paint]; nozzle = p.nozzle;
    wheels = p.wheels; wheels.forEach(w => (w.userData.axis = AXIS_X));
    carSpace.add(p.car); body = p.car;
  }
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(MODEL.url, g => arrived(() => useModel(g.scene)), undefined, () => arrived(usePlaceholder));

  function arrived(use) {
    if (!alive) return;
    use();
    // the room the paint reflects: made here and not at the start, so the page is not held up for both at once
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    whenCompiled(startDrive);
  }

  // The graphics driver compiles shaders in the background: asking it to draw with one that is not ready would freeze
  // the page until it is, so the first frame waits for them instead (the page shows the photo of the car meanwhile).
  function whenCompiled(next) {
    renderer.compile(scene, camera);
    const check = now => {
      if (renderer.info.programs.every(p => p.isReady())) next(now); else raf = requestAnimationFrame(check);
    };
    raf = requestAnimationFrame(check);
  }

  /* ---------------- scroll choreography ----------------
     x: fraction of half the screen width (− left, + right)
     y: fraction of half the screen height for the car's centre (+ up)
     ry keeps increasing, so the car always turns the same way.          */
  const TAU = Math.PI * 2;
  const DESK = {
    hero:        { x: 0,     y: -0.19, s: 0.78, ry: -0.62,       rx: 0.04,  rz: 0,     boost: 0 },
    proof:       { x: 0,     y: 0.20,  s: 0.62, ry: 0.10,        rx: 0.14,  rz: 0,     boost: 0 },
    services:    { x: -0.48, y: -0.08, s: 0.80, ry: 0.78,        rx: 0.10,  rz: 0,     boost: 0 },
    'process-a': { x: -0.66, y: -0.52, s: 0.66, ry: Math.PI / 2, rx: 0.02,  rz: 0,     boost: 0.9 },
    'process-b': { x: 0.66,  y: -0.52, s: 0.66, ry: Math.PI / 2, rx: 0.02,  rz: 0,     boost: 0.9 },
    price:       { x: -0.46, y: -0.10, s: 0.78, ry: 2.5,         rx: 0.10,  rz: 0.03,  boost: 0.2 },
    coaching:    { x: 0.1,   y: 2.4,   s: 0.70, ry: 3.7,         rx: -0.55, rz: 0.25,  boost: 1 },
    faq:         { x: 0.44,  y: -0.10, s: 0.78, ry: TAU - 1.0,   rx: 0.08,  rz: -0.03, boost: 0 },
    cta:         { x: 0,     y: -0.10, s: 0.80, ry: TAU - 0.45,  rx: 0.04,  rz: 0,     boost: 0.55 },
  };
  const MOB = {
    hero:        { x: 0,    y: 0.05,  s: 1.05 },
    proof:       { x: 0,    y: 0.30,  s: 0.85 },
    services:    { x: 0,    y: 0.24,  s: 0.84 },
    'process-a': { x: -0.3, y: -0.62, s: 0.62 },
    'process-b': { x: 0.3,  y: -0.62, s: 0.62 },
    price:       { x: 0,    y: 0.24,  s: 0.84 },
    coaching:    { x: 0,    y: 2.4,   s: 0.8 },
    faq:         { x: 0,    y: 0.24,  s: 0.84 },
    cta:         { x: 0,    y: 0.36,  s: 0.72 },
  };
  const secs = [...document.querySelectorAll('main > section')];
  let anchors = [], mobile = false, vh = innerHeight, halfW = 4, halfH = 2.5;
  // stage: above 1920 x 1200 the copy stops growing (max-width 1360px), so the car stops growing too
  // and keeps its distance from the centre in pixels; it no longer outgrows the layout on 2K/4K/ultrawide
  let stage = 1;
  const POSE = {};   // the poses for this screen: DESK or MOB, moved off the text by fit()

  /* Keep-clear zones: for each pose, the free band (px from the viewport top, at the scroll
     where that pose is reached) the car must stay inside, so it never sits behind copy.
     S = scrollY at that pose.                                                            */
  const docTop = s => document.querySelector(s).getBoundingClientRect().top + scrollY;
  const docBot = s => document.querySelector(s).getBoundingClientRect().bottom + scrollY;
  const DOCK_H = 88;   // the floating quote bar at the bottom
  const stepsZone = () => {
    const st = $('#steps').getBoundingClientRect(), sk = $('#process .sticky').getBoundingClientRect();
    return [st.bottom - sk.top, vh - DOCK_H];   // under the steps while the section is pinned
  };
  const CLEAR = {
    hero:        S => [docBot('#h1') - S, docTop('.hero-bottom') - S],
    proof:       S => [68, docTop('.facts') - S],
    'process-a': stepsZone,
    'process-b': stepsZone,
    cta:         S => [docBot('#ctaTitle') - S, docTop('.quote-card') - S],
  };
  const _box = new THREE.Box3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _ball = new THREE.Sphere();
  const view = new THREE.Frustum();   // what the camera sees
  function spanAt(st) {   // the car's vertical extent on screen (NDC) for a pose at y = 0
    rig.position.set(st.x * halfW * stage, LOOK.y - 0.78 * st.s * stage, 0); rig.scale.setScalar(st.s * stage);
    pivot.position.set(0, 0, 0); pivot.rotation.set(st.rx, st.ry, st.rz);
    rig.updateMatrixWorld(true);
    _box.setFromObject(body);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 8; i++) {
      _p.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(camera);
      lo = Math.min(lo, _p.y); hi = Math.max(hi, _p.y);
    }
    return [lo, hi];
  }
  function fit() {
    for (const id in DESK) POSE[id] = mobile ? { ...DESK[id], ...MOB[id] } : { ...DESK[id] };
    const ndc = px => 1 - 2 * px / vh, pad = 28 / vh;   // 14px breathing room
    const maxS = document.documentElement.scrollHeight - vh;
    anchors.forEach(a => {
      if (!CLEAR[a.id]) return;
      const [t, b] = CLEAR[a.id](Math.min(maxS, Math.max(0, a.y - vh / 2))), top = ndc(t) - pad, bot = ndc(b) + pad;
      const st = POSE[a.id];
      let [lo, hi] = spanAt(st), s = st.s, y = st.y;
      if (top - bot < 0.1) { st.y = -1.1 - hi; return; }   // no room: drive it out of view rather than cover text
      if (hi - lo > top - bot) {     // too big for the gap: shrink it and centre it
        const k = (top - bot) / (hi - lo); s *= k; lo *= k; hi *= k; y = (top + bot - hi - lo) / 2;
      } else y = Math.min(top - hi, Math.max(bot - lo, y));   // fits: nudge only as far as needed
      st.y = y; st.s = s;
    });
  }
  function measure() {
    if (!body) return;            // nothing to place yet: startDrive() measures when the car is here
    anchors = [];
    secs.forEach(sec => {
      const r = sec.getBoundingClientRect(), top = r.top + scrollY, H = r.height;
      const ids = sec.dataset.anchors.split(',');
      if (ids.length === 1) anchors.push({ y: top + H / 2, id: ids[0], sec });
      else { const span = Math.max(1, H - vh); ids.forEach((id, i) => anchors.push({ y: top + vh / 2 + span * (0.08 + 0.84 * i / (ids.length - 1)), id, sec })); }
    });
    fit();
  }
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const tgt = {};
  function target(y) {   // the pose for this scroll position, always written into the same object
    const mid = y + vh / 2, L = anchors.length - 1;
    let i = 0; while (i < L && mid >= anchors[i + 1].y) i++;
    const A = anchors[i], B = anchors[Math.min(L, i + 1)], a = POSE[A.id], b = POSE[B.id];
    let t = A === B ? 0 : Math.max(0, (mid - A.y) / (B.y - A.y));
    if (A.sec !== B.sec) t = ease(Math.min(1, Math.max(0, (t - 0.12) / 0.76)));   // hold, then glide
    for (const k in a) tgt[k] = a[k] + (b[k] - a[k]) * t;
    return tgt;
  }
  function resize() {
    const w = innerWidth, h = vh = innerHeight, deg = THREE.MathUtils.degToRad;
    mobile = w < 960;
    stage = Math.min(1, 1920 / w, 1200 / h);
    // keep the drawing buffer within what every GPU accepts (4096 px a side), or browsers squash it
    const ratio = Math.min(devicePixelRatio, isTouch ? 1.75 : 2, 4096 / w, 4096 / h);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);   // each of the two allocates the buffer again
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // same framing as before (world half-height), but the horizontal field of view is capped at 48 deg:
    // wide screens get a longer lens instead of wide-angle stretching at the edges
    const tanH = Math.min(Math.tan(deg(15)), Math.tan(deg(24)) / camera.aspect);
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(tanH));
    halfH = Math.max(10 * Math.tan(deg(15)), (mobile ? 2.5 : 3.4) / camera.aspect);
    const dist = halfH / tanH, d0 = halfH / Math.tan(deg(15));
    camera.position.set(0, LOOK.y + dist * (0.085 + 0.4 / d0), dist);   // same viewing angle at any distance
    camera.lookAt(LOOK); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    halfW = halfH * camera.aspect;
    fMat.uniforms.uScale.value = (h * renderer.getPixelRatio() / 2) / tanH;
    stale = true;
    measure();
  }
  on(window, 'resize', resize);
  resize();
  renderer.compile(scene, camera);   // floor, shadow and boost: ready by the time the model has arrived
  document.fonts && document.fonts.ready.then(() => alive && measure());
  const ro = new ResizeObserver(() => alive && measure()); ro.observe(document.querySelector('main')); offs.push(() => ro.disconnect());

  /* ---------------- is there anything to draw? ---------------- */
  // Two balls, larger than what they hold: the car with its shadow, and the boost trail behind it.
  function inView(size) {
    _ball.center.set(rig.position.x, rig.position.y + COG * size, 0); _ball.radius = 3.3 * size;
    if (view.intersectsSphere(_ball)) return true;
    _ball.center.add(_p.set(0, 0, -4.4 * size).applyQuaternion(pivot.quaternion)); _ball.radius = 3 * size;
    return view.intersectsSphere(_ball);
  }
  // Compared with the last frame that was drawn. Only asked with reduced motion: otherwise the car is never still.
  const drawn = [];
  function moved() {
    const now = [rig.position.x, rig.position.y, rig.scale.x, pivot.rotation.x, pivot.rotation.y, pivot.rotation.z,
      air.position.y, air.rotation.x, air.rotation.z, ...customPaint.flatMap(m => m.color.toArray())];
    if (now.every((v, i) => Math.abs(v - drawn[i]) < 1e-4)) return false;
    Object.assign(drawn, now);
    return true;
  }

  /* ---------------- interaction ---------------- */
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  on(window, 'pointermove', e => { if (e.pointerType === 'mouse') { ptr.tx = e.clientX / innerWidth - .5; ptr.ty = e.clientY / innerHeight - .5; } }, { passive: true });

  const drag = { on: false, x: 0, v: 0, off: 0 };
  const zone = $('#drag');
  on(zone, 'pointerdown', e => { drag.on = true; drag.x = drag.x0 = e.clientX; drag.t0 = performance.now(); drag.v = 0; zone.classList.add('dragging'); zone.setPointerCapture(e.pointerId); });
  on(zone, 'pointermove', e => { if (!drag.on) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.v = dx * 0.009; drag.off += drag.v; });
  const endDrag = () => { drag.on = false; zone.classList.remove('dragging'); };
  on(zone, 'pointerup', e => {   // a tap (no drag) is a jump
    if (Math.abs(e.clientX - drag.x0) < 6 && performance.now() - drag.t0 < 350) jump(true);
    endDrag();
  });
  on(zone, 'pointercancel', endDrag);

  let kick = 0;   // a short "rev": paint change, price change
  // suspension: damped springs for pitch, roll and heave (k 90, c 9: settles with one or two bounces)
  const pitch = { x: 0, v: 0 }, roll = { x: 0, v: 0 }, heave = { x: 0, v: 0 };
  const springStep = (sp, f, dt) => { sp.v += (-90 * sp.x - 9 * sp.v + f) * dt; sp.x += sp.v * dt; };
  const JUMP = { t: -1, flip: false, dur: 0.9, h: 0.8 };
  let calm = 0, flipNext = false;   // seconds without scrolling or touching, for the idle hops in the hero
  function jump(flip) {
    if (reduced || JUMP.t >= 0 || !cur) return;
    JUMP.t = 0; JUMP.flip = flip; heave.v -= 1.4; kick = 1; calm = 0;   // squat, then off it goes on boost
  }
  on(window, 'paint', e => { paintTarget.set(e.detail); setBoostColors(e.detail); kick = 1; heave.v -= 0.9; roll.v += 1.6; });
  on(window, 'calc', () => { kick = Math.max(kick, 0.6); heave.v -= 0.5; pitch.v -= 1.2; });

  /* ---------------- loop ---------------- */
  let age = 0, cur = null, lastY = 0, vel = 0, spin = 0, prev = 0, lastRy = 0, lastVel = 0;
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));

  function startDrive(now) {
    measure();
    cur = reduced ? { ...POSE.hero } : { ...POSE.hero, x: -1.5, ry: Math.PI / 2 - 0.2, boost: 1 };   // drives in
    lastRy = cur.ry; lastY = scrollY; prev = now;
    // whatever was pressed while the car was not here yet does not shake it now
    kick = 0; drag.v = 0; [pitch, roll, heave].forEach(sp => { sp.x = sp.v = 0; });
    bCore.copy(tCore); bBody.copy(tBody); bSmoke.copy(tSmoke);
    frame(now);
    onReady();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now; age += dt;
    const t = now / 1000;
    const y = scrollY;            // read once: asking for it can make the browser lay the page out
    target(y);
    const k = 1 - Math.exp(-dt * (age < 2.5 ? 2.0 : 3.6));
    for (const key in cur) cur[key] += (tgt[key] - cur[key]) * k;

    const dy = y - lastY; lastY = y;
    vel += ((dt > 0 ? dy / dt : 0) - vel) * (1 - Math.exp(-dt * 6));
    const speed = Math.min(1, Math.abs(vel) / 2600);

    ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k;
    if (!drag.on) { drag.off += drag.v; drag.v *= Math.pow(0.9, dt * 60); }
    if (y > vh * 0.6 && !drag.on) { const home = Math.round(drag.off / TAU) * TAU; drag.off += (home - drag.off) * k; }

    kick = Math.max(0, kick - dt * 1.4);
    const idle = reduced ? 0 : 1, s = cur.s;
    rig.position.set(cur.x * halfW * stage, LOOK.y + cur.y * halfH - 0.78 * s * stage + Math.sin(t * 1.3) * 0.025 * idle, 0);
    rig.scale.setScalar(s * stage);
    // ---- alive: the body leans out of turns, squats and lifts with scroll, hops when idle ----
    const yawRate = dt > 0 ? (cur.ry - lastRy) / dt : 0; lastRy = cur.ry;
    const acc = dt > 0 ? (vel - lastVel) / dt : 0; lastVel = vel;
    springStep(roll, clamp(-yawRate * 9, 14) * idle, dt);
    springStep(pitch, clamp(-acc * 0.00045, 10) * idle, dt);
    springStep(heave, 0, dt);
    calm = speed > 0.02 || drag.on ? 0 : calm + dt;
    if (calm > 9 && y < vh * 0.3 && document.visibilityState === 'visible') { jump(flipNext); flipNext = !flipNext; }
    let lift = 0, flip = 0;
    if (JUMP.t >= 0) {
      JUMP.t += dt; const u = Math.min(1, JUMP.t / JUMP.dur);
      lift = 4 * JUMP.h * u * (1 - u);
      if (JUMP.flip) flip = TAU * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);   // front flip, eased
      if (u >= 1) { JUMP.t = -1; heave.v -= 2.2; pitch.v += 2.5; }   // land: the suspension takes it
    }
    air.position.y = COG + heave.x * 0.18 + lift;
    air.rotation.set(pitch.x * 0.06 + flip, 0, roll.x * 0.05);
    carSpace.position.y = -COG + Math.sin(t * 88) * 0.0035 * Math.min(1, cur.boost + kick) * idle;   // engine rumble on boost
    const air01 = Math.min(1, lift / JUMP.h);
    ao.scale.setScalar(1 - 0.45 * air01); ao.material.opacity = 1 - 0.75 * air01;   // contact shadow shrinks in the air
    pivot.rotation.set(
      cur.rx + ptr.y * 0.08 - (cur.boost + kick) * 0.025 + Math.sin(t * 0.8) * 0.008 * idle,
      cur.ry + drag.off + ptr.x * 0.3 + Math.sin(t * 0.3) * 0.06 * idle,
      cur.rz + Math.sin(t * 1.1) * 0.006 * idle - Math.sign(vel) * speed * 0.04
    );

    const boost = Math.min(1, cur.boost + speed * 0.9 + kick * 0.6);
    spin += (0.5 + speed * 16 + boost * 7) * dt * idle;
    wheels.forEach(w => w.quaternion.setFromAxisAngle(w.userData.axis, spin));
    if (nozzle) nozzle.emissiveIntensity = 0.5 + boost * 3.5;
    const pk = 1 - Math.exp(-dt * 5);
    customPaint.forEach(m => m.color.lerp(paintTarget, pk));
    flameStep(dt, reduced ? 0 : boost, s * stage, t);

    // Off screen (all through "Coaching") the car keeps moving but is not drawn, after one last frame that clears it.
    const seen = inView(s * stage);
    if ((seen || shown) && (!reduced || stale || moved())) { renderer.render(scene, camera); stale = false; }
    shown = seen;
  }

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    offs.forEach(f => f());
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      [].concat(o.material || []).forEach(m => { Object.values(m).forEach(v => v && v.isTexture && v.dispose()); m.dispose(); });
    });
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
