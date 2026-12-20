import React, { useEffect, useRef } from 'react';
import { ModuleSimulationState } from '../../types/console';

interface TopologyModuleProps {
  state: ModuleSimulationState['topology'];
}

interface TopoNode {
  id: string;
  label: string;
  nx: number; // normalized 0..1
  ny: number;
  tier: string;
}

const TOPO_NODES: TopoNode[] = [
  { id: 'c2', label: 'BW-GHOST-C2', nx: 0.11, ny: 0.5, tier: 'ORIGIN' },
  { id: 'dmz', label: 'EDGE-ENVOY-GW', nx: 0.31, ny: 0.25, tier: 'DMZ' },
  { id: 'vpn', label: 'IPSEC-BASTION', nx: 0.31, ny: 0.75, tier: 'DMZ' },
  { id: 'dc01', label: 'KRB5-AD-DC01', nx: 0.55, ny: 0.5, tier: 'CORE' },
  { id: 'db', label: 'PGSQL-VAULT', nx: 0.79, ny: 0.22, tier: 'TARGET' },
  { id: 'plc', label: 'SCADA-PLC-01', nx: 0.79, ny: 0.5, tier: 'TARGET' },
  { id: 'hsm', label: 'HSM-MASTER', nx: 0.79, ny: 0.78, tier: 'CROWN' },
];

const TOPO_EDGES: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [3, 4],
  [3, 5],
  [3, 6],
];

export const TopologyModule: React.FC<TopologyModuleProps> = ({ state }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const render = (t: number) => {
      const parent = canvas.parentElement;
      const cw = Math.max(220, parent ? parent.clientWidth : 480);
      const ch = Math.max(160, parent ? parent.clientHeight : 250);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = '#040912';
        ctx.fillRect(0, 0, cw, ch);

        const compromised = stateRef.current.compromisedCount;

        // Draw edges + animated exploit sparks
        TOPO_EDGES.forEach(([fromIdx, toIdx], eIdx) => {
          const n1 = TOPO_NODES[fromIdx];
          const n2 = TOPO_NODES[toIdx];
          const x1 = n1.nx * cw;
          const y1 = n1.ny * ch;
          const x2 = n2.nx * cw;
          const y2 = n2.ny * ch;

          const isBreachedEdge = toIdx < compromised;
          ctx.strokeStyle = isBreachedEdge
            ? 'rgba(255, 42, 75, 0.7)'
            : 'rgba(0, 240, 255, 0.22)';
          ctx.lineWidth = isBreachedEdge ? 1.8 : 1;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Traveling exploit packet dot
          const prog = ((t * 0.0014 + eIdx * 0.21) % 1);
          const px = x1 + (x2 - x1) * prog;
          const py = y1 + (y2 - y1) * prog;
          ctx.fillStyle = isBreachedEdge ? '#ff2a4b' : '#00f0ff';
          ctx.beginPath();
          ctx.arc(px, py, 2.6, 0, Math.PI * 2);
          ctx.fill();
        });

        // Draw nodes with expanding compromise shockwave rings
        TOPO_NODES.forEach((node, idx) => {
          const x = node.nx * cw;
          const y = node.ny * ch;
          const isOwned = idx < compromised;
          const isOrigin = idx === 0;

          if (isOwned) {
            const ringR = 14 + ((t * 0.02 + idx * 7) % 16);
            const alpha = Math.max(0, 1 - (ringR - 14) / 16) * 0.55;
            ctx.strokeStyle = isOrigin
              ? `rgba(0, 255, 136, ${alpha})`
              : `rgba(255, 42, 75, ${alpha})`;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(x, y, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = isOrigin
            ? '#05291a'
            : isOwned
            ? '#2e0812'
            : '#071829';
          ctx.strokeStyle = isOrigin
            ? '#00ff88'
            : isOwned
            ? '#ff2a4b'
            : '#00f0ff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(x, y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Status glyph inside node
          ctx.fillStyle = isOrigin ? '#00ff88' : isOwned ? '#ff758f' : '#00f0ff';
          ctx.font = '700 8.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(isOrigin ? 'C2' : isOwned ? 'ROOT' : 'LOCK', x, y + 3);

          // Node label underneath
          ctx.fillStyle = '#dcf4ff';
          ctx.font = '600 9.5px "JetBrains Mono", monospace';
          ctx.fillText(node.label, x, y + 26);
        });

        ctx.textAlign = 'left';
        ctx.restore();
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="bw-mod-topology">
      <div className="bw-cctv-toolbar">
        <span className="bw-hud-tag">TARGET GRAPH // {state.clusterName}</span>
        <span className="bw-status-pill bw-mode-drfm_jamming">
          PWNED NODES: {state.compromisedCount} / {TOPO_NODES.length}
        </span>
      </div>
      <div className="bw-cctv-canvas-wrap">
        <canvas ref={canvasRef} className="bw-full-canvas" />
      </div>
    </div>
  );
};
