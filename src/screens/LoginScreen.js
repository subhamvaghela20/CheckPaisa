import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../components/AppIcon';
import { CustomAlertModal } from '../components/CustomAlertModal';
import { registerLocalAccount, verifyLocalAccount } from '../utils/localAuth';
import { green, styles } from '../styles/styles';

export function LoginScreen({ onLoginSuccess, onGuestContinue }) {
  const darkMode = false;
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Field Red Outline Validation States
  const [emailError, setEmailError] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [fullNameError, setFullNameError] = useState(false);

  // Custom Alert Popup State
  const [alertConfig, setAlertConfig] = useState({
    visible: false,
    title: '',
    message: '',
    icon: '⚠️',
  });

  const showAlert = (title, message, icon = '⚠️') => {
    setAlertConfig({ visible: true, title, message, icon });
  };

  const hideAlert = () => {
    setAlertConfig((prev) => ({ ...prev, visible: false }));
  };

  const handleModeSwitch = (signUpMode) => {
    if (submittingRef.current) return;
    setIsSignUpMode(signUpMode);
    setEmailError(false);
    setPasswordError(false);
    setFullNameError(false);
  };

  const handleGuestContinue = () => {
    if (!submittingRef.current) return onGuestContinue();
  };

  const handlePasswordHelp = () => showAlert(
    'Local password help',
    'This account is stored on this phone. CheckPaisa cannot send a reset email. If you are still signed in, back up your data before signing out.',
    '🔑',
  );

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    let hasError = false;

    setEmailError(false);
    setPasswordError(false);
    setFullNameError(false);

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    const trimmedPassword = password.trim();

    if (isSignUpMode && !trimmedName) {
      setFullNameError(true);
      hasError = true;
    }

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailError(true);
      hasError = true;
    }

    const passwordLengthValid = trimmedPassword.length >= (isSignUpMode ? 8 : 3);
    if (!passwordLengthValid) {
      setPasswordError(true);
      hasError = true;
    }

    if (hasError) {
      return showAlert('Validation Error', isSignUpMode && !passwordLengthValid
        ? 'Use at least 8 characters for your local password and check the highlighted fields.'
        : 'Please fill in all required fields highlighted in red correctly.');
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const result = isSignUpMode
        ? await registerLocalAccount({ name: trimmedName, email: trimmedEmail, password: trimmedPassword })
        : await verifyLocalAccount(trimmedEmail, trimmedPassword);
      if (result.status === 'exists') {
        setEmailError(true);
        return showAlert('Account Exists', 'This email or a similar one is already in use on this phone.');
      }
      if (result.status === 'not_found') {
        setEmailError(true);
        return showAlert('Account Not Found', 'No local account with this email was found on this phone.');
      }
      if (result.status === 'incorrect') {
        setPasswordError(true);
        return showAlert('Incorrect Password', 'The password you entered is incorrect. Please try again.');
      }
      if (result.status !== 'ok') {
        return showAlert('Local Sign-in Unavailable', 'This phone could not open the saved credential. No account data was changed.');
      }
      await onLoginSuccess(result.user);
    } catch {
      showAlert('Local Sign-in Unavailable', 'CheckPaisa could not access secure storage. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Light Mode Layout */}
      {!darkMode ? (
        <View style={styles.lightAuthContainer}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={[styles.exactAuthScrollContent, { paddingTop: insets.top + 20, paddingBottom: 140 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.lightAuthCard}>
              {/* Logo Header */}
              <View style={styles.exactAuthLogoHeaderRow}>
                <View style={[styles.exactAuthLogoCircle, { backgroundColor: green }]}>
                  <Text style={styles.exactAuthLogoRupee}>₹</Text>
                </View>
                <Text style={[styles.exactAuthLogoTextMain, { color: '#0F172A' }]}>
                  Check<Text style={{ color: green }}>Paisa</Text>
                </Text>
              </View>

              {/* Heading */}
              <Text style={[styles.exactAuthTitleLine1, { color: '#0F172A' }]}>{isSignUpMode ? 'Create Account,' : 'Welcome Back,'}</Text>
              <Text style={[styles.exactAuthTitleLine2, { color: green }]}>to CheckPaisa</Text>
              <Text style={[styles.exactAuthSubhead, { color: '#64748B' }]}>
                {isSignUpMode ? 'Create an account on this phone' : 'Sign in to your account on this phone'}
              </Text>

              {/* Full Name Input (Sign Up Only) */}
              {isSignUpMode && (
                <View style={styles.exactAuthInputGroup}>
                  <Text style={[styles.exactAuthFieldLabel, { color: '#334155' }]}>Full Name</Text>
                  <View style={[styles.lightAuthInputBox, fullNameError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                    <TextInput
                      value={fullName}
                      onChangeText={(text) => {
                        setFullName(text);
                        if (fullNameError) setFullNameError(false);
                      }}
                      placeholder="Full Name"
                      placeholderTextColor="#94A3B8"
                      autoCorrect={false}
                      style={styles.lightAuthTextInput}
                    />
                    <AppIcon name="user" color={fullNameError ? '#EF4444' : '#64748B'} size={19} />
                  </View>
                </View>
              )}

              {/* Email Group */}
              <View style={styles.exactAuthInputGroup}>
                <Text style={[styles.exactAuthFieldLabel, { color: '#334155' }]}>Email</Text>
                <View style={[styles.lightAuthInputBox, emailError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                  <TextInput
                    value={email}
                    onChangeText={(text) => {
                      setEmail(text);
                      if (emailError) setEmailError(false);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="Email"
                    placeholderTextColor="#94A3B8"
                    style={styles.lightAuthTextInput}
                  />
                  <AppIcon name="user" color={emailError ? '#EF4444' : '#64748B'} size={19} />
                </View>
              </View>

              {/* Password Group */}
              <View style={styles.exactAuthInputGroup}>
                <Text style={[styles.exactAuthFieldLabel, { color: '#334155' }]}>Password</Text>
                <View style={[styles.lightAuthInputBox, passwordError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                  <TextInput
                    value={password}
                    onChangeText={(text) => {
                      setPassword(text);
                      if (passwordError) setPasswordError(false);
                    }}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="••••••••"
                    placeholderTextColor="#94A3B8"
                    style={styles.lightAuthTextInput}
                  />
                  <View style={styles.exactAuthPasswordIconsRight}>
                    <Pressable onPress={() => setShowPassword((prev) => !prev)}>
                      <AppIcon name={showPassword ? 'eye' : 'eyeOff'} color={passwordError ? '#EF4444' : '#64748B'} size={19} />
                    </Pressable>
                    <AppIcon name="lock" color={passwordError ? '#EF4444' : '#64748B'} size={19} />
                  </View>
                </View>
              </View>

              {/* Log In / Sign Up Button */}
              <Pressable style={styles.exactAuthSubmitTouchable} onPress={handleSubmit} disabled={submitting} accessibilityState={{ disabled: submitting }}>
                <View style={[styles.exactAuthSubmitPill, { backgroundColor: green }]}>
                  <Text style={styles.exactAuthSubmitPillText}>{isSignUpMode ? 'Sign Up' : 'Log In'}</Text>
                </View>
              </Pressable>

              {/* Forgot Password? Link */}
              {!isSignUpMode && (
                <Pressable style={styles.exactAuthForgotLinkBtn} onPress={handlePasswordHelp} disabled={submitting}>
                  <Text style={[styles.exactAuthForgotLinkText, { color: green }]}>Password help</Text>
                </Pressable>
              )}
            </View>

            {/* Bottom Sign Up / Log In Toggle Row */}
            <View style={styles.exactAuthBottomLinkRow}>
              <Text style={[styles.exactAuthBottomLinkText, { color: '#64748B' }]}>
                {isSignUpMode ? 'Already have an account? ' : "Don't have an account? "}
              </Text>
              <Pressable onPress={() => handleModeSwitch(!isSignUpMode)} disabled={submitting}>
                <Text style={[styles.exactAuthBottomLinkAction, { color: green }]}>{isSignUpMode ? 'Log In' : 'Sign Up'}</Text>
              </Pressable>
            </View>

            {/* Guest Shortcut */}
            <Pressable style={{ marginTop: 14 }} onPress={handleGuestContinue} disabled={submitting}>
              <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600', textAlign: 'center' }}>Continue as Guest ➔</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
        </View>
      ) : (
        /* Dark Mode Layout */
        <LinearGradient colors={['#0B2E21', '#041710', '#010805']} style={styles.exactAuthContainer}>
          <View style={styles.exactAuthGlowTopRight} pointerEvents="none" />

          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={[styles.exactAuthScrollContent, { paddingTop: insets.top + 20, paddingBottom: 140 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.exactAuthCard}>
              {/* Logo Header */}
              <View style={styles.exactAuthLogoHeaderRow}>
                <View style={styles.exactAuthLogoCircle}>
                  <Text style={styles.exactAuthLogoRupee}>₹</Text>
                </View>
                <Text style={styles.exactAuthLogoTextMain}>
                  Check<Text style={styles.exactAuthLogoTextGreen}>Paisa</Text>
                </Text>
              </View>

              {/* Heading */}
              <Text style={styles.exactAuthTitleLine1}>{isSignUpMode ? 'Create Account,' : 'Welcome Back,'}</Text>
              <Text style={styles.exactAuthTitleLine2}>to CheckPaisa</Text>
              <Text style={styles.exactAuthSubhead}>
                {isSignUpMode ? 'Create an account on this phone' : 'Sign in to your account on this phone'}
              </Text>

              {/* Full Name Input (Sign Up Only) */}
              {isSignUpMode && (
                <View style={styles.exactAuthInputGroup}>
                  <Text style={styles.exactAuthFieldLabel}>Full Name</Text>
                  <View style={[styles.exactAuthInputBox, fullNameError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                    <TextInput
                      value={fullName}
                      onChangeText={(text) => {
                        setFullName(text);
                        if (fullNameError) setFullNameError(false);
                      }}
                      placeholder="Full Name"
                      placeholderTextColor="#475569"
                      autoCorrect={false}
                      style={styles.exactAuthTextInput}
                    />
                    <AppIcon name="user" color={fullNameError ? '#EF4444' : '#64748B'} size={19} />
                  </View>
                </View>
              )}

              {/* Email Group */}
              <View style={styles.exactAuthInputGroup}>
                <Text style={styles.exactAuthFieldLabel}>Email</Text>
                <View style={[styles.exactAuthInputBox, emailError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                  <TextInput
                    value={email}
                    onChangeText={(text) => {
                      setEmail(text);
                      if (emailError) setEmailError(false);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="Email"
                    placeholderTextColor="#475569"
                    style={styles.exactAuthTextInput}
                  />
                  <AppIcon name="user" color={emailError ? '#EF4444' : '#64748B'} size={19} />
                </View>
              </View>

              {/* Password Group */}
              <View style={styles.exactAuthInputGroup}>
                <Text style={styles.exactAuthFieldLabel}>Password</Text>
                <View style={[styles.exactAuthInputBox, passwordError && { borderColor: '#EF4444', borderWidth: 2 }]}>
                  <TextInput
                    value={password}
                    onChangeText={(text) => {
                      setPassword(text);
                      if (passwordError) setPasswordError(false);
                    }}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="••••••••"
                    placeholderTextColor="#475569"
                    style={styles.exactAuthTextInput}
                  />
                  <View style={styles.exactAuthPasswordIconsRight}>
                    <Pressable onPress={() => setShowPassword((prev) => !prev)}>
                      <AppIcon name={showPassword ? 'eye' : 'eyeOff'} color={passwordError ? '#EF4444' : '#64748B'} size={19} />
                    </Pressable>
                    <AppIcon name="lock" color={passwordError ? '#EF4444' : '#64748B'} size={19} />
                  </View>
                </View>
              </View>

              {/* Submit Pill Button */}
              <Pressable style={styles.exactAuthSubmitTouchable} onPress={handleSubmit} disabled={submitting} accessibilityState={{ disabled: submitting }}>
                <LinearGradient colors={['#10B981', '#059669']} style={styles.exactAuthSubmitPill}>
                  <Text style={styles.exactAuthSubmitPillText}>{isSignUpMode ? 'Sign Up' : 'Log In'}</Text>
                </LinearGradient>
              </Pressable>

              {/* Forgot Password? Link */}
              {!isSignUpMode && (
                <Pressable style={styles.exactAuthForgotLinkBtn} onPress={handlePasswordHelp} disabled={submitting}>
                  <Text style={styles.exactAuthForgotLinkText}>Password help</Text>
                </Pressable>
              )}
            </View>

            {/* Bottom Sign Up / Log In Toggle Row */}
            <View style={styles.exactAuthBottomLinkRow}>
              <Text style={styles.exactAuthBottomLinkText}>
                {isSignUpMode ? 'Already have an account? ' : "Don't have an account? "}
              </Text>
              <Pressable onPress={() => handleModeSwitch(!isSignUpMode)} disabled={submitting}>
                <Text style={styles.exactAuthBottomLinkAction}>{isSignUpMode ? 'Log In' : 'Sign Up'}</Text>
              </Pressable>
            </View>

            {/* Guest Shortcut */}
            <Pressable style={{ marginTop: 14 }} onPress={handleGuestContinue} disabled={submitting}>
              <Text style={{ fontSize: 13, color: '#94A3B8', fontWeight: '600', textAlign: 'center' }}>Continue as Guest ➔</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
        </LinearGradient>
      )}

      {/* Reusable Custom Alert Popup */}
      <CustomAlertModal
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        icon={alertConfig.icon}
        onConfirm={hideAlert}
      />
    </View>
  );
}
