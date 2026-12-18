import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  Palette,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';

export type ManaraThemeKey = 'royal' | 'emerald' | 'gold' | 'violet';

interface Manara3DIntroProps {
  platformName: string;
  ready: boolean;
  initialTheme?: ManaraThemeKey;
  onThemeChange?: (theme: ManaraThemeKey) => void;
  onEnter: () => void;
}

type CameraPresetKey = 'overview' | 'core' | 'rings' | 'horizon';

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { label: string; pos: [number, number, number]; target: [number, number, number]; explode: number }
> = {
  overview: { label: 'نظرة شاملة', pos: [0, 1.65, 8.6], target: [0, 0.12, 0], explode: 0 },
  core: { label: 'القلب البلوري', pos: [2.75, 0.95, 4.75], target: [0, 0.3, 0], explode: 0.42 },
  rings: { label: 'الأفلاك والمنارة', pos: [-4.1, 3.1, 6.4], target: [0, 0.08, 0], explode: 0.85 },
  horizon: { label: 'مدار المعرفة', pos: [0.55, -0.3, 9.6], target: [0, 0.45, 0], explode: 0.18 },
};

const ATMOSPHERE_THEMES: Record<
  ManaraThemeKey,
  {
    label: string;
    swatch: string;
    bg: string;
    crystal: string;
    emissive: string;
    rim: string;
    primaryRing: string;
    secondaryRing: string;
    beam: string;
    buttonClass: string;
  }
> = {
  royal: {
    label: 'كحلي ملكي',
    swatch: '#2563EB',
    bg: '#040C1E',
    crystal: '#7DD3FC',
    emissive: '#1D4ED8',
    rim: '#38BDF8',
    primaryRing: '#E0BA58',
    secondaryRing: '#2563EB',
    beam: '#3B82F6',
    buttonClass: 'bg-[#2563EB] hover:bg-[#1D4ED8]',
  },
  emerald: {
    label: 'زمردي',
    swatch: '#059669',
    bg: '#031510',
    crystal: '#6EE7B7',
    emissive: '#059669',
    rim: '#34D399',
    primaryRing: '#D4AF37',
    secondaryRing: '#059669',
    beam: '#10B981',
    buttonClass: 'bg-[#059669] hover:bg-[#047857]',
  },
  gold: {
    label: 'ذهبي فاخر',
    swatch: '#D4AF37',
    bg: '#0C0D14',
    crystal: '#FDE68A',
    emissive: '#B45309',
    rim: '#F5C85B',
    primaryRing: '#F5C85B',
    secondaryRing: '#64748B',
    beam: '#D4AF37',
    buttonClass: 'bg-[#B45309] hover:bg-[#92400E]',
  },
  violet: {
    label: 'كوني',
    swatch: '#7C3AED',
    bg: '#0A081E',
    crystal: '#C4B5FD',
    emissive: '#6D28D9',
    rim: '#A78BFA',
    primaryRing: '#E0BA58',
    secondaryRing: '#7C3AED',
    beam: '#8B5CF6',
    buttonClass: 'bg-[#6D28D9] hover:bg-[#5B21B6]',
  },
};

// Reusable math helpers outside the render loop (zero per-frame GC)
const _tmpVec = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpDummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _tmpBgColor = new THREE.Color();
const _tmpEmissiveColor = new THREE.Color();
const _tmpRimColor = new THREE.Color();
const _tmpPrimaryColor = new THREE.Color();
const _tmpSecondaryColor = new THREE.Color();
const _tmpCrystalColor = new THREE.Color();

function playCrystalChime(freq: number, enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.48, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.055, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.34);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    window.setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // ignore audio block
  }
}

function createEightPointStarShape(outerR: number, innerR: number): THREE.Shape {
  const shape = new THREE.Shape();
  const points = 16;
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createBookWingShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.48, 0.38, 1.2, 0.46, 1.72, 0.18);
  s.lineTo(1.86, 1.06);
  s.bezierCurveTo(1.26, 1.28, 0.54, 1.18, 0, 0.8);
  s.closePath();
  return s;
}

function createMonolithShape(): THREE.Shape {
  const s = new THREE.Shape();
  const w = 0.28;
  const h = 0.6;
  s.moveTo(-w * 0.72, -h);
  s.lineTo(w * 0.72, -h);
  s.lineTo(w, h * 0.74);
  s.lineTo(0, h);
  s.lineTo(-w, h * 0.74);
  s.closePath();
  return s;
}

function createStudioGridTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const bg = ctx.createRadialGradient(c, c, 24, c, c, c);
    bg.addColorStop(0, 'rgba(56, 189, 248, 0.3)');
    bg.addColorStop(0.38, 'rgba(37, 99, 235, 0.12)');
    bg.addColorStop(0.75, 'rgba(3, 11, 26, 0.02)');
    bg.addColorStop(1, 'rgba(3, 11, 26, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.lineWidth = 2;
    for (const r of [96, 172, 258, 344, 428, 480]) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp degree compass ticks
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const major = i % 6 === 0;
      const mid = i % 3 === 0;
      const r0 = major ? 96 : mid ? 320 : 412;
      const r1 = major ? 480 : mid ? 344 : 428;
      ctx.strokeStyle = major ? 'rgba(224, 186, 88, 0.28)' : 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createInnerDialTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.strokeStyle = 'rgba(224, 186, 88, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, 210, 0, Math.PI * 2);
    ctx.stroke();

    // Octagram geometric ornament
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.4)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI * 2 + (k * Math.PI) / 4;
        const x = c + Math.cos(a) * 192;
        const y = c + Math.sin(a) * 192;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createLightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.34)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(2, 8, 22, 0.78)');
    g.addColorStop(0.55, 'rgba(2, 8, 22, 0.28)');
    g.addColorStop(1, 'rgba(2, 8, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Manara3DIntro({
  platformName,
  ready,
  initialTheme = 'royal',
  onThemeChange,
  onEnter,
}: Manara3DIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPresetKey>('overview');
  const [themeKey, setThemeKey] = useState<ManaraThemeKey>(initialTheme);
  const [explodedView, setExplodedView] = useState(0);
  const [autoSpin, setAutoSpin] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [hudExpanded, setHudExpanded] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const presetRef = useRef<CameraPresetKey>('overview');
  const themeRef = useRef<ManaraThemeKey>(initialTheme);
  const explodeTargetRef = useRef(0);
  const autoSpinRef = useRef(true);
  const soundRef = useRef(true);
  const cameraTransitionActiveRef = useRef(false);
  const pulseImpulseRef = useRef(0);
  const shockwaveRef = useRef(0);

  const handleSelectPreset = (key: CameraPresetKey) => {
    setPreset(key);
    presetRef.current = key;
    explodeTargetRef.current = CAMERA_PRESETS[key].explode;
    setExplodedView(CAMERA_PRESETS[key].explode);
    cameraTransitionActiveRef.current = true;
    pulseImpulseRef.current = 0.72;
    shockwaveRef.current = 0.02;
    playCrystalChime(440, soundRef.current);
  };

  const handleSelectTheme = (key: ManaraThemeKey) => {
    setThemeKey(key);
    themeRef.current = key;
    pulseImpulseRef.current = 0.85;
    shockwaveRef.current = 0.02;
    onThemeChange?.(key);
    playCrystalChime(520, soundRef.current);
  };

  const handleExplodeChange = (val: number) => {
    setExplodedView(val);
    explodeTargetRef.current = val;
  };

  const toggleAutoSpin = () => {
    setAutoSpin((v) => {
      autoSpinRef.current = !v;
      return !v;
    });
  };

  const toggleSound = () => {
    setSoundOn((v) => {
      soundRef.current = !v;
      return !v;
    });
  };

  const triggerEnter = () => {
    if (!ready || leaving) return;
    setLeaving(true);
    pulseImpulseRef.current = 1.35;
    shockwaveRef.current = 0.02;
    playCrystalChime(660, soundRef.current);
    window.setTimeout(() => onEnter(), 420);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    const onContextRestored = () => {
      setWebglFallback(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const startTheme = ATMOSPHERE_THEMES[themeRef.current];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(startTheme.bg);
    scene.fog = new THREE.FogExp2(startTheme.bg, 0.038);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 90);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 4.0;
    controls.maxDistance = 13.5;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.68;
    controls.autoRotate = !isSoftwareGl && autoSpinRef.current;
    controls.autoRotateSpeed = 0.58;
    controls.target.set(...CAMERA_PRESETS.overview.target);

    const cancelAutoCam = () => {
      cameraTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', cancelAutoCam);

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemi = new THREE.HemisphereLight('#93C5FD', '#0F172A', 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF5E0', 2.6);
    keyLight.position.set(5.8, 8.6, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(startTheme.rim, 2.1);
    rimLight.position.set(-6.5, 4.0, -5.8);
    scene.add(rimLight);

    const corePointLight = new THREE.PointLight(startTheme.crystal, 5.2, 12, 1.65);
    corePointLight.position.set(0, 0.42, 0);
    scene.add(corePointLight);

    const accentGoldLight = new THREE.PointLight('#F5C85B', 2.5, 9, 2);
    accentGoldLight.position.set(2.6, -1.0, 2.3);
    scene.add(accentGoldLight);

    // Disposable resource collectors
    const disposablesGeo: THREE.BufferGeometry[] = [];
    const disposablesMat: THREE.Material[] = [];
    const disposablesTex: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposablesGeo.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposablesMat.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      disposablesTex.push(t);
      return t;
    };

    // PBR Materials
    const goldMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: startTheme.primaryRing,
        metalness: 0.96,
        roughness: 0.19,
        anisotropy: 0.78,
        clearcoat: 0.45,
      })
    );
    const cobaltMetalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: startTheme.secondaryRing,
        metalness: 0.86,
        roughness: 0.22,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
      })
    );
    const satinSlateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#172033',
        metalness: 0.36,
        roughness: 0.62,
      })
    );
    const titaniumMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#E2E8F0',
        metalness: 0.93,
        roughness: 0.2,
      })
    );
    const crystalCoreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: startTheme.crystal,
        emissive: startTheme.emissive,
        emissiveIntensity: 0.95,
        metalness: 0.18,
        roughness: 0.05,
        clearcoat: 1,
        ior: 1.82,
        thickness: 1.25,
        transmission: isSoftwareGl ? 0 : 0.75,
        transparent: true,
        opacity: isSoftwareGl ? 0.84 : 0.98,
      })
    );
    const ivoryPageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#E2E8F0',
        metalness: 0.08,
        roughness: 0.56,
      })
    );

    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // 1. Grounded Architectural Pedestal (LatheGeometry + Beveled 8-point rosette)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.y = -1.72;
    heroGroup.add(pedestalGroup);

    const plinthGeo = trackGeo(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.01, 0),
          new THREE.Vector2(2.1, 0),
          new THREE.Vector2(2.02, 0.14),
          new THREE.Vector2(1.62, 0.22),
          new THREE.Vector2(1.48, 0.38),
          new THREE.Vector2(1.06, 0.48),
          new THREE.Vector2(0.88, 0.62),
          new THREE.Vector2(0.01, 0.62),
        ],
        56
      )
    );
    const plinthMesh = new THREE.Mesh(plinthGeo, satinSlateMat);
    plinthMesh.castShadow = !isSoftwareGl;
    plinthMesh.receiveShadow = !isSoftwareGl;
    pedestalGroup.add(plinthMesh);

    const starGeo = trackGeo(
      new THREE.ExtrudeGeometry(createEightPointStarShape(1.68, 1.28), {
        depth: 0.13,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      })
    );
    starGeo.rotateX(-Math.PI / 2);
    const starMesh = new THREE.Mesh(starGeo, goldMat);
    starMesh.position.y = 0.24;
    starMesh.castShadow = !isSoftwareGl;
    pedestalGroup.add(starMesh);

    // Soft additive vertical light beam rising through the core
    const beamTex = trackTex(createLightBeamTexture());
    const beamMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: startTheme.beam,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const beamGeo = trackGeo(new THREE.CylinderGeometry(1.18, 0.46, 5.4, 32, 1, true));
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = 1.25;
    heroGroup.add(beamMesh);

    // 2. Sculpted Open Book Wings
    const bookGroup = new THREE.Group();
    bookGroup.position.y = -1.04;
    heroGroup.add(bookGroup);

    const wingGeo = trackGeo(
      new THREE.ExtrudeGeometry(createBookWingShape(), {
        depth: 0.085,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
      })
    );
    const rightWing = new THREE.Mesh(wingGeo, ivoryPageMat);
    rightWing.position.set(0.05, 0, -0.04);
    rightWing.rotation.y = -0.34;
    rightWing.rotation.z = -0.18;
    rightWing.castShadow = !isSoftwareGl;
    bookGroup.add(rightWing);

    const leftWing = new THREE.Mesh(wingGeo, ivoryPageMat);
    leftWing.scale.x = -1;
    leftWing.position.set(-0.05, 0, -0.04);
    leftWing.rotation.y = 0.34;
    leftWing.rotation.z = 0.18;
    leftWing.castShadow = !isSoftwareGl;
    bookGroup.add(leftWing);

    const spineGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 0.96, 20));
    const spineMesh = new THREE.Mesh(spineGeo, cobaltMetalMat);
    spineMesh.position.y = 0.36;
    bookGroup.add(spineMesh);

    // 3. Luminous Crystal Core, Inner Kernel, Meridian Sphere & Geodesic Cage
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.42;
    heroGroup.add(coreGroup);

    const crystalGeo = trackGeo(new THREE.OctahedronGeometry(0.88, 0));
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalCoreMat);
    coreGroup.add(crystalMesh);

    const innerKernelGeo = trackGeo(new THREE.OctahedronGeometry(0.4, 1));
    const innerKernelMat = trackMat(new THREE.MeshBasicMaterial({ color: '#F0F9FF' }));
    const innerKernel = new THREE.Mesh(innerKernelGeo, innerKernelMat);
    coreGroup.add(innerKernel);

    const cageEdgesGeo = trackGeo(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.22, 0)));
    const cageLinesMat = trackMat(
      new THREE.LineBasicMaterial({ color: startTheme.rim, transparent: true, opacity: 0.68 })
    );
    const cageLines = new THREE.LineSegments(cageEdgesGeo, cageLinesMat);
    coreGroup.add(cageLines);

    // Celestial Meridian Arcs around crystal
    const meridianGroup = new THREE.Group();
    const meridianGeo = trackGeo(new THREE.TorusGeometry(1.36, 0.015, 12, 72));
    const meridianA = new THREE.Mesh(meridianGeo, goldMat);
    const meridianB = new THREE.Mesh(meridianGeo, titaniumMat);
    meridianB.rotation.y = Math.PI / 2;
    meridianGroup.add(meridianA, meridianB);
    coreGroup.add(meridianGroup);

    // 4. Triple Gyroscopic Astrolabe Rings + Precision Rivets
    const ringsGroup = new THREE.Group();
    ringsGroup.position.y = 0.42;
    heroGroup.add(ringsGroup);

    const ringOuterGeo = trackGeo(new THREE.TorusGeometry(2.24, 0.052, 22, 108));
    const ringOuter = new THREE.Mesh(ringOuterGeo, goldMat);
    ringOuter.rotation.x = Math.PI * 0.36;
    ringsGroup.add(ringOuter);

    const ringMidGeo = trackGeo(new THREE.TorusGeometry(1.86, 0.058, 20, 96));
    const ringMid = new THREE.Mesh(ringMidGeo, cobaltMetalMat);
    ringMid.rotation.y = Math.PI * 0.28;
    ringMid.rotation.x = Math.PI * 0.56;
    ringsGroup.add(ringMid);

    const ringInnerGeo = trackGeo(new THREE.TorusGeometry(1.52, 0.034, 16, 80));
    const ringInner = new THREE.Mesh(ringInnerGeo, titaniumMat);
    ringInner.rotation.z = Math.PI * 0.22;
    ringsGroup.add(ringInner);

    const rivetGeo = trackGeo(new THREE.SphereGeometry(0.072, 14, 14));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rivet = new THREE.Mesh(rivetGeo, titaniumMat);
      rivet.position.set(Math.cos(a) * 2.24, Math.sin(a) * 2.24, 0);
      ringOuter.add(rivet);
    }

    // 5. Four Orbiting Pillar Monoliths with Glowing Cap Rings
    const monolithGroup = new THREE.Group();
    monolithGroup.position.y = 0.42;
    heroGroup.add(monolithGroup);

    const monolithGeo = trackGeo(
      new THREE.ExtrudeGeometry(createMonolithShape(), {
        depth: 0.13,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      })
    );
    monolithGeo.center();

    const capRingGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.022, 10, 32));
    const beaconGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));

    const pillarColors = ['#10B981', '#2563EB', '#38BDF8', '#E0BA58'];
    const monolithNodes: Array<{ pivot: THREE.Group; baseAngle: number; cap: THREE.Mesh; beacon: THREE.Mesh }> = [];
    pillarColors.forEach((col, i) => {
      const pivot = new THREE.Group();
      const mMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#0F1F3D',
          emissive: col,
          emissiveIntensity: 0.65,
          metalness: 0.74,
          roughness: 0.2,
          clearcoat: 0.9,
        })
      );
      const body = new THREE.Mesh(monolithGeo, mMat);
      const cap = new THREE.Mesh(capRingGeo, goldMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.y = -0.68;
      const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: col }));
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = 0.82;
      pivot.add(body, cap, beacon);
      const baseAngle = (i / pillarColors.length) * Math.PI * 2;
      monolithGroup.add(pivot);
      monolithNodes.push({ pivot, baseAngle, cap, beacon });
    });

    // Expanding Click Shockwave Ring
    const shockGeo = trackGeo(new THREE.TorusGeometry(1.0, 0.032, 12, 72));
    const shockMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: startTheme.rim,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const shockRing = new THREE.Mesh(shockGeo, shockMat);
    shockRing.rotation.x = Math.PI / 2;
    shockRing.position.y = 0.42;
    heroGroup.add(shockRing);

    // 6. Dual Ground Studio Compass Discs + Contact Shadow
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const gridTex = trackTex(createStudioGridTexture(maxAniso));
    const gridMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: gridTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const gridPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(15.5, 15.5)), gridMat);
    gridPlane.rotation.x = -Math.PI / 2;
    gridPlane.position.y = -2.36;
    scene.add(gridPlane);

    const innerDialTex = trackTex(createInnerDialTexture(maxAniso));
    const innerDialMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: innerDialTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const innerDialPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.2, 7.2)), innerDialMat);
    innerDialPlane.rotation.x = -Math.PI / 2;
    innerDialPlane.position.y = -2.33;
    scene.add(innerDialPlane);

    const shadowTex = trackTex(createContactShadowTexture());
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
      })
    );
    const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.4, 5.4)), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.78;
    scene.add(shadowPlane);

    // 7. Instanced Starfield & Knowledge Constellation
    const moteCount = 200;
    const moteGeo = trackGeo(new THREE.OctahedronGeometry(0.048, 0));
    const moteMat = trackMat(new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.85 }));
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const motePalette = ['#60A5FA', '#38BDF8', '#93C5FD', '#E0BA58', '#34D399', '#C4B5FD'];
    for (let i = 0; i < moteCount; i++) {
      const r = 3.6 + ((i * 73) % 100) * 0.095;
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const y = (((i * 29) % 100) / 100 - 0.45) * 7.2;
      const scale = 0.4 + (((i * 41) % 100) / 100) * 1.25;
      _tmpDummy.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
      _tmpDummy.scale.setScalar(scale);
      _tmpDummy.rotation.set(i * 0.4, i * 0.2, 0);
      _tmpDummy.updateMatrix();
      motes.setMatrixAt(i, _tmpDummy.matrix);
      _tmpColor.set(motePalette[i % motePalette.length]);
      motes.setColorAt(i, _tmpColor);
    }
    motes.instanceMatrix.needsUpdate = true;
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    motes.computeBoundingSphere();
    scene.add(motes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const onCanvasClick = () => {
      pulseImpulseRef.current = Math.min(1.5, pulseImpulseRef.current + 0.85);
      shockwaveRef.current = 0.02;
      playCrystalChime(587, soundRef.current);
    };
    container.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onCanvasClick);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    let currentExplode = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Sync auto-rotate setting smoothly
      controls.autoRotate = !isSoftwareGl && autoSpinRef.current;

      // Smoothly lerp atmosphere theme palette
      const tCfg = ATMOSPHERE_THEMES[themeRef.current];
      const lerpAlpha = 1 - Math.exp(-3.4 * dt);
      _tmpBgColor.set(tCfg.bg);
      _tmpCrystalColor.set(tCfg.crystal);
      _tmpEmissiveColor.set(tCfg.emissive);
      _tmpRimColor.set(tCfg.rim);
      _tmpPrimaryColor.set(tCfg.primaryRing);
      _tmpSecondaryColor.set(tCfg.secondaryRing);
      if (scene.background instanceof THREE.Color) scene.background.lerp(_tmpBgColor, lerpAlpha);
      if (scene.fog instanceof THREE.FogExp2) scene.fog.color.lerp(_tmpBgColor, lerpAlpha);
      crystalCoreMat.color.lerp(_tmpCrystalColor, lerpAlpha);
      crystalCoreMat.emissive.lerp(_tmpEmissiveColor, lerpAlpha);
      rimLight.color.lerp(_tmpRimColor, lerpAlpha);
      corePointLight.color.lerp(_tmpCrystalColor, lerpAlpha);
      cageLinesMat.color.lerp(_tmpRimColor, lerpAlpha);
      shockMat.color.lerp(_tmpRimColor, lerpAlpha);
      goldMat.color.lerp(_tmpPrimaryColor, lerpAlpha);
      cobaltMetalMat.color.lerp(_tmpSecondaryColor, lerpAlpha);
      beamMat.color.lerp(_tmpSecondaryColor, lerpAlpha);

      // Damped exploded separation & energy impulse decay
      currentExplode = THREE.MathUtils.damp(currentExplode, explodeTargetRef.current, 4.2, dt);
      pulseImpulseRef.current = THREE.MathUtils.damp(pulseImpulseRef.current, 0, 3.0, dt);
      const pulse = pulseImpulseRef.current;

      // Expanding click shockwave animation
      if (shockwaveRef.current > 0) {
        shockwaveRef.current += dt * 1.45;
        const p = shockwaveRef.current;
        if (p >= 1) {
          shockwaveRef.current = 0;
          shockMat.opacity = 0;
        } else {
          shockRing.scale.setScalar(0.8 + p * 4.4);
          shockMat.opacity = (1 - p) * 0.72;
        }
      }

      // Animate core & celestial meridian sphere
      const floatY = Math.sin(elapsed * 1.3) * 0.13;
      coreGroup.position.y = 0.42 + floatY + currentExplode * 0.56;
      crystalMesh.rotation.y = elapsed * 0.68;
      crystalMesh.rotation.x = Math.sin(elapsed * 0.45) * 0.28;
      crystalMesh.scale.setScalar(1 + pulse * 0.18);
      innerKernel.rotation.y = -elapsed * 1.15;
      cageLines.rotation.y = -elapsed * 0.28;
      cageLines.rotation.z = elapsed * 0.18;
      cageLines.scale.setScalar(1 + currentExplode * 0.24 + pulse * 0.14);
      meridianGroup.rotation.y = elapsed * 0.35;
      meridianGroup.rotation.x = elapsed * 0.18;
      meridianGroup.scale.setScalar(1 + currentExplode * 0.18);

      corePointLight.intensity = 5.2 + pulse * 5.8;
      crystalCoreMat.emissiveIntensity = 0.95 + pulse * 1.15;
      beamMat.opacity = 0.22 + pulse * 0.22;

      // Triple gyroscopic rings
      ringsGroup.position.y = 0.42 + floatY * 0.6;
      ringOuter.scale.setScalar(1 + currentExplode * 0.3 + pulse * 0.12);
      ringMid.scale.setScalar(1 + currentExplode * 0.2 + pulse * 0.08);
      ringInner.scale.setScalar(1 + currentExplode * 0.12 + pulse * 0.06);
      ringOuter.rotation.z += dt * (0.28 + pulse * 0.85);
      ringMid.rotation.z -= dt * (0.4 + pulse * 0.9);
      ringMid.rotation.x = Math.PI * 0.56 + Math.sin(elapsed * 0.5) * 0.18;
      ringInner.rotation.y += dt * (0.54 + pulse * 1.15);

      // Book wings
      bookGroup.position.y = -1.04 - currentExplode * 0.2;
      const flap = Math.sin(elapsed * 1.1) * 0.055 + currentExplode * 0.14;
      rightWing.rotation.z = -0.18 - flap;
      leftWing.rotation.z = 0.18 + flap;

      pedestalGroup.position.y = -1.72 - currentExplode * 0.38;
      starMesh.rotation.y = elapsed * 0.15;
      innerDialPlane.rotation.z = elapsed * 0.09;
      gridPlane.rotation.z = -elapsed * 0.03;

      // Orbiting pillar satellites
      monolithGroup.position.y = 0.42 + floatY * 0.5;
      const orbitR = 3.1 + currentExplode * 0.92 + pulse * 0.35;
      for (let i = 0; i < monolithNodes.length; i++) {
        const node = monolithNodes[i];
        const a = node.baseAngle + elapsed * 0.26;
        const bob = Math.sin(elapsed * 1.6 + i * 1.55) * 0.22;
        node.pivot.position.set(Math.cos(a) * orbitR, bob, Math.sin(a) * orbitR);
        node.pivot.lookAt(0, bob * 0.5, 0);
        node.beacon.rotation.y = elapsed * 1.6;
        node.cap.rotation.z = elapsed * 0.8;
      }

      heroGroup.rotation.x = THREE.MathUtils.damp(heroGroup.rotation.x, pointerY * 0.065, 3.0, dt);
      heroGroup.rotation.z = THREE.MathUtils.damp(heroGroup.rotation.z, -pointerX * 0.055, 3.0, dt);

      motes.rotation.y = elapsed * 0.038;
      motes.rotation.x = Math.sin(elapsed * 0.12) * 0.04;

      // Smooth damped camera preset transitions
      if (cameraTransitionActiveRef.current) {
        const targetPreset = CAMERA_PRESETS[presetRef.current];
        _tmpVec.set(...targetPreset.pos);
        _tmpTarget.set(...targetPreset.target);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _tmpVec.x, 4.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _tmpVec.y, 4.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _tmpVec.z, 4.0, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _tmpTarget.x, 4.0, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _tmpTarget.y, 4.0, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _tmpTarget.z, 4.0, dt);
        if (camera.position.distanceTo(_tmpVec) < 0.04 && controls.target.distanceTo(_tmpTarget) < 0.04) {
          cameraTransitionActiveRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.removeEventListener('start', cancelAutoCam);
      controls.dispose();
      disposablesGeo.forEach((g) => g.dispose());
      disposablesMat.forEach((m) => m.dispose());
      disposablesTex.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const activeTheme = ATMOSPHERE_THEMES[themeKey];

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden bg-[#040C1E] text-white transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
        aria-label="مشهد ثلاثي الأبعاد تفاعلي لمنصة المنارة"
      />

      {webglFallback && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,_#12336B_0%,_#040C1E_70%)]">
          <div className="flex h-36 w-36 items-center justify-center rounded-3xl border border-sky-400/35 bg-[#081938] shadow-2xl">
            <Sparkles className="h-14 w-14 text-sky-400" />
          </div>
        </div>
      )}

      {/* Minimal Top Title Overlay (unobstructed center viewport) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center px-6 pt-6 sm:pt-7 text-center">
        <div className="flex items-center gap-2 text-xs font-semibold text-sky-200/90">
          <span>أكاديمية المنارة للتعليم الإلكتروني</span>
          <span aria-hidden="true">·</span>
          <span>الثانية باكالوريا</span>
        </div>
        <h1 className="mt-1.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
          {platformName}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-300/90">
          اسحب للتدوير أو انقر على المنارة لإطلاق موجة ضوئية تفاعلية
        </p>
      </div>

      {/* Unified Collapsible Bottom Control Dock (no backdrop-filter over WebGL) */}
      <div className="fixed bottom-4 sm:bottom-5 left-1/2 z-20 flex w-[min(960px,95vw)] -translate-x-1/2 flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setHudExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#061126]/92 px-3.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors"
        >
          {hudExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{hudExpanded ? 'إخفاء شريط التحكم' : 'إظهار شريط التحكم'}</span>
        </button>

        {hudExpanded && (
          <div className="w-full rounded-2xl border border-white/15 bg-[#061126]/94 px-4 py-3 shadow-2xl space-y-2.5">
            {/* Row 1: Camera Views + Theme Swatches + Enter CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Compass className="h-4 w-4 text-sky-400 ml-0.5 shrink-0" />
                {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectPreset(key)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      preset === key
                        ? `${activeTheme.buttonClass} text-white`
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {CAMERA_PRESETS[key].label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!ready || leaving}
                onClick={triggerEnter}
                className={`inline-flex items-center justify-center gap-2 rounded-xl disabled:bg-slate-700 disabled:text-slate-300 px-5 py-2 text-xs font-extrabold text-white transition-colors whitespace-nowrap shrink-0 ${activeTheme.buttonClass}`}
              >
                <span>{ready ? 'دخول إلى المنصة' : 'جاري التحقق من الجلسة...'}</span>
                {ready && <ArrowLeft className="h-3.5 w-3.5" />}
              </button>
            </div>

            {/* Row 2: Atmosphere Themes + Exploded Slider + Spin/Audio Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Palette className="h-3.5 w-3.5 text-slate-300 ml-0.5 shrink-0" />
                {(Object.keys(ATMOSPHERE_THEMES) as ManaraThemeKey[]).map((key) => {
                  const t = ATMOSPHERE_THEMES[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleSelectTheme(key)}
                      title={t.label}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                        themeKey === key
                          ? 'bg-white/18 text-white'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <span className="hidden sm:inline">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
                  <Layers className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                  <span className="whitespace-nowrap">تفكيك</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explodedView}
                    onChange={(e) => handleExplodeChange(Number(e.target.value))}
                    className="h-1.5 w-20 sm:w-24 accent-[#38BDF8] cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={toggleAutoSpin}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/8 hover:bg-white/14 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors"
                  title={autoSpin ? 'إيقاف الدوران التلقائي' : 'تشغيل الدوران التلقائي'}
                >
                  {autoSpin ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{autoSpin ? 'إيقاف' : 'تدوير'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleSound}
                  className="inline-flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/14 p-1.5 text-slate-200 transition-colors"
                  title={soundOn ? 'كتم الصوت' : 'تفعيل الصوت'}
                  aria-label={soundOn ? 'كتم الصوت' : 'تفعيل الصوت'}
                >
                  {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
