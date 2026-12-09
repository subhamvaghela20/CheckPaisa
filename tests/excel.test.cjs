const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const { exportTransactionsExcel, importTransactionsExcel } = require('../src/utils/excel.js');
const options = { wallets: [{ id: 'w1' }], activeWalletId: 'w1', rules: [{ id: 'r1' }] };
const tx = { id: '000123', type: 'Expense', category: 'Food', amount: 123.45, createdAt: '2026-09-08T09:06:48.000Z', note: '=not a formula\nગુજરાતી, "lunch"', walletId: 'w1', recurringRuleId: 'r1' };
function workbook(rows, type = 'xlsx') {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Transactions');
  return XLSX.write(book, { bookType: type, type: 'base64' });
}
test('genuine xlsx round-trips amounts, dates, identifiers, Unicode and notes', () => {
  const file = exportTransactionsExcel([tx]);
  assert.ok(file.startsWith('UEsDB'));
  const result = importTransactionsExcel(file, options).transactions[0];
  for (const key of Object.keys(tx)) assert.equal(result[key], tx[key], key);
  const sheet = XLSX.read(file, { type: 'base64' }).Sheets.Transactions;
  assert.equal(sheet.D2.t, 'n'); assert.equal(sheet.F2.f, undefined);
});
test('legacy Excel workbook and ISO dates import', () => {
  const file = workbook([['Type', 'Category', 'Amount', 'Date'], ['Income', 'Salary', 5000, '2026-09-01']], 'biff8');
  assert.equal(importTransactionsExcel(file, options).transactions[0].amount, 5000);
});
test('renamed CSV and invalid bytes are rejected', () => {
  assert.throws(() => importTransactionsExcel(Buffer.from('Type,Amount\nExpense,50').toString('base64')), /genuine Excel/);
});
test('bad rows fail the entire import instead of silently losing records', () => {
  for (const row of [['Expense', 'Food', -1, '2026-09-01'], ['Expense', 'Food', 1, '2026-02-30'], ['Other', 'Food', 1, '2026-09-01']]) {
    assert.throws(() => importTransactionsExcel(workbook([['Type', 'Category', 'Amount', 'Date'], row])), /Nothing was imported/);
  }
});
test('missing columns and formulas are rejected', () => {
  assert.throws(() => importTransactionsExcel(workbook([['Type'], ['Expense']])), /Missing column/);
  assert.throws(() => importTransactionsExcel(workbook([['Type', 'Category', 'Amount', 'Date'], ['Expense', 'Food', { t: 'n', v: 5, f: '2+3' }, '2026-09-01']])), /replace formulas/);
});
test('unknown wallets map to selected wallet; import never creates schedules', () => {
  const result = importTransactionsExcel(exportTransactionsExcel([{ ...tx, walletId: 'missing' }]), { ...options, rules: [] });
  assert.equal(result.reassignedWallets, 1);
  assert.equal(result.transactions[0].walletId, 'w1');
  assert.equal(result.transactions[0].isRecurring, false);
});
test('rows without IDs get repeatable identifiers', () => {
  const file = workbook([['Type', 'Category', 'Amount', 'Date'], ['Expense', 'Food', 2, '2026-09-01']]);
  assert.equal(importTransactionsExcel(file).transactions[0].id, importTransactionsExcel(file).transactions[0].id);
});

test('first import keeps both identical no-ID expenses; subsequent imports skip both', () => {
  const { dedupeImportedTransactions } = require('../src/utils/importDedup.js');
  const row = ['Expense', 'Food', 50, '2026-09-01'];
  const file = workbook([['Type', 'Category', 'Amount', 'Date'], row, row]);
  const wallets = [{ id: 'w1' }, { id: 'w2' }];
  const imported = importTransactionsExcel(file, { wallets, activeWalletId: 'w1' }).transactions;
  const first = dedupeImportedTransactions([], imported);
  assert.equal(first.length, 2);
  assert.notEqual(first[0].id, first[1].id);
  assert.notEqual(first[0].importSourceId, first[1].importSourceId);
  assert.deepEqual(dedupeImportedTransactions(first, importTransactionsExcel(file, { wallets, activeWalletId: 'w1' }).transactions), []);
  assert.deepEqual(dedupeImportedTransactions(first, importTransactionsExcel(file, { wallets, activeWalletId: 'w2' }).transactions), []);
});

test('an old import ID is recognized and previously lost duplicate rows can be recovered', () => {
  const { dedupeImportedTransactions } = require('../src/utils/importDedup.js');
  const row = ['Expense', 'Food', 50, '2026-09-01'];
  const file = workbook([['Type', 'Category', 'Amount', 'Date'], row, row]);
  const imported = importTransactionsExcel(file).transactions;
  const { importSourceId, ...oldEntry } = imported[0];
  let legacyHash = 2166136261;
  for (const char of JSON.stringify([oldEntry.type, oldEntry.category, oldEntry.amount, oldEntry.createdAt, oldEntry.note, oldEntry.walletId])) {
    legacyHash = Math.imul(legacyHash ^ char.charCodeAt(0), 16777619);
  }
  oldEntry.id = `import_${(legacyHash >>> 0).toString(16)}`;
  assert.deepEqual(dedupeImportedTransactions([oldEntry], imported), [imported[1]]);
});

test('explicit Excel IDs are still deduplicated', () => {
  const { dedupeImportedTransactions } = require('../src/utils/importDedup.js');
  const file = workbook([['ID', 'Type', 'Category', 'Amount', 'Date'],
    ['explicit', 'Expense', 'Food', 50, '2026-09-01'],
    ['explicit', 'Expense', 'Food', 50, '2026-09-01']]);
  const imported = importTransactionsExcel(file).transactions;
  assert.equal(dedupeImportedTransactions([], imported).length, 1);
  assert.deepEqual(dedupeImportedTransactions([imported[0]], imported), []);
});

test('reimport after editing a transaction and switching wallets does not duplicate it', () => {
  const { applyTransactionSave } = require('../src/utils/ledger.js');
  const { dedupeImportedTransactions } = require('../src/utils/importDedup.js');
  const file = workbook([['Type', 'Category', 'Amount', 'Date'], ['Expense', 'Food', 50, '2026-09-01']]);
  const wallets = [{ id: 'w1' }, { id: 'w2' }];
  const initial = importTransactionsExcel(file, { wallets, activeWalletId: 'w1' }).transactions;
  const { importSourceId, ...edited } = initial[0];
  const { transactions } = applyTransactionSave(initial, [], { ...edited, amount: 55 }, null);
  assert.equal(transactions[0].amount, 55);
  assert.equal(transactions[0].importSourceId, importSourceId);
  assert.deepEqual(dedupeImportedTransactions(transactions, importTransactionsExcel(file, { wallets, activeWalletId: 'w2' }).transactions), []);
});
