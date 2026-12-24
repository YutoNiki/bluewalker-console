import { Scenario } from '../types/console';
import { getScenarioCommandAtStep } from './scenarios';

/** How close the other side is to finding us. Follows from the outcomes so far, so it is repeatable. */
export function traceLevel(scenario: Scenario, stepIndex: number): number {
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
