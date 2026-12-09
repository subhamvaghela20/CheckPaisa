const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { loadModule } = require('./helpers.cjs');

function storage() {
  const data = new Map();
  const native = {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
    multiRemove: async (keys) => keys.forEach((key) => data.delete(key)),
    multiSet: async (pairs) => pairs.forEach(([key, value]) => data.set(key, value)),
  };
  const protectedData = new Map();
  const secure = {
    __esModule: true,
    getItemAsync: async (key) => protectedData.get(key) ?? null,
    setItemAsync: async (key, value) => { protectedData.set(key, value); },
    deleteItemAsync: async (key) => { protectedData.delete(key); },
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
  };
  const mocks = {
    '@react-native-async-storage/async-storage': native,
    'expo-secure-store': secure,
    'expo-crypto': {
      CryptoDigestAlgorithm: { SHA256: 'SHA256' },
      getRandomBytesAsync: async (length) => randomBytes(length),
      digestStringAsync: async (_algorithm, value) => createHash('sha256').update(value).digest('hex'),
    },
  };
  const api = loadModule('src/utils/storage.js', mocks);
  return { data, native, secure, protectedData, api, auth: loadModule('src/utils/localAuth.js', mocks) };
}
test('account deletion removes recurring schedules as well as ledger data', async () => {
  const { api } = storage();
  await api.saveLedger([], [{ id: 'r' }], 'one@test.com');
  await api.deleteUserData('one@test.com');
  assert.equal((await api.loadRecurringRules('one@test.com')).length, 0);
});
test('email changes migrate schedules, transactions and related data', async () => {
  const { api } = storage();
  await api.saveLedger([], [{ id: 'r' }], 'one@test.com', { budgets: { Food: 100 } });
  assert.equal((await api.updateUserProfile('one@test.com', { email: 'two@test.com', name: 'Two' })).success, true);
  assert.equal((await api.loadRecurringRules('two@test.com'))[0].id, 'r');
  assert.equal((await api.loadRecurringRules('one@test.com')).length, 0);
  assert.equal((await api.loadBudgets('two@test.com')).Food, 100);
});
test('ledger writes report failures and subsequent writes can recover', async () => {
  const { api, native } = storage();
  const write = native.multiSet;
  native.multiSet = async () => { throw new Error('disk full'); };
  await assert.rejects(api.saveLedger([], [], 'one@test.com'), /disk full/);
  native.multiSet = write;
  await api.saveLedger([], [{ id: 'recovered' }], 'one@test.com');
  assert.equal((await api.loadRecurringRules('one@test.com'))[0].id, 'recovered');
});
test('malformed persisted arrays do not reach screens', async () => {
  const { api, data } = storage();
  data.set('@checkpaisa_tx_one_test_com', 'null');
  data.set('@checkpaisa_recurring_rules_one_test_com', '{}');
  assert.equal((await api.loadTransactions('one@test.com')).length, 0);
  assert.equal((await api.loadRecurringRules('one@test.com')).length, 0);
});


const REGISTRY_KEY = '@checkpaisa_registered_users';
const SESSION_KEY = '@checkpaisa_active_user';

test('startup migrates existing passwords without changing the active account and never modifies ledgers', async () => {
  const { data, protectedData, api, auth } = storage();
  const legacy = { name: 'One', email: 'one@test.com', password: 'older-password' };
  data.set(REGISTRY_KEY, JSON.stringify([legacy]));
  data.set(SESSION_KEY, JSON.stringify(legacy));
  await api.saveLedger([], [{ id: 'schedule' }], legacy.email);
  const user = await api.loadUser();
  assert.equal(user.email, legacy.email);
  assert.equal(user.password, undefined);
  assert.doesNotMatch(data.get(REGISTRY_KEY), /older-password|"password"/);
  assert.doesNotMatch(data.get(SESSION_KEY), /older-password|"password"/);
  assert.equal(protectedData.size, 1);
  assert.doesNotMatch([...protectedData.values()][0], /older-password/);
  assert.equal((await auth.verifyLocalAccount(legacy.email, 'incorrect')).status, 'incorrect');
  assert.equal((await auth.verifyLocalAccount('ONE@test.com', legacy.password)).user.email, legacy.email);
  assert.equal((await api.loadRecurringRules(legacy.email))[0].id, 'schedule');
});

test('secure storage failure preserves existing registry and the active session; later startup can retry', async () => {
  const { data, secure, api, auth } = storage();
  const saved = JSON.stringify([{ name: 'One', email: 'one@test.com', password: 'old-password' }]);
  data.set(REGISTRY_KEY, saved);
  data.set(SESSION_KEY, JSON.stringify({ name: 'One', email: 'one@test.com' }));
  const setItemAsync = secure.setItemAsync;
  secure.setItemAsync = async () => { throw new Error('keychain unavailable'); };
  assert.equal((await api.loadUser()).email, 'one@test.com');
  assert.equal(data.get(REGISTRY_KEY), saved);
  await assert.rejects(auth.verifyLocalAccount('one@test.com', 'old-password'), /unavailable/);
  secure.setItemAsync = setItemAsync;
  assert.equal((await auth.verifyLocalAccount('one@test.com', 'old-password')).status, 'ok');
  assert.doesNotMatch(data.get(REGISTRY_KEY), /old-password|"password"/);
});

test('new local accounts never seed demo accounts and rename keeps both credentials isolated', async () => {
  const { data, protectedData, api, auth } = storage();
  assert.equal((await auth.verifyLocalAccount('user@example.com', '1234')).status, 'not_found');
  assert.equal((await auth.registerLocalAccount({ name: 'Guest impostor', email: 'guest@checkpaisa.app', password: 'secure-pass' })).status, 'exists');
  assert.equal((await auth.registerLocalAccount({ name: 'One', email: 'one@test.com', password: 'first-password' })).status, 'ok');
  assert.equal((await auth.registerLocalAccount({ name: 'Collision', email: 'one@test-com', password: 'secure-pass' })).status, 'exists');
  assert.equal((await api.updateUserProfile('one@test.com', { name: 'One', email: 'two@test.com' })).success, true);
  assert.equal((await auth.registerLocalAccount({ name: 'New One', email: 'one@test.com', password: 'second-password' })).status, 'ok');
  assert.equal((await auth.verifyLocalAccount('two@test.com', 'first-password')).status, 'ok');
  assert.equal((await auth.verifyLocalAccount('one@test.com', 'second-password')).status, 'ok');
  assert.equal(protectedData.size, 2);
  assert.doesNotMatch(data.get(REGISTRY_KEY), /first-password|second-password|"password"/);
  await api.deleteUserData('one@test.com');
  assert.equal((await auth.verifyLocalAccount('one@test.com', 'second-password')).status, 'not_found');
  assert.equal((await auth.verifyLocalAccount('two@test.com', 'first-password')).status, 'ok');
  assert.equal(protectedData.size, 1);
});
