const test = require('node:test');
const assert = require('node:assert/strict');
const renderer = require('react-test-renderer');
const { loadModule, nativeMocks, React } = require('./helpers.cjs');
const { act } = renderer;

async function login(auth = {}) {
  const users = [];
  let guests = 0;
  const { mocks } = nativeMocks({ '../utils/localAuth': auth });
  const { LoginScreen } = loadModule('src/screens/LoginScreen.js', mocks);
  let tree;
  await act(async () => { tree = renderer.create(React.createElement(LoginScreen, {
    onLoginSuccess: (user) => users.push(user),
    onGuestContinue: () => { guests += 1; },
  })); });
  return {
    users,
    guests: () => guests,
    alert: () => tree.root.findByType('CustomAlertModal').props,
    set: (input, value) => act(async () => tree.root.findByProps({ placeholder: input }).props.onChangeText(value)),
    press: (copy) => act(async () => {
      let node = tree.root.findAllByType('Text').find((item) => {
        const label = item.props.children;
        return typeof label === 'string' && (label === copy || (copy instanceof RegExp && copy.test(label)));
      });
      while (node && node.type !== 'Pressable') node = node.parent;
      assert.ok(node, `Missing button: ${copy}`);
      if (!node.props.disabled) await node.props.onPress();
    }),
    close: () => act(async () => tree.unmount()),
  };
}

test('password help accurately explains that email recovery is unavailable and guest remains available', async () => {
  const ui = await login();
  try {
    await ui.press('Password help');
    assert.equal(ui.alert().visible, true);
    assert.match(ui.alert().message, /cannot send a reset email/i);
    assert.doesNotMatch(ui.alert().message, /has been sent/i);
    await ui.press(/^Continue as Guest/);
    assert.equal(ui.guests(), 1);
  } finally { await ui.close(); }
});

test('existing short legacy passwords can still sign in and failures do not open Home', async () => {
  let attempts = 0;
  const user = { name: 'Old User', email: 'one@test.com' };
  const ui = await login({
    verifyLocalAccount: async (email, password) => {
      attempts += 1;
      assert.equal(email, user.email);
      return password === '1234' ? { status: 'ok', user } : { status: 'incorrect' };
    },
  });
  try {
    await ui.set('Email', user.email);
    await ui.set('••••••••', 'wrong');
    await ui.press('Log In');
    assert.equal(ui.alert().title, 'Incorrect Password');
    assert.deepEqual(ui.users, []);
    await ui.set('••••••••', '1234');
    await ui.press('Log In');
    assert.equal(attempts, 2);
    assert.deepEqual(ui.users, [user]);
  } finally { await ui.close(); }
});

test('new signups require eight characters and wait for secure persistence before opening Home', async () => {
  let account;
  const user = { name: 'First User', email: 'one@test.com' };
  const ui = await login({
    registerLocalAccount: async (value) => {
      account = value;
      return { status: 'ok', user };
    },
  });
  try {
    await ui.press('Sign Up');
    await ui.set('Full Name', user.name);
    await ui.set('Email', user.email);
    await ui.set('••••••••', '1234');
    await ui.press('Sign Up');
    assert.match(ui.alert().message, /at least 8/i);
    assert.equal(account, undefined);
    assert.deepEqual(ui.users, []);
    await ui.set('••••••••', 'long-password');
    await ui.press('Sign Up');
    assert.equal(account.email, user.email);
    assert.equal(account.password, 'long-password');
    assert.deepEqual(ui.users, [user]);
  } finally { await ui.close(); }
});
