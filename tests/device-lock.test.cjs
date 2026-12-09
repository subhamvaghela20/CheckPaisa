const { test } = require('node:test');
const assert = require('node:assert/strict');
const { act, create } = require('react-test-renderer');
const { loadModule, nativeMocks, React } = require('./helpers.cjs');

async function createHarness({ stored = null, platform = 'android' } = {}) {
  const { mocks, alerts } = nativeMocks();
  const native = mocks['react-native'];
  let listener;
  native.Platform.OS = platform;
  native.AppState.addEventListener = (name, callback) => {
    assert.equal(name, 'change');
    listener = callback;
    return { remove() { listener = null; } };
  };
  const prompts = [];
  const writes = [];
  const answers = [];
  let readFailed = false;
  let writeFailed = false;
  mocks['@react-native-async-storage/async-storage'] = {
    async getItem(key) {
      assert.equal(key, '@checkpaisa_app_lock_v1');
      if (readFailed) throw Error('read');
      return stored;
    },
    async setItem(key, value) {
      assert.equal(key, '@checkpaisa_app_lock_v1');
      if (writeFailed) throw Error('write');
      writes.push(value);
      stored = value;
    },
  };
  mocks['expo-local-authentication'] = {
    async authenticateAsync(options) {
      prompts.push(options);
      return answers.shift() || { success: false, error: 'user_cancel' };
    },
  };
  const { useAppLock } = loadModule('src/utils/useAppLock.js', mocks);
  let api;
  const Harness = () => { api = useAppLock(); return null; };
  let tree;
  return {
    get api() { return api; },
    writes, prompts, answers, alerts,
    failRead(value) { readFailed = value; },
    failWrite(value) { writeFailed = value; },
    async start() { await act(async () => { tree = create(React.createElement(Harness)); }); },
    async stop() { await act(async () => { tree.unmount(); }); },
    async setState(value) { await act(async () => { native.AppState.currentState = value; listener(value); }); },
    async setEnabled(value) { let result; await act(async () => { result = await api.setEnabled(value); }); return result; },
    async unlock() { let result; await act(async () => { result = await api.unlock(); }); return result; },
  };
}

test('App Lock is off by default, requires confirmation, then relocks on background but not inactive', async () => {
  const h = await createHarness();
  await h.start();
  try {
    assert.equal(h.api.ready, true);
    assert.equal(h.api.enabled, false);
    assert.equal(h.api.locked, false);
    assert.equal(await h.setEnabled(true), false);
    assert.deepEqual(h.writes, []);
    h.answers.push({ success: true });
    assert.equal(await h.setEnabled(true), true);
    assert.equal(h.prompts.at(-1).disableDeviceFallback, false);
    assert.deepEqual(h.writes, ['true']);
    await h.setState('inactive');
    assert.equal(h.api.locked, false);
    await h.setState('background');
    await h.setState('active');
    assert.equal(h.api.locked, true);
    assert.equal(h.prompts.length, 2); // no automatic prompts
  } finally { await h.stop(); }
});

test('an enabled lock protects a cold start; cancellation keeps it locked and manual retry works', async () => {
  const h = await createHarness({ stored: 'true' });
  await h.start();
  try {
    assert.equal(h.api.locked, true);
    assert.equal(await h.setEnabled(false), false);
    assert.equal(h.prompts.length, 0);
    assert.equal(await h.unlock(), false);
    assert.equal(h.api.locked, true);
    h.answers.push({ success: true });
    assert.equal(await h.unlock(), true);
    assert.equal(h.api.locked, false);
    assert.equal(await h.setEnabled(false), false);
    assert.equal(h.api.enabled, true);
    h.answers.push({ success: true });
    assert.equal(await h.setEnabled(false), true);
    assert.equal(h.api.enabled, false);
    assert.deepEqual(h.writes, ['false']);
  } finally { await h.stop(); }
});

test('native device PIN can resolve just before app resumes without exposing the background screen', async () => {
  const h = await createHarness({ stored: 'true' });
  await h.start();
  try {
    let resolvePrompt;
    h.answers.push(new Promise((resolve) => { resolvePrompt = resolve; }));
    let unlocking;
    await act(async () => { unlocking = h.api.unlock(); });
    assert.equal(h.api.busy, true);
    assert.equal(await h.unlock(), false);
    assert.equal(h.prompts.length, 1);
    await h.setState('background');
    await act(async () => { resolvePrompt({ success: true }); await unlocking; });
    assert.equal(h.api.locked, true);
    await h.setState('active');
    assert.equal(h.api.locked, false);
    await h.setState('background');
    await h.setState('active');
    assert.equal(h.api.locked, true);
  } finally { await h.stop(); }
});

test('a failed setting read does not open the app; a failed write leaves lock disabled', async () => {
  const h = await createHarness();
  h.failRead(true);
  await h.start();
  try {
    assert.equal(h.api.ready, false);
    assert.match(h.api.error, /Could not load/);
    h.failRead(false);
    assert.equal(await h.unlock(), true);
    assert.equal(h.api.ready, true);
    h.failWrite(true);
    h.answers.push({ success: true });
    assert.equal(await h.setEnabled(true), false);
    assert.equal(h.api.enabled, false);
    assert.equal(h.alerts.at(-1)[0], 'App Lock unchanged');
  } finally { await h.stop(); }
});

test('lock screen is opaque, accessible, non-dismissible and forwards intentional retries', async () => {
  const { mocks } = nativeMocks({ 'expo-status-bar': { StatusBar: 'StatusBar' } });
  const { AppLockScreen } = loadModule('src/components/AppLockScreen.js', mocks);
  let unlocks = 0;
  const onUnlock = () => { unlocks++; };
  let tree;
  await act(async () => {
    tree = create(React.createElement(AppLockScreen, { visible: true, loading: true, busy: false, darkMode: true, error: 'Try again.', onUnlock }));
  });
  try {
    const dialog = tree.root.findByType('Modal');
    assert.equal(dialog.props.transparent, false);
    assert.equal(dialog.props.presentationStyle, 'fullScreen');
    dialog.props.onRequestClose();
    assert.equal(unlocks, 0);
    const retry = tree.root.findByType('Pressable');
    assert.equal(retry.props.accessibilityRole, 'button');
    retry.props.onPress();
    assert.equal(unlocks, 1);
    await act(async () => { tree.update(React.createElement(AppLockScreen, { visible: false, onUnlock })); });
    assert.equal(tree.root.findAllByType('Modal').length, 0);
  } finally { await act(async () => { tree.unmount(); }); }
});
