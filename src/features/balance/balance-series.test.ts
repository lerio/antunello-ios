/**
 * Tests for the balance chart's anchoring.
 *
 * The property that matters is the one the design exists for: the final point
 * equals the fund total exactly, so the chart and the number beside it can
 * never disagree.
 *
 * Run: npm test
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  anchorDeltas,
  dayAfterSameDayEarlier,
  pinPoint,
  sameDayEarlier,
} from '@/features/balance/balance-series';

describe('anchorDeltas', () => {
  const buckets = [
    { date: '2026-08-01', delta: -10 },
    { date: '2026-09-01', delta: 20 },
  ];

  it('sets the last point to the total exactly', () => {
    assert.equal(anchorDeltas(buckets, 100).at(-1)?.balance, 100);
  });

  it('walks backwards through each bucket', () => {
    // September rose by 20, so August ended at 80.
    assert.deepEqual(anchorDeltas(buckets, 100), [
      { date: '2026-08-01', balance: 80 },
      { date: '2026-09-01', balance: 100 },
    ]);
  });

  it('has no points without buckets, and still anchors a single one', () => {
    assert.deepEqual(anchorDeltas([], 100), []);
    assert.deepEqual(anchorDeltas([{ date: '2026-09-01', delta: 5 }], 100), [
      { date: '2026-09-01', balance: 100 },
    ]);
  });
});

describe('dayAfterSameDayEarlier', () => {
  it('steps back a month and a day forward', () => {
    assert.equal(dayAfterSameDayEarlier('2026-12-13', 1), '2026-11-14');
    assert.equal(dayAfterSameDayEarlier('2026-12-13', 12), '2025-12-14');
  });

  it('clamps to the last day of a shorter month', () => {
    assert.equal(dayAfterSameDayEarlier('2026-03-31', 1), '2026-03-01');
    assert.equal(dayAfterSameDayEarlier('2028-02-29', 12), '2027-03-01');
  });

  it('crosses year boundaries', () => {
    assert.equal(dayAfterSameDayEarlier('2026-01-15', 1), '2025-12-16');
  });
});

describe('sameDayEarlier', () => {
  it('returns the same calendar day, clamped to the month end', () => {
    assert.equal(sameDayEarlier('2026-12-16', 1), '2026-11-16');
    assert.equal(sameDayEarlier('2026-12-16', 12), '2025-12-16');
    assert.equal(sameDayEarlier('2026-03-31', 1), '2026-02-28');
  });
});

describe('pinPoint', () => {
  const points = [
    { date: '2026-11-02', balance: 100 },
    { date: '2026-11-09', balance: 200 },
    { date: '2026-11-23', balance: 300 },
  ];

  it('moves the covering week onto the day and balance', () => {
    const result = pinPoint(points, '2026-11-12', 150);
    assert.equal(result.index, 1);
    assert.deepEqual(result.points[1], { date: '2026-11-12', balance: 150 });
    assert.equal(points[1].balance, 200);
  });

  it('takes the first point for a day just before the series', () => {
    assert.equal(pinPoint(points, '2026-11-01', 50).index, 0);
  });

  it('pins nothing for a day well before the series', () => {
    assert.deepEqual(pinPoint(points, '2026-01-01', 50), { points, index: -1 });
  });
});
