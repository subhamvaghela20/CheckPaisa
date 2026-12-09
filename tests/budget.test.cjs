const test = require('node:test');
const assert = require('node:assert/strict');
const renderer = require('react-test-renderer');
const { loadModule, nativeMocks, React } = require('./helpers.cjs');
const { act } = renderer;

const today = new Date(2026, 11, 9, 12);
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [today])); }
}
const expense = (id, walletId, amount, date = new Date(2026, 11, 9, 10)) => ({
  id, walletId, category: 'Food', type: 'Expense', amount, createdAt: date.toISOString(), note: id,
});
const categories = [{ name: 'Food', type: 'Expense', icon: 'other', color: '#64748B' }];
const wallets = [{ id: 'bank', name: 'Bank', initialBalance: 20000 }, { id: 'cash', name: 'Cash', initialBalance: 10000 }];
const transactions = [
  expense('Bank purchase', 'bank', 6000),
  expense('Cash purchase', 'cash', 5000),
  expense('Previous month', 'bank', 999, new Date(2026, 10, 30, 12)),
  expense('Later today', 'bank', 999, new Date(2026, 11, 9, 16)),
  { ...expense('Bank income', 'bank', 500), type: 'Income' },
];
const props = { transactions, wallets, budgets: { Food: 10000 }, customCategories: categories, activeWalletId: 'bank' };

function renderedText(tree) {
  return tree.root.findAllByType('Text').map((node) => node.children.filter((child) => typeof child === 'string').join('')).join('\n');
}
function loadScreen(file, name) {
  const { mocks } = nativeMocks({ '../components/VoiceMicButton': { VoiceMicButton: 'VoiceMicButton' } });
  mocks['react-native'].Animated = {
    View: 'AnimatedView', Value: class { setValue() {} }, timing: () => ({ start() {} }),
  };
  return loadModule(file, mocks, { Date: FixedDate })[name];
}

test('Home budget agrees across wallets while the balance and transactions stay wallet-scoped', async () => {
  const Home = loadScreen('src/screens/HomeScreen.js', 'HomeScreen');
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(Home, props)); });
  const bank = renderedText(tree);
  assert.match(bank, /₹11,000 \/ ₹10,000/);
  assert.match(bank, /All-wallet budget exceeded/);
  assert.match(bank, /₹13,501/); // Includes Bank's prior-month purchase and income; no Cash or future transactions.
  assert.match(bank, /Bank purchase/);
  assert.doesNotMatch(bank, /Cash purchase|Later today/);
  await act(async () => tree.update(React.createElement(Home, { ...props, activeWalletId: 'cash', darkMode: true })));
  const cash = renderedText(tree);
  assert.match(cash, /₹11,000 \/ ₹10,000/);
  assert.match(cash, /₹5,000/);
  assert.match(cash, /Cash purchase/);
  assert.doesNotMatch(cash, /Bank purchase/);
  await act(async () => tree.unmount());
});

test('Budget totals and category alerts include both wallets but exclude future and prior-month expenses', async () => {
  const Budget = loadScreen('src/screens/BudgetScreen.js', 'BudgetScreen');
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(Budget, props)); });
  const output = renderedText(tree);
  assert.match(output, /All wallets \/ active limits/);
  assert.match(output, /₹11,000 \/ ₹10,000/);
  assert.match(output, /Food budget exceeded by ₹1,000/);
  await act(async () => tree.unmount());
});
