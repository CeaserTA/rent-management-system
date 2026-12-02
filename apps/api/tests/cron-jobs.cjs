const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { Outbox } = require('../src/jobs.js');

function fakeDb(events) {
  const log = [];
  return {
    log,
    async query(sql, values) {
      log.push({ method: 'query', sql, values });
      if (sql.includes('claim_outbox')) return { rows: events, rowCount: events.length };
      throw new Error('Unexpected database query.');
    },
    async tx(operation, accountId) {
      log.push({ method: 'tx', accountId });
      return operation({
        async query(sql, values) {
          log.push({ method: 'tx-query', accountId, sql, values });
          return { rows: [], rowCount: 1 };
        },
        release() {},
      });
    },
  };
}

test('scheduled outbox processing claims a bounded batch and acknowledges completed events', async () => {
  const db = fakeDb([
    { account_id: 'account-a', event_id: 'event-1' },
    { account_id: 'account-b', event_id: 'event-2' },
  ]);
  const outbox = new Outbox(db, undefined);
  const consumed = [];
  outbox.consume = async (job) => consumed.push(job);

  const result = await outbox.runCronBatch(2);

  assert.deepEqual(result, { claimed: 2, completed: 2, retried: 0 });
  assert.deepEqual(consumed, [
    { accountId: 'account-a', eventId: 'event-1' },
    { accountId: 'account-b', eventId: 'event-2' },
  ]);
  assert.equal(db.log[0].values[0], 2);
  assert.equal(db.log.filter((entry) => entry.sql?.includes('published_at=now()')).length, 2);
});

test('scheduled outbox processing releases a failed event for a later retry', async () => {
  const db = fakeDb([{ account_id: 'account-a', event_id: 'event-1' }]);
  const outbox = new Outbox(db, undefined);
  outbox.consume = async () => {
    throw new Error('sensitive database error');
  };

  const result = await outbox.runCronBatch();

  assert.deepEqual(result, { claimed: 1, completed: 0, retried: 1 });
  const retry = db.log.find((entry) => entry.sql?.includes('next_attempt_at'));
  assert.equal(retry.accountId, 'account-a');
  assert.deepEqual(retry.values, ['account-a', 'event-1', outbox.owner]);
});

test('scheduled outbox processing rejects unbounded batch sizes', async () => {
  const db = fakeDb([]);
  const outbox = new Outbox(db, undefined);
  await assert.rejects(() => outbox.runCronBatch(26), /from 1 to 25/);
  assert.equal(db.log.length, 0);
});
