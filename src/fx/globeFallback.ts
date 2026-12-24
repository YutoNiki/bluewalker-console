import { arcPoint, GEO_NODES, geoToVec, Route, Vec3 } from '../data/globeRoutes';
import { LAND_RINGS } from '../data/worldMap';
import { GlobeView } from './globeView';

const coast: Vec3[][] = [];
const graticule: Vec3[][] = [];

function buildLines() {
  LAND_RINGS.forEach((ring) => {
    const closed = [...ring, ring[0]];
    coast.push(closed.map(([lon, lat]) => geoToVec({ lat, lon })));
  });
  const line = (at: (i: number) => { lat: number; lon: number }, steps: number) =>
    graticule.push(Array.from({ length: steps + 1 }, (_, i) => geoToVec(at(i))));
  for (let lat = -60; lat <= 60; lat += 20) line((i) => ({ lat, lon: i * 6 - 180 }), 60);
  for (let lon = -180; lon < 180; lon += 20) line((i) => ({ lat: i * 6 - 84, lon }), 28);
}

/** The same globe in plain 2D canvas, for browsers without WebGL */
export function drawFallbackGlobe(
  ctx: CanvasRenderingContext2D,
  view: GlobeView,
  routes: Route[],
  t: number
) {
  if (coast.length === 0) buildLines();
  const { cx, cy, radius } = view;

  const glow = ctx.createRadialGradient(cx, cy, radius * 0.96, cx, cy, radius * 1.2);
  glow.addColorStop(0, 'rgba(0, 190, 255, 0.42)');
  glow.addColorStop(1, 'rgba(0, 190, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, view.w, view.h);
  const sea = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.4, 0, cx, cy, radius);
  sea.addColorStop(0, '#06283a');
  sea.addColorStop(0.75, '#04111d');
  sea.addColorStop(1, '#0a3b50');
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  const strokeVisible = (lines: Vec3[][], color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    lines.forEach((points) => {
      let pen = false;
      points.forEach((v) => {
        const p = view.project(v);
        if (p.visible && pen) ctx.lineTo(p.x, p.y);
        else if (p.visible) ctx.moveTo(p.x, p.y);
        pen = p.visible;
      });
    });
    ctx.stroke();
  };
  strokeVisible(graticule, 'rgba(63, 216, 255, 0.13)', 0.7);
  strokeVisible(coast, 'rgba(56, 246, 255, 0.75)', 1);

  routes.forEach((route, i) => {
    const a = geoToVec(GEO_NODES[route.from]);
    const b = geoToVec(GEO_NODES[route.to]);
    const points = Array.from({ length: 41 }, (_, k) => arcPoint(a, b, k / 40));
    ctx.globalAlpha = 0.6;
    strokeVisible([points], route.color, 1.3);
    ctx.globalAlpha = 1;
    const dot = (at: Vec3, color: string, size: number) => {
      const p = view.project(at);
      if (!p.visible) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    };
    dot(a, GEO_NODES[route.from].color, 3.2);
    dot(b, GEO_NODES[route.to].color, 3.2);
    dot(arcPoint(a, b, (t * 0.00035 + i * 0.27) % 1), '#fff', 2.6);
  });
}
