const assert = require('node:assert/strict');
const test = require('node:test');
const { randomBytes, pbkdf2Sync, createDecipheriv, createCipheriv } = require('node:crypto');
const { loadModule } = require('./helpers.cjs');

const { encryptBackup, decryptBackup, MAX_BACKUP_BYTES } = loadModule(
  'src/utils/backup.js',
  { 'expo-crypto': { getRandomBytesAsync: async (length) => Uint8Array.from(randomBytes(length)) } },
  { Uint8Array },
);
const passphrase = 'Check 🔒 ગુજરાતી backup';
const date = '2026-12-08T18:30:00.000Z';
const ledger = {
  transactions: [{ id: 't1', type: 'Expense', amount: 50.25, category: 'Food', walletId: 'bank', createdAt: date, note: 'चाय 🫖\nગુજરાતી', isRecurring: true, recurringRuleId: 'r1', importSourceId: 'excel_source_1' }],
  wallets: [{ id: 'bank', name: 'Bank', initialBalance: -200, isDefault: true, createdAt: date }, { id: 'cash', name: 'Cash', initialBalance: 0 }],
  categories: [{ type: 'Expense', name: 'Food', icon: 'food', color: '#EF4444', isActive: true, isCustom: false }],
  budgets: { Food: { amount: 100, isActive: true }, Groceries: 50 },
  rules: [{ id: 'r1', type: 'Expense', category: 'Food', amount: 50.25, walletId: 'bank', note: 'चाय', frequency: 'Weekly', fromDate: date, toDate: '2026-12-31', repeatDayOfWeek: 3, isActive: true, createdAt: date, lastProcessedDate: date }],
};
const plain = (data) => JSON.parse(JSON.stringify(data));
let encrypted;
test.before(async () => {
  encrypted = await encryptBackup({
    ...ledger,
    password: 'not-part-of-backup',
    email: 'not-part-of-backup@example.com',
    transactions: [{ ...ledger.transactions[0], password: 'not-part-of-backup' }],
  }, passphrase);
});

test('backup round-trips Unicode and all ledger data without including credentials or unknown fields', async () => {
  assert.doesNotMatch(encrypted, /not-part-of-backup/);
  const envelope = JSON.parse(encrypted);
  const salt = Buffer.from(envelope.salt, 'base64');
  const nonce = Buffer.from(envelope.nonce, 'base64');
  const sealed = Buffer.from(envelope.data, 'base64');
  const key = pbkdf2Sync(passphrase, salt, 600000, 32, 'sha256');
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(Buffer.from('checkpaisa-backup:v1'));
  decipher.setAuthTag(sealed.subarray(-16));
  const interoperable = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  assert.deepEqual(JSON.parse(interoperable.toString('utf8')), ledger);
  assert.deepEqual(plain(await decryptBackup(encrypted, passphrase)), ledger);
});

test('the same ledger and passphrase receive fresh salt and nonce', async () => {
  const first = JSON.parse(encrypted);
  const second = JSON.parse(await encryptBackup(ledger, passphrase));
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.nonce, second.nonce);
  assert.notEqual(first.data, second.data);
});

test('wrong passphrase and encrypted modifications do not decode', async () => {
  const envelope = JSON.parse(encrypted);
  const sealed = Buffer.from(envelope.data, 'base64');
  sealed[4] ^= 1;
  await assert.rejects(decryptBackup(encrypted, 'This is not the correct passphrase'), /incorrect or.*damaged/i);
  await assert.rejects(decryptBackup(JSON.stringify({ ...envelope, data: sealed.toString('base64') }), passphrase), /incorrect or.*damaged/i);
});

test('rejects malformed, oversized and unknown-version files, and weak passphrases', async () => {
  await assert.rejects(decryptBackup('{}', passphrase), /not a valid/i);
  await assert.rejects(decryptBackup('x'.repeat(MAX_BACKUP_BYTES + 1), passphrase), /5 MB/i);
  await assert.rejects(decryptBackup(JSON.stringify({ format: 'checkpaisa-backup', version: 2 }), passphrase), /not supported/i);
  await assert.rejects(decryptBackup(JSON.stringify({ format: 'checkpaisa-backup', version: 1, salt: 'bad' }), passphrase), /not a valid/i);
  await assert.rejects(encryptBackup(ledger, 'short'), /at least 12/i);
  await assert.rejects(encryptBackup({ ...ledger, transactions: [{ ...ledger.transactions[0], note: 'x'.repeat(MAX_BACKUP_BYTES) }] }, passphrase), /5 MB/i);
});

test('validates ledger sections, and preserves empty legacy budgets and absent optional fields', async () => {
  await assert.rejects(encryptBackup({ ...ledger, transactions: [{ ...ledger.transactions[0], amount: 0 }] }, passphrase), /invalid transactions/i);
  await assert.rejects(encryptBackup({ ...ledger, transactions: [{ ...ledger.transactions[0], createdAt: '2026-02-30' }] }, passphrase), /invalid transactions/i);
  await assert.rejects(encryptBackup({ ...ledger, transactions: [...ledger.transactions, ...ledger.transactions] }, passphrase), /invalid transactions/i);
  await assert.rejects(encryptBackup({ ...ledger, wallets: [] }, passphrase), /invalid wallets/i);
  await assert.rejects(encryptBackup({ ...ledger, categories: [{ name: 'Food', type: 'Unknown' }] }, passphrase), /invalid categories/i);
  await assert.rejects(encryptBackup({ ...ledger, budgets: JSON.parse('{"__proto__":123}') }, passphrase), /invalid budgets/i);
  await assert.rejects(encryptBackup({ ...ledger, rules: [{ ...ledger.rules[0], repeatDayOfWeek: 7 }] }, passphrase), /invalid recurring schedules/i);
  const legacy = { ...ledger, budgets: null, transactions: [{ id: 'old', type: 'Income', amount: 22, category: 'Salary', createdAt: date }] };
  assert.deepEqual(plain(await decryptBackup(await encryptBackup(legacy, passphrase), passphrase)), legacy);
});

test('still validates decrypted data from an authenticated, independently generated file', async () => {
  const format = 'checkpaisa-backup';
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(passphrase, salt, 600000, 32, 'sha256'), nonce);
  cipher.setAAD(Buffer.from('checkpaisa-backup:v1'));
  const payload = JSON.stringify({ ...ledger, wallets: [] });
  const data = Buffer.concat([cipher.update(payload), cipher.final(), cipher.getAuthTag()]);
  const file = JSON.stringify({ format, version: 1, salt: salt.toString('base64'), nonce: nonce.toString('base64'), data: data.toString('base64') });
  await assert.rejects(decryptBackup(file, passphrase), /invalid wallets/i);
});
