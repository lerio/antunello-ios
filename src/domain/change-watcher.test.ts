/**
 * Tests for the vendored change watcher.
 *
 * Run: npm test
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CHANGE_PAGE_SIZE,
  createChangeWatcher,
  createClientId,
  summarizeChanges,
  type TransactionChange,
} from '@/domain/change-watcher';

const ME = 'phone:run1';
const OTHER = 'laptop:run1';

const change = (
  id: number,
  origin: string | null,
  op: TransactionChange['op'] = 'INSERT',
  transaction_id = `t${id}`,
): TransactionChange => ({ id, origin, op, transaction_id });

/** A watcher over an in-memory log, recording what it asked the app to do. */
function setup(initial: TransactionChange[] = []) {
  const log = [...initial];
  const notices: string[] = [];
  const state = { refreshes: 0, failing: false, onFetch: () => {} };

  const watcher = createChangeWatcher({
    clientId: ME,
    fetchHead: async () => log.at(-1)?.id ?? 0,
    fetchSince: async (cursor) => {
      state.onFetch();
      if (state.failing) throw new Error('offline');
      return log.filter((row) => row.id > cursor).slice(0, CHANGE_PAGE_SIZE);
    },
    onRefresh: () => {
      state.refreshes += 1;
    },
    onNotify: (message) => notices.push(message),
  });

  return { watcher, log, notices, state };
}

describe('summarizeChanges', () => {
  it('ignores this instance’s own writes', () => {
    assert.deepEqual(summarizeChanges([change(1, ME)], ME), { refresh: false, message: null });
  });

  it('only refreshes for another tab on this device', () => {
    assert.deepEqual(summarizeChanges([change(1, 'phone:run2')], ME), {
      refresh: true,
      message: null,
    });
  });

  it('words additions from another device, without counting its own', () => {
    assert.equal(summarizeChanges([change(1, OTHER)], ME).message, '1 new transaction');
    assert.equal(
      summarizeChanges([change(1, OTHER), change(2, null), change(3, ME)], ME).message,
      '2 new transactions',
    );
  });

  it('words edits and deletes as updates', () => {
    for (const op of ['UPDATE', 'DELETE'] as const) {
      assert.equal(
        summarizeChanges([change(1, OTHER, op)], ME).message,
        'Transactions updated on another device',
      );
    }
  });

  it('does not count a row added and removed in the same batch', () => {
    const changes = [change(1, OTHER, 'INSERT', 'x'), change(2, OTHER, 'DELETE', 'x')];
    assert.equal(summarizeChanges(changes, ME).message, 'Transactions updated on another device');
  });
});

describe('createChangeWatcher', () => {
  it('only takes the cursor on the first check', async () => {
    const { watcher, notices, state } = setup([change(1, OTHER)]);
    await watcher.check();
    await watcher.check();
    assert.equal(state.refreshes, 0);
    assert.deepEqual(notices, []);
  });

  it('announces a change once', async () => {
    const { watcher, log, notices, state } = setup();
    await watcher.check();
    log.push(change(1, OTHER));
    await watcher.check();
    await watcher.check();
    assert.equal(state.refreshes, 1);
    assert.deepEqual(notices, ['1 new transaction']);
  });

  it('refreshes silently on return, then announces again', async () => {
    const { watcher, log, notices, state } = setup();
    await watcher.check();
    watcher.markAway();
    log.push(change(1, OTHER));
    await watcher.check();
    assert.equal(state.refreshes, 1);
    assert.deepEqual(notices, []);

    log.push(change(2, OTHER));
    await watcher.check();
    assert.deepEqual(notices, ['1 new transaction']);
  });

  it('stays silent if the app is left while a check is in flight', async () => {
    const { watcher, log, notices, state } = setup();
    await watcher.check();
    log.push(change(1, OTHER));
    state.onFetch = () => watcher.markAway();
    await watcher.check();
    assert.equal(state.refreshes, 1);
    assert.deepEqual(notices, []);
  });

  it('retries from the same place after a failure', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { watcher, log, notices, state } = setup();
    await watcher.check();
    log.push(change(1, OTHER));
    state.failing = true;
    await watcher.check();
    state.failing = false;
    await watcher.check();
    assert.deepEqual(notices, ['1 new transaction']);
  });

  it('does not announce twice when checks overlap', async () => {
    const { watcher, log, notices } = setup();
    await watcher.check();
    log.push(change(1, OTHER));
    await Promise.all([watcher.check(), watcher.check()]);
    assert.equal(notices.length, 1);
  });

  it('reads past one page', async () => {
    const { watcher, log, notices } = setup();
    await watcher.check();
    for (let id = 1; id <= CHANGE_PAGE_SIZE + 1; id += 1) log.push(change(id, OTHER));
    await watcher.check();
    assert.deepEqual(notices, [`${CHANGE_PAGE_SIZE + 1} new transactions`]);
  });
});

describe('createClientId', () => {
  it('keeps the device part and renews the instance part', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
    const [device1, instance1] = createClientId(storage).split(':');
    const [device2, instance2] = createClientId(storage).split(':');
    assert.equal(device1, device2);
    assert.notEqual(instance1, instance2);
  });

  it('works when storage refuses', () => {
    const refuse = () => {
      throw new Error('blocked');
    };
    assert.match(createClientId({ getItem: refuse, setItem: refuse }), /^\w+:\w+$/);
  });
});
