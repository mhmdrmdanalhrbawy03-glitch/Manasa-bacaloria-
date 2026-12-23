import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowLeft, Loader2, Sparkles } from 'lucide-react';

export type ManaraThemeKey = 'royal' | 'emerald' | 'gold' | 'violet';

interface Manara3DIntroProps {
  platformName: string;
  ready: boolean;
  initialTheme?: ManaraThemeKey;
  onThemeChange?: (theme: ManaraThemeKey) => void;
  onEnter: () => void;
}

const THEME_PALETTES: Record<
  ManaraThemeKey,
  {
    bg: string;
    skyA: string;
    skyB: string;
    auroraA: string;
    auroraB: string;
    waveLow: string;
    waveHigh: string;
    core: string;
    emissive: string;
    accent: string;
    buttonClass: string;
  }
> = {
  royal: {
    bg: '#030816',
    skyA: '#040B1F',
    skyB: '#0D265A',
    auroraA: '#0F766E',
    auroraB: '#38BDF8',
    waveLow: '#0A534D',
    waveHigh: '#BAE6FD',
    core: '#E0F2FE',
    emissive: '#0D655E',
    accent: '#7DD3FC',
    buttonClass: 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-[0_10px_35px_rgba(56,189,248,0.38)]',
  },
  emerald: {
    bg: '#02120E',
    skyA: '#031712',
    skyB: '#064E3B',
    auroraA: '#059669',
    auroraB: '#34D399',
    waveLow: '#047857',
    waveHigh: '#A7F3D0',
    core: '#ECFDF5',
    emissive: '#059669',
    accent: '#6EE7B7',
    buttonClass: 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_10px_35px_rgba(52,211,153,0.38)]',
  },
  gold: {
    bg: '#0B0B12',
    skyA: '#0D0C14',
    skyB: '#3A280B',
    auroraA: '#B45309',
    auroraB: '#FCD34D',
    waveLow: '#92400E',
    waveHigh: '#FEF3C7',
    core: '#FFFBEB',
    emissive: '#B45309',
    accent: '#F5C85B',
    buttonClass: 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_10px_35px_rgba(251,191,36,0.36)]',
  },
  violet: {
    bg: '#08051A',
    skyA: '#0B0721',
    skyB: '#2E1065',
    auroraA: '#7C3AED',
    auroraB: '#C084FC',
    waveLow: '#5B21B6',
    waveHigh: '#EDE9FE',
    core: '#F5F3FF',
    emissive: '#6D28D9',
    accent: '#C4B5FD',
    buttonClass: 'bg-violet-400 hover:bg-violet-300 text-slate-950 shadow-[0_10px_35px_rgba(167,139,250,0.38)]',
  },
};

function playSoftHarmonic(freq: number) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.38);
    window.setTimeout(() => ctx.close().catch(() => {}), 420);
  } catch {
    // ignore audio autoplay block
  }
}

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec3 uSkyA;
  uniform vec3 uSkyB;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 base = mix(uSkyA, uSkyB, smoothstep(0.15, 0.78, h));

    // Flowing aurora curtains responsive to cursor
    vec2 uv = vec2(atan(dir.z, dir.x) * 1.4, dir.y * 2.2) + uPointer * 0.14;
    float w1 = sin(uv.x * 2.4 + uTime * 0.22 + noise(uv * 2.0 + uTime * 0.08) * 3.1);
    float w2 = cos(uv.x * 1.7 - uTime * 0.16 + noise(uv * 1.6 - uTime * 0.06) * 2.7);
    float band1 = smoothstep(0.18, 0.92, w1 * 0.5 + 0.5) * smoothstep(-0.1, 0.35, dir.y) * (1.0 - smoothstep(0.32, 0.88, dir.y));
    float band2 = smoothstep(0.28, 0.95, w2 * 0.5 + 0.5) * smoothstep(-0.22, 0.22, dir.y) * (1.0 - smoothstep(0.22, 0.78, dir.y));

    vec3 glow = uAuroraA * band1 * 0.36 + uAuroraB * band2 * 0.28;
    float horizonBloom = pow(1.0 - abs(dir.y + 0.06), 4.0) * 0.24;
    vec3 color = base + glow + mix(uAuroraA, uAuroraB, 0.5) * horizonBloom;

    // Subtle deep-space vignette
    float vig = 1.0 - smoothstep(0.65, 1.25, length(uPointer - vec2(0.0)));
    color *= mix(0.95, 1.05, vig * 0.5);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const WAVE_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uPointerWorld;
  uniform vec2 uRippleOrigin;
  uniform float uRippleAge;
  uniform float uPixelRatio;
  attribute float aPhase;
  attribute float aSize;
  varying float vElevation;
  varying float vSpark;

  void main() {
    vec3 pos = position;

    // Silk-like layered harmonic waves
    float w1 = sin(pos.x * 0.34 + uTime * 0.68 + aPhase * 0.35) * 0.42;
    float w2 = cos(pos.z * 0.38 - uTime * 0.52) * 0.36;
    float w3 = sin((pos.x * 0.22 + pos.z * 0.26) + uTime * 0.42) * 0.28;
    float elev = w1 + w2 + w3;

    // Smooth interactive elevation around user pointer
    float distPtr = length(pos.xz - uPointerWorld);
    float ptrWave = exp(-distPtr * distPtr * 0.075) * (0.95 + 0.25 * sin(distPtr * 2.2 - uTime * 3.8));
    elev += ptrWave;

    // Click/tap radial energy ripple
    float rippleBoost = 0.0;
    if (uRippleAge > 0.0 && uRippleAge < 2.6) {
      float d = length(pos.xz - uRippleOrigin);
      float radius = uRippleAge * 8.2;
      float ring = exp(-pow(d - radius, 2.0) * 0.45) * (1.0 - uRippleAge / 2.6);
      elev += ring * 1.45;
      rippleBoost = ring;
    }

    pos.y += elev;
    vElevation = clamp((elev + 1.0) / 2.6, 0.0, 1.0);
    vSpark = clamp(rippleBoost * 1.2 + ptrWave * 0.5, 0.0, 1.0);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float depthScale = 22.0 / max(2.2, -mvPos.z);
    gl_PointSize = clamp((aSize + vSpark * 1.8) * depthScale * uPixelRatio, 1.2, 16.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WAVE_FRAGMENT_SHADER = `
  uniform vec3 uColorLow;
  uniform vec3 uColorHigh;
  varying float vElevation;
  varying float vSpark;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.04, d);
    alpha = pow(alpha, 1.55);
    vec3 col = mix(uColorLow, uColorHigh, smoothstep(0.15, 0.95, vElevation));
    col = mix(col, vec3(1.0), vSpark * 0.65);
    gl_FragColor = vec4(col, alpha * (0.45 + vElevation * 0.42 + vSpark * 0.35));
  }
`;

// Pre-allocated temp objects for zero-GC animation loop
const _tmpPointerTarget = new THREE.Vector2();
const _tmpRaycaster = new THREE.Raycaster();
const _tmpGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 2.15);
const _tmpHitPoint = new THREE.Vector3();

export default function Manara3DIntro({
  platformName,
  ready,
  initialTheme = 'royal',
  onEnter,
}: Manara3DIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<ManaraThemeKey>(initialTheme);
  themeRef.current = initialTheme;

  const [leaving, setLeaving] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);
  const rippleAgeRef = useRef(0);
  const rippleOriginRef = useRef(new THREE.Vector2(0, 0));
  const enterPulseRef = useRef(0);

  const activePalette = THEME_PALETTES[initialTheme] || THEME_PALETTES.royal;

  const handleEnter = () => {
    if (!ready || leaving) return;
    setLeaving(true);
    enterPulseRef.current = 1.0;
    rippleOriginRef.current.set(0, 0);
    rippleAgeRef.current = 0.01;
    playSoftHarmonic(523.25);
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
    const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    renderer.setSize(width, height);
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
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

    const palette = THEME_PALETTES[themeRef.current] || THEME_PALETTES.royal;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);
    scene.fog = new THREE.FogExp2(palette.bg, 0.032);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120);
    camera.position.set(0, 1.85, 11.2);
    camera.lookAt(0, 0.25, 0);

    // Subtle balanced lighting for the sculptural glass beacon
    const hemi = new THREE.HemisphereLight('#DBEAFE', '#0F172A', 1.1);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.4);
    keyLight.position.set(6, 7, 8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(palette.accent, 2.2);
    rimLight.position.set(-7, 3, -5);
    scene.add(rimLight);
    const coreLight = new THREE.PointLight(palette.auroraB, 6, 16, 1.6);
    coreLight.position.set(0, 1.15, 0);
    scene.add(coreLight);

    const disposablesGeo: THREE.BufferGeometry[] = [];
    const disposablesMat: THREE.Material[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposablesGeo.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposablesMat.push(m);
      return m;
    };

    // 1. Living Volumetric Aurora Sky Dome
    const skyUniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uSkyA: { value: new THREE.Color(palette.skyA) },
      uSkyB: { value: new THREE.Color(palette.skyB) },
      uAuroraA: { value: new THREE.Color(palette.auroraA) },
      uAuroraB: { value: new THREE.Color(palette.auroraB) },
    };
    const skyMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(52, 32, 24)), skyMat);
    scene.add(skyDome);

    // 2. Interactive Silk Particle Wave Ocean (3,200 glowing bokeh particles)
    const cols = 80;
    const rows = 40;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1) - 0.5;
        const v = r / (rows - 1) - 0.5;
        positions[idx * 3] = u * 34;
        positions[idx * 3 + 1] = -2.15;
        positions[idx * 3 + 2] = v * 22 - 1.5;
        phases[idx] = (u * 5.3 + v * 7.1) + Math.sin(idx * 0.19) * 1.4;
        sizes[idx] = 1.6 + ((idx * 37) % 100) / 100 * 1.9;
        idx++;
      }
    }
    const waveGeo = trackGeo(new THREE.BufferGeometry());
    waveGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    waveGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    waveGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const waveUniforms = {
      uTime: { value: 0 },
      uPointerWorld: { value: new THREE.Vector2(0, 0) },
      uRippleOrigin: { value: new THREE.Vector2(0, 0) },
      uRippleAge: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uColorLow: { value: new THREE.Color(palette.waveLow) },
      uColorHigh: { value: new THREE.Color(palette.waveHigh) },
    };
    const waveMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: waveUniforms,
        vertexShader: WAVE_VERTEX_SHADER,
        fragmentShader: WAVE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const wavePoints = new THREE.Points(waveGeo, waveMat);
    wavePoints.frustumCulled = false;
    scene.add(wavePoints);

    // 3. Distant Floating Star Dust (clean ambient depth)
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = ((i * 137.508) % 360) * (Math.PI / 180);
      const r = 10 + ((i * 61) % 100) * 0.24;
      starPos[i * 3] = Math.cos(theta) * r;
      starPos[i * 3 + 1] = -1.5 + (((i * 29) % 100) / 100) * 12;
      starPos[i * 3 + 2] = Math.sin(theta) * r - 4;
    }
    const starGeo = trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = trackMat(
      new THREE.PointsMaterial({
        color: '#E0F2FE',
        size: 0.085,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // 4. Minimalist Kinetic Light Beacon (Sleek Sculptural Core + 3 Nested Ribbon Arcs)
    const sculpture = new THREE.Group();
    sculpture.position.set(0, 1.35, -1.6);
    scene.add(sculpture);

    const glassCoreMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: palette.core,
        emissive: palette.emissive,
        emissiveIntensity: 0.72,
        metalness: 0.12,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0.85,
        iridescenceIOR: 1.4,
        ior: 1.6,
        thickness: 1.4,
        transmission: isSoftwareGl ? 0 : 0.72,
        transparent: true,
        opacity: isSoftwareGl ? 0.82 : 0.96,
      })
    );
    const coreMesh = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.92, 4)), glassCoreMat);
    sculpture.add(coreMesh);

    const innerGlowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.accent,
        transparent: true,
        opacity: 0.48,
      })
    );
    const innerGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 24, 24)), innerGlowMat);
    sculpture.add(innerGlow);

    const ribbonMatA = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: palette.accent,
        emissive: palette.emissive,
        emissiveIntensity: 0.55,
        metalness: 0.88,
        roughness: 0.18,
        clearcoat: 0.8,
      })
    );
    const ribbonMatB = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#F8FAFC',
        metalness: 0.92,
        roughness: 0.16,
      })
    );

    const arcA = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.78, 0.022, 16, 128)), ribbonMatA);
    arcA.rotation.x = Math.PI * 0.36;
    sculpture.add(arcA);

    const arcB = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.26, 0.014, 16, 128)), ribbonMatB);
    arcB.rotation.x = Math.PI * 0.62;
    arcB.rotation.y = Math.PI * 0.25;
    sculpture.add(arcB);

    const arcC = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.74, 0.01, 12, 128)), ribbonMatA);
    arcC.rotation.x = Math.PI * 0.48;
    arcC.rotation.z = Math.PI * 0.18;
    sculpture.add(arcC);

    // Soft halo ring that pulses on click/tap
    const pulseRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.waveHigh,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const pulseRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.15, 0.025, 10, 96)), pulseRingMat);
    pulseRing.rotation.x = Math.PI / 2;
    sculpture.add(pulseRing);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Automatic Pointer / Touch / Ripple Reactivity
    let targetNdcX = 0;
    let targetNdcY = 0;
    let smoothNdcX = 0;
    let smoothNdcY = 0;
    const pointerWorldSmooth = new THREE.Vector2(0, 0);

    const updatePointerFromClient = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetNdcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      targetNdcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      _tmpPointerTarget.set(targetNdcX, targetNdcY);
      _tmpRaycaster.setFromCamera(_tmpPointerTarget, camera);
      if (_tmpRaycaster.ray.intersectPlane(_tmpGroundPlane, _tmpHitPoint)) {
        pointerWorldSmooth.x = THREE.MathUtils.clamp(_tmpHitPoint.x, -16, 16);
        pointerWorldSmooth.y = THREE.MathUtils.clamp(_tmpHitPoint.z, -12, 10);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerFromClient(e.clientX, e.clientY);
    };

    const onStageInteract = (e: PointerEvent) => {
      updatePointerFromClient(e.clientX, e.clientY);
      rippleOriginRef.current.copy(pointerWorldSmooth);
      rippleAgeRef.current = 0.01;
      enterPulseRef.current = Math.min(1.2, enterPulseRef.current + 0.65);
      playSoftHarmonic(440);
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerdown', onStageInteract, { passive: true });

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

      // Silky exponential pointer damping
      smoothNdcX = THREE.MathUtils.damp(smoothNdcX, targetNdcX, 3.2, dt);
      smoothNdcY = THREE.MathUtils.damp(smoothNdcY, targetNdcY, 3.2, dt);

      // Update GLSL shaders
      skyUniforms.uTime.value = elapsed;
      skyUniforms.uPointer.value.set(smoothNdcX, smoothNdcY);

      waveUniforms.uTime.value = elapsed;
      waveUniforms.uPointerWorld.value.lerp(pointerWorldSmooth, 1 - Math.exp(-5.0 * dt));

      if (rippleAgeRef.current > 0) {
        rippleAgeRef.current += dt;
        if (rippleAgeRef.current > 2.65) {
          rippleAgeRef.current = 0;
        }
      }
      waveUniforms.uRippleOrigin.value.copy(rippleOriginRef.current);
      waveUniforms.uRippleAge.value = rippleAgeRef.current;

      // Automatic energy pulse decay
      enterPulseRef.current = THREE.MathUtils.damp(enterPulseRef.current, 0, 2.8, dt);
      const pulse = enterPulseRef.current;

      // Graceful breathing sculpture animation
      sculpture.position.y = 1.35 + Math.sin(elapsed * 0.9) * 0.22;
      sculpture.rotation.y = elapsed * 0.14 + smoothNdcX * 0.35;
      sculpture.rotation.x = smoothNdcY * -0.18;
      coreMesh.scale.setScalar(1 + Math.sin(elapsed * 1.4) * 0.03 + pulse * 0.12);
      innerGlow.scale.setScalar(0.92 + Math.sin(elapsed * 2.1) * 0.08 + pulse * 0.3);
      glassCoreMat.emissiveIntensity = 0.72 + pulse * 0.85;
      coreLight.intensity = 6.0 + pulse * 5.0;

      arcA.rotation.z = elapsed * 0.32;
      arcB.rotation.z = -elapsed * 0.22;
      arcC.rotation.y = elapsed * 0.18;

      if (pulse > 0.02) {
        pulseRing.scale.setScalar(1.0 + (1.0 - Math.min(1, pulse)) * 3.8);
        pulseRingMat.opacity = Math.min(0.65, pulse * 0.65);
      } else {
        pulseRingMat.opacity = 0;
      }

      // Gentle ambient star rotation
      starField.rotation.y = elapsed * 0.025;

      // Automatic cinematic breathing camera glide + cursor parallax
      const autoCamX = Math.sin(elapsed * 0.22) * 1.1;
      const autoCamY = 1.85 + Math.cos(elapsed * 0.18) * 0.28;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, autoCamX + smoothNdcX * 1.25, 2.6, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, autoCamY + smoothNdcY * 0.65, 2.6, dt);
      camera.lookAt(0, 0.35, -1.2);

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
      renderer.domElement.removeEventListener('pointerdown', onStageInteract);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposablesGeo.forEach((g) => g.dispose());
      disposablesMat.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden bg-[#030816] text-white transition-opacity duration-500 ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-Viewport Automatic Interactive 3D Canvas */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full cursor-pointer"
        aria-label="خلفية ثلاثية الأبعاد تفاعلية لمنصة المنارة"
      />

      {webglFallback && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_50%_35%,_#123B7A_0%,_#030816_72%)]">
          <Sparkles className="h-16 w-16 text-sky-400/80" />
        </div>
      )}

      {/* Clean Minimal Centered Typography & Single Entry CTA (NO Control Bar!) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-end pb-14 sm:pb-20 px-6 text-center">
        <div className="max-w-xl flex flex-col items-center gap-3.5">
          <span className="text-xs sm:text-sm font-semibold tracking-wide text-sky-200/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
            أكاديمية المنارة للتعليم الإلكتروني · الثانية باكالوريا
          </span>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.75)] [text-wrap:balance]">
            {platformName}
          </h1>

          <div className="pt-2 pointer-events-auto">
            <button
              type="button"
              disabled={!ready || leaving}
              onClick={handleEnter}
              className={`inline-flex items-center justify-center gap-2.5 rounded-2xl px-8 py-3.5 text-sm sm:text-base font-extrabold transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] disabled:bg-slate-700 disabled:text-slate-300 disabled:shadow-none cursor-pointer ${activePalette.buttonClass}`}
            >
              {ready ? (
                <>
                  <span>دخول إلى المنصة</span>
                  <ArrowLeft className="h-4 w-4" />
                </>
              ) : (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>جاري تجهيز المنصة...</span>
                </>
              )}
            </button>
          </div>

          <p className="text-[11px] sm:text-xs text-slate-300/75 drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
            حرّك المؤشر أو انقر في أي مكان للتفاعل مع الموجة الضوئية
          </p>
        </div>
      </div>
    </div>
  );
}
