import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function AppLockScreen({ visible, loading, busy, darkMode, error, onUnlock }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  const waiting = loading && !error;
  const title = waiting ? 'Opening CheckPaisa' : loading ? 'Could not open CheckPaisa' : 'CheckPaisa is locked';
  const detail = error || (waiting ? null : 'Use your device screen lock to continue.');
  return (
    <Modal visible animationType="none" transparent={false} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <StatusBar style={darkMode ? 'light' : 'dark'} translucent backgroundColor="transparent" />
      <View accessibilityViewIsModal style={[styles.surface, darkMode && styles.darkSurface, {
        paddingTop: insets.top + 24, paddingRight: insets.right + 24,
        paddingBottom: insets.bottom + 24, paddingLeft: insets.left + 24,
      }]}>
        <Text accessibilityRole="header" style={[styles.title, darkMode && styles.darkTitle]}>{title}</Text>
        {detail ? <Text accessibilityLiveRegion="polite" style={[styles.detail, darkMode && styles.darkDetail]}>{detail}</Text> : null}
        {waiting ? <ActivityIndicator color={darkMode ? '#6EE7B7' : '#047857'} /> : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={onUnlock}
            style={({ pressed }) => [styles.button, (pressed || busy) && styles.buttonPressed]}
          >
            <Text style={styles.buttonLabel}>{busy ? 'Checking…' : loading ? 'Try again' : 'Unlock'}</Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center' },
  darkSurface: { backgroundColor: '#040C08' },
  title: { color: '#0F172A', fontSize: 24, fontWeight: '700', textAlign: 'center', marginBottom: 14 },
  darkTitle: { color: '#F1F5F9' },
  detail: { color: '#475569', fontSize: 16, textAlign: 'center', marginBottom: 22, maxWidth: 480 },
  darkDetail: { color: '#CBD5E1' },
  button: { backgroundColor: '#047857', minHeight: 48, minWidth: 146, justifyContent: 'center', alignItems: 'center', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 20 },
  buttonPressed: { opacity: 0.74 },
  buttonLabel: { fontSize: 16, color: '#FFFFFF', fontWeight: '700' },
});
