import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const COUNT = 16000;
const HALF_COUNT = COUNT / 2;
const RUNG_COUNT = 420;
const MODES = ["galaxy", "sphere", "dna", "knot", "supernova"];
const MODE_LABELS = {
  galaxy: "SPIRAL GALAXY",
  sphere: "CYBER SPHERE",
  dna: "DOUBLE HELIX",
  knot: "TORUS KNOT",
  supernova: "SUPERNOVA BURST",
};
const THEMES = {
  cyber: ["#00f3ff", "#9d00ff", "#ff007f", "#68fcff", "#5a38ff"],
  solar: ["#ffc94a", "#ff573d", "#ff2f77", "#ffe29a", "#c02f24"],
  matrix: ["#61ff8a", "#00d887", "#a2ff48", "#12a878", "#d4ffbc"],
};

const container = document.querySelector("#scene");
const loading = document.querySelector("#loading");
const loadingMessage = document.querySelector("#loading-message");
const fpsReadout = document.querySelector("#fps-readout");
const particleReadout = document.querySelector("#particle-readout");
const headerMode = document.querySelector("#header-mode");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer;
let composer;
let controls;
let bloomPass;
let particleMaterial;
let particleGeometry;
let particlePoints;
let particlePositions;
let livePositions;
let targetPositions;
let transitionFrom;
let transitionStarted = 0;
let transitionDuration = 1.2;
let activeMode = "galaxy";
let rotationSpeed = 0.65;
let elapsed = 0;
let frameCount = 0;
let lastFpsTime = performance.now();
let pointerActive = false;
let rippleStarted = -10;
let lastFrameTime = 0;

const clock = new THREE.Clock();
const pointerNdc = new THREE.Vector2(10, 10);
const raycaster = new THREE.Raycaster();
const pointerWorld = new THREE.Vector3();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const particleColorData = new Float32Array(COUNT * 3);
const formationData = new Map();
const scratchColor = new THREE.Color();
const colorA = new THREE.Color();

const world = new THREE.Scene();
world.background = new THREE.Color("#030308");
world.fog = new THREE.FogExp2("#030308", 0.012);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 180);
camera.position.set(0, 0.5, 18);

const coreGroup = new THREE.Group();
world.add(coreGroup);

function init() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch (error) {
    failLoading("WEBGL INITIALIZATION FAILED");
    console.error("Unable to initialize WebGL renderer.", error);
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 9;
  controls.maxDistance = 28;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.35;
  controls.target.set(0, 0, 0);

  addLights();
  addCore();
  addParticleField();
  addBackground();
  addDebris();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(world, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.25, 0.72, 0.18);
  bloomPass.threshold = 0.12;
  bloomPass.radius = 0.7;
  composer.addPass(bloomPass);

  bindUI();
  window.addEventListener("resize", onResize, { passive: true });
  renderer.domElement.addEventListener("pointermove", onPointerMove, { passive: true });
  renderer.domElement.addEventListener("pointerleave", () => { pointerActive = false; }, { passive: true });
  renderer.domElement.addEventListener("pointerdown", triggerShockwave);

  particleReadout.textContent = `${COUNT.toLocaleString("en-US")} PTS`;
  loadingMessage.textContent = "CALIBRATING PARTICLE ARRAY";
  animate();
}

function addLights() {
  world.add(new THREE.AmbientLight("#aab5ff", 0.34));
  const cyanRim = new THREE.DirectionalLight("#00f3ff", 1.25);
  cyanRim.position.set(-7, 6, 8);
  world.add(cyanRim);
  const violetRim = new THREE.DirectionalLight("#9d00ff", 1.5);
  violetRim.position.set(8, -4, -5);
  world.add(violetRim);
  const magentaRim = new THREE.DirectionalLight("#ff007f", 0.85);
  magentaRim.position.set(2, 8, -3);
  world.add(magentaRim);

  const cyanPoint = new THREE.PointLight("#00f3ff", 30, 25, 2);
  cyanPoint.position.set(0, 0, 0);
  coreGroup.add(cyanPoint);
  const violetPoint = new THREE.PointLight("#9d00ff", 18, 19, 2);
  violetPoint.position.set(2, 1, -2);
  coreGroup.add(violetPoint);
  const pinkPoint = new THREE.PointLight("#ff007f", 13, 17, 2);
  pinkPoint.position.set(-2, -1, 1);
  coreGroup.add(pinkPoint);
  coreGroup.userData.pointLights = [cyanPoint, violetPoint, pinkPoint];
}

function addCore() {
  const inner = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.82, 2),
    new THREE.MeshBasicMaterial({ color: "#b7fbff", wireframe: true, transparent: true, opacity: 0.72 })
  );
  coreGroup.add(inner);
  coreGroup.userData.inner = inner;

  const innerSolid = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.63, 1),
    new THREE.MeshStandardMaterial({
      color: "#06131d",
      emissive: "#00d9ff",
      emissiveIntensity: 1.5,
      metalness: 0.7,
      roughness: 0.27,
      transparent: true,
      opacity: 0.83,
      flatShading: true,
    })
  );
  coreGroup.add(innerSolid);

  const rings = [];
  const ringSpecs = [
    { radius: 1.65, tube: 0.018, color: "#00f3ff", rotation: [0.2, 0.1, 0.3], speed: 0.24 },
    { radius: 2.05, tube: 0.012, color: "#9d00ff", rotation: [1.12, 0.2, 0], speed: -0.17 },
    { radius: 2.42, tube: 0.01, color: "#ff007f", rotation: [0.7, 1.25, 0.2], speed: 0.12 },
  ];
  for (const spec of ringSpecs) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius, spec.tube, 8, 220),
      new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.82 })
    );
    ring.rotation.set(...spec.rotation);
    ring.userData.speed = spec.speed;
    coreGroup.add(ring);
    rings.push(ring);

    const orbit = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius, spec.tube * 3.2, 5, 220),
      new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    orbit.rotation.copy(ring.rotation);
    coreGroup.add(orbit);
  }
  coreGroup.userData.rings = rings;

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(2.85, 32, 24),
    new THREE.MeshBasicMaterial({ color: "#6d1cff", transparent: true, opacity: 0.035, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  coreGroup.add(halo);

  const shockwave = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.025, 96),
    new THREE.MeshBasicMaterial({ color: "#00f3ff", transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  shockwave.visible = false;
  shockwave.userData.started = -10;
  coreGroup.add(shockwave);
  coreGroup.userData.shockwave = shockwave;
}

function addParticleField() {
  particleGeometry = new THREE.BufferGeometry();
  particlePositions = new Float32Array(COUNT * 3);
  livePositions = new Float32Array(COUNT * 3);
  transitionFrom = new Float32Array(COUNT * 3);
  for (const mode of MODES) formationData.set(mode, createFormation(mode));
  targetPositions = formationData.get(activeMode);
  livePositions.set(targetPositions);
  transitionFrom.set(targetPositions);
  particlePositions.set(targetPositions);

  particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3).setUsage(THREE.DynamicDrawUsage));
  particleGeometry.setAttribute("color", new THREE.BufferAttribute(particleColorData, 3));
  updateParticleColors("cyber");

  particleMaterial = new THREE.PointsMaterial({
    size: 0.045,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  particlePoints = new THREE.Points(particleGeometry, particleMaterial);
  coreGroup.add(particlePoints);

  const rungPositions = new Float32Array(RUNG_COUNT * 2 * 3);
  const rungGeometry = new THREE.BufferGeometry();
  rungGeometry.setAttribute("position", new THREE.BufferAttribute(rungPositions, 3).setUsage(THREE.DynamicDrawUsage));
  rungGeometry.setDrawRange(0, RUNG_COUNT * 2);
  const rungs = new THREE.LineSegments(
    rungGeometry,
    new THREE.LineBasicMaterial({ color: "#a6faff", transparent: true, opacity: 0.43, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  rungs.visible = false;
  coreGroup.add(rungs);
  coreGroup.userData.rungs = rungs;
}

function createFormation(mode) {
  const positions = new Float32Array(COUNT * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < COUNT; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    const seed = i * 12.9898;

    if (mode === "galaxy") {
      const arm = i % 4;
      const radius = Math.pow((i + 0.5) / COUNT, 0.63) * 5.55;
      const angle = arm * (Math.PI * 2 / 4) + radius * 1.23 + seededNoise(seed) * 0.34;
      x = Math.cos(angle) * radius + centeredNoise(seed + 11) * (0.09 + radius * 0.045);
      y = Math.sin(angle) * radius * 0.72 + centeredNoise(seed + 23) * (0.09 + radius * 0.045);
      z = centeredNoise(seed + 41) * (0.2 + radius * 0.045);
    } else if (mode === "sphere") {
      const yUnit = 1 - (i / (COUNT - 1)) * 2;
      const ringRadius = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
      const theta = goldenAngle * i;
      const wave = 0.13 * Math.sin(theta * 5 + yUnit * 13);
      const radius = 4.05 + wave + centeredNoise(seed) * 0.045;
      x = Math.cos(theta) * ringRadius * radius;
      y = yUnit * radius;
      z = Math.sin(theta) * ringRadius * radius;
    } else if (mode === "dna") {
      const strandIndex = i < HALF_COUNT ? 0 : 1;
      const localIndex = i % HALF_COUNT;
      const t = localIndex / (HALF_COUNT - 1);
      const angle = t * Math.PI * 14 + strandIndex * Math.PI;
      const radius = 1.9 + centeredNoise(seed) * 0.045;
      x = Math.cos(angle) * radius;
      y = (t - 0.5) * 8.6;
      z = Math.sin(angle) * radius;
    } else if (mode === "knot") {
      const t = (i / COUNT) * Math.PI * 2;
      const tubeAngle = seededNoise(seed + 7) * Math.PI * 2;
      const tubeRadius = 0.2 + seededNoise(seed + 17) * 0.8;
      const knotRadius = 2.05 + Math.cos(3 * t) * 0.78;
      x = (knotRadius + tubeRadius * Math.cos(tubeAngle)) * Math.cos(2 * t);
      y = (knotRadius + tubeRadius * Math.cos(tubeAngle)) * Math.sin(2 * t);
      z = Math.sin(3 * t) * 0.78 + tubeRadius * Math.sin(tubeAngle);
    } else {
      const yUnit = 1 - (i / (COUNT - 1)) * 2;
      const ringRadius = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
      const theta = goldenAngle * i;
      const wave = Math.sin(i * 0.029) * 0.18 + Math.cos(i * 0.006) * 0.12;
      const radius = 1.2 + seededNoise(seed) * 4.7 + wave;
      x = Math.cos(theta) * ringRadius * radius;
      y = yUnit * radius;
      z = Math.sin(theta) * ringRadius * radius;
    }

    const offset = i * 3;
    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;
  }

  return positions;
}

function seededNoise(value) {
  const result = Math.sin(value) * 43758.5453;
  return result - Math.floor(result);
}

function centeredNoise(value) {
  return seededNoise(value) * 2 - 1;
}

function updateParticleColors(theme) {
  const palette = THEMES[theme].map((hex) => new THREE.Color(hex));
  for (let i = 0; i < COUNT; i++) {
    const colorIndex = Math.floor(seededNoise(i * 4.17) * palette.length);
    scratchColor.copy(palette[colorIndex]);
    const brightness = 0.55 + seededNoise(i * 0.13 + 19) * 0.7;
    scratchColor.multiplyScalar(brightness);
    const offset = i * 3;
    particleColorData[offset] = scratchColor.r;
    particleColorData[offset + 1] = scratchColor.g;
    particleColorData[offset + 2] = scratchColor.b;
  }
  if (particleGeometry) particleGeometry.attributes.color.needsUpdate = true;

  const accent = new THREE.Color(THEMES[theme][0]);
  const secondary = new THREE.Color(THEMES[theme][1]);
  document.documentElement.style.setProperty("--accent", `#${accent.getHexString()}`);
  document.documentElement.style.setProperty("--accent-soft", `rgba(${Math.round(accent.r * 255)}, ${Math.round(accent.g * 255)}, ${Math.round(accent.b * 255)}, .15)`);
  document.documentElement.style.setProperty("--purple", `#${secondary.getHexString()}`);
  coreGroup.userData.inner?.material.color.copy(accent).lerp(new THREE.Color("#ffffff"), 0.55);
  const rings = coreGroup.userData.rings;
  if (rings) {
    rings[0].material.color.copy(accent);
    rings[1].material.color.copy(secondary);
    rings[2].material.color.set(THEMES[theme][2]);
  }
  const pointLights = coreGroup.userData.pointLights;
  if (pointLights) {
    pointLights[0].color.copy(accent);
    pointLights[1].color.copy(secondary);
    pointLights[2].color.set(THEMES[theme][2]);
  }
  coreGroup.userData.shockwave?.material.color.copy(accent);
}

function addBackground() {
  const starCount = 2200;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const radius = 22 + seededNoise(i * 5.31) * 55;
    const theta = seededNoise(i * 1.61) * Math.PI * 2;
    const phi = Math.acos(2 * seededNoise(i * 8.7) - 1);
    const offset = i * 3;
    positions[offset] = radius * Math.sin(phi) * Math.cos(theta);
    positions[offset + 1] = radius * Math.cos(phi);
    positions[offset + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const tint = seededNoise(i * 4.33);
    colorA.setHSL(0.55 + tint * 0.16, 0.45, 0.45 + seededNoise(i + 1) * 0.45);
    colors[offset] = colorA.r;
    colors[offset + 1] = colorA.g;
    colors[offset + 2] = colorA.b;
    sizes[i] = 0.025 + seededNoise(i * 9.1) * 0.04;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aSize;
      attribute vec3 color;
      uniform float uTime;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.68 + 0.32 * sin(uTime * 1.7 + position.x * 0.31 + position.y * 0.19);
        vTwinkle = twinkle;
        gl_PointSize = aSize * (180.0 / -mvPosition.z) * twinkle;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float d = distance(gl_PointCoord, vec2(0.5));
        float alpha = smoothstep(0.5, 0.05, d) * vTwinkle;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  world.add(stars);
  world.userData.starMaterial = material;
}

function addDebris() {
  const debrisGroup = new THREE.Group();
  const geometries = [
    new THREE.IcosahedronGeometry(0.12, 0),
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.TetrahedronGeometry(0.16, 0),
  ];
  const materials = [
    new THREE.MeshStandardMaterial({ color: "#16475a", emissive: "#007e98", emissiveIntensity: 1.3, metalness: 0.7, roughness: 0.3, wireframe: true }),
    new THREE.MeshStandardMaterial({ color: "#3d1c5a", emissive: "#56128a", emissiveIntensity: 1.25, metalness: 0.6, roughness: 0.4, wireframe: true }),
  ];
  for (let i = 0; i < 54; i++) {
    const mesh = new THREE.Mesh(geometries[i % geometries.length], materials[i % materials.length]);
    const angle = seededNoise(i * 5.4) * Math.PI * 2;
    const radius = 4 + seededNoise(i * 6.2) * 5.2;
    mesh.position.set(
      Math.cos(angle) * radius,
      centeredNoise(i * 2.7) * 4.2,
      Math.sin(angle) * radius * 0.65
    );
    mesh.scale.setScalar(0.45 + seededNoise(i * 8.8) * 1.1);
    mesh.rotation.set(seededNoise(i) * 6, seededNoise(i + 3) * 6, seededNoise(i + 7) * 6);
    mesh.userData.phase = seededNoise(i * 3.14) * Math.PI * 2;
    mesh.userData.drift = 0.12 + seededNoise(i + 8.7) * 0.32;
    debrisGroup.add(mesh);
  }
  world.add(debrisGroup);
  world.userData.debris = debrisGroup;
}

function bindUI() {
  document.querySelectorAll(".mode-button").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode));
  });

  const rotationInput = document.querySelector("#rotation-speed");
  const bloomInput = document.querySelector("#bloom-intensity");
  const sizeInput = document.querySelector("#particle-size");
  const updateRange = (input) => {
    const progress = ((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
    input.style.setProperty("--range-progress", `${progress}%`);
  };
  rotationInput.addEventListener("input", () => {
    rotationSpeed = Number(rotationInput.value);
    document.querySelector("#speed-value").value = `${rotationSpeed.toFixed(2)}×`;
    updateRange(rotationInput);
  });
  bloomInput.addEventListener("input", () => {
    bloomPass.strength = Number(bloomInput.value);
    document.querySelector("#bloom-value").value = bloomPass.strength.toFixed(2);
    updateRange(bloomInput);
  });
  sizeInput.addEventListener("input", () => {
    particleMaterial.size = Number(sizeInput.value) * 0.02;
    document.querySelector("#size-value").value = Number(sizeInput.value).toFixed(1);
    updateRange(sizeInput);
  });
  [rotationInput, bloomInput, sizeInput].forEach(updateRange);

  document.querySelector("#auto-rotate").addEventListener("change", (event) => {
    controls.autoRotate = event.target.checked;
  });
  document.querySelectorAll(".theme-swatch").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".theme-swatch").forEach((swatch) => {
        const selected = swatch === button;
        swatch.classList.toggle("is-selected", selected);
        swatch.setAttribute("aria-pressed", String(selected));
      });
      updateParticleColors(button.dataset.theme);
    });
  });

  const toggle = document.querySelector("#panel-toggle");
  const panel = document.querySelector("#control-panel");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-open", open);
    panel.classList.toggle("is-collapsed", !open);
  });
}

function setMode(mode) {
  if (!MODES.includes(mode) || mode === activeMode) return;
  transitionFrom.set(livePositions);
  targetPositions = formationData.get(mode);
  transitionStarted = elapsed;
  transitionDuration = 1.25;
  activeMode = mode;
  headerMode.textContent = MODE_LABELS[mode];
  document.querySelectorAll(".mode-button").forEach((button) => {
    const selected = button.dataset.mode === mode;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const rungs = coreGroup.userData.rungs;
  if (rungs) rungs.visible = mode === "dna";
}

function onPointerMove(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  pointerActive = true;
}

function triggerShockwave() {
  rippleStarted = elapsed;
  const shockwave = coreGroup.userData.shockwave;
  shockwave.visible = true;
  shockwave.userData.started = elapsed;
  shockwave.scale.setScalar(0.1);
  shockwave.material.opacity = 0.9;
}

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

function animate(now = 0) {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  elapsed += delta;
  lastFrameTime = now;
  controls.update();

  const transitionProgress = Math.min(1, (elapsed - transitionStarted) / transitionDuration);
  const eased = transitionProgress * transitionProgress * (3 - 2 * transitionProgress);
  if (transitionProgress < 1) {
    for (let i = 0; i < COUNT * 3; i++) {
      livePositions[i] = THREE.MathUtils.lerp(transitionFrom[i], targetPositions[i], eased);
    }
  }

  if (pointerActive) {
    raycaster.setFromCamera(pointerNdc, camera);
    raycaster.ray.intersectPlane(plane, pointerWorld);
  }
  const rippleAge = elapsed - rippleStarted;
  const rippleStrength = rippleAge >= 0 && rippleAge < 1.6 ? Math.sin((rippleAge / 1.6) * Math.PI) * 0.22 : 0;
  const magneticStrength = pointerActive ? 0.14 : 0;
  for (let i = 0; i < COUNT; i++) {
    const offset = i * 3;
    let x = livePositions[offset];
    let y = livePositions[offset + 1];
    let z = livePositions[offset + 2];
    if (magneticStrength > 0) {
      const dx = x - pointerWorld.x;
      const dy = y - pointerWorld.y;
      const distance = Math.sqrt(dx * dx + dy * dy + 0.05);
      const falloff = Math.exp(-distance * 0.58);
      const wave = Math.sin(distance * 5.5 - elapsed * 4.5) * falloff * magneticStrength;
      y += wave;
      z += wave * 0.45;
    }
    if (rippleStrength > 0) {
      const radius = Math.sqrt(x * x + y * y + z * z);
      const wave = Math.sin((radius * 1.7 - rippleAge * 15) * 2.2) * Math.exp(-Math.abs(radius - rippleAge * 7.5) * 1.5) * rippleStrength;
      const invRadius = 1 / Math.max(radius, 0.001);
      x += x * invRadius * wave;
      y += y * invRadius * wave;
      z += z * invRadius * wave;
    }
    particlePositions[offset] = x;
    particlePositions[offset + 1] = y;
    particlePositions[offset + 2] = z;
  }
  particleGeometry.attributes.position.needsUpdate = true;

  const rings = coreGroup.userData.rings;
  rings.forEach((ring) => { ring.rotation.z += delta * rotationSpeed * ring.userData.speed; });
  const inner = coreGroup.userData.inner;
  inner.rotation.x += delta * rotationSpeed * 0.22;
  inner.rotation.y += delta * rotationSpeed * 0.3;
  inner.scale.setScalar(1 + Math.sin(elapsed * 1.7) * 0.035);
  coreGroup.rotation.y += delta * rotationSpeed * 0.055;
  coreGroup.rotation.x = THREE.MathUtils.lerp(coreGroup.rotation.x, pointerActive ? -pointerNdc.y * 0.045 : 0, 0.025);
  coreGroup.rotation.z = THREE.MathUtils.lerp(coreGroup.rotation.z, pointerActive ? pointerNdc.x * 0.04 : 0, 0.025);
  coreGroup.userData.pointLights.forEach((light, index) => {
    light.intensity = [29, 17, 12][index] * (0.87 + Math.sin(elapsed * (1.3 + index * 0.31) + index) * 0.13);
  });

  updateRungs();
  updateShockwave();
  world.userData.starMaterial.uniforms.uTime.value = elapsed;
  world.userData.debris.children.forEach((mesh) => {
    mesh.rotation.x += delta * mesh.userData.drift * 0.12;
    mesh.rotation.y += delta * mesh.userData.drift * 0.2;
    mesh.position.y += Math.sin(elapsed * 0.45 + mesh.userData.phase) * delta * 0.06;
  });

  composer.render();
  updateFps(now);
  if (frameCount === 1) window.setTimeout(() => loading.classList.add("is-hidden"), 320);
}

function updateRungs() {
  const rungs = coreGroup.userData.rungs;
  if (!rungs.visible) return;
  const attribute = rungs.geometry.attributes.position;
  const positions = attribute.array;
  const stride = Math.floor(HALF_COUNT / RUNG_COUNT);
  for (let rung = 0; rung < RUNG_COUNT; rung++) {
    const first = rung * stride;
    const second = first + HALF_COUNT;
    const out = rung * 6;
    const a = first * 3;
    const b = second * 3;
    positions[out] = particlePositions[a];
    positions[out + 1] = particlePositions[a + 1];
    positions[out + 2] = particlePositions[a + 2];
    positions[out + 3] = particlePositions[b];
    positions[out + 4] = particlePositions[b + 1];
    positions[out + 5] = particlePositions[b + 2];
  }
  attribute.needsUpdate = true;
}

function updateShockwave() {
  const shockwave = coreGroup.userData.shockwave;
  const age = elapsed - shockwave.userData.started;
  if (age < 0 || age > 1.15) {
    shockwave.visible = false;
    return;
  }
  shockwave.visible = true;
  shockwave.scale.setScalar(0.3 + age * 5.6);
  shockwave.material.opacity = (1 - age / 1.15) * 0.82;
  shockwave.rotation.z = age * 0.7;
}

function updateFps(now) {
  frameCount++;
  if (now - lastFpsTime < 500) return;
  const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
  fpsReadout.textContent = `${fps} FPS`;
  frameCount = 0;
  lastFpsTime = now;
}

function failLoading(message) {
  loadingMessage.textContent = message;
  const heading = loading.querySelector(".loading-content > p");
  heading.textContent = "EXPERIENCE UNAVAILABLE";
  loading.querySelector(".loading-track").hidden = true;
}

init();
