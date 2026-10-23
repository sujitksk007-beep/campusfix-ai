import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

test('missing login RPC fails closed and logs only a safe operation label and code', async () => {
  const { limitAuth } = loadTs('lib/auth-rate-limit.ts');
  const messages = [];
  const original = console.error;
  console.error = value => messages.push(value);
  let calls = 0;
  try {
    await assert.rejects(limitAuth({ rpc: async name => {
      calls++;
      assert.equal(name, 'college_auth_attempt');
      return { data: null, error: { code: 'PGRST202', message: 'private-provider-details' } };
    } }, 'private-user@nitp.ac.in'), error => error.status === 503 && error.message.includes('Database setup is incomplete'));
    assert.equal(calls, 1);
    assert.deepEqual(messages.map(JSON.parse), [{ event: 'database_schema_unavailable', code: 'PGRST202', operation: 'auth.rate_limit.college_auth_attempt' }]);
  } finally { console.error = original; }
});
