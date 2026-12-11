import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Loader2, MousePointerClick, RotateCcw } from 'lucide-react';
import type {
  LocalSystem,
  MaliciousHost,
  NetworkNode,
  NetworkTrace,
} from '../types/network';

interface EarthRadar3DProps {
  localSystem: LocalSystem;
  nodes: NetworkNode[];
  traces: NetworkTrace[];
  knownMaliciousHosts: MaliciousHost[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
}

const ROLE_COLOR: Record<NetworkNode['role'], number> = {
  'local-system': 0x22d3ee,
  upstream: 0x38bdf8,
  ixp: 0xa78bfa,
  target: 0x34d399,
};

const GLOBE_RADIUS = 1;

function latLonToVector3(lat: number, lon: number, radius = GLOBE_RADIUS): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function buildGraticule(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({
    color: 0x0e7490,
    transparent: true,
    opacity: 0.28,
  });

  for (let lat = -75; lat <= 75; lat += 15) {
    const points: THREE.Vector3[] = [];
    for (let lon = -180; lon <= 180; lon += 4) {
      points.push(latLonToVector3(lat, lon, GLOBE_RADIUS * 1.001));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
  }

  for (let lon = -180; lon < 180; lon += 15) {
    const points: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 4) {
      points.push(latLonToVector3(lat, lon, GLOBE_RADIUS * 1.001));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
  }

  return group;
}

function buildArc(from: THREE.Vector3, to: THREE.Vector3, color: number, opacity: number): THREE.Line {
  const start = from.clone().multiplyScalar(1.004);
  const end = to.clone().multiplyScalar(1.004);
  const angle = start.angleTo(end);
  const lift = 1 + Math.min(0.55, angle * 0.32);
  const mid = start.clone().add(end).multiplyScalar(0.5).normalize().multiplyScalar(lift);

  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64));
  const material = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    linewidth: 1,
  });
  return new THREE.Line(geometry, material);
}

export default function EarthRadar3D({
  localSystem,
  nodes,
  traces,
  knownMaliciousHosts,
  selectedNodeId,
  onSelectNode,
}: EarthRadar3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    globe: THREE.Group;
    markers: Map<string, THREE.Mesh>;
    arcs: Map<string, THREE.Line>;
    selectionRing: THREE.Mesh;
    reset: () => void;
  } | null>(null);
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  const [webglFailed, setWebglFailed] = useState(false);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);

  const resetView = useCallback(() => {
    sceneRef.current?.reset();
  }, []);

  /* Build the scene once. */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.55, 3.4);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x050811, 1);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    const globe = new THREE.Group();
    globe.rotation.z = 0.18;
    scene.add(globe);

    // Ocean body
    const ocean = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48),
      new THREE.MeshBasicMaterial({ color: 0x061a28 }),
    );
    globe.add(ocean);

    // Wireframe shell
    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS * 1.002, 36, 24),
      new THREE.MeshBasicMaterial({
        color: 0x155e75,
        wireframe: true,
        transparent: true,
        opacity: 0.16,
      }),
    );
    globe.add(wire);

    globe.add(buildGraticule());

    // Atmosphere
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS * 1.12, 48, 32),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.06,
        side: THREE.BackSide,
      }),
    );
    scene.add(atmosphere);

    // Starfield
    const starGeometry = new THREE.BufferGeometry();
    const starPositions = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i += 1) {
      const radius = 6 + Math.random() * 8;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi);
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    scene.add(
      new THREE.Points(
        starGeometry,
        new THREE.PointsMaterial({ color: 0x93c5fd, size: 0.028, transparent: true, opacity: 0.65 }),
      ),
    );

    const markers = new Map<string, THREE.Mesh>();
    const arcs = new Map<string, THREE.Line>();

    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.045, 0.055, 32),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    selectionRing.visible = false;
    globe.add(selectionRing);

    const markerGroup = new THREE.Group();
    const arcGroup = new THREE.Group();
    globe.add(arcGroup);
    globe.add(markerGroup);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const idByObject = new Map<THREE.Object3D, string>();

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let velocityX = 0;
    let velocityY = 0;
    let autoRotate = true;
    let zoom = 3.4;
    let frame = 0;

    const setPointer = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (event: PointerEvent) => {
      dragging = true;
      moved = false;
      autoRotate = false;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (event: PointerEvent) => {
      setPointer(event);
      if (dragging) {
        const dx = event.clientX - lastX;
        const dy = event.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        globe.rotation.y += dx * 0.005;
        globe.rotation.x = Math.max(-0.9, Math.min(0.9, globe.rotation.x + dy * 0.004));
        velocityX = dx * 0.005;
        velocityY = dy * 0.004;
        lastX = event.clientX;
        lastY = event.clientY;
        return;
      }

      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects([...markers.values()], false)[0];
      if (hit) {
        const id = idByObject.get(hit.object);
        const node = nodes.find((candidate) => candidate.id === id);
        setHoverLabel(node ? node.label : null);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoverLabel(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (dragging && !moved) {
        setPointer(event);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects([...markers.values()], false)[0];
        if (hit) {
          const id = idByObject.get(hit.object);
          if (id) onSelectRef.current(id);
        }
      }
      dragging = false;
      window.setTimeout(() => {
        autoRotate = true;
      }, 2400);
    };

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom = Math.max(2.2, Math.min(5.4, zoom + event.deltaY * 0.0015));
      autoRotate = true;
    };

    const handleLeave = () => {
      dragging = false;
      setHoverLabel(null);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handleLeave);
    renderer.domElement.addEventListener('wheel', handleWheel, { passive: false });

    const resize = () => {
      const width = mount.clientWidth || 600;
      const height = mount.clientHeight || 500;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    // Data-dependent scene primitives (markers, arcs, threat pips)
    const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
    const threatGroup = new THREE.Group();
    globe.add(threatGroup);

    const project = (lat: number | null, lon: number | null) =>
      lat === null || lon === null ? null : latLonToVector3(lat, lon);

    nodes.forEach((node) => {
      const position = project(node.lat, node.lon);
      if (!position) return;
      const geometry = new THREE.SphereGeometry(node.role === 'local-system' ? 0.018 : 0.013, 16, 16);
      const material = new THREE.MeshBasicMaterial({ color: ROLE_COLOR[node.role] });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position.clone().multiplyScalar(1.02));
      mesh.userData.nodeId = node.id;
      markerGroup.add(mesh);
      markers.set(node.id, mesh);
      idByObject.set(mesh, node.id);
      disposables.push(geometry, material);

      if (node.role === 'local-system') {
        const haloGeometry = new THREE.SphereGeometry(0.045, 16, 16);
        const haloMaterial = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.16,
        });
        const halo = new THREE.Mesh(haloGeometry, haloMaterial);
        halo.position.copy(mesh.position);
        markerGroup.add(halo);
        disposables.push(haloGeometry, haloMaterial);
      }
    });

    traces.forEach((trace) => {
      const from = nodes.find((node) => node.id === trace.fromNodeId);
      const to = nodes.find((node) => node.id === trace.toNodeId);
      if (!from || !to) return;
      const start = project(from.lat, from.lon);
      const end = project(to.lat, to.lon);
      if (!start || !end) return;
      const line = buildArc(start, end, 0x0e7490, 0.42);
      line.userData.trace = trace;
      arcGroup.add(line);
      arcs.set(trace.id, line);
      disposables.push(line.geometry, line.material as THREE.Material);
    });

    knownMaliciousHosts.forEach((host) => {
      const position = project(host.lat, host.lon);
      if (!position) return;
      const geometry = new THREE.SphereGeometry(0.0095, 12, 12);
      const material = new THREE.MeshBasicMaterial({
        color: host.severity === 'critical' ? 0xf43f5e : 0xfb923c,
        transparent: true,
        opacity: 0.85,
      });
      const pip = new THREE.Mesh(geometry, material);
      pip.position.copy(position.clone().multiplyScalar(1.015));
      threatGroup.add(pip);
      disposables.push(geometry, material);
    });

    const reset = () => {
      globe.rotation.set(0, 0, 0.18);
      zoom = 3.4;
      autoRotate = true;
    };

    const animate = () => {
      frame = requestAnimationFrame(animate);

      if (autoRotate && !dragging) {
        globe.rotation.y += 0.0016;
      } else if (!dragging) {
        globe.rotation.y += velocityX;
        globe.rotation.x = Math.max(-0.9, Math.min(0.9, globe.rotation.x + velocityY));
        velocityX *= 0.94;
        velocityY *= 0.94;
      }

      camera.position.z += (zoom - camera.position.z) * 0.08;
      camera.position.y += (0.55 - camera.position.y) * 0.08;
      camera.lookAt(0, 0, 0);

      const time = performance.now() / 1000;
      threatGroup.children.forEach((child, index) => {
        const mesh = child as THREE.Mesh;
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.opacity = 0.45 + Math.abs(Math.sin(time * 1.1 + index)) * 0.5;
      });

      renderer.render(scene, camera);
    };

    animate();

    sceneRef.current = { renderer, scene, camera, globe, markers, arcs, selectionRing, reset };

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handleLeave);
      renderer.domElement.removeEventListener('wheel', handleWheel);
      disposables.forEach((item) => item.dispose());
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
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
      sceneRef.current = null;
    };
  }, [nodes, traces, knownMaliciousHosts]);

  /* Reflect selection without rebuilding the scene. */
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    scene.markers.forEach((mesh, id) => {
      const isSelected = id === selectedNodeId;
      mesh.scale.setScalar(isSelected ? 1.75 : 1);
    });

    scene.arcs.forEach((line) => {
      const trace = line.userData.trace as NetworkTrace | undefined;
      if (!trace) return;
      const material = line.material as THREE.LineBasicMaterial;
      const active =
        trace.fromNodeId === selectedNodeId || trace.toNodeId === selectedNodeId;
      material.color.setHex(active ? 0x22d3ee : 0x0e7490);
      material.opacity = active ? 0.95 : 0.42;
    });

    const marker = selectedNodeId ? scene.markers.get(selectedNodeId) : null;
    if (marker) {
      scene.selectionRing.position.copy(marker.position);
      scene.selectionRing.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        marker.position.clone().normalize(),
      );
      scene.selectionRing.visible = true;
    } else {
      scene.selectionRing.visible = false;
    }
  }, [selectedNodeId, nodes]);

  if (webglFailed) {
    return (
      <div className="flex h-full min-h-[500px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-[#050811] p-6 text-center">
        <p className="text-sm font-medium text-slate-200">3D Earth radar unavailable</p>
        <p className="max-w-sm text-xs text-slate-400">
          This browser could not create a WebGL context. The 2D tactical projection and all tables
          remain fully functional.
        </p>
      </div>
    );
  }

  const origin = localSystem;

  return (
    <div className="relative h-full min-h-[500px] overflow-hidden bg-[#050811]">
      <div
        ref={mountRef}
        className="absolute inset-0"
        role="img"
        aria-label="Interactive 3D globe showing scanned network nodes and transit arcs"
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div>
          <div className="text-sm font-semibold text-slate-100">3D Live Earth Radar</div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {origin.city ?? 'Unknown location'} · {origin.asn} · {nodes.length} nodes
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-mono uppercase tracking-wide text-cyan-300">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
          live
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> origin
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> upstream
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> ixp
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> botnet feed
          </span>
        </div>
        <div className="text-[10px] font-mono text-slate-400">
          {hoverLabel ? (
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <MousePointerClick className="h-3 w-3" /> {hoverLabel}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin text-slate-600" /> drag to orbit · click a marker
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={resetView}
        className="absolute right-4 top-16 inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900/80 px-2 py-1 text-[10px] font-medium text-slate-300 backdrop-blur hover:border-cyan-500/60 hover:text-cyan-300"
      >
        <RotateCcw className="h-3 w-3" />
        Reset view
      </button>
    </div>
  );
}
