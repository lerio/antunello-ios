/**
 * Tests for ordering categories by most recent use.
 *
 * Run: npm test
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { lastUsedByCategory, sortByRecency } from '@/features/categories/category-recency';

const rows = [
  { main_category: 'Dining', sub_category: 'Restaurants', type: 'expense', date: '2026-10-01T12:00:00Z' },
  { main_category: 'Dining', sub_category: 'Coffee', type: 'expense', date: '2026-11-20T08:00:00Z' },
  { main_category: 'Groceries', sub_category: null, type: 'expense', date: '2026-11-25T18:00:00Z' },
  { main_category: 'Dining', sub_category: null, type: 'income', date: '2026-11-30T10:00:00Z' },
];

describe('last used by category', () => {
  it('keeps the latest date per category, type and subcategory', () => {
    const lastUsed = lastUsedByCategory(rows);
    assert.equal(lastUsed['expense|Dining'], '2026-11-20T08:00:00Z');
    assert.equal(lastUsed['income|Dining'], '2026-11-30T10:00:00Z');
    assert.equal(lastUsed['expense|Dining|Restaurants'], '2026-10-01T12:00:00Z');
    assert.equal(lastUsed['expense|Groceries|null'], undefined);
  });
});

describe('sorting by recency', () => {
  it('puts the most recent first and unused ones after, in their original order', () => {
    const lastUsed = lastUsedByCategory(rows);
    const sorted = sortByRecency(['Bills', 'Dining', 'Travel', 'Groceries'], lastUsed, (c) => `expense|${c}`);
    assert.deepEqual(sorted, ['Groceries', 'Dining', 'Bills', 'Travel']);
  });
});
