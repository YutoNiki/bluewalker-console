import React, { useEffect, useRef } from 'react';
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

  const isScenarioComplete = stepIndex >= scenario.commands.length;
  const currentCmd = !isScenarioComplete ? scenario.commands[stepIndex] : null;
  // STRICT RULE: Only slice the actually typed characters. NEVER display upcoming ghost/grayed-out characters!
  const visibleTypedText = currentCmd ? currentCmd.command.slice(0, typedCount) : '';

  const progressPct = currentCmd
    ? Math.min(100, Math.round((typedCount / Math.max(1, currentCmd.command.length)) * 100))
    : 100;

  return (
    <div className="bw-terminal-root" data-testid="terminal-root">
      {/* Tactical status sub-bar inside terminal */}
      <div className="bw-terminal-statusbar">
        <div className="bw-term-status-left">
          <span className="bw-pulse-dot" />
          <span className="bw-term-op">{scenario.codename}</span>
          <span className="bw-term-sep">//</span>
          <span className="bw-term-step">
            {currentCmd ? currentCmd.stepLabel : 'ALL OBJECTIVES COMPLETED'}
          </span>
        </div>
        <div className="bw-term-status-right">
          {currentCmd && (
            <span className="bw-term-buf">
              BUF {typedCount}/{currentCmd.command.length} ({progressPct}%)
            </span>
          )}
          {isScenarioComplete && (
            <button
              type="button"
              className="bw-term-replay-btn"
              onClick={onResetScenario}
            >
              RE-ARM SCENARIO
            </button>
          )}
        </div>
      </div>

      {/* Scrollable stdout & command log */}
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
        {!isExecuting && currentCmd && (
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
            <span className="bw-spinner-glyph">◢</span> EXECUTING PAYLOAD STREAM...
          </div>
        )}

        {!isExecuting && isScenarioComplete && (
          <div className="bw-term-complete-box">
            <div>[✓] {scenario.codename} — ALL 4 TACTICAL PHASES EXECUTED.</div>
            <div className="bw-term-complete-hint">
              Press [R] or click &quot;RE-ARM SCENARIO&quot; to replay, or switch operation from the Top Bar.
            </div>
          </div>
        )}
      </div>

      {/* Subtle operator hint footer (contains no command spoiler/ghost text) */}
      <div className="bw-terminal-footer">
        <span>KEYSTROKE ENGINE: [ANY KEY] +1 CHAR</span>
        <span>•</span>
        <span>[BACKSPACE] -1 CHAR</span>
        <span>•</span>
        <span>[ENTER] EXECUTE PAYLOAD</span>
        <span>•</span>
        <span>GLOBAL CAPTURE: ACTIVE</span>
      </div>
    </div>
  );
};
