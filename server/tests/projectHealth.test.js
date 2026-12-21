import { describe, it, expect } from 'vitest';
import { computeHealth } from '../src/lib/health.js';

// A 100-day project: 1 Jan to 11 Apr 2027
const base = { status: 'in_progress', jobsTotal: 20, startDate: '2027-01-01', targetEndDate: '2027-04-11' };

describe('Project health (BR-03 to BR-05)', () => {
  it('AC-C3-1: is green when progress is within 5 points of expected', () => {
    // Day 50 of 100: expected 50%, progress 46% gives a gap of 4
    const h = computeHealth({ ...base, progressPct: 46, today: '2027-02-20' });
    expect(h).toMatchObject({ color: 'green', label: 'On track', expectedPct: 50, gap: 4 });
  });

  it('AC-C3-2: is yellow (Watch) when the gap is 6 to 15 points', () => {
    const h = computeHealth({ ...base, progressPct: 38, today: '2027-02-20' });
    expect(h).toMatchObject({ color: 'yellow', label: 'Watch', gap: 12 });
  });

  it('AC-C3-3: is red (Late) when the gap is more than 15 points', () => {
    const h = computeHealth({ ...base, progressPct: 30, today: '2027-02-20' });
    expect(h).toMatchObject({ color: 'red', label: 'Late', gap: 20 });
  });

  it('AC-C3-4: is red once the target end date has passed and work is unfinished', () => {
    expect(computeHealth({ ...base, progressPct: 99, today: '2027-04-12' }).color).toBe('red');
  });

  it('AC-C3-5: is yellow and "too early" before 10% of the time, before the start, or with no jobs', () => {
    expect(computeHealth({ ...base, progressPct: 0, today: '2027-01-05' })).toMatchObject({ color: 'yellow', tooEarly: true });
    expect(computeHealth({ ...base, progressPct: 0, today: '2026-12-20' })).toMatchObject({ color: 'yellow', tooEarly: true });
    expect(computeHealth({ ...base, jobsTotal: 0, progressPct: 0, today: '2027-03-01' })).toMatchObject({ color: 'yellow', tooEarly: true });
  });

  it('is always green when completed or at 100%, even after the end date', () => {
    expect(computeHealth({ ...base, progressPct: 100, today: '2027-05-01' }).color).toBe('green');
    expect(computeHealth({ ...base, status: 'completed', progressPct: 80, today: '2027-05-01' }).color).toBe('green');
  });
});
