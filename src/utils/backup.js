import { gcm } from '@noble/ciphers/aes';
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { Buffer } from 'buffer';
import { getRandomBytesAsync } from 'expo-crypto';

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
export const MIN_BACKUP_PASSPHRASE_LENGTH = 12;
const FORMAT = 'checkpaisa-backup';
const VERSION = 1;
const ITERATIONS = 600000;
const SALT_LENGTH = 16;
const NONCE_LENGTH = 12;
const KEY_LENGTH = 32;
const TAG_LENGTH = 16;
const AAD = Uint8Array.from(Buffer.from(`${FORMAT}:v${VERSION}`, 'utf8'));

const obj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const str = (value) => typeof value === 'string';
const nonempty = (value) => str(value) && value.trim().length > 0;
const positive = (value) => Number.isFinite(value) && value > 0;
const bool = (value) => typeof value === 'boolean';
function isoDate(value) {
  const match = str(value) && /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const dateOnly = new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isFinite(dateOnly.getTime()) && dateOnly.toISOString().slice(0, 10) === match[1];
}
const txType = (value) => value === 'Income' || value === 'Expense';
const between = (min, max) => (value) => Number.isInteger(value) && value >= min && value <= max;
const optional = (predicate) => (value) => value === undefined || predicate(value);

function invalid(section) {
  throw new Error(`The backup contains invalid ${section}. No data was restored.`);
}

// Pick only ledger fields. Never persist arbitrary properties, credentials, or device settings.
function project(value, fields, section) {
  if (!obj(value)) invalid(section);
  const result = {};
  for (const [field, predicate] of Object.entries(fields)) {
    const entry = Object.prototype.hasOwnProperty.call(value, field) ? value[field] : undefined;
    if (!predicate(entry)) invalid(section);
    if (entry !== undefined) result[field] = entry;
  }
  return result;
}

const entryFields = {
  id: nonempty,
  type: txType,
  category: nonempty,
  amount: positive,
  walletId: optional(nonempty),
  note: optional(str),
};

function checkArray(value, mapper, section, distinctKey) {
  if (!Array.isArray(value)) invalid(section);
  const rows = value.map(mapper);
  if (distinctKey && new Set(rows.map(distinctKey)).size !== rows.length) invalid(section);
  return rows;
}

function normalize(data) {
  if (!obj(data)) invalid('data');

  const transactions = checkArray(data.transactions, (entry) => project(entry, {
    ...entryFields,
    createdAt: isoDate,
    isRecurring: optional(bool),
    recurringRuleId: optional(nonempty),
    importSourceId: optional(nonempty),
  }, 'transactions'), 'transactions', (tx) => tx.id);

  const wallets = checkArray(data.wallets, (entry) => project(entry, {
    id: nonempty,
    name: nonempty,
    initialBalance: Number.isFinite,
    isDefault: optional(bool),
    createdAt: optional(isoDate),
  }, 'wallets'), 'wallets', (wallet) => wallet.id);
  if (wallets.length === 0) invalid('wallets');

  const categories = checkArray(data.categories, (entry) => project(entry, {
    name: nonempty,
    type: txType,
    icon: optional(str),
    color: optional((value) => str(value) && /^#[0-9a-f]{6}$/i.test(value)),
    isActive: optional(bool),
    isCustom: optional(bool),
  }, 'categories'), 'categories', (category) => JSON.stringify([category.type, category.name]));

  const rules = checkArray(data.rules, (entry) => {
    const rule = project(entry, {
      ...entryFields,
      createdAt: optional(isoDate),
      frequency: (value) => ['Daily', 'Weekly', 'Monthly'].includes(value),
      fromDate: isoDate,
      toDate: isoDate,
      repeatDayOfWeek: optional(between(0, 6)),
      repeatDayOfMonth: optional(between(1, 31)),
      isActive: optional(bool),
      lastProcessedDate: (value) => value == null || isoDate(value),
    }, 'recurring schedules');
    // Same-calendar-day schedules can have different timestamp hours; avoid using
    // the restoring device's timezone to reject a schedule from the other device.
    if (Date.parse(rule.fromDate) - Date.parse(rule.toDate) >= 24 * 60 * 60 * 1000) invalid('recurring schedules');
    return rule;
  }, 'recurring schedules', (rule) => rule.id);

  const budgetAmount = (value) => Number.isFinite(value) && value >= 0;
  let budgets = null;
  if (data.budgets !== null) {
    if (!obj(data.budgets)) invalid('budgets');
    budgets = Object.fromEntries(Object.entries(data.budgets).map(([name, entry]) => {
      if (!nonempty(name) || ['__proto__', 'prototype', 'constructor'].includes(name)) invalid('budgets');
      const value = budgetAmount(entry) ? entry : project(entry, { amount: budgetAmount, isActive: optional(bool) }, 'budgets');
      return [name, value];
    }));
  }
  return { transactions, wallets, categories, budgets, rules };
}

function passphraseBytes(passphrase) {
  if (!str(passphrase) || Array.from(passphrase.trim()).length < MIN_BACKUP_PASSPHRASE_LENGTH || passphrase.length > 512) {
    throw new Error(`Use a backup passphrase of at least ${MIN_BACKUP_PASSPHRASE_LENGTH} characters and no more than 512.`);
  }
  // Do not normalize or trim the actual passphrase supplied by the user.
  return Uint8Array.from(Buffer.from(passphrase, 'utf8'));
}

function parseJson(text) {
  try { return JSON.parse(text); }
  catch { throw new Error('This is not a valid CheckPaisa backup file.'); }
}

function sealedField(value, expectedLength) {
  if (!str(value)) throw new Error('This is not a valid CheckPaisa backup file.');
  const buffer = Buffer.from(value, 'base64');
  if (buffer.toString('base64') !== value || (expectedLength !== undefined && buffer.length !== expectedLength)) {
    throw new Error('This is not a valid CheckPaisa backup file.');
  }
  return Uint8Array.from(buffer);
}

const derive = (password, salt) => pbkdf2Async(sha256, password, salt, { c: ITERATIONS, dkLen: KEY_LENGTH });

export async function encryptBackup(data, passphrase) {
  const payload = Buffer.from(JSON.stringify(normalize(data)), 'utf8');
  // Include the authentication tag, base64 expansion, and envelope overhead.
  if (4 * Math.ceil((payload.length + TAG_LENGTH) / 3) + 256 > MAX_BACKUP_BYTES) {
    payload.fill(0);
    throw new Error('This backup exceeds the 5 MB file limit.');
  }
  let password;
  let key;
  try {
    password = passphraseBytes(passphrase);
    const salt = await getRandomBytesAsync(SALT_LENGTH);
    const nonce = await getRandomBytesAsync(NONCE_LENGTH);
    key = await derive(password, salt);
    const encrypted = gcm(key, nonce, AAD).encrypt(payload);
    return JSON.stringify({
      format: FORMAT,
      version: VERSION,
      salt: Buffer.from(salt).toString('base64'),
      nonce: Buffer.from(nonce).toString('base64'),
      data: Buffer.from(encrypted).toString('base64'),
    });
  } finally {
    password?.fill(0);
    key?.fill(0);
    payload.fill(0);
  }
}

export async function decryptBackup(text, passphrase) {
  if (!str(text) || text.length > MAX_BACKUP_BYTES || Buffer.byteLength(text, 'utf8') > MAX_BACKUP_BYTES) {
    throw new Error('Choose a CheckPaisa backup file of 5 MB or less.');
  }

  const envelope = parseJson(text);
  if (!obj(envelope) || envelope.format !== FORMAT) throw new Error('This is not a valid CheckPaisa backup file.');
  if (envelope.version !== VERSION) throw new Error('This backup version is not supported by this version of CheckPaisa.');
  const salt = sealedField(envelope.salt, SALT_LENGTH);
  const nonce = sealedField(envelope.nonce, NONCE_LENGTH);
  const data = sealedField(envelope.data);
  if (data.length <= TAG_LENGTH) throw new Error('This is not a valid CheckPaisa backup file.');

  const password = passphraseBytes(passphrase);
  let key;
  let plaintext;
  try {
    key = await derive(password, salt);
    try { plaintext = gcm(key, nonce, AAD).decrypt(data); }
    catch { throw new Error('The passphrase is incorrect or the backup file is damaged.'); }
    return normalize(parseJson(Buffer.from(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength).toString('utf8')));
  } finally {
    password.fill(0);
    key?.fill(0);
    plaintext?.fill(0);
  }
}
