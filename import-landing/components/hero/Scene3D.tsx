"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import type { SceneState } from "@/lib/hero";

/* ------------------------------------------------------------------ */
/* Night port, rendered with physically based lights, planar water     */
/* reflections, MSAA, bloom and a light film finish. Copper is used    */
/* as light and as the paint of the one container that matters.        */
/* ------------------------------------------------------------------ */
const COPPER = 0xe2691f;
const COPPER_LIGHT = 0xff9f62;
const FOG = 0x1a2329;

const LAND_Y = 2.52; // container centre height when resting on the quay
const DROP_HEIGHT = 14; // how high the container hangs before lowering
const CONTAINER_Z = 8;
const TROLLEY_Y = 25.4;

/** Camera key poses. state.cam moves between them. [position], [look at]. */
const KEYS = [
  { p: [-38, 4.6, -62], l: [-27, 7.2, 0] }, // 0 at sea, looking back at the port while the ship passes
  { p: [-34, 5.2, -54], l: [-24, 7.4, 0] }, // 1 slow push
  { p: [25, 13, 44], l: [0, 11, 6] }, // 2 quay wide, container hangs from the crane
  { p: [2.4, 4.3, 19.5], l: [0, 3.0, CONTAINER_Z] }, // 3 close on the container doors
] as const;

const loadModules = () =>
  Promise.all([
    import("three"),
    import("three/examples/jsm/objects/Water.js"),
    import("three/examples/jsm/postprocessing/EffectComposer.js"),
    import("three/examples/jsm/postprocessing/RenderPass.js"),
    import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
    import("three/examples/jsm/postprocessing/OutputPass.js"),
    import("three/examples/jsm/postprocessing/ShaderPass.js"),
    import("three/examples/jsm/environments/RoomEnvironment.js"),
  ]);
type Mods = Awaited<ReturnType<typeof loadModules>>;

export default function Scene3D({ state, active }: { state: SceneState; active: { current: boolean } }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup: () => void = () => {};
    // Three.js and its addons load lazily so the first paint is never blocked by them.
    loadModules().then((mods) => {
      if (disposed || !ref.current) return;
      try {
        cleanup = createScene(mods, ref.current, state, active);
      } catch (err) {
        // No WebGL: the DOM story (bay plan, documents, log, verdict) still plays on the charcoal sky.
        console.warn("3D scene unavailable, continuing without it.", err);
      }
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [state, active]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" style={{ opacity: 0 }} aria-hidden="true" />;
}

function createScene(mods: Mods, canvas: HTMLCanvasElement, state: SceneState, active: { current: boolean }) {
  const [THREE, { Water }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { RoomEnvironment }] = mods;
  type V3 = [number, number, number];
  const parent = canvas.parentElement as HTMLElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // updated once per frame, not again for the water mirror

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, 0.0062);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.16;

  // deterministic pseudo random so the scene looks the same on every load
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const textures: { dispose(): void }[] = [];
  const canvasTexture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d") as CanvasRenderingContext2D);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures.push(t);
    return t;
  };
  const hdr = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

  /* ---------- shared textures ---------- */
  // soft round sprite used for every point of light
  const dotTex = canvasTexture(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.25, "rgba(255,255,255,0.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  // corrugated steel: vertical ribs baked into the colour map (bump maps NaN on edge-on faces and bloom smears it)
  const ribTex = canvasTexture(128, 16, (g) => {
    for (let x = 0; x < 128; x++) {
      const p = (x % 32) / 32;
      const v = p < 0.18 ? p / 0.18 : p < 0.5 ? 1 : p < 0.68 ? 1 - (p - 0.5) / 0.18 : 0;
      const c = Math.round(150 + v * 105);
      g.fillStyle = `rgb(${c},${c},${c})`;
      g.fillRect(x, 0, 1, 16);
    }
  });
  ribTex.wrapS = ribTex.wrapT = THREE.RepeatWrapping;
  const ribs = (repeat: number) => {
    const t = ribTex.clone();
    t.repeat.set(repeat, 1);
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };
  // lit windows for buildings and the ship's accommodation block
  const windowTex = canvasTexture(128, 256, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 128, 256);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 8; x++) {
        if (rnd() > 0.42) continue;
        const a = 0.35 + rnd() * 0.65;
        g.fillStyle = rnd() > 0.85 ? `rgba(210,225,235,${a})` : `rgba(255,200,150,${a})`;
        g.fillRect(x * 16 + 4, y * 8 + 2, 8, 4);
      }
    }
  });

  /* ---------- sky dome: deep zenith, warm city haze on the horizon, a moon ---------- */
  const moonDir = new THREE.Vector3(-0.35, 0.32, -1).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x070b0e) },
        uMid: { value: new THREE.Color(0x141c22) },
        uHorizon: { value: new THREE.Color(0x2c2f31) },
        uGlow: { value: new THREE.Color(0x8a4a2c) },
        uMoon: { value: moonDir },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith, uMid, uHorizon, uGlow, uMoon;
        varying vec3 vDir;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.16, h));
          col = mix(col, uZenith, smoothstep(0.12, 0.7, h));
          // city glow, strongest over the port (+z), a softer band all round
          float toward = max(0.0, dot(normalize(d.xz + 1e-4), vec2(0.0, 1.0)));
          col += uGlow * exp(-abs(h) * 16.0) * (0.25 + 0.75 * toward * toward);
          // moon and halo
          float m = max(dot(d, uMoon), 0.0);
          col += vec3(0.9, 0.93, 0.95) * smoothstep(0.99955, 0.9997, m) * 3.0;
          col += vec3(0.25, 0.3, 0.34) * pow(m, 220.0) * 0.6;
          // sparse stars
          vec3 cell = floor(d * 360.0);
          float s = step(0.9975, hash(cell)) * smoothstep(0.08, 0.5, h);
          col += vec3(s) * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x5a6b77, 0x1b1512, 0.55));
  const moon = new THREE.DirectionalLight(0xa9bccb, 0.7);
  moon.position.copy(moonDir).multiplyScalar(100);
  scene.add(moon);

  // crane floodlight under the trolley: the hero light, casts the container's shadow on the slot
  const craneSpot = new THREE.SpotLight(0xffd6b0, 2600, 0, 0.42, 0.75, 2);
  craneSpot.position.set(0, TROLLEY_Y - 0.8, CONTAINER_Z);
  craneSpot.target.position.set(0, 0, CONTAINER_Z);
  craneSpot.castShadow = true;
  craneSpot.shadow.mapSize.set(1024, 1024);
  craneSpot.shadow.camera.near = 2;
  craneSpot.shadow.camera.far = 40;
  craneSpot.shadow.bias = -0.0004;
  craneSpot.shadow.normalBias = 0.03;
  scene.add(craneSpot, craneSpot.target);

  // two warm masts flooding the quay from the land side
  [-24, 24].forEach((x) => {
    const s = new THREE.SpotLight(0xffc89a, 2200, 0, 0.62, 0.9, 2);
    s.position.set(x, 22, 30);
    s.target.position.set(x * 0.25, 1, 8);
    scene.add(s, s.target);
  });

  /* ---------- geometry helpers ---------- */
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  const box = (parent: import("three").Object3D, mat: import("three").Material, s: V3, p: V3, shadow = false) => {
    const m = new THREE.Mesh(boxGeo, mat);
    m.scale.set(...s);
    m.position.set(...p);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  /** A member stretched between two points: box for steel, cylinder for cables. */
  const member = (parent: import("three").Object3D, mat: import("three").Material, a: V3, b: V3, t: number, round = false) => {
    tmpA.set(...a);
    tmpB.set(...b);
    const d = tmpB.clone().sub(tmpA);
    const m = new THREE.Mesh(round ? cylGeo : boxGeo, mat);
    m.scale.set(t, d.length(), t);
    m.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const glowSprite = (color: import("three").Color, size: number, p: V3, parent: import("three").Object3D = scene) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: dotTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
    );
    s.scale.set(size, size, 1);
    s.position.set(...p);
    parent.add(s);
    return s;
  };
  const lightPoints = (pts: number[], color: import("three").Color, size: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const p = new THREE.Points(
      g,
      new THREE.PointsMaterial({ map: dotTex, color, size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    scene.add(p);
    return p;
  };

  /* ---------- water: planar reflections distorted by a procedural normal map ---------- */
  const waterNormals = (() => {
    const N = 256;
    const waves: number[][] = [];
    for (let i = 0; i < 40; i++) {
      const kx = Math.round((rnd() - 0.5) * 22);
      const ky = Math.round((rnd() - 0.5) * 22);
      if (!kx && !ky) continue;
      waves.push([kx, ky, 1 / Math.pow(Math.hypot(kx, ky), 1.3), rnd() * Math.PI * 2]);
    }
    const dx = new Float32Array(N * N);
    const dy = new Float32Array(N * N);
    let sum = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let gx = 0, gy = 0;
        for (const [kx, ky, a, ph] of waves) {
          const c = Math.cos(((kx * x + ky * y) / N) * Math.PI * 2 + ph) * a * Math.PI * 2;
          gx += c * kx;
          gy += c * ky;
        }
        dx[y * N + x] = gx;
        dy[y * N + x] = gy;
        sum += gx * gx + gy * gy;
      }
    }
    const k = 0.45 / Math.sqrt(sum / (N * N)); // normalise to a fixed rms slope
    return canvasTexture(N, N, (g) => {
      const img = g.createImageData(N, N);
      for (let i = 0; i < N * N; i++) {
        const nx = -dx[i] * k, ny = -dy[i] * k, l = Math.hypot(nx, ny, 1);
        img.data[i * 4] = ((nx / l) * 0.5 + 0.5) * 255;
        img.data[i * 4 + 1] = ((ny / l) * 0.5 + 0.5) * 255;
        img.data[i * 4 + 2] = ((1 / l) * 0.5 + 0.5) * 255;
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, false);
  })();
  waterNormals.wrapS = waterNormals.wrapT = THREE.RepeatWrapping;

  const water = new Water(new THREE.PlaneGeometry(2400, 2400), {
    textureWidth: 1024,
    textureHeight: 1024,
    waterNormals,
    sunDirection: moonDir.clone(),
    sunColor: 0x8496a4,
    waterColor: 0x04080a,
    distortionScale: 2.4,
    fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 1.8;
  scene.add(water);

  /* ---------- skylines: city behind the port (+z) and the far shore (-z) ---------- */
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0x0e1418, roughness: 0.9, emissive: 0xffc9a0, emissiveMap: windowTex, emissiveIntensity: 0.9 });
  const skyline = (n: number, z: number, depth: number, spread: number, hMin: number, hMax: number) => {
    const im = new THREE.InstancedMesh(boxGeo, skylineMat, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const h = hMin + Math.pow(rnd(), 2) * (hMax - hMin);
      const w = 5 + rnd() * 12;
      m4.makeScale(w, h, 6 + rnd() * 8);
      m4.setPosition((rnd() - 0.5) * spread, h / 2, z + rnd() * depth);
      im.setMatrixAt(i, m4);
    }
    scene.add(im);
  };
  skyline(90, 150, 70, 700, 6, 46);
  skyline(70, -300, 30, 900, 3, 18);

  const shoreLights: number[] = [];
  for (let i = 0; i < 160; i++) shoreLights.push((rnd() - 0.5) * 900, 0.8 + rnd() * 6, -296 + rnd() * 6);
  lightPoints(shoreLights, hdr(COPPER_LIGHT, 2.2), 2.2);

  /* ---------- quay ---------- */
  const concrete = canvasTexture(256, 256, (g) => {
    g.fillStyle = "#8d8a84";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = 110 + rnd() * 60;
      g.fillStyle = `rgba(${v},${v},${v - 4},${0.12 + rnd() * 0.2})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    for (let i = 0; i < 9; i++) {
      const gr = g.createRadialGradient(rnd() * 256, rnd() * 256, 0, rnd() * 256, rnd() * 256, 30 + rnd() * 60);
      gr.addColorStop(0, "rgba(40,40,40,0.18)");
      gr.addColorStop(1, "rgba(40,40,40,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
    }
    g.fillStyle = "rgba(30,30,30,0.5)";
    g.fillRect(0, 0, 256, 1.5);
    g.fillRect(0, 0, 1.5, 256);
  });
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping;
  concrete.repeat.set(40, 10);
  const quay = box(scene, new THREE.MeshStandardMaterial({ color: 0x5e6266, map: concrete, roughness: 0.82, metalness: 0 }), [320, 1, 80], [0, 0.5, 40]);
  quay.receiveShadow = true;

  // quay wall fenders and a line of edge lights that reflect in the water
  const fenderMat = new THREE.MeshStandardMaterial({ color: 0x111518, roughness: 0.9 });
  const fenders = new THREE.InstancedMesh(boxGeo, fenderMat, 54);
  const fm = new THREE.Matrix4();
  for (let i = 0; i < 54; i++) {
    fm.makeScale(1.2, 1.6, 0.5);
    fm.setPosition(-159 + i * 6, 0.4, -0.2);
    fenders.setMatrixAt(i, fm);
  }
  scene.add(fenders);
  const edgeLights: number[] = [];
  for (let x = -156; x <= 156; x += 7) edgeLights.push(x, 1.35, 0.4);
  lightPoints(edgeLights, hdr(0xffcfa6, 2.4), 0.9);

  // crane rails and painted lane lines
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.3, metalness: 0.9 });
  [2, 16].forEach((z) => box(scene, railMat, [320, 0.08, 0.25], [0, 1.04, z]));
  const paint = new THREE.MeshStandardMaterial({ color: 0xd9d3c3, roughness: 0.7 });
  for (let x = -150; x < 150; x += 6) box(scene, paint, [3.2, 0.02, 0.16], [x, 1.01, 21]).receiveShadow = true;

  // landing slot: a glowing copper outline on the quay, an echo of the bay plan slot
  const slotMat = new THREE.MeshBasicMaterial({ color: hdr(COPPER_LIGHT, 2.6), toneMapped: false, transparent: true });
  const slot = new THREE.Group();
  box(slot, slotMat, [3.3, 0.03, 0.08], [0, 1.02, CONTAINER_Z - 3.7]);
  box(slot, slotMat, [3.3, 0.03, 0.08], [0, 1.02, CONTAINER_Z + 3.7]);
  box(slot, slotMat, [0.08, 0.03, 7.4], [-1.65, 1.02, CONTAINER_Z]);
  box(slot, slotMat, [0.08, 0.03, 7.4], [1.65, 1.02, CONTAINER_Z]);
  scene.add(slot);

  // lamp masts
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x2a3136, roughness: 0.5, metalness: 0.6 });
  [-96, -60, -24, 24, 60, 96].forEach((x) => {
    box(scene, mastMat, [0.4, 22, 0.4], [x, 12, 30]);
    box(scene, mastMat, [2.6, 0.5, 0.9], [x, 23, 30]);
    glowSprite(hdr(0xffd2a8, 3), 6, [x, 22.6, 29.4]);
  });

  /* ---------- containers: shared corrugated material ---------- */
  const stackTex = ribs(9);
  const stackMat = new THREE.MeshStandardMaterial({ map: stackTex, roughness: 0.62, metalness: 0.35 });
  const PALETTE = [0x7a3224, 0x8c4a30, 0xc9c2b2, 0x55616a, 0x2f3f4b, 0x3b4a52, 0x9b9488, 0x5b2a22];
  const stackInstances = (list: number[][]) => {
    const im = new THREE.InstancedMesh(boxGeo, stackMat, list.length);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    list.forEach((s, i) => {
      m4.makeScale(s[3], s[4], s[5]);
      m4.setPosition(s[0], s[1], s[2]);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, col.setHex(PALETTE[Math.floor(rnd() * PALETTE.length)]).multiplyScalar(0.55 + rnd() * 0.25));
    });
    return im;
  };

  // container yard behind the crane, kept clear of the camera path
  const yard: number[][] = [];
  for (const [x0, x1] of [[-70, -16], [26, 80]]) {
    for (let x = x0; x < x1; x += 6.3) {
      for (let z = 26; z < 46; z += 2.6) {
        const n = 1 + Math.floor(rnd() * 4);
        for (let k = 0; k < n; k++) yard.push([x, 1 + 1.3 * (k + 0.5), z, 6.06, 1.28, 2.44]);
      }
    }
  }
  scene.add(stackInstances(yard));

  /* ---------- ship ---------- */
  const ship = new THREE.Group();
  ship.position.set(state.ship, 0, -14);
  scene.add(ship);

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-28, -4.2);
  hullShape.lineTo(15, -4.2);
  hullShape.bezierCurveTo(23, -4.2, 29, -2.4, 32, 0);
  hullShape.bezierCurveTo(29, 2.4, 23, 4.2, 15, 4.2);
  hullShape.lineTo(-28, 4.2);
  hullShape.quadraticCurveTo(-30, 4.2, -30, 2.2);
  hullShape.lineTo(-30, -2.2);
  hullShape.quadraticCurveTo(-30, -4.2, -28, -4.2);
  const hullGeo = (depth: number) => {
    const g = new THREE.ExtrudeGeometry(hullShape, { depth, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 2, curveSegments: 16 });
    g.rotateX(-Math.PI / 2);
    return g;
  };
  const hull = new THREE.Mesh(hullGeo(5.2), new THREE.MeshStandardMaterial({ color: 0x1d252b, roughness: 0.5, metalness: 0.45 }));
  hull.position.y = -1.5;
  ship.add(hull);
  const bootTop = new THREE.Mesh(hullGeo(0.9), new THREE.MeshStandardMaterial({ color: 0x5c2219, roughness: 0.6, metalness: 0.2 }));
  bootTop.position.y = -0.55;
  bootTop.scale.set(1.004, 1, 1.02);
  ship.add(bootTop);

  const DECK = 3.9;
  const shipStacks: number[][] = [];
  for (let i = 0; i < 13; i++) {
    for (let j = 0; j < 6; j++) {
      const base = 2.6 + Math.sin((i / 12) * Math.PI) * 2.4;
      const n = Math.max(1, Math.min(6, Math.round(base + (rnd() - 0.5) * 2)));
      for (let k = 0; k < n; k++) shipStacks.push([-18 + i * 3.1, DECK + (k + 0.5) * 1.3, -3.1 + j * 1.24, 2.98, 1.26, 1.2]);
    }
  }
  ship.add(stackInstances(shipStacks));

  // accommodation block with lit windows, bridge wings, funnel
  const white = new THREE.MeshStandardMaterial({ color: 0xcfc9bb, roughness: 0.6, metalness: 0.1 });
  box(ship, white, [4.4, 8.2, 7.6], [-24.4, DECK + 4.1, 0]);
  box(ship, white, [4.8, 1.5, 10.4], [-24.4, DECK + 8.9, 0]);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x0c1114, emissive: 0xffcf9e, emissiveMap: windowTex, emissiveIntensity: 1.8, roughness: 0.3 });
  const winGeo = new THREE.PlaneGeometry(4.2, 7.6);
  [-1, 1].forEach((side) => {
    const w = new THREE.Mesh(winGeo, winMat);
    w.position.set(-24.4, DECK + 4.3, side * 3.82);
    w.rotation.y = side < 0 ? Math.PI : 0;
    ship.add(w);
  });
  box(ship, new THREE.MeshStandardMaterial({ color: 0x1b2328, emissive: 0xffcf9e, emissiveIntensity: 0.6 }), [0.05, 0.6, 9.6], [-21.98, DECK + 9, 0]);
  const funnelMat = new THREE.MeshStandardMaterial({ color: 0x20292f, roughness: 0.5, metalness: 0.4 });
  box(ship, funnelMat, [2.2, 4.2, 2.8], [-27.4, DECK + 11.6, 0]);
  box(ship, new THREE.MeshStandardMaterial({ color: COPPER, roughness: 0.45, metalness: 0.5 }), [2.24, 0.6, 2.84], [-27.4, DECK + 12.6, 0]);
  box(ship, funnelMat, [0.18, 4, 0.18], [-24.4, DECK + 11.6, 0]);
  glowSprite(hdr(0xffffff, 3), 1.6, [-24.4, DECK + 13.7, 0], ship);
  glowSprite(hdr(0xff4a3a, 3.5), 1.4, [-24.4, DECK + 8.9, -5.3], ship); // port light faces the sea camera
  glowSprite(hdr(0x5dff9a, 3), 1.4, [-24.4, DECK + 8.9, 5.3], ship);
  glowSprite(hdr(0xffffff, 2.5), 1.2, [30.5, DECK + 1.6, 0], ship);

  // deck floods catching the stacks
  const deckLights: number[] = [];
  for (let i = 0; i < 7; i++) deckLights.push(-17 + i * 6.2, DECK + 0.4, -4.4);
  const deckPts = new THREE.Points(
    (() => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(deckLights, 3));
      return g;
    })(),
    new THREE.PointsMaterial({ map: dotTex, color: hdr(0xffd2a8, 2.5), size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  ship.add(deckPts);

  // wake and bow foam (additive, scrolls with time)
  const wakeTex = canvasTexture(512, 128, (g) => {
    for (let i = 0; i < 220; i++) {
      const t = rnd();
      const spread = 6 + t * 58;
      const y = 64 + (rnd() - 0.5) * 2 * spread;
      const x = 512 - t * 512;
      g.fillStyle = `rgba(230,236,240,${(1 - t) * (0.05 + rnd() * 0.25)})`;
      g.fillRect(x, y, 10 + rnd() * 40, 1 + rnd() * 1.5);
    }
  });
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 18),
    new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(-68, 0.08, 0);
  ship.add(wake);

  /* ---------- ship-to-shore crane ---------- */
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4beb0, roughness: 0.45, metalness: 0.55 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x2b3338, roughness: 0.55, metalness: 0.5 });
  const cable = new THREE.MeshStandardMaterial({ color: 0x3a4248, roughness: 0.4, metalness: 0.8 });
  const beacons: import("three").Sprite[] = [];

  const makeCrane = () => {
    const g = new THREE.Group();
    for (const x of [-9, 9]) {
      for (const z of [2, 16]) {
        member(g, steel, [x, 1.6, z], [x, 25.6, z], 1.1);
        box(g, steelDark, [1.8, 1.2, 3.2], [x, 1.6, z], true); // bogie
      }
      member(g, steel, [x, 14, 2], [x, 14, 16], 0.85);
      member(g, steel, [x, 3, 2], [x, 3, 16], 0.9);
      member(g, steel, [x, 3, 2], [x, 14, 16], 0.42);
      member(g, steel, [x, 14, 16], [x, 25.6, 2], 0.42);
    }
    for (const z of [2, 16]) member(g, steel, [-9.7, 25.9, z], [9.7, 25.9, z], 1.3);
    for (const x of [-2.4, 2.4]) {
      box(g, steel, [0.9, 1.9, 61], [x, 27.4, -4.5], true); // boom girder
      member(g, steel, [x, 28.2, 2], [x, 39, 9], 0.75);
      member(g, steel, [x, 28.2, 16], [x, 39, 9], 0.75);
      member(g, cable, [x, 39, 9], [x, 28.2, -34], 0.13, true);
      member(g, cable, [x, 39, 9], [x, 28.2, -15], 0.11, true);
      member(g, cable, [x, 39, 9], [x, 28.2, 25], 0.13, true);
    }
    member(g, steel, [-2.6, 39, 9], [2.6, 39, 9], 0.7);
    box(g, steelDark, [6.6, 3.4, 7.4], [0, 30, 20.5], true); // machinery house
    const b = glowSprite(hdr(0xff6a48, 4), 2.2, [0, 39.8, 9], g);
    beacons.push(b);
    return g;
  };
  const crane = makeCrane();
  scene.add(crane);
  [-58, 62].forEach((x) => {
    const c = crane.clone();
    c.position.x = x;
    scene.add(c);
    c.traverse((o) => o instanceof THREE.Sprite && beacons.push(o));
  });

  // trolley, operator cab and the visible light cone
  box(scene, steelDark, [5.6, 1.4, 4.4], [0, TROLLEY_Y + 0.6, CONTAINER_Z], true);
  box(scene, steelDark, [2.2, 2, 2.4], [-1.4, TROLLEY_Y - 1.2, CONTAINER_Z - 3.2], true);
  box(scene, new THREE.MeshBasicMaterial({ color: hdr(0xffd8b4, 1.6) }), [2.0, 0.9, 0.05], [-1.4, TROLLEY_Y - 1.0, CONTAINER_Z - 4.43]);

  const coneH = TROLLEY_Y - 1.8;
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(6.4, coneH, 48, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0xffc796) }, uI: { value: 0.085 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          vH = uv.y;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uI;
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          // clamp before pow: interpolated values dip below 0 and pow() then returns NaN, which bloom smears
          float f = pow(clamp(abs(dot(vN, vV)) / max(length(vN) * length(vV), 1e-4), 0.0, 1.0), 2.2);
          gl_FragColor = vec4(uColor, clamp(f * pow(clamp(vH, 0.0, 1.0), 1.4) * uI, 0.0, 1.0));
        }`,
    }),
  );
  cone.position.set(0, 1 + coneH / 2, CONTAINER_Z);
  scene.add(cone);

  // dust drifting through the light
  const DUST = 420;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    const y = 1.5 + rnd() * 22;
    const r = Math.sqrt(rnd()) * (1 + (TROLLEY_Y - y) * 0.27);
    const a = rnd() * Math.PI * 2;
    dustPos.set([Math.cos(a) * r, y, CONTAINER_Z + Math.sin(a) * r], i * 3);
    dustSeed[i] = rnd();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: hdr(0xffd6b0, 1.4) }, uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.21 + aSeed * 40.0) * 0.7;
        p.z += cos(uTime * 0.17 + aSeed * 23.0) * 0.7;
        p.y += sin(uTime * 0.13 + aSeed * 11.0) * 0.9;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = 0.35 + 0.65 * fract(aSeed * 7.13);
        gl_PointSize = uScale * (0.05 + 0.06 * aSeed) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor, smoothstep(0.5, 0.0, d) * vA * 0.5);
      }`,
  });
  scene.add(new THREE.Points(dustGeo, dustMat));

  // spreader and four hoist ropes
  const spreader = new THREE.Group();
  box(spreader, steelDark, [2.5, 0.36, 6.9], [0, 0, 0], true);
  box(spreader, steel, [2.9, 0.22, 0.5], [0, 0.05, -3.2], true);
  box(spreader, steel, [2.9, 0.22, 0.5], [0, 0.05, 3.2], true);
  box(spreader, steel, [1.4, 0.5, 1.4], [0, 0.4, 0], true);
  scene.add(spreader);
  const ropes = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ sx, sz, m: member(scene, cable, [0, 0, 0], [0, 1, 0], 0.06, true) })));

  /* ---------- the hero container: copper paint, corrugated, real doors ---------- */
  const cg = new THREE.Group();
  cg.position.set(0, LAND_Y + DROP_HEIGHT, CONTAINER_Z);
  scene.add(cg);

  const paintProps = { color: COPPER, roughness: 0.48, metalness: 0.45 };
  const sideTex = ribs(22);
  const wallMat = new THREE.MeshStandardMaterial({ ...paintProps, map: sideTex });
  const endTex = ribs(9);
  const endMat = new THREE.MeshStandardMaterial({ ...paintProps, map: endTex });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x7c3a22, roughness: 0.5, metalness: 0.5 });
  const castMat = new THREE.MeshStandardMaterial({ color: 0x23292d, roughness: 0.6, metalness: 0.6 });

  box(cg, frameMat, [2.9, 0.16, 7], [0, -1.42, 0], true);
  box(cg, frameMat, [2.9, 0.1, 7], [0, 1.45, 0], true);
  box(cg, wallMat, [0.08, 2.76, 6.9], [-1.41, 0, 0], true);
  box(cg, wallMat, [0.08, 2.76, 6.9], [1.41, 0, 0], true);
  box(cg, endMat, [2.9, 2.76, 0.08], [0, 0, -3.46], true);
  for (const x of [-1.39, 1.39]) {
    for (const y of [-1.38, 1.38]) {
      box(cg, frameMat, [0.14, 0.14, 7], [x, y, 0], true); // longitudinal rails
      for (const z of [-3.44, 3.44]) box(cg, castMat, [0.18, 0.2, 0.2], [x, y, z], true); // corner castings
    }
    for (const z of [-3.44, 3.44]) box(cg, frameMat, [0.16, 2.9, 0.16], [x, 0, z], true); // corner posts
  }
  box(cg, frameMat, [2.9, 0.22, 0.16], [0, 1.36, 3.44], true); // door header
  box(cg, frameMat, [2.9, 0.22, 0.16], [0, -1.36, 3.44], true); // door sill

  const label = (lines: [string, number][], w: number, h: number) =>
    canvasTexture(512, Math.round((512 * h) / w), (g) => {
      g.fillStyle = "rgba(243,240,232,0.9)";
      g.textAlign = "left";
      let y = 0;
      for (const [txt, size] of lines) {
        y += size * 1.15;
        g.font = `600 ${size}px "JetBrains Mono", ui-monospace, monospace`;
        g.fillText(txt, 14, y);
      }
    });
  const doorLabel = label([["TXQU 804512 3", 56], ["22G1", 40], ["MAX GROSS 30,480 KG", 26], ["TARE 2,200 KG", 26]], 1.2, 0.8);
  const sideLabel = label([["TXQU 804512 3", 64]], 2.4, 0.32);
  const sideDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.32), new THREE.MeshStandardMaterial({ map: sideLabel, transparent: true, roughness: 0.6 }));
  sideDecal.position.set(1.46, 1.0, -1.6);
  sideDecal.rotation.y = Math.PI / 2;
  cg.add(sideDecal);

  const doorTex = ribs(6);
  const doorMat = new THREE.MeshStandardMaterial({ ...paintProps, map: doorTex });
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x9da3a6, roughness: 0.35, metalness: 0.9 });
  const makeDoor = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.42, 0, 3.5);
    const cx = -side * 0.71;
    box(pivot, doorMat, [1.4, 2.6, 0.07], [cx, 0, 0], true);
    for (const off of [-0.38, 0.22]) {
      const rx = cx + off * side;
      member(pivot, rodMat, [rx, -1.3, 0.09], [rx, 1.3, 0.09], 0.035, true);
      box(pivot, rodMat, [0.06, 0.32, 0.05], [rx + 0.12 * side, -0.25, 0.12]);
    }
    if (side === 1) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.66), new THREE.MeshStandardMaterial({ map: doorLabel, transparent: true, roughness: 0.6 }));
      l.position.set(cx + 0.06, 0.75, 0.045);
      pivot.add(l);
    }
    cg.add(pivot);
    return pivot;
  };
  const doorL = makeDoor(-1);
  const doorR = makeDoor(1);

  // light inside the container: emissive back wall, warm point light, a pool on the quay
  const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ color: hdr(0xffb27a, 2.2), transparent: true, opacity: 0 }));
  backGlow.position.set(0, 0, -3.3);
  cg.add(backGlow);
  const innerLight = new THREE.PointLight(0xff9c62, 0, 0, 2);
  innerLight.position.set(0, 0.2, 2.2);
  cg.add(innerLight);
  const poolTex = canvasTexture(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,170,110,0.9)");
    gr.addColorStop(1, "rgba(255,170,110,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 9),
    new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 1.03, CONTAINER_Z + 6.5);
  scene.add(pool);

  /* ---------- post: MSAA render, bloom, tone map, vignette and grain ---------- */
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        vec2 q = vUv - 0.5;
        c.rgb *= mix(0.62, 1.0, smoothstep(0.85, 0.2, length(q * vec2(1.0, 1.25))));
        c.rgb += (hash(vUv * 1000.0 + fract(uTime) * 100.0) - 0.5) * 0.028;
        gl_FragColor = c;
      }`,
  });
  composer.addPass(finish);

  /* ---------- resize ---------- */
  const resize = () => {
    const r = parent.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(r.width, r.height);
    const aspect = r.width / Math.max(1, r.height);
    camera.aspect = aspect;
    camera.fov = aspect < 1.5 ? Math.min(75, 40 * Math.pow(1.5 / aspect, 0.7)) : 40;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(parent);
  resize();

  /* ---------- pointer parallax (damped) ---------- */
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  /* ---------- per frame ---------- */
  const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  const look = new THREE.Vector3();
  let snapped = false;
  let elapsed = 0;
  let intro = 0; // canvas fades in on first draw instead of popping

  const update = (dt: number) => {
    elapsed += dt;
    const t = elapsed;

    // ship glides, rides a gentle swell
    ship.position.x = state.ship;
    ship.position.y = Math.sin(t * 0.55) * 0.09;
    ship.rotation.x = Math.sin(t * 0.42) * 0.006;
    ship.rotation.z = Math.sin(t * 0.31) * 0.003;
    wakeTex.offset.x = (t * 0.02) % 1;
    water.material.uniforms.time.value = t * 0.45;

    // camera between key poses, eased with smootherstep, then damped so scrub stops never jolt
    const c = clamp(state.cam, 0, 3);
    const i = Math.min(2, Math.floor(c));
    const k = smoother(c - i);
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const follow = 0.08 * state.ship * (1 - smoother(clamp(c - 1, 0, 1)));
    pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2.5));
    pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2.5));
    const close = clamp(c - 2, 0, 1);
    const par = lerp(1.6, 0.35, close);
    wantPos.set(
      lerp(a.p[0], b.p[0], k) + follow + pointer.sx * par + Math.sin(t * 0.23) * 0.25 * (1 - close),
      lerp(a.p[1], b.p[1], k) - pointer.sy * par * 0.4 + Math.sin(t * 0.31) * 0.12,
      lerp(a.p[2], b.p[2], k),
    );
    wantLook.set(lerp(a.l[0], b.l[0], k) + follow * 0.7, lerp(a.l[1], b.l[1], k), lerp(a.l[2], b.l[2], k));
    const damp = snapped ? 1 - Math.exp(-dt * 5) : 1;
    snapped = true;
    camera.position.lerp(wantPos, damp);
    look.lerp(wantLook, damp);
    camera.lookAt(look);
    sky.position.copy(camera.position);

    // crane lowers the container slowly, no bounce, then the spreader lifts away
    cg.position.y = LAND_Y + (1 - state.drop) * DROP_HEIGHT;
    const sway = 1 - state.drop;
    cg.rotation.y = Math.sin(t * 0.6) * 0.02 * sway;
    cg.rotation.z = Math.sin(t * 0.47) * 0.006 * sway;
    spreader.position.set(0, cg.position.y + 1.68 + state.lift * 12, CONTAINER_Z);
    spreader.rotation.y = cg.rotation.y;
    for (const r of ropes) {
      tmpA.set(r.sx * 1.4, TROLLEY_Y - 0.2, CONTAINER_Z + r.sz * 1.6);
      tmpB.set(r.sx * 0.5, spreader.position.y + 0.6, CONTAINER_Z + r.sz * 0.6);
      const d = tmpB.clone().sub(tmpA);
      r.m.scale.y = d.length();
      r.m.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
      r.m.quaternion.setFromUnitVectors(UP, d.normalize());
    }
    slotMat.opacity = 0.35 + 0.65 * (1 - state.drop) * (0.75 + 0.25 * Math.sin(t * 2.2));

    // doors swing out, copper light spills
    doorL.rotation.y = -state.doors * 2.1;
    doorR.rotation.y = state.doors * 2.1;
    (backGlow.material as import("three").MeshBasicMaterial).opacity = state.glow;
    innerLight.intensity = state.glow * 70;
    (pool.material as import("three").MeshBasicMaterial).opacity = state.glow * 0.7 * state.doors;
    craneSpot.intensity = 2600 * (1 - 0.45 * state.glow);

    dustMat.uniforms.uTime.value = t;
    beacons.forEach((s, n) => (s.material.opacity = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.6 + n * 1.7), 3)));
    finish.uniforms.uTime.value = t;
  };

  // adaptive quality: drop resolution if frames are slow, never raise it back (avoids oscillation)
  let frames = 0;
  let slowAcc = 0;
  const tick = (_time: number, deltaMs: number) => {
    if (!active.current) return;
    const dt = Math.min(deltaMs, 100) / 1000;
    intro = Math.min(1, intro + dt / 1.4);
    canvas.style.opacity = String(clamp(state.canvas, 0, 1) * smoother(intro));
    if (state.canvas < 0.01) return; // nothing visible, skip the draw
    update(dt);
    renderer.shadowMap.needsUpdate = true;
    composer.render(dt);

    frames++;
    slowAcc += deltaMs;
    if (frames === 90) {
      if (slowAcc / frames > 24 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.25);
        resize();
      }
      frames = 0;
      slowAcc = 0;
    }
  };
  gsap.ticker.add(tick);

  return () => {
    gsap.ticker.remove(tick);
    window.removeEventListener("pointermove", onPointer);
    ro.disconnect();
    scene.traverse((o) => {
      const m = o as import("three").Mesh;
      m.geometry?.dispose();
      (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((mat) => mat.dispose());
    });
    textures.forEach((t) => t.dispose());
    envRT.dispose();
    pmrem.dispose();
    composer.dispose();
    rt.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
