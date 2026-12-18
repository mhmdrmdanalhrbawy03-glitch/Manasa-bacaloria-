import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowLeft, ChevronDown, ChevronUp, Compass, Layers, Sparkles } from 'lucide-react';

interface Manara3DIntroProps {
  platformName: string;
  ready: boolean;
  onEnter: () => void;
}

type CameraPresetKey = 'overview' | 'core' | 'rings' | 'horizon';

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { label: string; pos: [number, number, number]; target: [number, number, number]; explode: number }
> = {
  overview: { label: 'نظرة شاملة', pos: [0, 1.55, 8.2], target: [0, 0.1, 0], explode: 0 },
  core: { label: 'القلب البلوري', pos: [2.8, 0.9, 4.9], target: [0, 0.25, 0], explode: 0.45 },
  rings: { label: 'الأفلاك والمنارة', pos: [-3.9, 2.9, 6.2], target: [0, 0.05, 0], explode: 0.85 },
  horizon: { label: 'مدار المعرفة', pos: [0.6, -0.35, 9.4], target: [0, 0.45, 0], explode: 0.2 },
};

// Reusable math helpers outside the render loop (zero per-frame GC)
const _tmpVec = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpDummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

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
  s.bezierCurveTo(0.45, 0.35, 1.15, 0.42, 1.65, 0.18);
  s.lineTo(1.78, 1.02);
  s.bezierCurveTo(1.22, 1.24, 0.52, 1.15, 0, 0.78);
  s.closePath();
  return s;
}

function createMonolithShape(): THREE.Shape {
  const s = new THREE.Shape();
  const w = 0.28;
  const h = 0.58;
  s.moveTo(-w * 0.75, -h);
  s.lineTo(w * 0.75, -h);
  s.lineTo(w, h * 0.72);
  s.lineTo(0, h);
  s.lineTo(-w, h * 0.72);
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
    const bg = ctx.createRadialGradient(c, c, 20, c, c, c);
    bg.addColorStop(0, 'rgba(37, 99, 235, 0.24)');
    bg.addColorStop(0.42, 'rgba(14, 116, 144, 0.08)');
    bg.addColorStop(0.8, 'rgba(3, 11, 26, 0.02)');
    bg.addColorStop(1, 'rgba(3, 11, 26, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(96, 165, 250, 0.28)';
    ctx.lineWidth = 2;
    for (const r of [110, 195, 285, 375, 455]) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(224, 186, 88, 0.2)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 110 : 355;
      const r1 = i % 3 === 0 ? 455 : 375;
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

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(2, 8, 22, 0.72)');
    g.addColorStop(0.55, 'rgba(2, 8, 22, 0.24)');
    g.addColorStop(1, 'rgba(2, 8, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Manara3DIntro({ platformName, ready, onEnter }: Manara3DIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPresetKey>('overview');
  const [explodedView, setExplodedView] = useState(0);
  const [hudExpanded, setHudExpanded] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const presetRef = useRef<CameraPresetKey>('overview');
  const explodeTargetRef = useRef(0);
  const cameraTransitionActiveRef = useRef(false);
  const pulseImpulseRef = useRef(0);

  const handleSelectPreset = (key: CameraPresetKey) => {
    setPreset(key);
    presetRef.current = key;
    explodeTargetRef.current = CAMERA_PRESETS[key].explode;
    setExplodedView(CAMERA_PRESETS[key].explode);
    cameraTransitionActiveRef.current = true;
    pulseImpulseRef.current = 0.65;
  };

  const handleExplodeChange = (val: number) => {
    setExplodedView(val);
    explodeTargetRef.current = val;
  };

  const triggerEnter = () => {
    if (!ready || leaving) return;
    setLeaving(true);
    pulseImpulseRef.current = 1.25;
    window.setTimeout(() => onEnter(), 420);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly by renderer string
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
    renderer.toneMappingExposure = 1.18;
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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040C1E');
    scene.fog = new THREE.FogExp2('#040C1E', 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 13;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.66;
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 0.55;
    controls.target.set(...CAMERA_PRESETS.overview.target);

    const cancelAutoCam = () => {
      cameraTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', cancelAutoCam);

    // 3-Point Warm/Cool Studio Lighting Rig (no flat ambient wash)
    const hemi = new THREE.HemisphereLight('#7DD3FC', '#0F172A', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF3DA', 2.4);
    keyLight.position.set(5.5, 8.2, 6.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 1.85);
    rimLight.position.set(-6.5, 3.8, -5.5);
    scene.add(rimLight);

    const corePointLight = new THREE.PointLight('#60A5FA', 4.5, 11, 1.7);
    corePointLight.position.set(0, 0.35, 0);
    scene.add(corePointLight);

    const accentGoldLight = new THREE.PointLight('#F5C85B', 2.2, 8, 2);
    accentGoldLight.position.set(2.4, -0.9, 2.2);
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

    // PBR Materials (varied roughness >= 0.25 & metalness across adjacent parts)
    const goldMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#E0BA58',
        metalness: 0.96,
        roughness: 0.2,
        anisotropy: 0.75,
        clearcoat: 0.4,
      })
    );
    const cobaltMetalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#2563EB',
        metalness: 0.85,
        roughness: 0.24,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
      })
    );
    const satinSlateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1E293B',
        metalness: 0.35,
        roughness: 0.62,
      })
    );
    const titaniumMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#CBD5E1',
        metalness: 0.92,
        roughness: 0.22,
      })
    );
    const crystalCoreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#7DD3FC',
        emissive: '#1D4ED8',
        emissiveIntensity: 0.85,
        metalness: 0.18,
        roughness: 0.06,
        clearcoat: 1,
        ior: 1.78,
        thickness: 1.2,
        transmission: isSoftwareGl ? 0 : 0.72,
        transparent: true,
        opacity: isSoftwareGl ? 0.82 : 0.98,
      })
    );
    const ivoryPageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#E2E8F0',
        metalness: 0.08,
        roughness: 0.58,
      })
    );

    // Master Composite Hero Group: The Manara 3D Emblem
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // 1. Grounded Architectural Pedestal (LatheGeometry + Extruded 8-point rosette)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.y = -1.65;
    heroGroup.add(pedestalGroup);

    const lathePts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(1.95, 0),
      new THREE.Vector2(1.88, 0.12),
      new THREE.Vector2(1.52, 0.19),
      new THREE.Vector2(1.42, 0.34),
      new THREE.Vector2(1.02, 0.44),
      new THREE.Vector2(0.86, 0.58),
      new THREE.Vector2(0.01, 0.58),
    ];
    const plinthGeo = trackGeo(new THREE.LatheGeometry(lathePts, 48));
    const plinthMesh = new THREE.Mesh(plinthGeo, satinSlateMat);
    plinthMesh.castShadow = !isSoftwareGl;
    plinthMesh.receiveShadow = !isSoftwareGl;
    pedestalGroup.add(plinthMesh);

    const starGeo = trackGeo(
      new THREE.ExtrudeGeometry(createEightPointStarShape(1.58, 1.22), {
        depth: 0.12,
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

    // 2. Sculpted Open Book Wings (Secondary academic silhouette)
    const bookGroup = new THREE.Group();
    bookGroup.position.y = -1.02;
    heroGroup.add(bookGroup);

    const wingGeo = trackGeo(
      new THREE.ExtrudeGeometry(createBookWingShape(), {
        depth: 0.08,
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

    const spineGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.92, 20));
    const spineMesh = new THREE.Mesh(spineGeo, cobaltMetalMat);
    spineMesh.position.y = 0.35;
    bookGroup.add(spineMesh);

    // 3. Luminous Crystal Core & Geodesic Cage
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.38;
    heroGroup.add(coreGroup);

    const crystalGeo = trackGeo(new THREE.OctahedronGeometry(0.84, 0));
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalCoreMat);
    coreGroup.add(crystalMesh);

    const innerKernelGeo = trackGeo(new THREE.OctahedronGeometry(0.38, 1));
    const innerKernelMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#E0F2FE',
      })
    );
    const innerKernel = new THREE.Mesh(innerKernelGeo, innerKernelMat);
    coreGroup.add(innerKernel);

    const cageEdgesGeo = trackGeo(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.16, 0)));
    const cageLinesMat = trackMat(
      new THREE.LineBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.65,
      })
    );
    const cageLines = new THREE.LineSegments(cageEdgesGeo, cageLinesMat);
    coreGroup.add(cageLines);

    // 4. Triple Gyroscopic Astrolabe Rings (Primary iconic motion)
    const ringsGroup = new THREE.Group();
    ringsGroup.position.y = 0.38;
    heroGroup.add(ringsGroup);

    const ringOuterGeo = trackGeo(new THREE.TorusGeometry(2.12, 0.045, 20, 96));
    const ringOuter = new THREE.Mesh(ringOuterGeo, goldMat);
    ringOuter.rotation.x = Math.PI * 0.36;
    ringsGroup.add(ringOuter);

    const ringMidGeo = trackGeo(new THREE.TorusGeometry(1.76, 0.055, 20, 88));
    const ringMid = new THREE.Mesh(ringMidGeo, cobaltMetalMat);
    ringMid.rotation.y = Math.PI * 0.28;
    ringMid.rotation.x = Math.PI * 0.56;
    ringsGroup.add(ringMid);

    const ringInnerGeo = trackGeo(new THREE.TorusGeometry(1.44, 0.032, 16, 72));
    const ringInner = new THREE.Mesh(ringInnerGeo, titaniumMat);
    ringInner.rotation.z = Math.PI * 0.22;
    ringsGroup.add(ringInner);

    // Small precision rivets around outer ring
    const rivetGeo = trackGeo(new THREE.SphereGeometry(0.068, 14, 14));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rivet = new THREE.Mesh(rivetGeo, titaniumMat);
      rivet.position.set(Math.cos(a) * 2.12, Math.sin(a) * 2.12, 0);
      ringOuter.add(rivet);
    }

    // 5. Four Floating Pillar Monoliths (Quran, Education, Library/Exams, Games/AI)
    const monolithGroup = new THREE.Group();
    monolithGroup.position.y = 0.38;
    heroGroup.add(monolithGroup);

    const monolithGeo = trackGeo(
      new THREE.ExtrudeGeometry(createMonolithShape(), {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      })
    );
    monolithGeo.center();

    const pillarColors = ['#10B981', '#2563EB', '#38BDF8', '#E0BA58'];
    const monolithNodes: Array<{ mesh: THREE.Mesh; baseAngle: number }> = [];
    pillarColors.forEach((col, i) => {
      const mMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#0F1F3D',
          emissive: col,
          emissiveIntensity: 0.55,
          metalness: 0.72,
          roughness: 0.22,
          clearcoat: 0.9,
        })
      );
      const m = new THREE.Mesh(monolithGeo, mMat);
      const baseAngle = (i / pillarColors.length) * Math.PI * 2;
      m.position.set(Math.cos(baseAngle) * 2.95, 0, Math.sin(baseAngle) * 2.95);
      m.lookAt(0, 0, 0);
      monolithGroup.add(m);
      monolithNodes.push({ mesh: m, baseAngle });
    });

    // 6. Ground Studio Grid Disc + Radial Contact Shadow (PolygonOffset-safe)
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
    const gridGeo = trackGeo(new THREE.PlaneGeometry(14, 14));
    const gridPlane = new THREE.Mesh(gridGeo, gridMat);
    gridPlane.rotation.x = -Math.PI / 2;
    gridPlane.position.y = -2.28;
    scene.add(gridPlane);

    const shadowTex = trackTex(createContactShadowTexture());
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(4.8, 4.8));
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.72;
    scene.add(shadowPlane);

    // 7. Instanced Knowledge Starfield / Constellation Motes
    const moteCount = 150;
    const moteGeo = trackGeo(new THREE.OctahedronGeometry(0.045, 0));
    const moteMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.82,
      })
    );
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const motePalette = ['#60A5FA', '#38BDF8', '#93C5FD', '#E0BA58', '#34D399'];
    const moteSeeds = Array.from({ length: moteCount }, (_, i) => {
      const r = 3.6 + ((i * 73) % 100) * 0.085;
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const y = (((i * 29) % 100) / 100 - 0.5) * 6.5;
      const scale = 0.45 + (((i * 41) % 100) / 100) * 1.15;
      _tmpDummy.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
      _tmpDummy.scale.setScalar(scale);
      _tmpDummy.rotation.set(i * 0.4, i * 0.2, 0);
      _tmpDummy.updateMatrix();
      motes.setMatrixAt(i, _tmpDummy.matrix);
      _tmpColor.set(motePalette[i % motePalette.length]);
      motes.setColorAt(i, _tmpColor);
      return { r, theta, y, scale, speed: 0.05 + (i % 7) * 0.015 };
    });
    motes.instanceMatrix.needsUpdate = true;
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    motes.computeBoundingSphere();
    scene.add(motes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax & click energy impulse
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

    // Smooth animation loop with software WebGL afterDraw pacing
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

      // Damped exploded separation & energy impulse decay
      currentExplode = THREE.MathUtils.damp(currentExplode, explodeTargetRef.current, 4.2, dt);
      pulseImpulseRef.current = THREE.MathUtils.damp(pulseImpulseRef.current, 0, 3.2, dt);
      const pulse = pulseImpulseRef.current;

      // Animate core & gyroscopic astrolabe rings
      const floatY = Math.sin(elapsed * 1.35) * 0.12;
      coreGroup.position.y = 0.38 + floatY + currentExplode * 0.52;
      crystalMesh.rotation.y = elapsed * 0.65;
      crystalMesh.rotation.x = Math.sin(elapsed * 0.45) * 0.28;
      crystalMesh.scale.setScalar(1 + pulse * 0.16);
      innerKernel.rotation.y = -elapsed * 1.1;
      cageLines.rotation.y = -elapsed * 0.28;
      cageLines.rotation.z = elapsed * 0.18;
      cageLines.scale.setScalar(1 + currentExplode * 0.22 + pulse * 0.12);

      corePointLight.intensity = 4.5 + pulse * 5.2;
      crystalCoreMat.emissiveIntensity = 0.85 + pulse * 1.1;

      ringsGroup.position.y = 0.38 + floatY * 0.65;
      const ringExpand = 1 + currentExplode * 0.28 + pulse * 0.1;
      ringOuter.scale.setScalar(ringExpand);
      ringMid.scale.setScalar(1 + currentExplode * 0.18 + pulse * 0.08);
      ringInner.scale.setScalar(1 + currentExplode * 0.1 + pulse * 0.06);

      ringOuter.rotation.z += dt * (0.28 + pulse * 0.8);
      ringMid.rotation.z -= dt * (0.38 + pulse * 0.9);
      ringMid.rotation.x = Math.PI * 0.56 + Math.sin(elapsed * 0.5) * 0.18;
      ringInner.rotation.y += dt * (0.52 + pulse * 1.1);

      // Book wings gently open/close
      bookGroup.position.y = -1.02 - currentExplode * 0.18;
      const flap = Math.sin(elapsed * 1.1) * 0.05 + currentExplode * 0.12;
      rightWing.rotation.z = -0.18 - flap;
      leftWing.rotation.z = 0.18 + flap;

      pedestalGroup.position.y = -1.65 - currentExplode * 0.38;
      starMesh.rotation.y = elapsed * 0.16;

      // Floating 4-pillar monoliths orbiting gracefully
      monolithGroup.position.y = 0.38 + floatY * 0.5;
      const orbitR = 2.95 + currentExplode * 0.85 + pulse * 0.35;
      for (let i = 0; i < monolithNodes.length; i++) {
        const node = monolithNodes[i];
        const a = node.baseAngle + elapsed * 0.24;
        const bob = Math.sin(elapsed * 1.6 + i * 1.55) * 0.18;
        node.mesh.position.set(Math.cos(a) * orbitR, bob, Math.sin(a) * orbitR);
        node.mesh.lookAt(0, bob * 0.5, 0);
      }

      // Subtle parallax tilt on hero assembly
      heroGroup.rotation.x = THREE.MathUtils.damp(heroGroup.rotation.x, pointerY * 0.06, 3.0, dt);
      heroGroup.rotation.z = THREE.MathUtils.damp(heroGroup.rotation.z, -pointerX * 0.05, 3.0, dt);

      // Orbit starfield gently
      motes.rotation.y = elapsed * 0.035;
      motes.rotation.x = Math.sin(elapsed * 0.12) * 0.04;
      void moteSeeds;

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

      {/* Graceful 2D Fallback if WebGL unavailable */}
      {webglFallback && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,_#12336B_0%,_#040C1E_70%)]">
          <div className="flex h-36 w-36 items-center justify-center rounded-3xl border border-sky-400/35 bg-[#081938] shadow-2xl">
            <Sparkles className="h-14 w-14 text-sky-400" />
          </div>
        </div>
      )}

      {/* Top Brand Title (minimal, unobstructed center) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center px-6 pt-7 text-center">
        <div className="flex items-center gap-2.5 text-xs font-semibold tracking-wide text-sky-300/90">
          <span>أكاديمية المنارة للتعليم الإلكتروني</span>
          <span aria-hidden="true">·</span>
          <span>الثانية باكالوريا</span>
        </div>
        <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
          {platformName}
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-slate-300/90">
          اسحب لتدوير المنارة ثلاثية الأبعاد أو انقر للتفاعل معها
        </p>
      </div>

      {/* Unified Collapsible Bottom Control Dock (no backdrop-filter over WebGL) */}
      <div className="fixed bottom-5 left-1/2 z-20 flex w-[min(900px,94vw)] -translate-x-1/2 flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setHudExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#061126]/90 px-3.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors"
        >
          {hudExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{hudExpanded ? 'إخفاء شريط التحكم' : 'إظهار شريط التحكم'}</span>
        </button>

        {hudExpanded && (
          <div className="w-full rounded-2xl border border-sky-400/20 bg-[#061126]/92 px-4 py-3.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Camera Preset Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Compass className="h-4 w-4 text-sky-400 ml-1 shrink-0" />
                {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectPreset(key)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      preset === key
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {CAMERA_PRESETS[key].label}
                  </button>
                ))}
              </div>

              {/* Exploded Orbit Slider */}
              <label className="flex items-center gap-2.5 text-[11px] font-medium text-slate-300">
                <Layers className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                <span className="whitespace-nowrap">تفكيك الطبقات</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explodedView}
                  onChange={(e) => handleExplodeChange(Number(e.target.value))}
                  className="h-1.5 w-24 sm:w-28 accent-[#2563EB] cursor-pointer"
                />
              </label>

              {/* Primary Enter CTA */}
              <button
                type="button"
                disabled={!ready || leaving}
                onClick={triggerEnter}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-700 disabled:text-slate-300 px-5 py-2.5 text-xs font-extrabold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>{ready ? 'دخول إلى المنصة' : 'جاري التحقق من الجلسة...'}</span>
                {ready && <ArrowLeft className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
