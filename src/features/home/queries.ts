/**
 * Home's server-computed figures.
 *
 * All the arithmetic lives in the `get_month_pace`, `get_month_movers` and
 * `get_real_net_worth_series` RPCs, shared with the web app, so the two clients
 * cannot disagree about a number. This file only passes the device's timezone
 * and maps the rows.
 */

import { useQuery } from '@tanstack/react-query';

import { qk } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';
import { deviceTimeZone } from '@/lib/time-zone';

/** Row returned by `get_month_pace`. */
type MonthPaceRow = {
  month_start: string;
  as_of_date: string;
  spent_to_date: number;
  // Absent until migration 025 has been applied.
  split_spent_to_date?: number | null;
  net_to_date: number;
  prev_month_net_to_day: number | null;
  typical_spent_to_date: number | null;
  // Absent until migration 031 has been applied.
  typical_normal_spent_to_date?: number | null;
  prior_30d_net: number;
};

type MonthPace = {
  monthStart: string;
  asOfDate: string;
  spentToDate: number;
  /** The split-across-year share of those expenses. */
  splitSpentToDate: number;
  netToDate: number;
  prevMonthNetToDay: number | null;
  typicalSpentToDate: number | null;
  /** The same, for normal (non-split) expenses only. */
  typicalNormalSpentToDate: number | null;
  prior30dNet: number;
};

/** Row returned by `get_month_movers`. */
type MonthMoverRow = {
  main_category: string;
  sub_category: string | null;
  spent_to_date: number;
  typical_to_date: number;
  delta: number;
};

export type MonthMover = {
  mainCategory: string;
  subCategory: string | null;
  /** What it has cost so far this month. */
  spentToDate: number;
  /** What a typical month would have spent by this day. */
  typicalToDate: number;
  /** What it has cost so far minus what a typical month would have by now. */
  delta: number;
};

/** Today's local date as `YYYY-MM-DD`. */
function localToday(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function currentUserId(): Promise<string | null> {
  // Local session read — getUser() would add an auth round-trip to every load.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.user.id ?? null;
}

/** The current month's spending, pace and comparisons. */
export function useMonthPace() {
  const timeZone = deviceTimeZone();
  const today = localToday(timeZone);
  // The RPC resolves the month from `p_month`, so the cache key carries it. A
  // fixed key let the persisted entry from the previous month be served as
  // this month's figures until a refetch completed.
  const monthKey = today.slice(0, 7);

  return useQuery({
    queryKey: [...qk.monthPace(), monthKey],
    queryFn: async (): Promise<MonthPace | null> => {
      const userId = await currentUserId();
      if (!userId) return null;

      const { data, error } = await supabase.rpc('get_month_pace', {
        p_user_id: userId,
        p_month: today,
        p_tz: timeZone,
      });

      if (error) throw error;

      const row = ((data ?? []) as MonthPaceRow[])[0];
      if (!row) return null;

      return {
        monthStart: row.month_start,
        asOfDate: row.as_of_date,
        spentToDate: Number(row.spent_to_date) || 0,
        splitSpentToDate: Number(row.split_spent_to_date) || 0,
        netToDate: Number(row.net_to_date) || 0,
        prevMonthNetToDay:
          row.prev_month_net_to_day === null ? null : Number(row.prev_month_net_to_day),
        typicalSpentToDate:
          row.typical_spent_to_date === null ? null : Number(row.typical_spent_to_date),
        typicalNormalSpentToDate:
          row.typical_normal_spent_to_date == null
            ? null
            : Number(row.typical_normal_spent_to_date),
        prior30dNet: Number(row.prior_30d_net) || 0,
      };
    },
  });
}

/** Categories running hot or cold against their usual pace. */
export function useMonthMovers() {
  return useQuery({
    queryKey: qk.monthMovers(),
    queryFn: async (): Promise<MonthMover[]> => {
      const userId = await currentUserId();
      if (!userId) return [];

      const timeZone = deviceTimeZone();
      const { data, error } = await supabase.rpc('get_month_movers', {
        p_user_id: userId,
        p_month: localToday(timeZone),
        p_tz: timeZone,
      });

      if (error) throw error;

      return ((data ?? []) as MonthMoverRow[]).map((row) => ({
        mainCategory: row.main_category,
        subCategory: row.sub_category,
        spentToDate: Number(row.spent_to_date) || 0,
        typicalToDate: Number(row.typical_to_date) || 0,
        delta: Number(row.delta) || 0,
      }));
    },
  });
}

