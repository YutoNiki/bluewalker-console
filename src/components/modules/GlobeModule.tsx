import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ModuleSimulationState } from '../../types/console';

interface GlobeModuleProps {
  state: ModuleSimulationState['globe'];
}

interface GeoNode {
  id: string;
  label: string;
  lat: number;
  lon: number;
  color: string;
}

const NODES: Record<string, GeoNode> = {
  tokyo: { id: 'tokyo', label: 'TOKYO [HQ-GW]', lat: 35.68, lon: 139.76, color: '#00f0ff' },
  singapore: { id: 'singapore', label: 'SG-RELAY', lat: 1.35, lon: 103.82, color: '#00f0ff' },
  cayman: { id: 'cayman', label: 'CAYMAN-FIN', lat: 19.31, lon: -81.25, color: '#ffb020' },
  balkan: { id: 'balkan', label: 'BALKAN-CLEARING', lat: 42.7, lon: 23.32, color: '#ff2a4b' },
  ulaanbaatar: { id: 'ulaanbaatar', label: 'STEPPE-IXP', lat: 47.92, lon: 106.91, color: '#ffb020' },
  almaty: { id: 'almaty', label: 'ALMATY-TAP', lat: 43.22, lon: 76.85, color: '#00f0ff' },
  sector09: { id: 'sector09', label: 'HQ9-SECTOR-09', lat: 44.85, lon: 93.5, color: '#ff2a4b' },
  istanbul: { id: 'istanbul', label: 'IST-PROXY', lat: 41.01, lon: 28.97, color: '#00f0ff' },
  baku: { id: 'baku', label: 'BAKU-GRID [HVT]', lat: 40.41, lon: 49.87, color: '#00ff88' },
};

const ARC_SETS: Record<ModuleSimulationState['globe']['activeArcSet'], Array<[string, string, string]>> = {
  marubishi: [
    ['tokyo', 'singapore', '#00f0ff'],
    ['singapore', 'balkan', '#ffb020'],
    ['tokyo', 'cayman', '#00f0ff'],
    ['cayman', 'balkan', '#ff2a4b'],
  ],
  silent_night: [
    ['tokyo', 'ulaanbaatar', '#00f0ff'],
    ['almaty', 'ulaanbaatar', '#ffb020'],
    ['balkan', 'almaty', '#ff2a4b'],
  ],
  hq9: [
    ['tokyo', 'ulaanbaatar', '#00f0ff'],
    ['ulaanbaatar', 'sector09', '#ff2a4b'],
    ['almaty', 'sector09', '#ffb020'],
  ],
  baku: [
    ['tokyo', 'istanbul', '#00f0ff'],
    ['istanbul', 'baku', '#00ff88'],
    ['almaty', 'baku', '#ffb020'],
  ],
};

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

// Approximate continental coordinate bands for recognizable point-cloud landmasses
function generateContinentPoints(radius: number): Float32Array {
  const boxes: Array<[number, number, number, number, number]> = [
    // Eurasia
    [32, 68, -10, 145, 380],
    [10, 35, 68, 122, 160],
    [15, 34, 35, 60, 80],
    // Africa
    [-34, 35, -16, 50, 210],
    // North America
    [18, 68, -135, -58, 240],
    // South America
    [-54, 12, -80, -35, 160],
    // Australia
    [-38, -12, 114, 153, 90],
    // Japan / Archipelago accent
    [31, 45, 130, 145, 45],
  ];
  const pts: number[] = [];
  // Deterministic PRNG so continents don't flicker
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  boxes.forEach(([latMin, latMax, lonMin, lonMax, count]) => {
    for (let i = 0; i < count; i++) {
      const lat = latMin + rand() * (latMax - latMin);
      const lon = lonMin + rand() * (lonMax - lonMin);
      const v = latLonToVec3(lat, lon, radius);
      pts.push(v.x, v.y, v.z);
    }
  });
  return new Float32Array(pts);
}

export const GlobeModule: React.FC<GlobeModuleProps> = ({ state }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let useFallback2D = false;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.appendChild(renderer.domElement);
    } catch {
      useFallback2D = true;
    }

    if (useFallback2D || !renderer) {
      // High-precision 2D 3D-projected fallback if WebGL is disabled in headless browser
      const canvas = fallbackCanvasRef.current;
      if (!canvas) return;
      canvas.style.display = 'block';
      let raf = 0;
      let rot = -1.8;

      const drawFallback = () => {
        const rect = container.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
          canvas.width = Math.max(100, Math.floor(rect.width * dpr));
          canvas.height = Math.max(100, Math.floor(rect.height * dpr));
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, rect.width, rect.height);
          const cx = rect.width / 2;
          const cy = rect.height / 2;
          const r = Math.min(cx, cy) * 0.72;

          // Outer glow ring
          ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();

          // Lat/Lon wireframe sphere
          rot += 0.006;
          ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
          ctx.lineWidth = 0.8;
          for (let lon = -180; lon < 180; lon += 30) {
            ctx.beginPath();
            for (let lat = -90; lat <= 90; lat += 6) {
              const v = latLonToVec3(lat, lon + (rot * 180) / Math.PI, r);
              if (lat === -90) ctx.moveTo(cx + v.x, cy - v.y);
              else ctx.lineTo(cx + v.x, cy - v.y);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
        raf = requestAnimationFrame(drawFallback);
      };
      raf = requestAnimationFrame(drawFallback);
      return () => cancelAnimationFrame(raf);
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.45, 3.35);
    camera.lookAt(0, 0, 0);

    const globeGroup = new THREE.Group();
    // Initial rotation facing Asia / Eurasia
    globeGroup.rotation.y = -2.15;
    globeGroup.rotation.x = 0.22;
    scene.add(globeGroup);

    const RADIUS = 1.08;

    // 1. Dark inner core sphere to occlude back-facing lines slightly
    const coreGeo = new THREE.SphereGeometry(RADIUS * 0.985, 36, 36);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x040a12,
      transparent: true,
      opacity: 0.86,
    });
    globeGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Wireframe Latitude & Longitude Graticule
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x00d8ff,
      transparent: true,
      opacity: 0.17,
    });
    for (let lat = -60; lat <= 60; lat += 20) {
      const pts: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 5) {
        pts.push(latLonToVec3(lat, lon, RADIUS));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      globeGroup.add(new THREE.Line(geo, wireMat));
    }
    for (let lon = -180; lon < 180; lon += 20) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -80; lat <= 80; lat += 5) {
        pts.push(latLonToVec3(lat, lon, RADIUS));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      globeGroup.add(new THREE.Line(geo, wireMat));
    }

    // 3. Continental point cloud
    const contGeo = new THREE.BufferGeometry();
    contGeo.setAttribute('position', new THREE.BufferAttribute(generateContinentPoints(RADIUS * 1.004), 3));
    const contMat = new THREE.PointsMaterial({
      color: 0x38f6ff,
      size: 0.02,
      transparent: true,
      opacity: 0.65,
    });
    globeGroup.add(new THREE.Points(contGeo, contMat));

    // 4. Outer orbital ring
    const ringPts: THREE.Vector3[] = [];
    for (let a = 0; a <= 360; a += 3) {
      const rad = (a * Math.PI) / 180;
      ringPts.push(new THREE.Vector3(Math.cos(rad) * RADIUS * 1.18, 0, Math.sin(rad) * RADIUS * 1.18));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringLine = new THREE.Line(
      ringGeo,
      new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.25 })
    );
    ringLine.rotation.x = 0.55;
    ringLine.rotation.z = -0.25;
    scene.add(ringLine);

    // 5. Tactical Nodes
    Object.values(NODES).forEach((node) => {
      const pos = latLonToVec3(node.lat, node.lon, RADIUS * 1.012);
      const dotGeo = new THREE.SphereGeometry(0.024, 12, 12);
      const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(node.color) });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(pos);
      globeGroup.add(dot);
    });

    // 6. Dynamic Arcs Group
    const arcsGroup = new THREE.Group();
    globeGroup.add(arcsGroup);

    let currentArcKey: ModuleSimulationState['globe']['activeArcSet'] = stateRef.current.activeArcSet;
    let pulseMeshes: Array<{ mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; speed: number; t: number }> = [];

    const rebuildArcs = (arcSetKey: ModuleSimulationState['globe']['activeArcSet']) => {
      while (arcsGroup.children.length > 0) {
        arcsGroup.remove(arcsGroup.children[0]);
      }
      pulseMeshes = [];
      const pairs = ARC_SETS[arcSetKey] || ARC_SETS.marubishi;

      pairs.forEach(([fromId, toId, hexColor], idx) => {
        const from = NODES[fromId];
        const to = NODES[toId];
        if (!from || !to) return;

        const vStart = latLonToVec3(from.lat, from.lon, RADIUS * 1.012);
        const vEnd = latLonToVec3(to.lat, to.lon, RADIUS * 1.012);
        const dist = vStart.distanceTo(vEnd);
        const vMid = vStart.clone().add(vEnd).multiplyScalar(0.5).normalize().multiplyScalar(RADIUS + dist * 0.36);

        const curve = new THREE.QuadraticBezierCurve3(vStart, vMid, vEnd);
        const points = curve.getPoints(44);
        const arcGeo = new THREE.BufferGeometry().setFromPoints(points);
        const arcMat = new THREE.LineBasicMaterial({
          color: new THREE.Color(hexColor),
          transparent: true,
          opacity: 0.85,
        });
        arcsGroup.add(new THREE.Line(arcGeo, arcMat));

        // Traveling packet pulse sphere along great-circle arc
        const pulseGeo = new THREE.SphereGeometry(0.022, 10, 10);
        const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
        arcsGroup.add(pulseMesh);
        pulseMeshes.push({
          mesh: pulseMesh,
          curve,
          speed: 0.006 + idx * 0.0018,
          t: (idx * 0.27) % 1,
        });
      });
    };

    rebuildArcs(stateRef.current.activeArcSet);
    currentArcKey = stateRef.current.activeArcSet;

    // Interactive drag to rotate globe
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    const domEl = renderer.domElement;

    const onDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      globeGroup.rotation.y += dx * 0.007;
      globeGroup.rotation.x = Math.max(-0.9, Math.min(0.9, globeGroup.rotation.x + dy * 0.005));
    };
    const onUp = () => {
      isDragging = false;
    };

    domEl.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const updateSize = () => {
      if (!container || !renderer) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(120, container.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      if (currentArcKey !== stateRef.current.activeArcSet) {
        currentArcKey = stateRef.current.activeArcSet;
        rebuildArcs(currentArcKey);
      }

      if (!isDragging) {
        globeGroup.rotation.y += stateRef.current.packetSurge ? 0.0045 : 0.0024;
      }
      ringLine.rotation.y -= 0.002;

      const mult = stateRef.current.packetSurge ? 1.65 : 1.0;
      pulseMeshes.forEach((p) => {
        p.t = (p.t + p.speed * mult) % 1;
        const pos = p.curve.getPoint(p.t);
        p.mesh.position.copy(pos);
      });

      renderer?.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const arcs = ARC_SETS[state.activeArcSet] || ARC_SETS.marubishi;

  return (
    <div className="bw-mod-globe">
      <div className="bw-globe-canvas-wrap" ref={mountRef}>
        <canvas ref={fallbackCanvasRef} style={{ display: 'none', width: '100%', height: '100%' }} />
      </div>

      {/* HUD Overlays */}
      <div className="bw-globe-hud-tl">
        <div className="bw-hud-tag">ROUTING TOPOLOGY // {state.activeArcSet.toUpperCase()}</div>
        {arcs.map(([from, to], i) => (
          <div key={`${from}-${to}-${i}`} className="bw-globe-route-row">
            <span className="bw-route-hop">HOP-0{i + 1}</span>
            <span>{NODES[from]?.label.split(' ')[0]}</span>
            <span className="bw-route-arrow">➔</span>
            <span className="bw-route-dst">{NODES[to]?.label}</span>
          </div>
        ))}
      </div>

      <div className="bw-globe-hud-br">
        <div>ONION CIRCUIT: 4-HOP TLS1.3 / WG</div>
        <div>JITTER: 1.42ms • MTU 1420</div>
        {state.lockedTarget && (
          <div className="bw-globe-target-lock">TARGET LOCK: {state.lockedTarget}</div>
        )}
      </div>
    </div>
  );
};
