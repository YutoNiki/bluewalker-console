import React, { useRef } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { Cluster, CLUSTERS, ClusterNode, NodeRole, ZONE_EDGES } from '../../data/clusters';
import { along } from '../../fx/satelliteSites';
import { CanvasFrame, useCanvasLoop } from '../../fx/useCanvasLoop';
import { ModuleSimulationState } from '../../types/console';

interface TopologyModuleProps {
  state: ModuleSimulationState['topology'];
}

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];

const TURN = Math.PI * 2;
const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const PAPER = '#e6f8ff';
const MUTED = '#6f93aa';
const PLATE = 'rgba(3, 9, 16, 0.84)';
const CYAN = '0, 240, 255';
const CRIMSON = '255, 42, 75';
const AMBER = '255, 176, 32';
const EMERALD = '0, 255, 136';

/** The exploit needs this long from one node to the next, and starts the next jump this much later */
const JUMP_MS = 520;
const STAGGER_MS = 640;
const LONG_AGO = -1e9;

interface View {
  cluster: Cluster | null;
  owned: number;
  /** When each node falls; Infinity while it still stands */
  fellAt: number[];
  hover: number | null;
  pinned: number | null;
}

interface Graph {
  w: number;
  h: number;
  t: number;
  /** Radius of a node */
  r: number;
  font: number;
  /** Too small for any text */
  bare: boolean;
  /** Room for zone names, addresses and the footer */
  roomy: boolean;
  cluster: Cluster;
  at: Point[];
  /** Way in to each node, from its parent */
  ways: Point[][];
  zoneX: number[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rgba = (rgb: string, a: number) => `rgba(${rgb}, ${a})`;
const colorOf = (node: ClusterNode, fallen: boolean) =>
  node.role === 'origin' ? EMERALD : !fallen ? CYAN : node.role === 'watcher' ? AMBER : CRIMSON;

export const TopologyModule: React.FC<TopologyModuleProps> = ({ state }) => {
  const cluster = CLUSTERS[state.clusterName] ?? Object.values(CLUSTERS)[0];
  const owned = clamp(state.compromisedCount, 1, cluster.nodes.length);
  const view = useRef<View>({ cluster: null, owned: 0, fellAt: [], hover: null, pinned: null });

  const canvasRef = useCanvasLoop((frame) => {
    const v = view.current;
    if (v.cluster !== cluster || owned < v.owned) {
      Object.assign(v, { cluster, hover: null, pinned: null });
      v.fellAt = cluster.nodes.map((_, i) => (i < owned ? LONG_AGO : Infinity));
    } else {
      for (let i = v.owned; i < owned; i++) v.fellAt[i] = frame.t + JUMP_MS + (i - v.owned) * STAGGER_MS;
    }
    v.owned = owned;
    drawGraph(frame, v, cluster);
  });

  const pin = () => {
    const v = view.current;
    if (v.hover !== null) soundEngine.playUiClick();
    v.pinned = v.hover === v.pinned ? null : v.hover;
  };

  return (
    <div className="bw-mod-topology">
      <div className="bw-mod-toolbar">
        <span className="bw-hud-tag">TARGET GRAPH // {state.clusterName}</span>
        <span className="bw-status-pill bw-mode-drfm_jamming">
          PWNED: {owned - 1} / {cluster.nodes.length - 1}
        </span>
      </div>
      <div className="bw-topology-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas bw-aim-canvas" onClick={pin} />
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ geometry

function hexagon(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(x + r * Math.cos((i * TURN) / 6), y + r * Math.sin((i * TURN) / 6));
  ctx.closePath();
}

/** Circuit-board trace: along, a chamfered step to the other row, along */
function route(a: Point, b: Point, bend: number): Point[] {
  const dy = b[1] - a[1];
  if (Math.abs(dy) < 2 || Math.abs(b[0] - a[0]) < 8) return [a, b];
  const cut = Math.min(9, Math.abs(dy) / 2, Math.abs(bend - a[0]), Math.abs(b[0] - bend));
  const down = Math.sign(dy) * cut;
  return [a, [bend - cut, a[1]], [bend, a[1] + down], [bend, b[1] - down], [bend + cut, b[1]], b];
}

function layGraph(frame: CanvasFrame, cluster: Cluster): Graph {
  const { w, h, t } = frame;
  const bare = w < 250 || h < 140;
  const roomy = w >= 380 && h >= 200;
  const top = roomy ? 20 : 4;
  const bottom = roomy ? 22 : bare ? 0 : 12;
  const at = cluster.nodes.map<Point>((n) => [n.x * w, top + n.y * (h - top - bottom)]);
  const zoneX = ZONE_EDGES.map((x) => x * w);
  const ways = cluster.nodes.map((n, i) => (n.from < 0 ? [] : route(at[n.from], at[i], bendAt(at[n.from][0], at[i][0], zoneX))));
  return { w, h, t, r: clamp(Math.min(w * 0.03, h * 0.058), 6, 19), font: clamp(w / 64, 8.5, 12.5), bare, roomy, cluster, at, ways, zoneX };
}

/** Traces change rows just before the firewall they are about to cross */
function bendAt(from: number, to: number, zoneX: number[]): number {
  const wall = zoneX.find((x) => x > from) ?? to;
  return from + (Math.min(wall, to) - from) * 0.62;
}

function strokeLine(ctx: Ctx, line: Point[]) {
  ctx.beginPath();
  line.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.stroke();
}

// ------------------------------------------------------------------ drawing

function drawGraph(frame: CanvasFrame, v: View, cluster: Cluster) {
  const { ctx, w, h, pointer } = frame;
  const g = layGraph(frame, cluster);
  const { nodes, links } = cluster;

  v.hover = null;
  if (pointer.inside) {
    g.at.forEach(([x, y], i) => {
      if (Math.hypot(pointer.x - x, pointer.y - y) < g.r + 9) v.hover = i;
    });
  }

  ctx.fillStyle = '#03080f';
  ctx.fillRect(0, 0, w, h);
  drawZones(ctx, g, v);

  // Links that are not part of the way in
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  links.forEach(([a, b]) => {
    ctx.strokeStyle = rgba(CYAN, 0.2);
    strokeLine(ctx, route(g.at[a], g.at[b], bendAt(g.at[a][0], g.at[b][0], g.zoneX) + 6));
  });
  ctx.setLineDash([]);

  nodes.forEach((_, i) => i && drawWay(ctx, g, v, i));

  const focus = v.hover ?? v.pinned;
  if (focus !== null) {
    // The whole way from the operator to the node in question
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    for (let i = focus; i > 0; i = nodes[i].from) strokeLine(ctx, g.ways[i]);
  }

  nodes.forEach((_, i) => drawNode(ctx, g, v, i, i === focus));
  if (g.roomy) drawFooter(ctx, g, v);
  if (focus !== null && !g.bare) drawCard(ctx, g, v, focus);
}

function drawZones(ctx: Ctx, g: Graph, v: View) {
  const { w, h, t, zoneX, cluster } = g;
  const edges = [0, ...zoneX, w];
  cluster.zones.forEach((name, z) => {
    const inside = cluster.nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.x * w > edges[z] && n.x * w <= edges[z + 1]);
    const fallen = inside.filter(({ n, i }) => n.role !== 'origin' && t > v.fellAt[i]).length;
    if (fallen) {
      const tint = ctx.createLinearGradient(edges[z], 0, edges[z + 1], 0);
      tint.addColorStop(0, rgba(CRIMSON, 0.1 * (fallen / inside.length)));
      tint.addColorStop(1, rgba(CRIMSON, 0.02));
      ctx.fillStyle = tint;
      ctx.fillRect(edges[z], 0, edges[z + 1] - edges[z], h);
    }
    if (!g.roomy) return;
    ctx.font = `600 8.5px ${FONT}`;
    ctx.fillStyle = fallen === inside.length ? rgba(CRIMSON, 0.9) : MUTED;
    ctx.textAlign = 'left';
    ctx.fillText(z ? `${name} ${fallen}/${inside.length}` : name, edges[z] + 8, 13);
  });

  // Drawing paper
  ctx.fillStyle = rgba(CYAN, 0.1);
  ctx.beginPath();
  for (let x = 11; x < w; x += 22) for (let y = g.roomy ? 31 : 11; y < h; y += 22) ctx.rect(x, y, 1, 1);
  ctx.fill();

  // Discovery sweep
  const sweep = ((t / 7000) % 1.25) * w;
  const glow = ctx.createLinearGradient(sweep - 60, 0, sweep, 0);
  glow.addColorStop(0, rgba(CYAN, 0));
  glow.addColorStop(1, rgba(CYAN, 0.07));
  ctx.fillStyle = glow;
  ctx.fillRect(sweep - 60, 0, 60, h);

  // Firewalls, with a hole wherever the intrusion went through
  zoneX.forEach((x) => {
    const holes = cluster.nodes.flatMap((n, i) =>
      n.from >= 0 && g.at[n.from][0] < x && g.at[i][0] > x ? [{ y: g.at[i][1], open: t > v.fellAt[i] - JUMP_MS * 0.4 }] : []
    );
    ctx.fillStyle = rgba(CYAN, 0.24);
    for (let y = g.roomy ? 22 : 2; y < h; y += 7) {
      if (!holes.some((hole) => hole.open && Math.abs(hole.y - y - 2) < 9)) ctx.fillRect(x - 1, y, 2, 4);
    }
    holes.forEach(({ y, open }) => {
      if (open) {
        ctx.fillStyle = rgba(CRIMSON, 0.95);
        ctx.fillRect(x - 4, y - 11, 8, 1.6);
        ctx.fillRect(x - 4, y + 9.4, 8, 1.6);
      } else {
        ctx.fillStyle = '#03080f';
        ctx.strokeStyle = rgba(CYAN, 0.75);
        ctx.lineWidth = 1;
        ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
        ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
      }
    });
  });
}

function drawWay(ctx: Ctx, g: Graph, v: View, i: number) {
  const { t, ways } = g;
  const way = ways[i];
  const since = t - v.fellAt[i];
  const rgb = colorOf(g.cluster.nodes[i], since > 0);

  if (since > 0) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = rgba(rgb, 0.13);
    strokeLine(ctx, way);
  }
  ctx.lineWidth = since > 0 ? 1.6 : 1;
  ctx.strokeStyle = rgba(rgb, since > 0 ? 0.8 : 0.3);
  strokeLine(ctx, way);

  // Traffic: a steady drip on a healthy link, a stream outwards on a stolen one
  const count = since > 0 ? 3 : 1;
  for (let k = 0; k < count; k++) {
    const u = (t * (since > 0 ? 0.00042 : 0.0002) + k / count + i * 0.37) % 1;
    const p = along(way, u);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.turn);
    ctx.fillStyle = rgba(rgb, since > 0 ? 1 : 0.7);
    if (since > 0) {
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(-3, -2.8);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-3, 2.8);
      ctx.fill();
    } else ctx.fillRect(-2, -1, 4, 2);
    ctx.restore();
  }

  // The exploit on its way
  if (since > -JUMP_MS && since < 0) {
    const head = (1 + since / JUMP_MS) ** 1.6;
    for (let k = 14; k >= 0; k--) {
      const p = along(way, Math.max(0, head - k * 0.022));
      ctx.fillStyle = k ? rgba(CRIMSON, 0.75 * (1 - k / 15)) : '#ffffff';
      const size = k ? 5 - k * 0.24 : 6;
      ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
    }
  }
}

function drawNode(ctx: Ctx, g: Graph, v: View, i: number, focus: boolean) {
  const { t, r, cluster } = g;
  const node = cluster.nodes[i];
  const since = t - v.fellAt[i];
  const fallen = since > 0;
  const rgb = colorOf(node, fallen);
  const struck = since > 0 && since < 900;
  // A node under attack trembles
  const shake = since > -JUMP_MS && since < 260 ? Math.sin(t * 0.9) * 1.6 : 0;
  const x = g.at[i][0] + shake;
  const y = g.at[i][1];

  if (struck) {
    [0, 160].forEach((late) => {
      const k = clamp((since - late) / 700, 0, 1);
      if (!k || k === 1) return;
      ctx.lineWidth = 3 * (1 - k);
      ctx.strokeStyle = rgba(rgb, 0.9 * (1 - k));
      hexagon(ctx, x, y, r + k * r * 3.4);
      ctx.stroke();
    });
  } else if (fallen) {
    const k = (t / 2600 + i * 0.29) % 1;
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(rgb, 0.4 * (1 - k));
    hexagon(ctx, x, y, r + 2 + k * r * 0.9);
    ctx.stroke();
  }

  ctx.fillStyle = '#050c15';
  hexagon(ctx, x, y, r + 2.5);
  ctx.fill();
  ctx.fillStyle = struck && since < 130 ? '#ffffff' : rgba(rgb, fallen ? 0.24 : 0.09);
  hexagon(ctx, x, y, r);
  ctx.fill();
  ctx.lineWidth = focus ? 2.6 : 1.6;
  ctx.strokeStyle = focus ? '#ffffff' : rgba(rgb, fallen ? 1 : 0.8);
  ctx.stroke();
  drawIcon(ctx, node.role, x, y, r * 0.52, rgba(rgb, 1), fallen);

  if (node.hosts && r > 7) drawHosts(ctx, g, node, i, since, x - r - 4, y - r * 0.5);
  if (g.bare) return;

  // Name below, on its own plate so that traces can pass behind it
  const size = g.font;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  const name = since > 0 && since < 380 ? scramble(node.label, t) : node.label;
  const half = ctx.measureText(node.label).width / 2 + 3;
  const cx = clamp(x, half + 1, g.w - half - 1);
  const line = y + r + size + 3;
  ctx.fillStyle = PLATE;
  ctx.fillRect(cx - half, line - size, half * 2, size * (g.roomy ? 2.35 : 1.3));
  ctx.fillStyle = fallen ? PAPER : 'rgba(200, 228, 240, 0.82)';
  ctx.fillText(name, cx, line);
  if (!g.roomy) return;
  ctx.font = `500 ${size - 1.2}px ${FONT}`;
  ctx.fillStyle = fallen ? rgba(rgb, 0.95) : MUTED;
  ctx.fillText(node.addr, cx, line + size + 0.5);
}

/** Lamps for the machines behind a node, on the side no trace leaves from. Once it has fallen they turn one by one. */
function drawHosts(ctx: Ctx, g: Graph, node: ClusterNode, index: number, since: number, x: number, y: number) {
  const blinded = node.role === 'watcher';
  const step = clamp(g.r * 0.34, 3.4, 5.4);
  for (let k = 0; k < node.hosts; k++) {
    const taken = since > 250 + k * 95;
    const alive = 0.25 + 0.5 * Math.abs(Math.sin(g.t * 0.0011 * (1 + ((k * 7 + index * 3) % 5) * 0.4) + k * 2.1));
    ctx.fillStyle = taken ? (blinded ? 'rgba(120, 140, 150, 0.25)' : rgba(CRIMSON, 0.95)) : rgba(CYAN, alive);
    ctx.fillRect(x - (Math.floor(k / 3) + 1) * step, y - (k % 3) * step, step - 1.6, step - 1.6);
  }
}

function scramble(text: string, t: number): string {
  const tick = Math.floor(t / 45);
  return [...text].map((c, i) => ((tick * 7 + i * 13) % 5 < 2 ? '#%&$/01X'[(tick + i * 3) % 8] : c)).join('');
}

function drawIcon(ctx: Ctx, role: NodeRole, x: number, y: number, s: number, color: string, fallen: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.2);
  ctx.lineJoin = 'round';
  const line = (...points: number[]) => {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i] * s, points[i + 1] * s);
    ctx.stroke();
  };
  const dot = (px: number, py: number, r: number) => {
    ctx.beginPath();
    ctx.arc(px * s, py * s, r * s, 0, TURN);
    ctx.fill();
  };
  switch (role) {
    case 'origin':
      line(-0.8, 0.1, 0, -0.9, 0.8, 0.1, 0, 0.9, -0.8, 0.1);
      dot(0, 0.05, 0.28);
      break;
    case 'gateway':
      line(-0.9, -0.35, 0.8, -0.35, 0.4, -0.75);
      line(0.9, 0.35, -0.8, 0.35, -0.4, 0.75);
      break;
    case 'directory':
      line(-0.7, 0.6, -0.7, 0, 0.7, 0, 0.7, 0.6);
      line(0, 0, 0, -0.6);
      [[0, -0.7], [-0.7, 0.7], [0.7, 0.7]].forEach(([px, py]) => dot(px, py, 0.27));
      break;
    case 'database':
      [-0.6, 0, 0.6].forEach((py, i) => {
        ctx.beginPath();
        ctx.ellipse(0, py * s, 0.8 * s, 0.3 * s, 0, 0, i ? Math.PI : TURN);
        ctx.stroke();
      });
      line(-0.8, -0.6, -0.8, 0.6);
      line(0.8, -0.6, 0.8, 0.6);
      break;
    case 'camera':
      ctx.strokeRect(-0.95 * s, -0.5 * s, 1.25 * s, s);
      line(0.35, 0, 0.95, -0.5, 0.95, 0.5, 0.35, 0);
      break;
    case 'watcher':
      ctx.beginPath();
      ctx.ellipse(0, 0, s, 0.58 * s, 0, 0, TURN);
      ctx.stroke();
      dot(0, 0, 0.3);
      if (fallen) line(-0.9, 0.9, 0.9, -0.9);
      break;
    case 'voice':
      [0.35, 0.8, 0.5, 0.95, 0.3].forEach((v, i) => line(-0.8 + i * 0.4, -v, -0.8 + i * 0.4, v));
      break;
    case 'bus':
      line(-1, 0, 1, 0);
      [-0.6, 0, 0.6].forEach((px, i) => line(px, 0, px, i % 2 ? 0.75 : -0.75));
      break;
    case 'radar':
      [0.5, 0.95].forEach((r) => {
        ctx.beginPath();
        ctx.arc(-0.5 * s, 0.5 * s, r * 1.4 * s, -Math.PI / 2, 0);
        ctx.stroke();
      });
      dot(-0.5, 0.5, 0.26);
      break;
    case 'plc':
      ctx.strokeRect(-0.6 * s, -0.6 * s, 1.2 * s, 1.2 * s);
      [-0.3, 0.3].forEach((p) => {
        line(p, -0.6, p, -1);
        line(p, 0.6, p, 1);
      });
      break;
    case 'broker':
      for (let k = 0; k < 6; k++) line(0, 0, Math.cos((k * TURN) / 6) * 0.95, Math.sin((k * TURN) / 6) * 0.95);
      dot(0, 0, 0.36);
      break;
    case 'crown':
      line(-0.9, 0.65, -0.9, -0.5, -0.4, 0.05, 0, -0.8, 0.4, 0.05, 0.9, -0.5, 0.9, 0.65, -0.9, 0.65);
      break;
  }
  ctx.restore();
}

/** Blast radius on the left, the latest step on the right */
function drawFooter(ctx: Ctx, g: Graph, v: View) {
  const { w, h, t, cluster } = g;
  const machines = cluster.nodes.reduce((sum, n) => sum + n.hosts, 0);
  const taken = cluster.nodes.reduce(
    (sum, n, i) => sum + clamp(Math.floor((t - v.fellAt[i] - 250) / 95) + 1, 0, n.hosts),
    0
  );
  ctx.fillStyle = 'rgba(3, 8, 15, 0.9)';
  ctx.fillRect(0, h - 19, w, 19);
  ctx.fillStyle = rgba(CYAN, 0.16);
  ctx.fillRect(0, h - 19, w, 1);

  ctx.font = `600 9px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = MUTED;
  ctx.fillText('BLAST RADIUS', 8, h - 6);
  const share = taken / machines;
  ctx.fillStyle = rgba(CRIMSON, 0.22);
  ctx.fillRect(78, h - 13, 64, 6);
  ctx.fillStyle = rgba(CRIMSON, 1);
  ctx.fillRect(78, h - 13, 64 * share, 6);
  ctx.fillText(`${Math.round(share * 100)}%`, 148, h - 6);

  let last = -1;
  v.fellAt.forEach((at, i) => {
    if (i && at < t && (last < 0 || at >= v.fellAt[last])) last = i;
  });
  ctx.textAlign = 'right';
  if (last < 0) {
    ctx.fillStyle = MUTED;
    ctx.fillText('NO FOOTHOLD YET', w - 8, h - 6);
    return;
  }
  const { label, via } = cluster.nodes[last];
  const typed = `${label} // ${via}`.slice(0, Math.max(0, Math.floor((t - v.fellAt[last]) / 22)));
  ctx.fillStyle = PAPER;
  if (w >= 470) ctx.fillText(typed, w - 8, h - 6);
  else ctx.fillText(`${taken} / ${machines} HOSTS`, w - 8, h - 6);
}

function drawCard(ctx: Ctx, g: Graph, v: View, i: number) {
  const node = g.cluster.nodes[i];
  const fallen = g.t > v.fellAt[i];
  const rgb = colorOf(node, fallen);
  const verdict = node.role === 'origin' ? 'OPERATOR' : !fallen ? 'NOT REACHED' : node.role === 'watcher' ? 'BLINDED' : 'ROOT';
  const rows: Array<[string, string, string]> = [
    ['ADDR', node.addr, PAPER],
    ['SVC', node.service, PAPER],
    ['STATE', verdict, rgba(rgb, 1)],
    ...(fallen ? [['VIA', node.via, PAPER] as [string, string, string]] : []),
    ...(node.hosts ? [['HOSTS', String(node.hosts), PAPER] as [string, string, string]] : []),
  ];
  ctx.font = `600 9.5px ${FONT}`;
  const wide = Math.max(ctx.measureText(node.label).width + 16, ...rows.map(([, value]) => 60 + ctx.measureText(value).width));
  const tall = 22 + rows.length * 13;
  const [x, y] = g.at[i];
  const left = x + g.r + 12 + wide < g.w ? x + g.r + 12 : Math.max(2, x - g.r - 12 - wide);
  const top = clamp(y - tall / 2, 2, g.h - tall - 2);
  ctx.fillStyle = 'rgba(3, 9, 16, 0.95)';
  ctx.fillRect(left, top, wide, tall);
  ctx.strokeStyle = rgba(rgb, 0.9);
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, wide - 1, tall - 1);
  ctx.textAlign = 'left';
  ctx.fillStyle = rgba(rgb, 1);
  ctx.fillText(node.label, left + 8, top + 14);
  rows.forEach(([key, value, color], k) => {
    ctx.fillStyle = MUTED;
    ctx.fillText(key, left + 8, top + 28 + k * 13);
    ctx.fillStyle = color;
    ctx.fillText(value, left + 48, top + 28 + k * 13);
  });
}
