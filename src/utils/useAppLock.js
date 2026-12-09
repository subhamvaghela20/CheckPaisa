import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

export const APP_LOCK_KEY = '@checkpaisa_app_lock_v1';
const cancellations = new Set(['user_cancel', 'app_cancel', 'system_cancel']);

// This is a device-wide screen lock, not an account credential or disk encryption.
export function useAppLock() {
  const [status, setStatus] = useState({ ready: false, enabled: false, locked: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const statusRef = useRef(status);
  const operation = useRef(false);
  const alive = useRef(false);
  const phase = useRef(AppState.currentState);
  const grantOnForeground = useRef(false);

  const update = (next) => {
    statusRef.current = { ...statusRef.current, ...next };
    if (alive.current) setStatus(statusRef.current);
  };

  const readPreference = async () => {
    if (operation.current) return false;
    operation.current = true;
    setBusy(true);
    setError(null);
    try {
      const stored = await AsyncStorage.getItem(APP_LOCK_KEY);
      if (stored !== null && stored !== 'true' && stored !== 'false') throw new Error('Invalid app lock setting');
      const enabled = stored === 'true';
      if (alive.current) update({ ready: true, enabled, locked: enabled });
      return true;
    } catch {
      if (alive.current) setError('Could not load the app lock setting. Try again.');
      return false;
    } finally {
      operation.current = false;
      if (alive.current) setBusy(false);
    }
  };

  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', (next) => {
      phase.current = next;
      // An iOS prompt/notification shade can make the app inactive. Only a
      // real background event invalidates a prior grant.
      if (next === 'background') {
        grantOnForeground.current = false;
        if (statusRef.current.enabled) update({ locked: true });
      } else if (next === 'active' && grantOnForeground.current) {
        grantOnForeground.current = false;
        update({ locked: false });
      }
    });
    void readPreference();
    return () => { alive.current = false; subscription.remove(); };
  }, []);

  const authenticate = async (promptMessage) => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      return { success: false, error: 'not_available' };
    }
    return LocalAuthentication.authenticateAsync({
      promptMessage,
      disableDeviceFallback: false,
      biometricsSecurityLevel: 'strong',
      cancelLabel: 'Cancel',
    });
  };

  const failureMessage = (code) => ['not_enrolled', 'not_available', 'passcode_not_set'].includes(code)
    ? 'A supported screen lock is unavailable. Set up a device PIN, passcode, or supported biometric in your phone settings.'
    : 'Device authentication was unsuccessful. Try again.';

  const grantAccess = () => {
    if (phase.current === 'background') {
      // Some Android versions launch a separate system PIN activity. A native
      // success can arrive just before our activity resumes. Keep the shield
      // mounted until the app is active, then honor that grant.
      grantOnForeground.current = true;
      update({ locked: true });
    } else update({ locked: false });
  };

  const unlock = async () => {
    if (!statusRef.current.ready) return readPreference();
    if (operation.current || !statusRef.current.locked) return false;
    operation.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await authenticate('Unlock CheckPaisa');
      if (!alive.current) return false;
      if (result.success) { grantAccess(); return true; }
      if (!cancellations.has(result.error)) setError(failureMessage(result.error));
      return false;
    } catch {
      if (alive.current) setError('Could not open device authentication. Try again.');
      return false;
    } finally {
      operation.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const setEnabled = async (value) => {
    if (operation.current || !statusRef.current.ready || statusRef.current.locked) return false;
    const next = Boolean(value);
    if (next === statusRef.current.enabled) return true;
    operation.current = true;
    setBusy(true);
    try {
      const result = await authenticate(next ? 'Turn on CheckPaisa App Lock' : 'Turn off CheckPaisa App Lock');
      if (!alive.current) return false;
      if (!result.success) {
        if (!cancellations.has(result.error)) Alert.alert('App Lock unchanged', failureMessage(result.error));
        return false;
      }
      await AsyncStorage.setItem(APP_LOCK_KEY, next ? 'true' : 'false');
      if (!alive.current) return true;
      if (next) {
        update({ enabled: true });
        grantAccess();
      } else {
        grantOnForeground.current = false;
        update({ enabled: false, locked: false });
      }
      return true;
    } catch {
      if (alive.current) Alert.alert('App Lock unchanged', 'Could not save the setting. Try again.');
      return false;
    } finally {
      operation.current = false;
      if (alive.current) setBusy(false);
    }
  };

  return { ...status, busy, error, unlock, setEnabled };
}
