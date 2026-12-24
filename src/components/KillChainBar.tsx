import React, { memo, useEffect, useMemo, useState } from 'react';
import { getScenarioCommandAtStep } from '../data/scenarios';
import { OverlayStyle, Scenario, ScenarioCommand } from '../types/console';

interface KillChainBarProps {
  scenario: Scenario;
  stepIndex: number;
  typedCount: number;
  isExecuting: boolean;
  startedAt: number;
  onJumpToCommand: (commandId: string) => void;
}

const VISIBLE_STEPS = 10;

const OUTCOME_CLASS: Record<OverlayStyle, string> = {
  ALERT: 'is-crimson',
  PASSED: 'is-emerald',
  BREACH: 'is-amber',
  SATELLITE_LOCK: 'is-cyan',
  TRACE_EVADED: 'is-sky',
  EMP_JAM: 'is-magenta',
};

/** How close the other side is to finding us. Follows from the outcomes so far, so it is repeatable. */
function traceLevel(scenario: Scenario, stepIndex: number): number {
  let level = 6;
  for (let i = Math.max(0, stepIndex - 24); i < stepIndex; i++) {
    const type = getScenarioCommandAtStep(scenario, i).effect.overlay?.type;
    if (type === 'ALERT') level = 94;
    else if (type === 'TRACE_EVADED') level = 11;
    else if (type === 'PASSED') level = 4;
    else level = Math.min(88, level + (type === 'BREACH' ? 13 : type === 'EMP_JAM' ? 10 : 6));
  }
  return level;
}

const MissionClock: React.FC<{ startedAt: number }> = ({ startedAt }) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const pad = (v: number) => String(v).padStart(2, '0');
  return (
    <span className="bw-kc-clock" title="Time since mission start">
      T+{pad(Math.floor(s / 3600))}:{pad(Math.floor(s / 60) % 60)}:{pad(s % 60)}
    </span>
  );
};

export const KillChainBar: React.FC<KillChainBarProps> = memo(function KillChainBar({
  scenario,
  stepIndex,
  typedCount,
  isExecuting,
  startedAt,
  onJumpToCommand,
}) {
  const isEndless = stepIndex >= scenario.commands.length;
  // LIVE-OPS: the ten slots become a conveyor that always ends at the current operation
  const first = isEndless ? stepIndex - VISIBLE_STEPS + 1 : 0;
  // Upcoming commands never reach this array: the bar cannot spoil what has not been reached
  const reached = useMemo(() => {
    const list: ScenarioCommand[] = [];
    for (let i = first; i <= stepIndex; i++) list.push(getScenarioCommandAtStep(scenario, i));
    return list;
  }, [first, scenario, stepIndex]);

  const trace = useMemo(() => traceLevel(scenario, stepIndex), [scenario, stepIndex]);
  const typedRatio = typedCount / Math.max(1, reached[reached.length - 1].command.length);

  return (
    <div
      className={`bw-killchain ${isExecuting ? 'is-executing' : ''}`}
      data-testid="killchain-bar"
      role="group"
      aria-label="Mission kill chain"
    >
      <span className="bw-kc-title">{isEndless ? 'LIVE-OPS' : 'KILL-CHAIN'}</span>

      <ol key={first} className={`bw-kc-track ${first > 0 ? 'is-conveyor' : ''}`}>
        {Array.from({ length: VISIBLE_STEPS }, (_, slot) => {
          const step = first + slot;
          const num = String(step + 1).padStart(2, '0');
          const cmd = reached[slot];
          if (!cmd) {
            return (
              <li key={step} className="bw-kc-step is-ahead" title={`PHASE ${num} // LOCKED`}>
                <span className="bw-kc-num">{num}</span>
              </li>
            );
          }
          if (step === stepIndex) {
            return (
              <li
                key={step}
                className="bw-kc-step is-current"
                aria-current="step"
                title={cmd.stepLabel}
              >
                <span
                  className="bw-kc-fill"
                  style={{ transform: `scaleX(${typedRatio})` }}
                  aria-hidden="true"
                />
                <span className="bw-kc-num">{num}</span>
                <span className="bw-kc-tactic">{cmd.killChain.tactic}</span>
              </li>
            );
          }
          const outcome = cmd.effect.overlay ? OUTCOME_CLASS[cmd.effect.overlay.type] : 'is-cyan';
          return (
            <li
              key={step}
              className={`bw-kc-step is-done ${outcome} ${step === stepIndex - 1 ? 'is-latest' : ''}`}
            >
              <button
                type="button"
                onClick={() => onJumpToCommand(cmd.id)}
                title={`${cmd.stepLabel}\nATT&CK ${cmd.killChain.technique} — click to find it in the shell log`}
              >
                <span className="bw-kc-num">{num}</span>
                <span className="bw-kc-tactic">{cmd.killChain.tactic}</span>
                <span className="bw-kc-tech">{cmd.killChain.technique}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div
        className={`bw-kc-trace ${trace >= 80 ? 'is-hot' : trace >= 45 ? 'is-warm' : ''}`}
        title="Counter-trace exposure"
      >
        <span>TRACE</span>
        <span className="bw-kc-trace-bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${trace / 100})` }} />
        </span>
        <strong>{trace}%</strong>
      </div>

      <MissionClock startedAt={startedAt} />
    </div>
  );
});
