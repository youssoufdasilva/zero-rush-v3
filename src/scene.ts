import * as THREE from "three";

import type { Card, EvaluationStep, Pole } from "./types";

export type WorldCelebration = Pole | "both";

export interface WorldResults {
  result?: number | null;
  dusk?: number | null;
  dawn?: number | null;
}

export interface RushStepEvent {
  index: number;
  step: EvaluationStep;
  worldPosition: THREE.Vector3;
}

export type RushStepCallback = (event: RushStepEvent) => void;

export interface WorldSceneOptions {
  reducedMotion?: boolean;
  quality?: "auto" | "high" | "low";
}

interface CardVisual {
  card: Card;
  group: THREE.Group;
  body: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhysicalMaterial>;
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
  faceTexture: THREE.CanvasTexture;
  basePosition: THREE.Vector3;
  baseRotation: THREE.Euler;
  baseScale: number;
  targetPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  targetRotation: THREE.Euler;
  angularVelocity: THREE.Vector3;
  targetScale: number;
  isFirst: boolean;
  orderIndex: number | null;
}

interface RushState {
  steps: readonly EvaluationStep[];
  callback?: RushStepCallback;
  elapsed: number;
  durationPerLeg: number;
  notified: number;
  points: THREE.Vector3[];
  resolve: () => void;
}

const CARD_WIDTH = 1.16;
const CARD_HEIGHT = 1.58;
const CARD_DEPTH = 0.105;
const INK = "#20223b";
const IVORY = "#fffaf0";
const DUSK = new THREE.Color("#715cff");
const DUSK_GLOW = new THREE.Color("#59e7da");
const DAWN = new THREE.Color("#ff6a69");
const DAWN_GLOW = new THREE.Color("#ffd36b");
const GOLD = new THREE.Color("#d7a75c");

const clamp01 = (value: number): number => THREE.MathUtils.clamp(value, 0, 1);
const damp = (current: number, target: number, lambda: number, dt: number): number =>
  THREE.MathUtils.damp(current, target, lambda, dt);

function roundedRectangle(width: number, height: number, radius: number): THREE.Shape {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function seeded(index: number): number {
  const value = Math.sin(index * 93.989 + 17.113) * 43758.5453;
  return value - Math.floor(value);
}

function drawRoundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function makeCardTexture(
  card: Card,
  orderIndex: number | null,
  maxAnisotropy: number,
  reducedResolution = false,
): THREE.CanvasTexture {
  const isFirst = orderIndex === 0;
  const logicalWidth = 768;
  const logicalHeight = 1024;
  const textureScale = reducedResolution ? 0.5 : 1;
  const canvas = document.createElement("canvas");
  canvas.width = logicalWidth * textureScale;
  canvas.height = logicalHeight * textureScale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required to render card faces.");
  context.scale(textureScale, textureScale);

  const paper = context.createLinearGradient(0, 0, logicalWidth, logicalHeight);
  paper.addColorStop(0, "#fffef9");
  paper.addColorStop(0.48, "#fff9eb");
  paper.addColorStop(1, "#eee2ce");
  context.fillStyle = paper;
  context.fillRect(0, 0, logicalWidth, logicalHeight);

  const sheen = context.createRadialGradient(170, 100, 20, 190, 160, 600);
  sheen.addColorStop(0, "rgba(255,255,255,.92)");
  sheen.addColorStop(0.48, "rgba(255,255,255,.10)");
  sheen.addColorStop(1, "rgba(187,157,116,.16)");
  context.fillStyle = sheen;
  context.fillRect(0, 0, logicalWidth, logicalHeight);

  context.save();
  context.globalAlpha = 0.055;
  for (let index = 0; index < 420; index += 1) {
    const x = seeded(index * 3) * logicalWidth;
    const y = seeded(index * 3 + 1) * logicalHeight;
    const size = 0.6 + seeded(index * 3 + 2) * 2.1;
    context.fillStyle = index % 3 === 0 ? "#8f6748" : "#ffffff";
    context.fillRect(x, y, size, size);
  }
  context.restore();

  const accent = card.operator === "+" || card.operator === "*" ? "#6b56d8" : "#e05957";
  drawRoundRect(context, 42, 42, 684, 940, 62);
  context.lineWidth = 7;
  context.strokeStyle = "rgba(43,42,67,.13)";
  context.stroke();
  drawRoundRect(context, 58, 58, 652, 908, 50);
  context.lineWidth = 2;
  context.strokeStyle = "rgba(43,42,67,.17)";
  context.stroke();

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = INK;
  if (isFirst) {
    context.font = "900 400px 'Avenir Next', Inter, system-ui, sans-serif";
    context.fillText(String(card.value), 384, 518);
  } else {
    context.font = "800 345px 'Arial Rounded MT Bold', 'Avenir Next', system-ui, sans-serif";
    context.fillText(card.operator === "*" ? "×" : card.operator, 384, 395);
    context.font = "850 275px 'Avenir Next', Inter, system-ui, sans-serif";
    context.fillText(String(card.value), 384, 710);
  }

  context.fillStyle = accent;
  drawRoundRect(context, 314, 112, 140, 12, 6);
  context.fill();

  if (orderIndex !== null) {
    context.textAlign = "left";
    context.font = "900 76px Inter, system-ui, sans-serif";
    context.fillStyle = isFirst ? "#167f78" : accent;
    context.fillText(String(orderIndex + 1).padStart(2, "0"), 92, 120);
  }
  context.textAlign = "center";
  context.font = isFirst ? "900 76px Inter, system-ui, sans-serif" : "800 56px Inter, system-ui, sans-serif";
  context.letterSpacing = "8px";
  context.fillStyle = "rgba(32,34,59,.58)";
  context.fillText(isFirst ? "START" : "SHIFT", 388, 907);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function makeDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required to render particle sprites.");
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 31);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.2, "rgba(255,255,255,.96)");
  gradient.addColorStop(0.56, "rgba(255,255,255,.24)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeCardShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required to ground cards.");
  context.save();
  context.scale(1, 0.5);
  const gradient = context.createRadialGradient(256, 256, 12, 256, 256, 250);
  gradient.addColorStop(0, "rgba(17, 25, 45, .54)");
  gradient.addColorStop(0.48, "rgba(24, 35, 55, .30)");
  gradient.addColorStop(1, "rgba(24, 35, 55, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);
  context.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeNumberTexture(label: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 240;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required to render result labels.");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.shadowColor = "rgba(255,255,255,.75)";
  context.shadowBlur = 22;
  context.fillStyle = color;
  context.font = "900 132px 'Avenir Next', Inter, system-ui, sans-serif";
  context.fillText(label, canvas.width / 2, 124);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The complete Three.js presentation layer for Horizon Rush.
 *
 * The host owns the game state and animation loop. Call `update(deltaSeconds)` once
 * per frame; this class advances its springs/effects and renders the frame.
 */
export class WorldScene {
  readonly canvas: HTMLCanvasElement;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 60);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly cardLayer = new THREE.Group();
  private readonly worldLayer = new THREE.Group();
  private readonly effectLayer = new THREE.Group();
  private readonly cards = new Map<string, CardVisual>();
  private readonly raycastTargets: THREE.Object3D[] = [];
  private readonly maxAnisotropy: number;
  private readonly reducedMotionQuery: MediaQueryList | null;
  private readonly forcedReducedMotion: boolean | undefined;
  private readonly quality: "high" | "low";

  private order: string[] = [];
  private placedCount = 0;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private reducedMotion = false;
  private elapsed = 0;
  private visibleWidth = 8;
  private width = 1;
  private height = 1;
  private worldBalance = 0;
  private balanceTarget = 0;
  private rush: RushState | null = null;
  private disposed = false;

  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly rail: THREE.Mesh<THREE.CapsuleGeometry, THREE.MeshPhysicalMaterial>;
  private readonly railHalo: THREE.Mesh<THREE.CapsuleGeometry, THREE.MeshBasicMaterial>;
  private readonly cardShadow: THREE.Sprite;
  private readonly duskCore: THREE.Group;
  private readonly dawnCore: THREE.Group;
  private readonly duskCoreMaterial: THREE.MeshPhysicalMaterial;
  private readonly dawnCoreMaterial: THREE.MeshPhysicalMaterial;
  private readonly pulse: THREE.Group;
  private readonly pulseCoreMaterial: THREE.MeshBasicMaterial;
  private readonly pulseRingMaterial: THREE.MeshBasicMaterial;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly moteOrigins: Float32Array;
  private readonly burst: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly burstVelocity: Float32Array;
  private burstLife = 0;
  private coreBaseScale = 1;
  private duskLabel: THREE.Sprite | null = null;
  private dawnLabel: THREE.Sprite | null = null;
  private resultLabel: THREE.Sprite | null = null;

  constructor(canvas: HTMLCanvasElement, options: WorldSceneOptions = {}) {
    this.canvas = canvas;
    this.forcedReducedMotion = options.reducedMotion;
    this.reducedMotionQuery = typeof window === "undefined"
      ? null
      : window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reducedMotion = options.reducedMotion ?? this.reducedMotionQuery?.matches ?? false;
    const weakDevice = typeof navigator !== "undefined" && navigator.hardwareConcurrency <= 4;
    this.quality = options.quality === "auto" || options.quality === undefined
      ? weakDevice ? "low" : "high"
      : options.quality;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality === "high",
      alpha: false,
      powerPreference: "high-performance",
      premultipliedAlpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.quality === "high";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene.fog = new THREE.FogExp2(0xddebf0, 0.031);
    this.scene.add(this.worldLayer, this.cardLayer, this.effectLayer);

    this.cardShadow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeCardShadowTexture(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }));
    this.cardShadow.visible = false;
    this.cardShadow.position.z = -0.2;
    this.cardLayer.add(this.cardShadow);

    this.camera.position.set(0, 1.25, 10);
    this.camera.lookAt(0, 0.25, 0);

    const skyGeometry = new THREE.PlaneGeometry(36, 24);
    this.skyMaterial = new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uBalance: { value: 0 },
        uDusk: { value: DUSK.clone() },
        uDawn: { value: DAWN.clone() },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        varying vec2 vUv;
        uniform float uTime;
        uniform float uBalance;
        uniform vec3 uDusk;
        uniform vec3 uDawn;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
        void main() {
          vec3 zenith = vec3(.52, .79, .94);
          vec3 horizon = vec3(1.0, .89, .72);
          vec3 base = mix(horizon, zenith, smoothstep(.18, .93, vUv.y));
          float left = smoothstep(.72, .05, vUv.x) * (1.0 - smoothstep(.08, .83, vUv.y));
          float right = smoothstep(.28, .95, vUv.x) * (1.0 - smoothstep(.08, .83, vUv.y));
          base = mix(base, uDusk, left * (.19 + max(-uBalance, 0.0) * .13));
          base = mix(base, uDawn, right * (.16 + max(uBalance, 0.0) * .15));
          float ribbons = sin(vUv.x * 11.0 + sin(vUv.y * 7.0) + uTime * .12) * .5 + .5;
          ribbons *= smoothstep(.44, .83, vUv.y) * (1.0 - smoothstep(.82, .98, vUv.y));
          base += mix(vec3(.07,.12,.18), vec3(.18,.12,.05), vUv.x) * ribbons * .06;
          base += (hash(vUv * 1000.0) - .5) / 255.0;
          gl_FragColor = vec4(base, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeometry, this.skyMaterial);
    sky.position.set(0, 0.5, -9);
    sky.renderOrder = -20;
    this.worldLayer.add(sky);

    this.addLandscape();
    this.addLighting();

    const railMaterial = new THREE.MeshPhysicalMaterial({
      color: GOLD,
      metalness: 0.78,
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.5,
    });
    this.rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 7.7, 5, 18), railMaterial);
    this.rail.rotation.z = Math.PI / 2;
    this.rail.position.set(0, -0.82, 0.2);
    this.rail.castShadow = true;
    this.rail.receiveShadow = true;
    this.worldLayer.add(this.rail);

    this.railHalo = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.12, 7.72, 4, 14),
      new THREE.MeshBasicMaterial({ color: 0xffdba2, transparent: true, opacity: 0.12, depthWrite: false }),
    );
    this.railHalo.rotation.z = Math.PI / 2;
    this.railHalo.position.copy(this.rail.position).add(new THREE.Vector3(0, 0, -0.02));
    this.worldLayer.add(this.railHalo);

    const dusk = this.makeCore(DUSK, DUSK_GLOW);
    this.duskCore = dusk.group;
    this.duskCoreMaterial = dusk.material;
    const dawn = this.makeCore(DAWN, DAWN_GLOW);
    this.dawnCore = dawn.group;
    this.dawnCoreMaterial = dawn.material;
    this.duskCore.position.set(-4.2, -0.82, 0.3);
    this.dawnCore.position.set(4.2, -0.82, 0.3);
    this.worldLayer.add(this.duskCore, this.dawnCore);

    this.pulseCoreMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.pulseRingMaterial = new THREE.MeshBasicMaterial({
      color: DAWN_GLOW,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.pulse = new THREE.Group();
    const pulseCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 3), this.pulseCoreMaterial);
    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.025, 10, 32), this.pulseRingMaterial);
    pulseRing.rotation.x = Math.PI / 2;
    this.pulse.add(pulseCore, pulseRing);
    this.pulse.visible = false;
    this.effectLayer.add(this.pulse);

    const dotTexture = makeDotTexture();
    const moteCount = this.quality === "high" ? 150 : 70;
    const moteGeometry = new THREE.BufferGeometry();
    this.moteOrigins = new Float32Array(moteCount * 3);
    for (let index = 0; index < moteCount; index += 1) {
      this.moteOrigins[index * 3] = (seeded(index * 4) - 0.5) * 15;
      this.moteOrigins[index * 3 + 1] = -2.2 + seeded(index * 4 + 1) * 6.8;
      this.moteOrigins[index * 3 + 2] = -1 + seeded(index * 4 + 2) * 4;
    }
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(this.moteOrigins.slice(), 3));
    this.motes = new THREE.Points(moteGeometry, new THREE.PointsMaterial({
      color: 0xfff1c9,
      size: 0.055,
      map: dotTexture,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    this.effectLayer.add(this.motes);

    const burstCount = this.quality === "high" ? 180 : 90;
    const burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(burstCount * 3), 3));
    const burstColors = new Float32Array(burstCount * 3);
    for (let index = 0; index < burstCount; index += 1) {
      const color = index % 2 === 0 ? DUSK_GLOW : DAWN_GLOW;
      color.toArray(burstColors, index * 3);
    }
    burstGeometry.setAttribute("color", new THREE.BufferAttribute(burstColors, 3));
    this.burstVelocity = new Float32Array(burstCount * 3);
    this.burst = new THREE.Points(burstGeometry, new THREE.PointsMaterial({
      size: 0.12,
      map: dotTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    this.burst.frustumCulled = false;
    this.effectLayer.add(this.burst);

    this.cardLayer.position.z = 1.05;
    this.reducedMotionQuery?.addEventListener("change", this.handleMotionChange);
    this.resize();
  }

  /** Replace the hand. Existing meshes and textures are disposed immediately. */
  setCards(cards: readonly Card[]): void {
    for (const visual of this.cards.values()) this.disposeCard(visual);
    this.cards.clear();
    this.raycastTargets.length = 0;
    this.order = cards.map((card) => card.id);
    this.placedCount = 0;

    cards.forEach((card) => {
      const isFirst = false;
      const geometry = new THREE.ExtrudeGeometry(roundedRectangle(CARD_WIDTH, CARD_HEIGHT, 0.13), {
        depth: CARD_DEPTH,
        bevelEnabled: true,
        bevelSegments: this.quality === "high" ? 5 : 2,
        bevelSize: 0.028,
        bevelThickness: 0.022,
        curveSegments: this.quality === "high" ? 12 : 6,
      });
      geometry.center();
      const bodyMaterial = new THREE.MeshPhysicalMaterial({
        color: IVORY,
        roughness: 0.22,
        metalness: 0.02,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        sheen: 0.26,
        sheenColor: new THREE.Color(0xffe9c2),
        emissive: new THREE.Color(0x000000),
      });
      const body = new THREE.Mesh(geometry, bodyMaterial);
      body.castShadow = true;
      body.receiveShadow = true;

      const faceTexture = makeCardTexture(card, null, this.maxAnisotropy, this.quality === "low");
      const faceMaterial = new THREE.MeshPhysicalMaterial({
        map: faceTexture,
        roughness: 0.3,
        metalness: 0,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(CARD_WIDTH - 0.07, CARD_HEIGHT - 0.07), faceMaterial);
      face.position.z = CARD_DEPTH / 2 + 0.028;
      face.castShadow = true;

      const group = new THREE.Group();
      group.name = `card:${card.id}`;
      group.userData.cardId = card.id;
      body.userData.cardId = card.id;
      face.userData.cardId = card.id;
      group.add(body, face);
      this.cardLayer.add(group);
      this.raycastTargets.push(face, body);

      this.cards.set(card.id, {
        card,
        group,
        body,
        face,
        faceTexture,
        basePosition: new THREE.Vector3(),
        baseRotation: new THREE.Euler(),
        baseScale: 1,
        targetPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        targetRotation: new THREE.Euler(),
        angularVelocity: new THREE.Vector3(),
        targetScale: 1,
        isFirst,
        orderIndex: null,
      });
    });
    this.layoutCards(true);
  }

  /** Reorder by id. Unknown ids are ignored; omitted known cards are appended. */
  setOrder(order: readonly string[] | readonly Card[]): void {
    const requested = order.map((item) => typeof item === "string" ? item : item.id);
    const known = requested.filter((id, index) => this.cards.has(id) && requested.indexOf(id) === index);
    const previousPlacedCount = this.placedCount;
    const nextPlacedCount = known.length;
    const enteringIds = nextPlacedCount > previousPlacedCount
      ? known.slice(previousPlacedCount, nextPlacedCount)
      : [];
    for (const id of this.cards.keys()) if (!known.includes(id)) known.push(id);
    if (nextPlacedCount === this.placedCount && known.length === this.order.length && known.every((id, index) => id === this.order[index])) return;
    this.placedCount = nextPlacedCount;
    this.order = known;
    this.refreshFirstCardTextures();
    this.layoutCards(false);
    // Medium/Hard hand cards are intentionally hidden until chosen. Reveal a
    // new one directly above its destination so its spring never sweeps across
    // another card's operator/value while the route settles.
    if (this.cards.size > 4) {
      for (const id of enteringIds) {
        const visual = this.cards.get(id);
        if (!visual) continue;
        visual.group.position.copy(visual.targetPosition);
        visual.group.position.y += 0.72;
        visual.group.position.z += 0.34;
        visual.group.rotation.copy(visual.targetRotation);
        visual.group.scale.setScalar(visual.targetScale * 0.94);
        visual.velocity.set(0, -0.16, 0);
        visual.angularVelocity.set(0, 0, 0);
      }
    }
  }

  setSelection(id: string | null): void {
    this.selectedId = id && this.cards.has(id) ? id : null;
    this.updateCardTargets();
  }

  setSelectedCard(id: string | null): void {
    this.setSelection(id);
  }

  setHover(id: string | null): void {
    this.hoveredId = id && this.cards.has(id) ? id : null;
    this.updateCardTargets();
    this.canvas.style.cursor = this.hoveredId ? "pointer" : "default";
  }

  setHoveredCard(id: string | null): void {
    this.setHover(id);
  }

  /**
   * Shift the landscape between poles. Numbers are treated as a signed -1…1
   * balance; booleans are interpreted as found-Dusk/found-Dawn flags.
   */
  setWorldBalance(duskOrBalance: number | boolean, dawnFound?: number | boolean): void {
    if (typeof duskOrBalance === "boolean" || typeof dawnFound === "boolean") {
      const dusk = Boolean(duskOrBalance);
      const dawn = Boolean(dawnFound);
      this.balanceTarget = dusk === dawn ? 0 : dusk ? -1 : 1;
    } else if (typeof dawnFound === "number") {
      this.balanceTarget = THREE.MathUtils.clamp(dawnFound - duskOrBalance, -1, 1);
    } else {
      this.balanceTarget = THREE.MathUtils.clamp(duskOrBalance, -1, 1);
    }
  }

  setResults(results: WorldResults): void;
  setResults(result: number | null, dusk?: number | null, dawn?: number | null): void;
  setResults(
    resultsOrValue: WorldResults | number | null,
    duskValue: number | null = null,
    dawnValue: number | null = null,
  ): void {
    const results = typeof resultsOrValue === "object" && resultsOrValue !== null
      ? resultsOrValue
      : { result: resultsOrValue, dusk: duskValue, dawn: dawnValue };
    this.replaceResultSprite("dusk", results.dusk ?? null);
    this.replaceResultSprite("dawn", results.dawn ?? null);
    this.replaceResultSprite("result", results.result ?? null);
  }

  setResult(result: number | null): void {
    this.replaceResultSprite("result", result);
  }

  /**
   * Animate the evaluation pulse through the ordered cards. The callback fires
   * exactly once as the pulse reaches each card; the Promise resolves at Dawn.
   */
  playRush(steps: readonly EvaluationStep[], onStep?: RushStepCallback): Promise<void> {
    if (this.rush) this.rush.resolve();
    if (steps.length === 0) return Promise.resolve();

    const points = [this.duskCore.position.clone()];
    for (const step of steps) {
      const card = this.cards.get(step.card.id);
      points.push(card ? card.group.position.clone().add(this.cardLayer.position) : new THREE.Vector3());
    }
    points.push(this.dawnCore.position.clone());
    this.pulse.visible = true;
    this.pulse.position.copy(points[0]);

    return new Promise<void>((resolve) => {
      this.rush = {
        steps,
        callback: onStep,
        elapsed: 0,
        durationPerLeg: this.reducedMotion ? 0.075 : 0.36,
        notified: -1,
        points,
        resolve,
      };
    });
  }

  celebrate(pole: WorldCelebration): void {
    const positions = this.burst.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colors = this.burst.geometry.getAttribute("color") as THREE.BufferAttribute;
    const count = positions.count;
    const duskOrigin = this.duskCore.position;
    const dawnOrigin = this.dawnCore.position;
    for (let index = 0; index < count; index += 1) {
      const useDusk = pole === "dusk" || (pole === "both" && index % 2 === 0);
      const origin = useDusk ? duskOrigin : dawnOrigin;
      positions.setXYZ(index, origin.x, origin.y, origin.z + 0.12);
      const angle = seeded(index * 7 + 2) * Math.PI * 2;
      const speed = 0.9 + seeded(index * 7 + 3) * 3.4;
      this.burstVelocity[index * 3] = Math.cos(angle) * speed + (useDusk ? 0.45 : -0.45);
      this.burstVelocity[index * 3 + 1] = Math.sin(angle) * speed + 1.15;
      this.burstVelocity[index * 3 + 2] = (seeded(index * 7 + 4) - 0.5) * 1.6;
      (useDusk ? DUSK_GLOW : DAWN_GLOW).toArray(colors.array as Float32Array, index * 3);
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    this.burstLife = this.reducedMotion ? 0.45 : 1.9;
    this.burst.material.opacity = 1;
  }

  celebratePole(pole: Pole): void {
    this.celebrate(pole);
  }

  celebrateBoth(): void {
    this.celebrate("both");
  }

  /** Map client coordinates to normalized device coordinates for this canvas. */
  pointerToNdc(clientX: number, clientY: number, out = new THREE.Vector2()): THREE.Vector2 {
    const bounds = this.canvas.getBoundingClientRect();
    out.x = ((clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1;
    out.y = -((clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 + 1;
    return out;
  }

  mapPointer(clientX: number, clientY: number): THREE.Vector2 {
    return this.pointerToNdc(clientX, clientY);
  }

  /** Return the topmost operation-card id at the supplied client coordinate. */
  hitTest(clientX: number, clientY: number): string | null {
    this.pointerToNdc(clientX, clientY, this.pointer);
    this.scene.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.raycastTargets, false)[0];
    return hit?.object.userData.cardId as string | undefined ?? null;
  }

  getCardAtPointer(clientX: number, clientY: number): string | null {
    return this.hitTest(clientX, clientY);
  }

  /** Resize from explicit CSS pixels, or infer them from the canvas bounds. */
  resize(width?: number, height?: number): void {
    const bounds = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(width ?? bounds.width ?? window.innerWidth));
    this.height = Math.max(1, Math.round(height ?? bounds.height ?? window.innerHeight));
    const aspect = this.width / this.height;
    const verticalHalf = aspect < 0.72 ? 3.72 : aspect > 1.4 ? 3.45 : 3.6;
    this.camera.top = verticalHalf;
    this.camera.bottom = -verticalHalf;
    this.camera.left = -verticalHalf * aspect;
    this.camera.right = verticalHalf * aspect;
    this.camera.updateProjectionMatrix();
    this.visibleWidth = verticalHalf * aspect * 2;

    const dprCap = this.quality === "high" ? 2 : 1.35;
    const mobileCap = this.width < 600 ? 1.65 : dprCap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileCap, dprCap));
    this.renderer.setSize(this.width, this.height, false);
    this.layoutCards(false);
    this.layoutWorld();
  }

  /** Advance simulation and render one frame. Delta is seconds and is clamped. */
  update(deltaSeconds?: number, elapsedSeconds?: number): void {
    if (this.disposed) return;
    // Preserve real-time choreography when rendering drops below 20fps. Spring
    // integration remains capped, but a rush must not become slow motion on a
    // low-power phone or headless browser.
    const delta = Math.min(deltaSeconds ?? 1 / 60, 0.12);
    this.elapsed = elapsedSeconds ?? this.elapsed + delta;
    this.worldBalance = damp(this.worldBalance, this.balanceTarget, 2.8, delta);
    this.skyMaterial.uniforms.uTime!.value = this.elapsed;
    this.skyMaterial.uniforms.uBalance!.value = this.worldBalance;

    this.updateCards(delta);
    this.updateCores(delta);
    this.updateMotes();
    this.updateRush(delta);
    this.updateBurst(delta);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.reducedMotionQuery?.removeEventListener("change", this.handleMotionChange);
    if (this.rush) this.rush.resolve();
    this.rush = null;
    for (const visual of this.cards.values()) this.disposeCard(visual);
    this.cards.clear();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite)) return;
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof THREE.SpriteMaterial || material instanceof THREE.PointsMaterial) material.map?.dispose();
        material.dispose();
      }
    });
    this.skyMaterial.dispose();
    this.renderer.dispose();
    this.canvas.style.cursor = "";
  }

  private readonly handleMotionChange = (event: MediaQueryListEvent): void => {
    if (this.forcedReducedMotion === undefined) this.reducedMotion = event.matches;
  };

  private addLighting(): void {
    const hemisphere = new THREE.HemisphereLight(0xe7f8ff, 0xc7986b, 2.4);
    this.scene.add(hemisphere);
    const key = new THREE.DirectionalLight(0xfff1d4, 4.1);
    key.position.set(5, 8, 9);
    key.castShadow = this.quality === "high";
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -4;
    key.shadow.bias = -0.0004;
    this.scene.add(key);
    const duskLight = new THREE.PointLight(DUSK_GLOW, 3.2, 7, 2);
    duskLight.position.set(-4, 0, 3);
    const dawnLight = new THREE.PointLight(DAWN_GLOW, 3.2, 7, 2);
    dawnLight.position.set(4, 0, 3);
    this.scene.add(duskLight, dawnLight);
  }

  private addLandscape(): void {
    const makeRidge = (y: number, z: number, color: number, amplitude: number, offset: number): void => {
      const segments = 32;
      const positions: number[] = [];
      for (let index = 0; index < segments; index += 1) {
        const x0 = -12 + (24 * index) / segments;
        const x1 = -12 + (24 * (index + 1)) / segments;
        const ridge = (x: number): number => y
          + Math.sin(x * 0.54 + offset) * amplitude
          + Math.sin(x * 1.37 - offset) * amplitude * 0.31;
        positions.push(x0, -5, z, x1, -5, z, x0, ridge(x0), z);
        positions.push(x1, -5, z, x1, ridge(x1), z, x0, ridge(x0), z);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.94, metalness: 0 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      this.worldLayer.add(mesh);
    };

    makeRidge(-1.46, -3.6, 0x91abb1, 0.7, 1.2);
    makeRidge(-1.72, -2.6, 0x638e8f, 0.54, 3.3);
    makeRidge(-2.0, -1.6, 0x375f60, 0.38, 5.1);

    const groundMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x173f41,
      roughness: 0.66,
      metalness: 0.05,
      clearcoat: 0.1,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 15), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -2.12, 1);
    ground.receiveShadow = true;
    this.worldLayer.add(ground);

    const sunMaterial = new THREE.MeshBasicMaterial({ color: DAWN_GLOW, transparent: true, opacity: 0.82 });
    const sun = new THREE.Mesh(new THREE.CircleGeometry(0.76, 64), sunMaterial);
    sun.position.set(4.2, 1.35, -4.8);
    this.worldLayer.add(sun);
  }

  private makeCore(primary: THREE.Color, glow: THREE.Color): {
    group: THREE.Group;
    material: THREE.MeshPhysicalMaterial;
  } {
    const group = new THREE.Group();
    const material = new THREE.MeshPhysicalMaterial({
      color: primary,
      emissive: glow,
      emissiveIntensity: 1.1,
      roughness: 0.12,
      metalness: 0.24,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      toneMapped: false,
    });
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.31, 4), material);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: glow,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.024, 12, 64), ringMaterial);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.014, 10, 48), ringMaterial.clone());
    ringA.rotation.x = Math.PI * 0.42;
    ringB.rotation.y = Math.PI * 0.44;
    group.add(orb, ringA, ringB);
    return { group, material };
  }

  private layoutWorld(): void {
    const edge = Math.max(this.visibleWidth / 2 - (this.visibleWidth < 4 ? 0.3 : 0.55), 1.25);
    this.duskCore.position.x = -edge;
    this.dawnCore.position.x = edge;
    const coreScale = this.visibleWidth < 4 ? 0.68 : this.visibleWidth < 7 ? 0.82 : 1;
    this.coreBaseScale = coreScale;
    this.duskCore.scale.setScalar(coreScale);
    this.dawnCore.scale.setScalar(coreScale);
    const railLength = edge * 2 - 0.5;
    this.rail.scale.y = railLength / 7.7;
    this.railHalo.scale.y = railLength / 7.72;
    if (this.duskLabel) this.positionResultSprite(this.duskLabel, "dusk");
    if (this.dawnLabel) this.positionResultSprite(this.dawnLabel, "dawn");
    if (this.resultLabel) this.positionResultSprite(this.resultLabel, "result");
  }

  private layoutCards(immediate: boolean): void {
    const placedOrder = this.order.slice(0, this.placedCount);
    const unplacedOrder = this.order.slice(this.placedCount);
    const showEasyFan = this.cards.size <= 4;
    for (const [id, visual] of this.cards) {
      visual.group.visible = placedOrder.includes(id) || (showEasyFan && unplacedOrder.includes(id));
    }
    if (placedOrder.length === 0) {
      if (showEasyFan) {
        const portrait = this.visibleWidth < 4.5;
        const fanScale = portrait ? 0.58 : 0.66;
        const stride = CARD_WIDTH * fanScale * 0.82;
        unplacedOrder.forEach((id, index) => {
          const visual = this.cards.get(id);
          if (!visual) return;
          const offset = index - (unplacedOrder.length - 1) / 2;
          visual.basePosition.set(offset * stride, 0.66 - Math.abs(offset) * 0.035, -0.05 + Math.abs(offset) * 0.025);
          visual.baseRotation.set(-0.025, offset * -0.025, offset * -0.075);
          visual.baseScale = fanScale;
          visual.targetPosition.copy(visual.basePosition);
          visual.targetRotation.copy(visual.baseRotation);
          visual.targetScale = fanScale;
          if (immediate) {
            visual.group.position.copy(visual.targetPosition);
            visual.group.rotation.copy(visual.targetRotation);
            visual.group.scale.setScalar(fanScale);
          }
        });
        this.cardShadow.visible = true;
        this.cardShadow.position.set(0, 0.62, -0.2);
        this.cardShadow.scale.set(Math.min(4.6, this.visibleWidth - 0.35), 2.15, 1);
        this.updateCardTargets();
      } else {
        this.cardShadow.visible = false;
      }
      this.layoutWorld();
      return;
    }
    const portrait = this.visibleWidth < 4.5;
    const useTwoRows = portrait && placedOrder.length > 4;
    const columns = useTwoRows ? Math.min(4, placedOrder.length) : placedOrder.length;
    const available = Math.max(1.5, portrait ? this.visibleWidth - 0.78 : Math.min(this.visibleWidth - 1.75, 7.25));
    const gap = portrait ? 0.075 : placedOrder.length > 6 ? 0.1 : 0.18;
    const scale = THREE.MathUtils.clamp(
      (available - gap * Math.max(columns - 1, 0)) / Math.max(columns * CARD_WIDTH, 1),
      portrait ? 0.52 : 0.62,
      1,
    );
    const stride = CARD_WIDTH * scale + gap;
    const firstRowCount = useTwoRows ? columns : placedOrder.length;
    const secondRowCount = useTwoRows ? placedOrder.length - columns : 0;
    const widestRow = Math.max(firstRowCount, secondRowCount);
    const shadowWidth = stride * Math.max(0, widestRow - 1) + CARD_WIDTH * scale + 1.25;
    this.cardShadow.visible = true;
    this.cardShadow.position.set(0, useTwoRows ? -0.2 : -0.02, -0.2);
    this.cardShadow.scale.set(Math.min(shadowWidth, 8.15), useTwoRows ? 3.15 : 2.25, 1);

    placedOrder.forEach((id, index) => {
      const visual = this.cards.get(id);
      if (!visual) return;
      const row = useTwoRows && index >= columns ? 1 : 0;
      const localIndex = row === 0 ? index : index - columns;
      const rowCount = row === 0 ? firstRowCount : secondRowCount;
      visual.basePosition.set(
        (localIndex - (rowCount - 1) / 2) * stride,
        useTwoRows ? row === 0 ? 0.38 : -0.76 : -0.02,
        row === 0 ? 0.08 : 0.22,
      );
      visual.baseRotation.set(
        -0.035 + row * 0.025,
        (localIndex - (rowCount - 1) / 2) * -0.018,
        (localIndex - (rowCount - 1) / 2) * 0.012,
      );
      visual.baseScale = scale;
      visual.targetPosition.copy(visual.basePosition);
      visual.targetRotation.copy(visual.baseRotation);
      visual.targetScale = visual.baseScale;
      if (immediate) {
        visual.group.position.copy(visual.targetPosition);
        visual.group.rotation.copy(visual.targetRotation);
        visual.group.scale.setScalar(scale);
      }
    });
    if (showEasyFan && unplacedOrder.length > 0) {
      const fanScale = portrait ? 0.45 : 0.5;
      const fanStride = CARD_WIDTH * fanScale * 0.88;
      unplacedOrder.forEach((id, index) => {
        const visual = this.cards.get(id);
        if (!visual) return;
        const offset = index - (unplacedOrder.length - 1) / 2;
        visual.basePosition.set(offset * fanStride, 1.28 - Math.abs(offset) * 0.025, -0.08);
        visual.baseRotation.set(-0.025, offset * -0.02, offset * -0.065);
        visual.baseScale = fanScale;
        visual.targetPosition.copy(visual.basePosition);
        visual.targetRotation.copy(visual.baseRotation);
        visual.targetScale = fanScale;
        if (immediate) {
          visual.group.position.copy(visual.targetPosition);
          visual.group.rotation.copy(visual.targetRotation);
          visual.group.scale.setScalar(fanScale);
        }
      });
    }
    this.updateCardTargets();
    this.layoutWorld();
  }

  private updateCardTargets(): void {
    for (const [id, visual] of this.cards) {
      const active = id === this.selectedId;
      const hovered = id === this.hoveredId;
      const lift = active ? 0.28 : hovered ? 0.13 : 0;
      visual.targetPosition.copy(visual.basePosition);
      visual.targetPosition.y += lift;
      visual.targetPosition.z += active ? 0.34 : hovered ? 0.17 : 0;
      visual.targetRotation.copy(visual.baseRotation);
      visual.targetRotation.z += active ? -0.025 : hovered ? 0.012 : 0;
      visual.targetScale = visual.baseScale * (1 + (active ? 0.045 : hovered ? 0.022 : 0));
      visual.body.material.emissive.copy(active ? DUSK : hovered ? DAWN_GLOW : new THREE.Color(0));
      visual.body.material.emissiveIntensity = active ? 0.16 : hovered ? 0.08 : 0;
      visual.face.material.emissive.copy(active ? DUSK_GLOW : new THREE.Color(0));
      visual.face.material.emissiveIntensity = active ? 0.075 : 0;
    }
  }

  private refreshFirstCardTextures(): void {
    this.order.forEach((id, index) => {
      const visual = this.cards.get(id);
      const orderIndex = index < this.placedCount ? index : null;
      if (!visual || visual.orderIndex === orderIndex) return;
      visual.orderIndex = orderIndex;
      visual.isFirst = orderIndex === 0;
      visual.faceTexture.dispose();
      visual.faceTexture = makeCardTexture(visual.card, orderIndex, this.maxAnisotropy, this.quality === "low");
      visual.face.material.map = visual.faceTexture;
      visual.face.material.needsUpdate = true;
    });
  }

  private updateCards(delta: number): void {
    const spring = this.reducedMotion ? 34 : 78;
    const drag = this.reducedMotion ? 14 : 12.5;
    for (const visual of this.cards.values()) {
      const position = visual.group.position;
      visual.velocity.x += (visual.targetPosition.x - position.x) * spring * delta;
      visual.velocity.y += (visual.targetPosition.y - position.y) * spring * delta;
      visual.velocity.z += (visual.targetPosition.z - position.z) * spring * delta;
      visual.velocity.multiplyScalar(Math.exp(-drag * delta));
      position.addScaledVector(visual.velocity, delta);

      const rotation = visual.group.rotation;
      visual.angularVelocity.x += (visual.targetRotation.x - rotation.x) * spring * delta;
      visual.angularVelocity.y += (visual.targetRotation.y - rotation.y) * spring * delta;
      visual.angularVelocity.z += (visual.targetRotation.z - rotation.z) * spring * delta;
      visual.angularVelocity.multiplyScalar(Math.exp(-drag * delta));
      rotation.x += visual.angularVelocity.x * delta;
      rotation.y += visual.angularVelocity.y * delta;
      rotation.z += visual.angularVelocity.z * delta;
      const scale = damp(visual.group.scale.x, visual.targetScale, 12, delta);
      visual.group.scale.setScalar(scale);
    }
  }

  private updateCores(delta: number): void {
    const pulse = this.reducedMotion ? 0 : Math.sin(this.elapsed * 2.2) * 0.045;
    const duskEnergy = 1.1 + Math.max(-this.worldBalance, 0) * 1.7;
    const dawnEnergy = 1.1 + Math.max(this.worldBalance, 0) * 1.7;
    this.duskCoreMaterial.emissiveIntensity = damp(this.duskCoreMaterial.emissiveIntensity, duskEnergy, 5, delta);
    this.dawnCoreMaterial.emissiveIntensity = damp(this.dawnCoreMaterial.emissiveIntensity, dawnEnergy, 5, delta);
    this.duskCore.children[1]!.rotation.z += delta * (0.42 + duskEnergy * 0.12);
    this.duskCore.children[2]!.rotation.x -= delta * 0.3;
    this.dawnCore.children[1]!.rotation.z -= delta * (0.46 + dawnEnergy * 0.12);
    this.dawnCore.children[2]!.rotation.y += delta * 0.34;
    this.duskCore.scale.setScalar(this.coreBaseScale * (1 + pulse));
    this.dawnCore.scale.setScalar(this.coreBaseScale * (1 - pulse));
  }

  private updateMotes(): void {
    if (this.reducedMotion) return;
    const positions = this.motes.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
      const originY = this.moteOrigins[index * 3 + 1]!;
      const originX = this.moteOrigins[index * 3]!;
      positions.setX(index, originX + Math.sin(this.elapsed * 0.16 + index) * 0.08);
      positions.setY(index, originY + Math.sin(this.elapsed * 0.31 + index * 0.71) * 0.12);
    }
    positions.needsUpdate = true;
  }

  private updateRush(delta: number): void {
    const state = this.rush;
    if (!state) return;
    state.elapsed += delta;
    const totalLegs = state.points.length - 1;
    const progress = Math.min(state.elapsed / state.durationPerLeg, totalLegs);
    const leg = Math.min(Math.floor(progress), totalLegs - 1);
    const local = THREE.MathUtils.smootherstep(progress - leg, 0, 1);
    const from = state.points[leg]!;
    const to = state.points[leg + 1]!;
    this.pulse.position.lerpVectors(from, to, local);
    this.pulse.position.y += Math.sin(local * Math.PI) * (this.reducedMotion ? 0.03 : 0.24);
    const scale = 1 + Math.sin(this.elapsed * 17) * (this.reducedMotion ? 0 : 0.12);
    this.pulse.scale.setScalar(scale);
    this.pulse.rotation.z += delta * 3.2;
    this.pulseRingMaterial.opacity = 0.45 + Math.sin(this.elapsed * 10) * 0.2;

    const reachedCard = Math.min(Math.floor(progress), state.steps.length);
    while (state.notified < reachedCard - 1) {
      state.notified += 1;
      const step = state.steps[state.notified];
      const point = state.points[state.notified + 1];
      if (step && point) state.callback?.({ index: state.notified, step, worldPosition: point.clone() });
    }

    if (progress >= totalLegs) {
      this.pulse.visible = false;
      this.rush = null;
      state.resolve();
    }
  }

  private updateBurst(delta: number): void {
    if (this.burstLife <= 0) return;
    this.burstLife -= delta;
    const positions = this.burst.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
      const velocityIndex = index * 3;
      this.burstVelocity[velocityIndex + 1]! -= delta * 2.2;
      positions.setXYZ(
        index,
        positions.getX(index) + this.burstVelocity[velocityIndex]! * delta,
        positions.getY(index) + this.burstVelocity[velocityIndex + 1]! * delta,
        positions.getZ(index) + this.burstVelocity[velocityIndex + 2]! * delta,
      );
      this.burstVelocity[velocityIndex]! *= Math.exp(-0.42 * delta);
      this.burstVelocity[velocityIndex + 2]! *= Math.exp(-0.42 * delta);
    }
    positions.needsUpdate = true;
    this.burst.material.opacity = clamp01(this.burstLife * 1.4);
  }

  private replaceResultSprite(kind: "dusk" | "dawn" | "result", value: number | null): void {
    const current = kind === "dusk" ? this.duskLabel : kind === "dawn" ? this.dawnLabel : this.resultLabel;
    if (current) {
      current.material.map?.dispose();
      current.material.dispose();
      this.effectLayer.remove(current);
    }
    let next: THREE.Sprite | null = null;
    if (value !== null && Number.isFinite(value)) {
      const color = kind === "dusk" ? "#4033bd" : kind === "dawn" ? "#bb383b" : "#20223b";
      const texture = makeNumberTexture(String(value), color);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
      next = new THREE.Sprite(material);
      next.scale.set(1.42, 0.66, 1);
      next.renderOrder = 20;
      this.positionResultSprite(next, kind);
      this.effectLayer.add(next);
    }
    if (kind === "dusk") this.duskLabel = next;
    else if (kind === "dawn") this.dawnLabel = next;
    else this.resultLabel = next;
  }

  private positionResultSprite(sprite: THREE.Sprite, kind: "dusk" | "dawn" | "result"): void {
    // Portrait already has a crisp, accessible DOM readout. Repeating large
    // numerals in the narrow 3D rail creates collisions with four- and
    // eight-card hands, so the world keeps only the semantic glowing cores.
    sprite.visible = kind !== "result" && this.visibleWidth >= 4.5;
    if (kind === "dusk") sprite.position.copy(this.duskCore.position).add(new THREE.Vector3(0, 0.7, 0.7));
    else if (kind === "dawn") sprite.position.copy(this.dawnCore.position).add(new THREE.Vector3(0, 0.7, 0.7));
    else sprite.position.set(0, -1.48, 2.1);
  }

  private disposeCard(visual: CardVisual): void {
    this.cardLayer.remove(visual.group);
    visual.body.geometry.dispose();
    visual.body.material.dispose();
    visual.face.geometry.dispose();
    visual.faceTexture.dispose();
    visual.face.material.dispose();
  }
}

export default WorldScene;
