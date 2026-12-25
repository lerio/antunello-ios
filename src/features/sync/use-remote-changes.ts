/**
 * Picks up changes made on another device.
 *
 * The counterpart of the web app's `RemoteSync`: it polls the change log every
 * 15 seconds while the app is in the foreground, refetches in place and, for a
 * change made while the app is in use, says so in a banner. Which changes count
 * is decided by the vendored `domain/change-watcher`.
 */

import { useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import {
  CHANGE_PAGE_SIZE,
  POLL_INTERVAL_MS,
  createChangeWatcher,
  type TransactionChange,
} from '@/domain/change-watcher';
import { useAuth } from '@/features/auth/auth-provider';
import { invalidateAfterWrite } from '@/features/transactions/mutations';
import { clientId, supabase } from '@/lib/supabase';

// Row-level security limits both queries to the signed-in user.
async function fetchHead(): Promise<number> {
  const { data, error } = await supabase
    .from('transaction_changes')
    .select('id')
    .order('id', { ascending: false })
    .limit(1);

  if (error) throw error;
  return data[0]?.id ?? 0;
}

async function fetchSince(cursor: number): Promise<TransactionChange[]> {
  const { data, error } = await supabase
    .from('transaction_changes')
    .select('id, transaction_id, op, origin')
    .gt('id', cursor)
    .order('id')
    .limit(CHANGE_PAGE_SIZE);

  if (error) throw error;
  return data as TransactionChange[];
}

/**
 * @returns The banner text while a remote change is being announced, and a way
 *   to dismiss it.
 */
export function useRemoteChanges() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || isRestoring) return;

    const watcher = createChangeWatcher({
      clientId,
      fetchHead,
      fetchSince,
      onRefresh: () => invalidateAfterWrite(queryClient),
      onNotify: setMessage,
    });

    // The restored cache may predate changes made while the app was closed, and
    // some of it (the first transaction date) never goes stale on its own.
    invalidateAfterWrite(queryClient);

    const check = () => {
      if (AppState.currentState !== 'background') void watcher.check();
    };

    check();
    const interval = setInterval(check, POLL_INTERVAL_MS);
    // `inactive` (Control Center, a system dialog) is not leaving the app.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') watcher.markAway();
      else if (state === 'active') check();
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [userId, isRestoring, queryClient]);

  // Derived rather than cleared: nothing is shown while signed out.
  return { message: session ? message : null, dismiss: () => setMessage(null) };
}
