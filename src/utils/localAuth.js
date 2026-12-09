import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const REGISTERED_USERS_KEY = '@checkpaisa_registered_users';
const GUEST_LEDGER_KEY = 'guest_checkpaisa_app';
const ledgerKey = (email) => email.toLowerCase().replace(/[^a-z0-9]/g, '_');
const sha256 = (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
const randomHex = async () => Array.from(await Crypto.getRandomBytesAsync(16), (byte) => byte.toString(16).padStart(2, '0')).join('');
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

let registryQueue = Promise.resolve();
function enqueue(action) {
  const result = registryQueue.catch(() => {}).then(action);
  registryQueue = result;
  return result;
}

export function sessionAccount(account) {
  if (!account || typeof account.email !== 'string') return null;
  return { name: account.name, email: account.email, ...(account.isGuest ? { isGuest: true } : {}) };
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function protectedCredential(password, credentialId) {
  const salt = await randomHex();
  const verifier = await sha256(`${salt}:${password}`);
  await SecureStore.setItemAsync(credentialId, `${salt}:${verifier}`, options);
}

async function legacyCredentialId(email) {
  return `checkpaisa.local.v1.${await sha256(email.toLowerCase())}`;
}

async function readRegistry() {
  const stored = await AsyncStorage.getItem(REGISTERED_USERS_KEY);
  if (stored == null) return [];
  const entries = JSON.parse(stored);
  if (!Array.isArray(entries)) throw new Error('The local account list is unavailable.');
  return entries;
}

function writeRegistry(accounts) {
  return AsyncStorage.setItem(REGISTERED_USERS_KEY, JSON.stringify(accounts));
}

async function migrateRegistry() {
  const accounts = await readRegistry();
  if (!accounts.some((account) => typeof account?.password === 'string')) return accounts;

  const migrated = [];
  for (const account of accounts) {
    if (typeof account?.password !== 'string') {
      migrated.push(account);
      continue;
    }
    const credentialId = await legacyCredentialId(account.email);
    await protectedCredential(account.password, credentialId);
    migrated.push({ ...sessionAccount(account), credentialId });
  }

  // The old registry remains intact on any secure write failure. Retrying the
  // migration overwrites the same per-account records before removing plaintext.
  await writeRegistry(migrated);
  return migrated;
}

export const migrateLocalAccounts = () => enqueue(migrateRegistry);

export function assertAvailableEmail(accounts, email, previousEmail = '') {
  const nextKey = ledgerKey(email);
  const previous = previousEmail.toLowerCase();
  if (email.toLowerCase() !== previous && (nextKey === GUEST_LEDGER_KEY || accounts.some((item) =>
    item?.email?.toLowerCase() !== previous && typeof item?.email === 'string' && ledgerKey(item.email) === nextKey))) {
    return false;
  }
  return true;
}

export function registerLocalAccount({ name, email, password }) {
  return enqueue(async () => {
    const accounts = await migrateRegistry();
    if (!assertAvailableEmail(accounts, email)) return { status: 'exists' };
    const credentialId = `checkpaisa.local.v1.random.${await randomHex()}`;
    await protectedCredential(password, credentialId);
    const user = sessionAccount({ name, email });
    await writeRegistry([...accounts, { ...user, credentialId }]);
    return { status: 'ok', user };
  });
}

export function verifyLocalAccount(email, password) {
  return enqueue(async () => {
    const accounts = await migrateRegistry();
    const account = accounts.find((item) => item?.email?.toLowerCase() === email.toLowerCase());
    if (!account) return { status: 'not_found' };
    const secret = account.credentialId && await SecureStore.getItemAsync(account.credentialId, options);
    if (typeof secret !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(secret)) return { status: 'unavailable' };
    const [salt, verifier] = secret.split(':');
    const candidate = await sha256(`${salt}:${password}`);
    if (!constantTimeEqual(candidate, verifier)) return { status: 'incorrect' };
    return { status: 'ok', user: sessionAccount(account) };
  });
}

export function deleteLocalAccount(email) {
  return enqueue(async () => {
    // Delete by local identity; do not migrate other users just to remove one.
    const accounts = await readRegistry();
    const targets = accounts.filter((item) => item?.email?.toLowerCase() === email.toLowerCase());
    if (!targets.length) return;
    // Secure deletion first makes a failed registry write fail closed.
    for (const account of targets) {
      const credentialId = account.credentialId || (typeof account.password === 'string' ? await legacyCredentialId(account.email) : null);
      if (credentialId) await SecureStore.deleteItemAsync(credentialId, options);
    }
    await writeRegistry(accounts.filter((item) => !targets.includes(item)));
  });
}

export function updateLocalAccount(oldEmail, updatedUser, migrateLedger) {
  return enqueue(async () => {
    const accounts = await migrateRegistry();
    if (!assertAvailableEmail(accounts, updatedUser.email, oldEmail)) {
      return { success: false, error: 'An account already uses this email address or a similar one.' };
    }
    await migrateLedger();
    const updatedAccounts = accounts.map((item) => item?.email?.toLowerCase() === oldEmail.toLowerCase()
      ? { ...item, name: updatedUser.name, email: updatedUser.email }
      : item);
    if (updatedAccounts.some((account, index) => account !== accounts[index])) await writeRegistry(updatedAccounts);
    return { success: true };
  });
}
