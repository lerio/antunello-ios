/**
 * @vendored-from antunello-app:utils/change-watcher.ts
 * @upstream-sha256 ad0901218074da522e3e6959956d244be74e325f921c5d51fdf245f860078985
 * @vendored-on 2026-12-25
 * @parity exact
 * @divergences none
 *
 * DO NOT EDIT THIS COPY IN ISOLATION.
 *
 * This file is vendored verbatim from the web app. The hash above is of the
 * upstream file after alias rewriting; it must equal the hash of everything
 * below this header. If you change the web implementation, re-run
 * `npm run vendor` and follow PARITY.md.
 */
/**
 * Detecting transaction changes made elsewhere.
 *
 * A database trigger logs every write to `transaction_changes` together with the
 * writer's client id (migration 034). The watcher asks for the rows after its
 * cursor, so what counts as "someone else's change" is recorded, not guessed
 * from timing. Each app supplies the queries and reacts to the result; this file
 * has no I/O of its own.
 */

/** Request header carrying the client id; the database trigger reads it. */
export const CLIENT_ID_HEADER = 'x-client-id';

/** How often to check while the app is in use. */
export const POLL_INTERVAL_MS = 15_000;

/** Most rows one `fetchSince` call may return; the watcher pages past it. */
export const CHANGE_PAGE_SIZE = 500;

const DEVICE_ID_KEY = 'antunello-device-id';

/** One logged write. */
export type TransactionChange = {
  id: number;
  transaction_id: string;
  op: 'INSERT' | 'UPDATE' | 'DELETE';
  /** The writer's client id; null for scripts and server-side writes. */
  origin: string | null;
};

/**
 * Builds this app instance's id, `<device>:<instance>`.
 *
 * The device part is stored, so two tabs of one browser share it. The instance
 * part is new every time.
 *
 * @param storage Where the device part is kept. Without it, or if it refuses,
 *   the device part lasts only as long as the instance.
 */
export function createClientId(storage?: {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}): string {
  const random = () => Math.random().toString(36).slice(2, 10);
  let deviceId = random();

  try {
    const stored = storage?.getItem(DEVICE_ID_KEY);
    if (stored) deviceId = stored;
    else storage?.setItem(DEVICE_ID_KEY, deviceId);
  } catch {
    // Storage blocked: keep the throwaway id.
  }

  return `${deviceId}:${random()}`;
}

/**
 * Decides what a batch of changes calls for.
 *
 * @param changes Rows after the cursor, oldest first.
 * @param clientId This instance's id.
 * @returns `refresh` if the data on screen may be stale, and the notice to show
 *   if another device caused it. This instance's writes need neither; another
 *   instance on this device needs a refresh only.
 */
export function summarizeChanges(
  changes: readonly TransactionChange[],
  clientId: string,
): { refresh: boolean; message: string | null } {
  const devicePrefix = `${clientId.split(':')[0]}:`;
  const foreign = changes.filter((change) => change.origin !== clientId);
  const elsewhere = foreign.filter((change) => !change.origin?.startsWith(devicePrefix));

  if (elsewhere.length === 0) return { refresh: foreign.length > 0, message: null };

  // A row added and removed again within one batch is not a new transaction.
  const deleted = new Set(
    changes.filter((change) => change.op === 'DELETE').map((change) => change.transaction_id),
  );
  const added = elsewhere.filter(
    (change) => change.op === 'INSERT' && !deleted.has(change.transaction_id),
  ).length;

  let message = 'Transactions updated on another device';
  if (added === 1) message = '1 new transaction';
  else if (added > 1) message = `${added} new transactions`;

  return { refresh: true, message };
}

export type ChangeWatcherOptions = {
  clientId: string;
  /** The newest change id, or 0 if there is none. */
  fetchHead: () => Promise<number>;
  /** Up to `CHANGE_PAGE_SIZE` changes with an id above the cursor, oldest first. */
  fetchSince: (cursor: number) => Promise<TransactionChange[]>;
  /** Refetch whatever is derived from transactions. */
  onRefresh: () => void;
  /** Tell the user. */
  onNotify: (message: string) => void;
};

/**
 * Tracks a cursor into the change log.
 *
 * The first `check` only takes the cursor, since the app has just loaded its
 * data. The check after `markAway` refreshes without a notice: coming back to the
 * app is expected to show current data, not to announce it.
 *
 * A failed check leaves everything as it was, so the next one retries.
 */
export function createChangeWatcher(options: ChangeWatcherOptions) {
  let cursor: number | null = null;
  let busy = false;
  // Counted rather than flagged, so that leaving while a check is in flight is
  // not forgotten when that check completes.
  let timesAway = 0;
  let timesCaughtUp = 0;

  async function fetchAllSince(from: number): Promise<TransactionChange[]> {
    const changes: TransactionChange[] = [];
    let page: TransactionChange[];
    do {
      page = await options.fetchSince(changes.at(-1)?.id ?? from);
      changes.push(...page);
    } while (page.length === CHANGE_PAGE_SIZE);
    return changes;
  }

  return {
    markAway(): void {
      timesAway += 1;
    },

    async check(): Promise<void> {
      if (busy) return;
      busy = true;
      const awayAtStart = timesAway;

      try {
        if (cursor === null) {
          cursor = await options.fetchHead();
        } else {
          const changes = await fetchAllSince(cursor);
          cursor = changes.at(-1)?.id ?? cursor;

          const { refresh, message } = summarizeChanges(changes, options.clientId);
          const silent = awayAtStart !== timesCaughtUp || timesAway !== awayAtStart;
          if (refresh) options.onRefresh();
          if (message && !silent) options.onNotify(message);
        }
        timesCaughtUp = awayAtStart;
      } catch (error) {
        console.warn('Checking for remote changes failed:', error);
      } finally {
        busy = false;
      }
    },
  };
}
