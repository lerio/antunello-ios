/**
 * Ordering category pickers by how recently each category was used.
 *
 * Mirrors the web app's `hooks/useCategoryRecency.ts`.
 */

/**
 * The date of the latest transaction in each category, keyed
 * `${type}|${category}`, and in each subcategory, keyed
 * `${type}|${category}|${subcategory}`.
 */
export type LastUsed = Record<string, string>;

/**
 * The latest transaction date per category and subcategory.
 *
 * @param rows The category columns and date of every transaction.
 */
export function lastUsedByCategory(
  rows: readonly { main_category: string; sub_category: string | null; type: string; date: string }[],
): LastUsed {
  const lastUsed: LastUsed = {};
  const bump = (key: string, date: string) => {
    if (!lastUsed[key] || date > lastUsed[key]) lastUsed[key] = date;
  };
  for (const row of rows) {
    const key = `${row.type}|${row.main_category}`;
    bump(key, row.date);
    if (row.sub_category) bump(`${key}|${row.sub_category}`, row.date);
  }
  return lastUsed;
}

/**
 * The items sorted most recently used first; items never used keep their
 * original order after the used ones.
 */
export function sortByRecency<T>(items: readonly T[], lastUsed: LastUsed, keyOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const da = lastUsed[keyOf(a)] ?? '';
    const db = lastUsed[keyOf(b)] ?? '';
    return da < db ? 1 : da > db ? -1 : 0;
  });
}
