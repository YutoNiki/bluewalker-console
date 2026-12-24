import React, { memo, useLayoutEffect, useRef } from 'react';
import { getScenarioCommandAtStep } from '../data/scenarios';
import { Scenario } from '../types/console';

export interface TerminalHistoryEntry {
  id: string;
  kind: 'banner' | 'command' | 'stdout' | 'system';
  commandId?: string;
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

const SHELL_TOKENS = /\s+|"(?:[^"\\]|\\.)*"?|'[^']*'?|&&|\|\||[|;<>&]+|[^\s"'|;<>&]+/g;

function tokenClass(token: string, isCommandSlot: boolean): string {
  if (/^["']/.test(token)) return 'bw-sh-str';
  if (/^[|;<>&]/.test(token)) return 'bw-sh-op';
  if (/^-/.test(token)) return 'bw-sh-flag';
  if (/^[A-Z_][A-Z0-9_]*=/.test(token)) return 'bw-sh-var';
  if (isCommandSlot) return 'bw-sh-cmd';
  if (/^(0x[\da-f]+|[\d.:/,-]+)$/i.test(token)) return 'bw-sh-num';
  if (/[/~]/.test(token)) return 'bw-sh-path';
  return 'bw-sh-arg';
}

/**
 * Colors shell syntax. It only ever receives text that is already on screen (typed or executed), so it
 * cannot leak upcoming characters, and the spans concatenate back to exactly the same string.
 */
function highlightShell(text: string): React.ReactNode[] {
  let commandSlot = true;
  return (text.match(SHELL_TOKENS) ?? []).map((token, i) => {
    if (/^\s/.test(token)) return token;
    const cls = tokenClass(token, commandSlot);
    if (cls === 'bw-sh-op') commandSlot = !/^[<>]/.test(token);
    else if (cls !== 'bw-sh-var') commandSlot = token === 'sudo';
    return (
      <span key={i} className={cls}>
        {token}
      </span>
    );
  });
}

const HistoryLines: React.FC<{ history: TerminalHistoryEntry[] }> = memo(function HistoryLines({
  history,
}) {
  return (
    <>
      {history.map((item) => {
        if (item.kind === 'command') {
          return (
            <div
              key={item.id}
              className="bw-term-line bw-term-cmd-executed"
              data-command-id={item.commandId}
            >
              <span className="bw-term-prompt">{item.prompt}</span>{' '}
              <span className="bw-term-cmd-text">{highlightShell(item.text)}</span>
            </div>
          );
        }
        return (
          <div
            key={item.id}
            className={`bw-term-line ${item.kind === 'banner' ? 'bw-term-banner' : `bw-term-stdout bw-lvl-${item.level || 'info'}`}`}
          >
            {item.text}
          </div>
        );
      })}
    </>
  );
});

export const TerminalWindow: React.FC<TerminalWindowProps> = ({
  scenario,
  stepIndex,
  typedCount,
  isExecuting,
  history,
  onResetScenario,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Before paint, so the active line never flashes below the fold
  useLayoutEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history, typedCount, isExecuting, stepIndex]);

  // Tiles change height without any terminal state changing: keep the prompt in view then, too
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
        <HistoryLines history={history} />

        {/* Active Input Prompt Line — STRICTLY NO GHOST TEXT */}
        {!isExecuting && (
          <div className="bw-term-active-line" data-testid="terminal-active-line">
            <span className="bw-term-prompt">{currentCmd.prompt}</span>{' '}
            <span className="bw-term-typed" data-testid="terminal-typed-text">
              {highlightShell(visibleTypedText)}
            </span>
            {/* Keyed to the keystroke so the cursor stays solid while typing and only blinks when idle */}
            <span key={typedCount} className="bw-term-cursor" aria-hidden="true" />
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
        <span>[BACKSPACE] -1 CHAR</span>
        <span>[ENTER] EXECUTE</span>
        <span className="bw-term-footer-phase">
          {isEndlessPhase
            ? `ENDLESS LIVE-OPS ACTIVE (CMD #${stepIndex + 1})`
            : `MISSION PHASE ${stepIndex + 1}/${scenario.commands.length}`}
        </span>
      </div>
    </div>
  );
};
