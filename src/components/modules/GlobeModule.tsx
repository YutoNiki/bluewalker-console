import React, { useEffect, useMemo, useRef } from 'react';
import {
  arcPoint,
  GEO_NODES,
  GeoNode,
  geoToVec,
  locateTarget,
  orbitFraction,
  orbitPoint,
  ROUTES,
  Route,
  routeKm,
  routeRttMs,
  SATELLITES,
  STOPS,
} from '../../data/globeRoutes';
import { drawFallbackGlobe } from '../../fx/globeFallback';
import { createGlobeScene, GlobeScene } from '../../fx/globeScene';
import { GlobeView } from '../../fx/globeView';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface GlobeModuleProps {
  state: ModuleSimulationState['globe'];
}

const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const HOVER_RADIUS = 16;

const formatGeo = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;

/** Ticks around the planet that turn with it, like the bezel of an instrument */
function drawBezel(ctx: CanvasRenderingContext2D, view: GlobeView) {
  const r = view.radius * 1.235;
  if (view.radius < 90) return;
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.10)';
  ctx.beginPath();
  ctx.arc(view.cx, view.cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.34)';
  ctx.beginPath();
  for (let deg = 0; deg < 360; deg += 5) {
    const a = (deg * Math.PI) / 180 + view.yaw;
    const long = deg % 30 === 0;
    const r2 = r + (long ? 6 : 3);
    ctx.moveTo(view.cx + Math.cos(a) * r, view.cy + Math.sin(a) * r);
    ctx.lineTo(view.cx + Math.cos(a) * r2, view.cy + Math.sin(a) * r2);
  }
  ctx.stroke();
}

function drawSatellites(ctx: CanvasRenderingContext2D, view: GlobeView, t: number, labels: boolean) {
  SATELLITES.forEach((sat) => {
    const at = orbitPoint(sat, orbitFraction(sat, t));
    const p = view.project(at);
    if (!p.visible) return;
    const color = sat.imaging ? '0, 255, 136' : '127, 217, 255';

    if (sat.imaging) {
      // Imaging footprint: a circle on the ground below the satellite
      const up = at.map((c) => c / sat.radius);
      const side = [up[2], 0, -up[0]];
      const len = Math.hypot(side[0], side[2]) || 1;
      const s = side.map((c) => c / len);
      const f = [up[1] * s[2] - up[2] * s[1], up[2] * s[0] - up[0] * s[2], up[0] * s[1] - up[1] * s[0]];
      ctx.beginPath();
      let complete = true;
      for (let k = 0; k <= 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        const c = Math.cos(a) * 0.13;
        const d = Math.sin(a) * 0.13;
        const q = view.project([
          up[0] + s[0] * c + f[0] * d,
          up[1] + s[1] * c + f[1] * d,
          up[2] + s[2] * c + f[2] * d,
        ]);
        complete = complete && q.visible;
        if (k === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      }
      if (complete) {
        ctx.fillStyle = `rgba(${color}, 0.10)`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${color}, 0.55)`;
        ctx.setLineDash([3, 3]);
        ctx.lineDashOffset = -t * 0.01;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Body and solar panels
    ctx.fillStyle = `rgb(${color})`;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    ctx.fillRect(p.x - 7, p.y - 1, 4, 2);
    ctx.fillRect(p.x + 3, p.y - 1, 4, 2);
    if (labels) {
      ctx.fillStyle = `rgba(${color}, 0.85)`;
      ctx.textAlign = 'left';
      ctx.fillText(`${sat.name} ${sat.altitudeKm}km`, p.x + 10, p.y + 3);
    }
  });
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Leader line and label, pushed away from the middle of the planet, off everything in `taken` and never cut by the edge */
function drawLabel(
  { ctx, w, h }: CanvasFrame,
  view: GlobeView,
  node: GeoNode,
  x: number,
  y: number,
  detail: string | null,
  taken: Box[],
  always: boolean
) {
  const width = Math.max(ctx.measureText(node.label).width, detail ? ctx.measureText(detail).width : 0) + 10;
  const height = detail ? 24 : 14;
  const outward = x >= view.cx ? 1 : -1;
  const place = (side: number, row: number) => {
    const left = side > 0 ? x + 16 : x - 16 - width;
    const top = y - 24 + row * (height + 3);
    return { side, box: { left, top, right: left + width, bottom: top + height } };
  };
  const spots = [0, 1, -1, 2].flatMap((row) => [place(outward, row), place(-outward, row)]);
  const fitting = spots.filter(({ box }) => box.left > 2 && box.right < w - 2 && box.top > 2 && box.bottom < h - 2);
  const spot = fitting.find((s) => !taken.some((b) => overlaps(b, s.box))) ?? (always ? fitting[0] : undefined);
  if (!spot) return;
  const { side, box } = spot;
  taken.push(box);
  const { left } = box;
  const ex = x + side * 16;
  const ey = box.top + 9;

  ctx.strokeStyle = node.color;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + side * 4, y + Math.sign(ey - y) * 4);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(3, 9, 16, 0.78)';
  ctx.fillRect(left, ey - 9, width, height);
  ctx.fillStyle = node.color;
  ctx.fillRect(side > 0 ? left : left + width - 2, ey - 9, 2, height);
  ctx.textAlign = 'left';
  ctx.fillText(node.label, left + 6, ey + 1);
  if (detail) {
    ctx.fillStyle = 'rgba(160, 200, 220, 0.85)';
    ctx.fillText(detail, left + 6, ey + 12);
  }
}

function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#00ff88';
  ctx.lineWidth = 1.5;
  const breathe = 15 + Math.sin(t * 0.005) * 1.5;
  ctx.rotate(t * 0.0006);
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, breathe, -0.5, 0.5);
    ctx.stroke();
  }
  ctx.rotate(-t * 0.0006);
  ctx.beginPath();
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
    ctx.moveTo(dx * 21, dy * 21);
    ctx.lineTo(dx * 28, dy * 28);
  });
  ctx.stroke();
  ctx.restore();
}

export const GlobeModule: React.FC<GlobeModuleProps> = ({ state }) => {
  const { activeArcSet, lockedTarget, packetSurge } = state;
  const routes = ROUTES[activeArcSet];
  const target = useMemo(() => locateTarget(lockedTarget), [lockedTarget]);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const centerRef = useRef<HTMLSpanElement | null>(null);
  const sceneRef = useRef<GlobeScene | null>(null);
  const viewRef = useRef<GlobeView | null>(null);
  viewRef.current ??= new GlobeView(STOPS[activeArcSet]);
  const view = viewRef.current;
  const hoveredRef = useRef<GeoNode | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelBox = useRef<Box>({ left: 0, top: 0, right: 0, bottom: 0 });

  const draw = (frame: CanvasFrame) => {
    const { ctx, w, h, t, dt, pointer } = frame;
    view.update(t, dt, w, h);
    ctx.clearRect(0, 0, w, h);
    if (sceneRef.current) sceneRef.current.render(view, t, dt, packetSurge);
    else drawFallbackGlobe(ctx, view, routes, t);

    ctx.font = `500 9px ${FONT}`;
    const labels = w > 300 && h > 190;
    drawBezel(ctx, view);
    drawSatellites(ctx, view, t, labels && w > 420);

    const active = new Set(routes.flatMap((r) => [r.from, r.to]));
    let hovered: GeoNode | null = null;
    let nearest = HOVER_RADIUS;
    const visible = [...active].flatMap((id) => {
      const node = GEO_NODES[id];
      const p = view.project(geoToVec(node, 1.008));
      if (!p.visible) return [];
      const distance = pointer.inside ? Math.hypot(pointer.x - p.x, pointer.y - p.y) : Infinity;
      if (distance < nearest) {
        nearest = distance;
        hovered = node;
      }
      return [{ node, p }];
    });
    hoveredRef.current = hovered;
    ctx.canvas.style.cursor = view.dragging ? 'grabbing' : hovered ? 'pointer' : 'grab';

    if (target) {
      const p = view.project(geoToVec(target, 1.008));
      if (p.visible) drawReticle(ctx, p.x, p.y, t);
    }
    if (labels) {
      const taken = [panelBox.current];
      visible.forEach(({ node, p }) => {
        const detail = node === hovered ? `${node.asn} // ${node.role}` : w > 560 ? formatGeo(node.lat, node.lon) : null;
        drawLabel(frame, view, node, p.x, p.y, detail, taken, node === hovered);
      });
    }

    if (Math.floor(t / 200) !== Math.floor((t - dt) / 200)) {
      const { lat, lon } = view.center();
      if (centerRef.current) centerRef.current.textContent = formatGeo(lat, lon);
      const panel = panelRef.current;
      if (panel) {
        const { offsetLeft: left, offsetTop: top } = panel;
        panelBox.current = { left, top, right: left + panel.offsetWidth, bottom: top + panel.offsetHeight };
      }
    }
  };
  const canvasRef = useCanvasLoop(draw);

  useEffect(() => {
    if (!wrapRef.current) return;
    sceneRef.current = createGlobeScene(wrapRef.current);
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    view.setStops(STOPS[activeArcSet]);
    sceneRef.current?.setRoutes(ROUTES[activeArcSet]);
  }, [activeArcSet, view]);

  // Every command that touches the globe sends a shock wave out from where it hit
  useEffect(() => {
    view.setLock(target);
    const last = ROUTES[activeArcSet][ROUTES[activeArcSet].length - 1];
    sceneRef.current?.ping(geoToVec(target ?? GEO_NODES[last.to]));
  }, [state, activeArcSet, target, view]);

  // Drag to spin (it keeps its momentum), wheel or pinch to zoom, click a node to look at it
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let last = { x: 0, y: 0, at: 0 };
    let travelled = 0;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      view.dragging = true;
      travelled = 0;
      last = { x: e.clientX, y: e.clientY, at: e.timeStamp };
    };
    const onMove = (e: PointerEvent) => {
      if (!view.dragging) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      travelled += Math.abs(dx) + Math.abs(dy);
      view.dragBy(dx, dy, e.timeStamp - last.at);
      last = { x: e.clientX, y: e.clientY, at: e.timeStamp };
    };
    const onUp = () => {
      if (!view.dragging) return;
      view.release(performance.now());
      if (travelled < 4 && hoveredRef.current) {
        view.glance(hoveredRef.current, 1.7, performance.now());
        sceneRef.current?.ping(geoToVec(hoveredRef.current));
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      view.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022)), performance.now());
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [canvasRef, view]);

  const lookAlong = (route: Route) => {
    const [x, y, z] = arcPoint(geoToVec(GEO_NODES[route.from]), geoToVec(GEO_NODES[route.to]), 0.5);
    const lat = (Math.asin(y / Math.hypot(x, y, z)) * 180) / Math.PI;
    view.glance({ lat, lon: (Math.atan2(-z, x) * 180) / Math.PI }, 1.15, performance.now());
  };

  const totalKm = routes.reduce((sum, r) => sum + routeKm(r), 0);
  const totalRtt = routes.reduce((sum, r) => sum + routeRttMs(r), 0);

  return (
    <div className="bw-mod-globe">
      <div className="bw-globe-canvas-wrap" ref={wrapRef}>
        <canvas ref={canvasRef} className="bw-globe-overlay" />
      </div>

      <div className="bw-globe-hud-tl" ref={panelRef}>
        <div className="bw-hud-tag">ROUTING TOPOLOGY // {activeArcSet.toUpperCase()}</div>
        {routes.map((route, i) => (
          <button
            key={`${route.from}-${route.to}`}
            type="button"
            className="bw-globe-route-row"
            style={{ '--route': route.color } as React.CSSProperties}
            onPointerEnter={() => sceneRef.current?.setHighlight(i)}
            onPointerLeave={() => sceneRef.current?.setHighlight(-1)}
            onClick={() => lookAlong(route)}
          >
            <span className="bw-route-hop">HOP-0{i + 1}</span>
            <span>{GEO_NODES[route.from].label}</span>
            <span className="bw-route-arrow">➔</span>
            <span className="bw-route-dst">{GEO_NODES[route.to].label}</span>
            <span className="bw-route-rtt">{routeRttMs(route).toFixed(0)}ms</span>
          </button>
        ))}
      </div>

      <div className="bw-globe-hud-br">
        <div>
          CIRCUIT: {routes.length}-HOP WG / TLS 1.3 • MTU 1420
        </div>
        <div>
          PATH {Math.round(totalKm).toLocaleString('en-US')} km • RTT {totalRtt.toFixed(0)} ms
        </div>
        <div>
          VIEW <span ref={centerRef} className="bw-txt-cyan" />
        </div>
        {lockedTarget && <div className="bw-globe-target-lock">TARGET LOCK: {lockedTarget}</div>}
      </div>
    </div>
  );
};
