/**
 * How much net worth has changed since the same day `monthsBack` months ago.
 *
 * Net worth then = today's total minus every real transaction after that day,
 * so the difference is their sum: full amounts, hidden included, split
 * transactions not expanded. It comes from the `get_net_worth_change_since`
 * RPC shared with the web app.
 */

import { useQuery } from '@tanstack/react-query';

import { dayAfterSameDayEarlier } from '@/features/balance/balance-series';
import { qk } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';
import { deviceTimeZone } from '@/lib/time-zone';

/** Today's local date as `YYYY-MM-DD`. */
export function localToday(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function fetchChange(monthsBack: number): Promise<number> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const userId = session?.user.id;
  if (!userId) return 0;

  const timeZone = deviceTimeZone();
  const { data, error } = await supabase.rpc('get_net_worth_change_since', {
    p_user_id: userId,
    p_from: dayAfterSameDayEarlier(localToday(timeZone), monthsBack),
    p_tz: timeZone,
  });

  if (error) throw error;

  return Number(data) || 0;
}

/**
 * @param monthsBack 1 for "vs last month", 12 for "vs last year".
 * @returns The change in EUR, or undefined while loading.
 */
export function useNetWorthChange(monthsBack: number) {
  return useQuery({
    queryKey: qk.netWorthChange(monthsBack),
    queryFn: () => fetchChange(monthsBack),
    staleTime: 5 * 60 * 1000,
  });
}
