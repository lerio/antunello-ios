/**
 * When each category and subcategory was last used, for ordering the
 * transaction form's pickers.
 *
 * Loads the category columns and date of every transaction, in pages, the same
 * way as the web app. Empty until loaded.
 */

import { useQuery } from '@tanstack/react-query';

import { fetchAllBatches } from '@/domain/fetch-all';
import { lastUsedByCategory, type LastUsed } from '@/features/categories/category-recency';
import { qk } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';

const EMPTY: LastUsed = {};

export function useCategoryRecency(): LastUsed {
  const { data } = useQuery({
    queryKey: qk.categoryRecency(),
    queryFn: async () => {
      const rows = await fetchAllBatches<{ main_category: string; sub_category: string | null; type: string; date: string }>(
        (from, to) =>
          supabase
            .from('transactions')
            .select('main_category, sub_category, type, date')
            .order('id')
            .range(from, to),
      );
      return lastUsedByCategory(rows);
    },
  });
  return data ?? EMPTY;
}
