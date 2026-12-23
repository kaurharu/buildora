// The mathematics of the timeline (1.10), without a database: easy to test and to reason about.
// A stage is { id, startsOn, endsOn, afterIds }. Stages without days take no part.
import { addDays, daysBetween } from '../../lib/dates.js';

// Every stage after the ones it waits for. Null when they wait for each other in a circle.
export function inOrder(stages) {
  const sorted = [];
  const placed = new Set();
  let left = stages;
  while (left.length) {
    const ready = left.filter((s) => s.afterIds.every((id) => placed.has(id)));
    if (!ready.length) return null;
    for (const s of ready) {
      sorted.push(s);
      placed.add(s.id);
    }
    left = left.filter((s) => !placed.has(s.id));
  }
  return sorted;
}

// Moves a stage later when something it waits for ends too late. It keeps its length, and nothing ever moves earlier.
export function pushLater(sorted) {
  const done = new Map();
  for (const s of sorted) {
    const ends = s.afterIds.map((id) => done.get(id)?.endsOn).filter(Boolean).sort();
    const earliest = ends.length ? addDays(ends.at(-1), 1) : null;
    const late = s.startsOn && earliest > s.startsOn ? daysBetween(s.startsOn, earliest) : 0;
    done.set(s.id, late ? { ...s, startsOn: addDays(s.startsOn, late), endsOn: addDays(s.endsOn, late) } : s);
  }
  return [...done.values()];
}

// Spare days: how much later a stage can end before the last day of the whole plan moves. None left: it is critical.
// Worked out from the end to the start, because a stage has to leave room for everything that waits for it.
export function withSpareDays(sorted) {
  const planned = sorted.filter((s) => s.startsOn);
  const finish = planned.map((s) => s.endsOn).sort().at(-1) ?? null;
  const spare = new Map();
  for (const s of planned.toReversed()) {
    const room = planned.filter((n) => n.afterIds.includes(s.id)).map((n) => spare.get(n.id) + daysBetween(s.endsOn, n.startsOn) - 1);
    spare.set(s.id, Math.min(daysBetween(s.endsOn, finish), ...room));
  }
  return { finish, spare };
}

// A first plan: one stage after the other from start to end. A stage with more jobs gets more days, and each gets at least one.
export function firstPlan(stages, start, end) {
  const extra = Math.max(daysBetween(start, end) + 1 - stages.length, 0);
  const jobs = stages.map((s) => Math.max(s.jobsTotal, 1));
  const all = jobs.reduce((a, b) => a + b, 0);
  let before = 0;
  let day = start;
  return stages.map((s, i) => {
    const share = Math.floor((extra * (before + jobs[i])) / all) - Math.floor((extra * before) / all);
    before += jobs[i];
    const startsOn = day;
    day = addDays(day, 1 + share);
    return { ...s, startsOn, endsOn: addDays(day, -1), afterIds: i ? [stages[i - 1].id] : [] };
  });
}
