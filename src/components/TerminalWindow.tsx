import React, { useEffect, useRef } from 'react';
import { getScenarioCommandAtStep } from '../data/scenarios';
import { Scenario } from '../types/console';

export interface TerminalHistoryEntry {
  id: string;
  kind: 'banner' | 'command' | 'stdout' | 'system';
  prompt?: string;
  text: string;
  level?: 'info' | 'ok' | 'warn' | 'err' | 'dim' | 'highlight';
}

interface TerminalWindowProps {
  scenario: Scenario;
  stepIndex: number;
  typedCount: number;
  isExecuting: boolean;
  history: TerminalHistoryEntry[];
  onResetScenario: () => void;
}

export const TerminalWindow: React.FC<TerminalWindowProps> = ({
  scenario,
  stepIndex,
  typedCount,
  isExecuting,
  history,
  onResetScenario,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history, typedCount, isExecuting, stepIndex]);

  const isEndlessPhase = stepIndex >= scenario.commands.length;
  const currentCmd = getScenarioCommandAtStep(scenario, stepIndex);
  // STRICT RULE: Only slice the actually typed characters. NEVER display upcoming ghost/grayed-out characters!
  const visibleTypedText = currentCmd.command.slice(0, typedCount);

  const progressPct = Math.min(
    100,
    Math.round((typedCount / Math.max(1, currentCmd.command.length)) * 100)
  );

  return (
    <div className="bw-terminal-root" data-testid="terminal-root">
      <div className="bw-terminal-statusbar">
        <div className="bw-term-status-left">
          <span className="bw-pulse-dot" />
          <span className="bw-term-op">{scenario.codename}</span>
          <span className="bw-term-sep">//</span>
          <span className="bw-term-step">{currentCmd.stepLabel}</span>
        </div>
        <div className="bw-term-status-right">
          <span className="bw-term-buf">
            BUF {typedCount}/{currentCmd.command.length} ({progressPct}%)
          </span>
          {isEndlessPhase && (
            <button
              type="button"
              className="bw-term-replay-btn"
              onClick={onResetScenario}
            >
              RESTART OP
            </button>
          )}
        </div>
      </div>

      <div className="bw-terminal-output" ref={scrollRef} data-testid="terminal-output">
        {history.map((item) => {
          if (item.kind === 'banner') {
            return (
              <div key={item.id} className="bw-term-line bw-term-banner">
                {item.text}
              </div>
            );
          }
          if (item.kind === 'command') {
            return (
              <div key={item.id} className="bw-term-line bw-term-cmd-executed">
                <span className="bw-term-prompt">{item.prompt}</span>{' '}
                <span className="bw-term-cmd-text">{item.text}</span>
              </div>
            );
          }
          return (
            <div
              key={item.id}
              className={`bw-term-line bw-term-stdout bw-lvl-${item.level || 'info'}`}
            >
              {item.text}
            </div>
          );
        })}

        {/* Active Input Prompt Line — STRICTLY NO GHOST TEXT */}
        {!isExecuting && (
          <div className="bw-term-active-line" data-testid="terminal-active-line">
            <span className="bw-term-prompt">{currentCmd.prompt}</span>{' '}
            <span className="bw-term-typed" data-testid="terminal-typed-text">
              {visibleTypedText}
            </span>
            <span className="bw-term-cursor" aria-hidden="true" />
          </div>
        )}

        {isExecuting && (
          <div className="bw-term-executing">
            <span className="bw-spinner-glyph">◢</span> EXECUTING TACTICAL STREAM...
          </div>
        )}
      </div>

      <div className="bw-terminal-footer">
        <span>[ANY KEY] +1 CHAR</span>
        <span>•</span>
        <span>[BACKSPACE] -1 CHAR</span>
        <span>•</span>
        <span>[ENTER] EXECUTE</span>
        <span>•</span>
        <span>
          {isEndlessPhase
            ? `ENDLESS LIVE-OPS ACTIVE (CMD #${stepIndex + 1})`
            : `MISSION PHASE ${stepIndex + 1}/${scenario.commands.length}`}
        </span>
      </div>
    </div>
  );
};
