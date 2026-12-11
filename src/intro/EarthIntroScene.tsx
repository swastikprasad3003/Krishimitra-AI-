import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import hubData from './data/networkNodes.json';
import {
  DEFAULT_VIEW,
  facingRotation,
  haversineKm,
  hashString,
  latLonToXYZ,
  mulberry32,
  smoothstep,
  type LatLon,
  type RouteSegment,
} from './geo';

export type Quality = 'low' | 'high';

interface EarthIntroSceneProps {
  /** Damped 0–1 scroll progress, read every frame (never via React state). */
  progressRef: MutableRefObject<number>;
  routeSegments: RouteSegment[];
  /** Where the user is, so the revolution resolves facing them. */
  userLocation: LatLon | null;
  quality: Quality;
  onReady: () => void;
  onFail: () => void;
}

interface Hub {
  id: string;
  name: string;
  kind: 'city' | 'ixp' | 'cable';
  region: string;
  lat: number;
  lon: number;
}

const HUBS = (hubData.nodes as Hub[]).filter((hub) => hub.lat != null && hub.lon != null);
const TWO_PI = Math.PI * 2;
const SEGMENTS_PER_ARC = 48;
const VERTICES_PER_ARC = SEGMENTS_PER_ARC * 2;

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D waterMap;
  uniform sampler2D bumpMap;
  uniform vec3 sunDirection;
  uniform float hasNight;
  uniform float hasWater;
  uniform float hasBump;
  uniform float bumpScale;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 sun = normalize(sunDirection);

    // Bump: derive a slope from the height map and tilt the normal with it.
    if (hasBump > 0.5) {
      float texel = 1.0 / 2048.0;
      float height = texture2D(bumpMap, vUv).r;
      float heightX = texture2D(bumpMap, vUv + vec2(texel, 0.0)).r;
      float heightY = texture2D(bumpMap, vUv + vec2(0.0, texel)).r;
      vec3 tangent = normalize(cross(vec3(0.0, 1.0, 0.0), normal) + vec3(1e-5));
      vec3 bitangent = normalize(cross(normal, tangent));
      normal = normalize(
        normal + tangent * (height - heightX) * bumpScale + bitangent * (height - heightY) * bumpScale
      );
    }

    float ndl = dot(normal, sun);
    float daylight = smoothstep(-0.12, 0.34, ndl);
    float diffuse = clamp(ndl, 0.0, 1.0);

    vec3 dayColor = texture2D(dayMap, vUv).rgb;
    vec3 nightColor = hasNight > 0.5 ? texture2D(nightMap, vUv).rgb : vec3(0.0);

    vec3 lit = dayColor * (0.18 + 1.05 * diffuse);
    vec3 darkness = dayColor * 0.05 + nightColor * vec3(1.55, 1.28, 0.86);
    vec3 color = mix(darkness, lit, daylight);

    if (hasWater > 0.5) {
      float water = texture2D(waterMap, vUv).r;
      vec3 waterViewDir = normalize(cameraPosition - vWorldPosition);
      vec3 halfVector = normalize(sun + waterViewDir);
      float specular = pow(max(dot(normalize(vWorldNormal), halfVector), 0.0), 46.0);
      color += vec3(0.55, 0.72, 0.9) * specular * water * daylight * 0.55;
    }

    // Limb darkening keeps the disc from looking like a flat sticker.
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float limb = max(dot(normalize(vWorldNormal), viewDir), 0.0);
    color *= 0.72 + 0.28 * pow(limb, 0.55);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float fresnel = pow(clamp(1.0 - abs(dot(normalize(vWorldNormal), viewDir)), 0.0, 1.0), 2.6);
    gl_FragColor = vec4(vec3(0.26, 0.6, 1.0), fresnel * 0.9);
  }
`;

function loadTexture(
  loader: THREE.TextureLoader,
  url: string,
  srgb: boolean,
): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (texture) => {
        texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        resolve(texture);
      },
      undefined,
      () => resolve(null),
    );
  });
}

function arcPoints(from: LatLon, to: LatLon, segments = SEGMENTS_PER_ARC): Float32Array {
  const start = latLonToXYZ(from.lat, from.lon, 1.012);
  const end = latLonToXYZ(to.lat, to.lon, 1.012);
  const vStart = new THREE.Vector3(...start);
  const vEnd = new THREE.Vector3(...end);
  const angle = vStart.angleTo(vEnd);
  const lift = 1 + Math.min(0.32, angle * 0.22);
  const mid = vStart.clone().add(vEnd).multiplyScalar(0.5).normalize().multiplyScalar(lift);
  const curve = new THREE.QuadraticBezierCurve3(vStart, mid, vEnd);
  const points = curve.getPoints(segments);

  const out = new Float32Array(points.length * 3);
  points.forEach((point, index) => {
    out[index * 3] = point.x;
    out[index * 3 + 1] = point.y;
    out[index * 3 + 2] = point.z;
  });
  return out;
}

function buildIllustrativeArcs(maxArcs: number): { samples: Float32Array[]; positions: Float32Array } {
  const random = mulberry32(0x5eed1a7);
  const samples: Float32Array[] = [];
  const seen = new Set<string>();

  // Long-haul pairs first (they read best on a globe), then regional ones.
  let guard = 0;
  while (samples.length < maxArcs && guard < maxArcs * 40) {
    guard += 1;
    const a = HUBS[Math.floor(random() * HUBS.length)];
    const b = HUBS[Math.floor(random() * HUBS.length)];
    if (!a || !b || a.id === b.id) continue;
    const key = [a.id, b.id].sort().join('|');
    if (seen.has(key)) continue;
    const distance = haversineKm(a, b);
    if (distance < 900) continue;
    const wantLongHaul = samples.length < maxArcs * 0.65;
    if (wantLongHaul && distance < 4200) continue;
    seen.add(key);
    samples.push(arcPoints(a, b, SEGMENTS_PER_ARC));
  }

  const positions = new Float32Array(samples.length * VERTICES_PER_ARC * 3);
  samples.forEach((sample, arcIndex) => {
    const base = arcIndex * VERTICES_PER_ARC * 3;
    for (let i = 0; i < SEGMENTS_PER_ARC; i += 1) {
      const p0 = i * 3;
      const p1 = (i + 1) * 3;
      const offset = base + i * 6;
      positions[offset] = sample[p0];
      positions[offset + 1] = sample[p0 + 1];
      positions[offset + 2] = sample[p0 + 2];
      positions[offset + 3] = sample[p1];
      positions[offset + 4] = sample[p1 + 1];
      positions[offset + 5] = sample[p1 + 2];
    }
  });

  return { samples, positions };
}

export default function EarthIntroScene({
  progressRef,
  routeSegments,
  userLocation,
  quality,
  onReady,
  onFail,
}: EarthIntroSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const routeRef = useRef<RouteSegment[]>(routeSegments);
  routeRef.current = routeSegments;
  const locationRef = useRef<LatLon | null>(userLocation);
  locationRef.current = userLocation;

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality === 'high',
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onFailRef.current();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
    camera.position.set(0, 0.18, 3.5);

    const root = new THREE.Group();
    scene.add(root);

    const tiltGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    root.add(tiltGroup);
    tiltGroup.add(spinGroup);

    const disposables: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // ---------------------------------------------------------------- lights
    const sunDirection = new THREE.Vector3(-0.78, 0.42, 0.86).normalize();
    const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.1);
    sunLight.position.copy(sunDirection.clone().multiplyScalar(10));
    scene.add(sunLight);
    scene.add(new THREE.AmbientLight(0x1d2c44, 0.9));

    // ------------------------------------------------------------- starfield
    const starCount = quality === 'high' ? 2400 : 900;
    const starPositions = new Float32Array(starCount * 3);
    const starRandom = mulberry32(0x51a2b3);
    for (let i = 0; i < starCount; i += 1) {
      const radius = 22 + starRandom() * 34;
      const theta = starRandom() * Math.PI * 2;
      const phi = Math.acos(2 * starRandom() - 1);
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi);
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const starGeometry = track(new THREE.BufferGeometry());
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = track(
      new THREE.PointsMaterial({
        color: 0xbfd7ff,
        size: 0.075,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // ------------------------------------------------------------ atmosphere
    const atmosphereGeometry = track(new THREE.SphereGeometry(1.085, 64, 48));
    const atmosphereMaterial = track(
      new THREE.ShaderMaterial({
        vertexShader: ATMOSPHERE_VERTEX,
        fragmentShader: ATMOSPHERE_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const atmosphere = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
    root.add(atmosphere);

    // ------------------------------------------------------------- intended arks
    const maxArcs = quality === 'high' ? 400 : 150;
    const { samples: arcSamples, positions: arcPositions } = buildIllustrativeArcs(maxArcs);

    const arcGeometry = track(new THREE.BufferGeometry());
    arcGeometry.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    arcGeometry.setDrawRange(0, 0);
    const arcMaterial = track(
      new THREE.LineBasicMaterial({
        color: 0x3ec8f0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const arcMesh = new THREE.LineSegments(arcGeometry, arcMaterial);
    spinGroup.add(arcMesh);

    // --------------------------------------------------------------- pulses
    const pulseCount = quality === 'high' ? 110 : 42;
    const pulseArcs = Math.min(pulseCount, arcSamples.length);
    const pulsePositions = new Float32Array(pulseArcs * 3);
    const pulseGeometry = track(new THREE.BufferGeometry());
    pulseGeometry.setAttribute('position', new THREE.BufferAttribute(pulsePositions, 3));
    const pulseMaterial = track(
      new THREE.PointsMaterial({
        color: 0xc8f6ff,
        size: 0.018,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const pulses = new THREE.Points(pulseGeometry, pulseMaterial);
    spinGroup.add(pulses);
    const pulseOffsets = Array.from({ length: pulseArcs }, (_, index) => (index * 0.37) % 1);

    // -------------------------------------------------------- route overlay
    const routeGroup = new THREE.Group();
    spinGroup.add(routeGroup);
    let routeMaterials: THREE.LineBasicMaterial[] = [];
    let routeMarkers: THREE.Mesh[] = [];
    let routeDisposables: { dispose: () => void }[] = [];

    const rebuildRoute = (segments: RouteSegment[]) => {
      routeDisposables.forEach((item) => item.dispose());
      routeDisposables = [];
      routeGroup.clear();
      routeMaterials = [];
      routeMarkers = [];

      const seenNodes = new Set<string>();
      segments.forEach((segment) => {
        const geometry = new THREE.BufferGeometry();
        const sample = arcPoints(segment.from, segment.to, 64);
        const positions = new Float32Array((sample.length / 3 - 1) * 6);
        for (let i = 0; i < sample.length / 3 - 1; i += 1) {
          positions[i * 6] = sample[i * 3];
          positions[i * 6 + 1] = sample[i * 3 + 1];
          positions[i * 6 + 2] = sample[i * 3 + 2];
          positions[i * 6 + 3] = sample[(i + 1) * 3];
          positions[i * 6 + 4] = sample[(i + 1) * 3 + 1];
          positions[i * 6 + 5] = sample[(i + 1) * 3 + 2];
        }
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const material = new THREE.LineBasicMaterial({
          color: 0x8df7ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        routeGroup.add(new THREE.LineSegments(geometry, material));
        routeMaterials.push(material);
        routeDisposables.push(geometry, material);

        [segment.from, segment.to].forEach((point) => {
          const key = `${point.lat.toFixed(2)}:${point.lon.toFixed(2)}`;
          if (seenNodes.has(key)) return;
          seenNodes.add(key);
          const geometryMarker = new THREE.SphereGeometry(0.011, 12, 12);
          const materialMarker = new THREE.MeshBasicMaterial({
            color: 0xbdf5ff,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const marker = new THREE.Mesh(geometryMarker, materialMarker);
          marker.position.set(...latLonToXYZ(point.lat, point.lon, 1.014));
          routeGroup.add(marker);
          routeMarkers.push(marker);
          routeDisposables.push(geometryMarker, materialMarker);
        });
      });
    };

    rebuildRoute(routeRef.current);

    // ------------------------------------------------------------- textures
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    // Day/night maps carry the visible detail; masks and the cloud layer stay at
    // 2K even on desktop to keep GPU memory sane (five 4K RGBA textures ≈ 160 MB).
    const detailBase = `/textures/earth/${quality === 'high' ? '4k' : '2k'}`;
    const supportBase = '/textures/earth/2k';

    const textures: (THREE.Texture | null)[] = [];
    const earthUniforms = {
      dayMap: { value: null as THREE.Texture | null },
      nightMap: { value: null as THREE.Texture | null },
      waterMap: { value: null as THREE.Texture | null },
      bumpMap: { value: null as THREE.Texture | null },
      sunDirection: { value: sunDirection },
      hasNight: { value: 0 },
      hasWater: { value: 0 },
      hasBump: { value: 0 },
      bumpScale: { value: 0.6 },
    };

    const earthMaterial = track(
      new THREE.ShaderMaterial({
        uniforms: earthUniforms,
        vertexShader: EARTH_VERTEX,
        fragmentShader: EARTH_FRAGMENT,
      }),
    );
    const earthGeometry = track(new THREE.SphereGeometry(1, 96, 64));
    const earth = new THREE.Mesh(earthGeometry, earthMaterial);
    spinGroup.add(earth);

    const cloudMaterial = track(
      new THREE.MeshPhongMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        shininess: 4,
      }),
    );
    const cloudGeometry = track(new THREE.SphereGeometry(1.012, 64, 48));
    const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
    spinGroup.add(clouds);

    Promise.all([
      loadTexture(loader, `${detailBase}/day.jpg`, true),
      loadTexture(loader, `${detailBase}/night.jpg`, true),
      loadTexture(loader, `${supportBase}/water.jpg`, false),
      loadTexture(loader, `${supportBase}/bump.jpg`, false),
      loadTexture(loader, `${supportBase}/clouds.jpg`, false),
    ]).then(([day, night, water, bump, cloud]) => {
      if (disposed) {
        [day, night, water, bump, cloud].forEach((texture) => texture?.dispose());
        return;
      }
      textures.push(day, night, water, bump, cloud);

      if (!day) {
        onFailRef.current();
        return;
      }

      earthUniforms.dayMap.value = day;
      if (night) {
        earthUniforms.nightMap.value = night;
        earthUniforms.hasNight.value = 1;
      }
      if (water) {
        earthUniforms.waterMap.value = water;
        earthUniforms.hasWater.value = 1;
      }
      if (bump) {
        earthUniforms.bumpMap.value = bump;
        earthUniforms.hasBump.value = 1;
      }
      if (cloud) {
        cloudMaterial.alphaMap = cloud;
        cloudMaterial.needsUpdate = true;
      }

      onReadyRef.current();
    });

    // --------------------------------------------------------------- runtime
    let frame = 0;
    let last = performance.now();
    let activeRoute = routeRef.current;
    let visible = !document.hidden;
    let disposedFlag = false;

    const resize = () => {
      const width = mount.clientWidth || window.innerWidth;
      const height = mount.clientHeight || window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    const readProgress = () => {
      const raw = progressRef.current;
      return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0;
    };

    const animate = (now: number) => {
      if (disposedFlag) return;
      frame = requestAnimationFrame(animate);
      if (!visible) return;

      const delta = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const p = readProgress();

      // The first scan usually resolves after mount; rebuild when it lands.
      if (routeRef.current !== activeRoute) {
        activeRoute = routeRef.current;
        rebuildRoute(activeRoute);
      }

      const target = locationRef.current ?? DEFAULT_VIEW;
      const finalSpin = facingRotation(target.lat, target.lon);
      const finalTilt = THREE.MathUtils.degToRad(Math.max(-58, Math.min(58, target.lat)));

      // Exactly one revolution between p=0.10 and p=0.85, eased at both ends.
      const revolution = smoothstep(0.1, 0.85, p);
      spinGroup.rotation.y = finalSpin - TWO_PI * (1 - revolution);
      tiltGroup.rotation.x = THREE.MathUtils.lerp(0.34, finalTilt, smoothstep(0.62, 0.96, p));
      root.rotation.z = THREE.MathUtils.lerp(-0.05, 0.015, smoothstep(0.2, 0.9, p));

      const scaleIn = 0.84 + 0.16 * smoothstep(0, 0.12, p);
      root.scale.setScalar(scaleIn);
      camera.position.z = THREE.MathUtils.lerp(3.55, 3.02, smoothstep(0, 0.3, p));

      // Cloud layer drifts slowly on top of the revolution.
      clouds.rotation.y += delta * 0.012;
      cloudMaterial.opacity = 0.55;

      // Arcs: fade in with progress, count grows from ~10 to maxArcs.
      const arcFade = smoothstep(0.08, 0.24, p);
      const resolve = smoothstep(0.84, 0.97, p);
      const arcCount = Math.round(
        Math.min(arcSamples.length, 10 + (maxArcs - 10) * smoothstep(0.1, 0.9, p)),
      );
      arcGeometry.setDrawRange(0, arcCount * VERTICES_PER_ARC);
      arcMaterial.opacity = arcFade * (0.62 - 0.5 * resolve);

      pulseMaterial.opacity = arcFade * (0.9 - 0.65 * resolve);
      const pulseVisible = Math.min(pulseArcs, arcCount);
      pulseGeometry.setDrawRange(0, pulseVisible);
      if (pulseVisible > 0) {
        const position = pulseGeometry.getAttribute('position') as THREE.BufferAttribute;
        const array = position.array as Float32Array;
        for (let i = 0; i < pulseVisible; i += 1) {
          const sample = arcSamples[i];
          const points = sample.length / 3;
          const t = (pulseOffsets[i] + now / 1000 * 0.06) % 1;
          const index = Math.min(points - 1, Math.floor(t * points));
          array[i * 3] = sample[index * 3];
          array[i * 3 + 1] = sample[index * 3 + 1];
          array[i * 3 + 2] = sample[index * 3 + 2];
        }
        position.needsUpdate = true;
      }

      // Route overlay brightens in the resolution phase.
      const routeFade = smoothstep(0.8, 0.95, p);
      routeMaterials.forEach((material) => {
        material.opacity = routeFade * 0.95;
      });
      routeMarkers.forEach((marker, index) => {
        const material = marker.material as THREE.MeshBasicMaterial;
        material.opacity = routeFade * (0.55 + 0.45 * Math.abs(Math.sin(now / 700 + index)));
        marker.scale.setScalar(1 + routeFade * 0.6);
      });

      stars.rotation.y += delta * 0.004;
      atmosphere.scale.setScalar(1 + 0.012 * Math.sin(now / 4200));

      renderer.render(scene, camera);
    };

    frame = requestAnimationFrame(animate);

    const handleVisibility = () => {
      visible = !document.hidden;
      if (visible) last = performance.now();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      disposedFlag = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      routeDisposables.forEach((item) => item.dispose());
      textures.forEach((texture) => texture?.dispose());
      disposables.forEach((item) => item.dispose());
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.Line ||
          object instanceof THREE.LineSegments ||
          object instanceof THREE.Points
        ) {
          object.geometry?.dispose();
          const material = object.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
          else material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [progressRef, quality]);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0"
      role="img"
      aria-label="Interactive 3D Earth. Network arcs connect major cities, internet exchange points and submarine cable landings. Your own route is highlighted once the revolution completes."
    />
  );
}

export { HUBS };
export type { Hub };
