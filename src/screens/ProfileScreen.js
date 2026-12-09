import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { exportTransactionsExcel, importTransactionsExcel, EXCEL_MIME, MAX_EXCEL_BYTES } from '../utils/excel';
import { encryptBackup, decryptBackup, MAX_BACKUP_BYTES, MIN_BACKUP_PASSPHRASE_LENGTH } from '../utils/backup';
import { ruleStatus } from '../utils/recurringProcessor';
import { AppIcon } from '../components/AppIcon';
import { CustomAlertModal } from '../components/CustomAlertModal';
import { green, styles } from '../styles/styles';

const BACKUP_MIME = 'application/vnd.checkpaisa.backup';
// Give Android/iOS a chance to paint the working state before running the KDF.
const letBackupStatusRender = () => new Promise((resolve) => setTimeout(resolve, 50));

const CURRENCIES = [
  { label: 'INR (₹)', symbol: '₹', code: 'INR' },
  { label: 'USD ($)', symbol: '$', code: 'USD' },
  { label: 'EUR (€)', symbol: '€', code: 'EUR' },
  { label: 'GBP (£)', symbol: '£', code: 'GBP' },
];

export function ProfileScreen({
  user,
  transactions = [],
  categories = [],
  budgets = null,
  currency = 'INR (₹)',
  onSelectCurrency,
  darkHome = false,
  appearance = 'system',
  onSelectAppearance,
  notifications = true,
  onToggleNotifications,
  onOpenEditBudget,
  onOpenManageCategories,
  onOpenManageRecurring,
  recurringRules = [],
  onUpdateProfile,
  onLogout,
  onDeleteAccount,
  onImportTransactions,
  onRestoreBackup,
  appLockEnabled = false,
  appLockUpdating = false,
  onToggleAppLock,
  onResetAllData,
  onAdd,
  onNavigate,
  wallets = [],
  activeWalletId = 'default_wallet',
  onSelectWallet,
  onAddWallet,
  onRenameWallet,
  onDeleteWallet,
}) {
  const darkMode = darkHome;
  const [activeTab, setActiveTab] = useState('Profile');
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const fileBusyRef = useRef(false);
  const [backupDialog, setBackupDialog] = useState(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupConfirmation, setBackupConfirmation] = useState('');
  const [backupError, setBackupError] = useState('');
  const [backupStatus, setBackupStatus] = useState('');

  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showAddWalletModal, setShowAddWalletModal] = useState(false);
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletBalance, setNewWalletBalance] = useState('');
  const [editingWallet, setEditingWallet] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [renameBalance, setRenameBalance] = useState('');
  const insets = useSafeAreaInsets();

  const isGuest = Boolean(user?.isGuest || user?.email === 'guest@checkpaisa.app');
  const userName = user?.name || (isGuest ? 'Guest User' : 'Siddharajsinh');
  const userEmail = user?.email || 'guest@checkpaisa.app';
  const initial = userName.charAt(0).toUpperCase();

  const [editName, setEditName] = useState(userName);
  const [editEmail, setEditEmail] = useState(userEmail);


  // Reusable Rounded Custom Alert Modal state
  const [alertModal, setAlertModal] = useState({
    visible: false,
    title: '',
    message: '',
    icon: '⚠️',
    confirmText: 'OK',
    cancelText: null,
    isDestructive: false,
    onConfirm: null,
  });

  const showAlert = (config) => {
    setAlertModal({
      visible: true,
      title: config.title || 'Notice',
      message: config.message || '',
      icon: config.icon || 'ℹ️',
      confirmText: config.confirmText || 'OK',
      cancelText: config.cancelText || null,
      isDestructive: Boolean(config.isDestructive),
      onConfirm: () => {
        closeAlert();
        config.onConfirm?.();
      },
    });
  };

  const closeAlert = () => {
    setAlertModal((prev) => ({ ...prev, visible: false }));
  };

  const navigate = (tab) => {
    setActiveTab(tab);
    onNavigate?.(tab);
  };

  const handleOpenEditProfile = () => {
    setEditName(userName);
    setEditEmail(userEmail);
    setShowEditProfileModal(true);
  };

  const handleSaveProfile = async () => {
    const trimmedName = editName.trim();
    const trimmedEmail = editEmail.trim();
    if (!trimmedName) {
      return showAlert({ title: 'Invalid Name', message: 'Please enter your name.', icon: '⚠️' });
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      return showAlert({ title: 'Invalid Email', message: 'Please enter a valid email address.', icon: '⚠️' });
    }

    const result = await onUpdateProfile({ name: trimmedName, email: trimmedEmail, isGuest });
    if (!result?.success) {
      return showAlert({ title: 'Profile Not Updated', message: result?.error || 'Could not save profile changes. Please try again.' });
    }
    setShowEditProfileModal(false);
  };

  const handleExportExcel = async () => {
    if (fileBusyRef.current) return;
    if (!transactions.length) return showAlert({ title: 'No Data to Export', message: 'There are no transactions to export.' });
    fileBusyRef.current = true;
    setFileBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
      const content = exportTransactionsExcel(transactions);
      const fileUri = `${FileSystem.cacheDirectory}checkpaisa-transactions-${Date.now()}.xlsx`;
      await FileSystem.writeAsStringAsync(fileUri, content, { encoding: FileSystem.EncodingType.Base64 });
      await Sharing.shareAsync(fileUri, { mimeType: EXCEL_MIME, UTI: 'org.openxmlformats.spreadsheetml.sheet', dialogTitle: 'Save or share Excel workbook' });
    } catch (error) {
      showAlert({ title: 'Export Error', message: error.message || 'Could not export the Excel workbook.' });
    } finally { fileBusyRef.current = false; setFileBusy(false); }
  };

  const handleImportExcel = async () => {
    if (fileBusyRef.current) return;
    fileBusyRef.current = true;
    setFileBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [EXCEL_MIME, 'application/vnd.ms-excel'], copyToCacheDirectory: true, multiple: false,
      });
      if (result.canceled) return;
      const file = result.assets?.[0];
      if (!file || !/\.(xlsx|xls)$/i.test(file.name)) throw new Error('Select an Excel file (.xlsx or .xls).');
      const info = await FileSystem.getInfoAsync(file.uri);
      if (!info.exists || (file.size || info.size || 0) > MAX_EXCEL_BYTES) throw new Error('Choose an accessible Excel file smaller than 5 MB.');
      const content = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
      const parsed = importTransactionsExcel(content, { wallets, activeWalletId, rules: recurringRules, categories });
      const summary = await onImportTransactions(parsed.transactions);
      showAlert({ title: 'Import Complete', message: `${summary.imported} transaction(s) imported. ${summary.duplicates} duplicate(s) skipped.${parsed.reassignedWallets ? ' Unknown wallets were assigned to your selected wallet.' : ''} Recurring schedules are not created by import.`, icon: '✅' });
    } catch (error) {
      showAlert({ title: 'Import Error', message: error.message || 'Could not import the Excel workbook.' });
    } finally { fileBusyRef.current = false; setFileBusy(false); }
  };

  const closeBackupDialog = (force = false) => {
    if (!force && fileBusyRef.current) return;
    Keyboard.dismiss();
    setBackupDialog(null);
    setBackupPassphrase('');
    setBackupConfirmation('');
    setBackupError('');
  };

  const pickBackup = async () => {
    if (fileBusyRef.current) return;
    fileBusyRef.current = true;
    setFileBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const file = picked.assets?.[0];
      const info = file?.uri && await FileSystem.getInfoAsync(file.uri);
      if (!info?.exists || info.isDirectory || !/\.checkpaisa$/i.test(file.name || '') ||
          Number(file.size || 0) > MAX_BACKUP_BYTES || Number(info.size || 0) > MAX_BACKUP_BYTES) {
        throw new Error('Choose a CheckPaisa backup (.checkpaisa) no larger than 5 MB.');
      }
      setBackupError('');
      setBackupDialog({ mode: 'restore', uri: file.uri });
    } catch (error) {
      showAlert({ title: 'Could not open backup', message: error.message || 'Choose a valid CheckPaisa backup file.' });
    } finally {
      fileBusyRef.current = false;
      setFileBusy(false);
    }
  };

  const restoreConfirmed = async (backup) => {
    if (fileBusyRef.current) return;
    fileBusyRef.current = true;
    setFileBusy(true);
    try {
      await onRestoreBackup(backup);
      showAlert({ title: 'Backup restored', message: 'Your transactions, wallets, categories, budgets, and recurring schedules have been restored.', icon: '✅' });
    } catch (error) {
      showAlert({ title: 'Could not restore backup', message: error.message || 'Check device storage and try again.' });
    } finally {
      fileBusyRef.current = false;
      setFileBusy(false);
    }
  };

  const submitBackupPassphrase = async (shareInstead = false) => {
    if (!backupDialog || fileBusyRef.current) return;
    const creating = backupDialog.mode === 'export';
    if (!backupPassphrase || (creating && Array.from(backupPassphrase.trim()).length < MIN_BACKUP_PASSPHRASE_LENGTH)) {
      setBackupError(creating ? `Use at least ${MIN_BACKUP_PASSPHRASE_LENGTH} characters.` : 'Enter the passphrase you used to create the backup.');
      return;
    }
    if (creating && backupPassphrase !== backupConfirmation) {
      setBackupError('The passphrases do not match.');
      return;
    }
    Keyboard.dismiss();
    setBackupError('');
    fileBusyRef.current = true;
    setFileBusy(true);
    const folderAccess = creating && !shareInstead && Platform.OS === 'android' ? FileSystem.StorageAccessFramework : null;
    try {
      if (creating) {
        let directoryUri;
        if (folderAccess) {
          setBackupStatus('Choose a folder for your backup');
          await letBackupStatusRender();
          const permission = await folderAccess.requestDirectoryPermissionsAsync();
          if (!permission.granted) {
            setBackupError('No folder selected. Tap Save backup to choose one, or use Share instead.');
            return;
          }
          directoryUri = permission.directoryUri;
        } else if (!(await Sharing.isAvailableAsync())) {
          throw new Error('File sharing is unavailable on this device.');
        }
        setBackupStatus('Encrypting backup. This can take a moment…');
        await letBackupStatusRender();
        const content = await encryptBackup({ transactions, wallets, categories, budgets, rules: recurringRules }, backupPassphrase);
        const filename = `checkpaisa-backup-${Date.now()}.checkpaisa`;
        if (folderAccess) {
          setBackupStatus('Saving encrypted backup…');
          const target = await folderAccess.createFileAsync(directoryUri, filename, BACKUP_MIME);
          try {
            await folderAccess.writeAsStringAsync(target, content);
          } catch (error) {
            // Remove a newly created, incomplete export if the provider allows it.
            await folderAccess.deleteAsync(target, { idempotent: true }).catch(() => {});
            throw error;
          }
          closeBackupDialog(true);
          showAlert({ title: 'Backup saved', message: 'Your encrypted backup was saved in the folder you selected. Keep your passphrase safe. You’ll need it to restore the file.', icon: '✅' });
        } else {
          setBackupStatus('Opening sharing options…');
          if (!FileSystem.cacheDirectory) throw new Error('Temporary file storage is unavailable.');
          const fileUri = FileSystem.cacheDirectory + filename;
          await FileSystem.writeAsStringAsync(fileUri, content);
          // Keep the result in cache so the receiving app can complete its copy.
          await Sharing.shareAsync(fileUri, { mimeType: 'application/octet-stream', UTI: 'public.data', dialogTitle: 'Save encrypted CheckPaisa backup' });
          closeBackupDialog(true);
        }
      } else {
        setBackupStatus('Unlocking and checking backup…');
        await letBackupStatusRender();
        const info = await FileSystem.getInfoAsync(backupDialog.uri);
        if (!info.exists || info.isDirectory || Number(info.size || 0) > MAX_BACKUP_BYTES) {
          throw new Error('This backup is unavailable or larger than 5 MB.');
        }
        const content = await FileSystem.readAsStringAsync(backupDialog.uri);
        const backup = await decryptBackup(content, backupPassphrase);
        closeBackupDialog(true);
        showAlert({
          title: 'Replace current CheckPaisa data?',
          message: `This backup contains ${backup.transactions.length} transaction(s) and ${backup.wallets.length} wallet(s). Restoring replaces the current profile's transactions, wallets, categories, budgets, and recurring schedules. It does not change your login or app lock. Create a backup of your current data first if you need to keep it.`,
          confirmText: 'Replace & restore',
          cancelText: 'Cancel',
          isDestructive: true,
          onConfirm: () => restoreConfirmed(backup),
        });
      }
    } catch (error) {
      setBackupError(error?.message || 'Could not process this backup. Please try again.');
    } finally {
      setBackupStatus('');
      fileBusyRef.current = false;
      setFileBusy(false);
    }
  };

  const handleConfirmLogout = () => {
    showAlert({
      title: 'Log Out',
      message: 'Are you sure you want to log out of your account?',
      icon: '🚪',
      confirmText: 'Log Out',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: () => {
        closeAlert();
        onLogout?.();
      },
    });
  };

  const handleConfirmDeleteAccount = () => {
    showAlert({
      title: 'Delete Account',
      message: 'Are you sure you want to delete your account? All local transactions, categories, and settings will be permanently erased.',
      icon: '⚠️',
      confirmText: 'Delete Account',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: () => {
        closeAlert();
        onDeleteAccount?.();
      },
    });
  };

  const handleConfirmReset = () => {
    showAlert({
      title: 'Reset All Data',
      message: 'This will permanently erase all transactions, recurring schedules, wallets, custom categories, and budgets. Are you sure?',
      icon: '🗑️',
      confirmText: 'Reset Data',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: () => {
        closeAlert();
        onResetAllData?.();
      },
    });
  };

  const cardStyle = [styles.profileCard, darkMode && { backgroundColor: '#152A20' }];
  const rowLabelStyle = darkMode ? styles.darkProfileRowLabel : styles.profileRowLabel;
  const sectionHeadingStyle = darkMode ? styles.darkProfileSectionHeading : styles.profileSectionHeading;

  const innerContent = (
    <>
      <ScrollView style={styles.homeMainScroll} contentContainerStyle={[styles.homeMainScrollContent, { paddingBottom: 110 }]} showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <View style={[styles.profileHeaderSection, { paddingTop: insets.top + 16 }]}>
          {darkMode ? (
            <LinearGradient colors={['#10B981', '#059669']} style={styles.profileAvatarLarge}>
              <Text style={[styles.profileAvatarText, { color: '#000' }]}>{initial}</Text>
            </LinearGradient>
          ) : (
            <View style={styles.profileAvatarLarge}>
              <Text style={styles.profileAvatarText}>{initial}</Text>
            </View>
          )}

          <Text style={[styles.profileName, darkMode && { color: '#FFF' }]}>{userName}</Text>
          <Text style={[styles.profileEmail, darkMode && { color: '#94A3B8' }]}>{userEmail}</Text>

          <Pressable style={styles.editProfileButton} onPress={handleOpenEditProfile}>
            <Text style={styles.editProfileButtonText}>Edit Profile ✎</Text>
          </Pressable>
        </View>

        {/* 1. PREFERENCES Card */}
        <View style={styles.profileSectionGroup}>
          <Text style={sectionHeadingStyle}>PREFERENCES</Text>
          <View style={cardStyle}>
            {/* Currency Row */}
            <Pressable style={styles.profileRowItem} onPress={() => setShowCurrencyModal(true)}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(16,185,129,0.18)' : '#E6F9F2' }]}>
                <Text style={{ fontSize: 16, color: '#10B981', fontWeight: '800' }}>₹</Text>
              </View>
              <Text style={rowLabelStyle}>Currency</Text>
              <View style={styles.profileRowRight}>
                <Text style={[styles.profileRowValue, darkMode && { color: '#94A3B8' }]}>{currency}</Text>
                <Text style={styles.profileRowChevron}>›</Text>
              </View>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {!!onToggleAppLock && <>
              <View style={styles.profileRowItem}>
                <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(22,163,74,0.2)' : '#F0FDF4' }]}>
                  <AppIcon name="lock" color="#16A34A" size={18} />
                </View>
                <Text style={rowLabelStyle}>App Lock</Text>
                <Switch value={appLockEnabled} disabled={appLockUpdating}
                  accessibilityLabel="App Lock" accessibilityHint="Uses the phone's screen lock to unlock CheckPaisa"
                  onValueChange={onToggleAppLock} trackColor={{ false: '#CBD5E1', true: '#10B981' }} />
              </View>
              <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
            </>}

            {/* Notifications Row */}
            <View style={styles.profileRowItem}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(217,119,6,0.2)' : '#FEF3C7' }]}>
                <AppIcon name="bell" color="#D97706" size={18} />
              </View>
              <Text style={rowLabelStyle}>Notifications</Text>
              <Switch
                value={notifications}
                onValueChange={onToggleNotifications}
                trackColor={{ false: '#CBD5E1', true: green }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
            <Pressable style={styles.profileRowItem} onPress={() => setShowAppearanceModal(true)} accessibilityRole="button" accessibilityLabel="Appearance" accessibilityHint="Choose system default, light or dark">
              <View style={[styles.profileRowIconTile, { backgroundColor: '#EEF2FF' }]}>
                <Text style={{ fontSize: 18 }}>🌙</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.profileRowLabel, darkMode && { color: '#FFF' }]}>Appearance</Text>
                <Text style={[styles.profileRowValue, darkMode && { color: '#CBD5E1' }]}>{appearance === 'system' ? 'System default' : appearance === 'dark' ? 'Dark' : 'Light'}</Text>
              </View>
              <Text style={styles.profileRowChevron}>›</Text>
            </Pressable>
          </View>
        </View>

        {/* 2. MANAGEMENT Card */}
        <View style={styles.profileSectionGroup}>
          <Text style={sectionHeadingStyle}>MANAGEMENT</Text>
          <View style={cardStyle}>
            {/* Budget Settings */}
            <Pressable style={styles.profileRowItem} onPress={onOpenEditBudget}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(13,148,136,0.2)' : '#F0FDFA' }]}>
                <AppIcon name="budget" color="#0D9488" size={18} />
              </View>
              <Text style={rowLabelStyle}>Budget Settings</Text>
              <Text style={styles.profileRowChevron}>›</Text>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {/* Manage Categories */}
            <Pressable style={styles.profileRowItem} onPress={onOpenManageCategories}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(219,39,119,0.2)' : '#FDF2F8' }]}>
                <AppIcon name="food" color="#DB2777" size={18} />
              </View>
              <Text style={rowLabelStyle}>Manage Categories</Text>
              <Text style={styles.profileRowChevron}>›</Text>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {/* Manage Wallets */}
            <Pressable style={styles.profileRowItem} onPress={() => setShowWalletModal(true)}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(16,185,129,0.2)' : '#E6F9F2' }]}>
                <AppIcon name="wallet" color="#10B981" size={18} />
              </View>
              <Text style={rowLabelStyle}>Manage Wallets</Text>
              <View style={styles.profileRowRight}>
                <Text style={styles.profileRowValue}>{wallets.length} Wallets</Text>
                <Text style={styles.profileRowChevron}>›</Text>
              </View>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {/* Recurring Rules */}
            <Pressable style={styles.profileRowItem} onPress={onOpenManageRecurring}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(99,102,241,0.2)' : '#EEF2FF' }]}>
                <Text style={{ fontSize: 16 }}>🔄</Text>
              </View>
              <Text style={rowLabelStyle}>Recurring Rules</Text>
              <View style={styles.profileRowRight}>
                <Text style={styles.profileRowValue}>{recurringRules.filter((rule) => ['Active', 'Scheduled'].includes(ruleStatus(rule))).length} Active / {recurringRules.length}</Text>
                <Text style={styles.profileRowChevron}>›</Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* 3. DATA MANAGEMENT & ACCOUNT Card */}
        <View style={styles.profileSectionGroup}>
          <Text style={sectionHeadingStyle}>DATA MANAGEMENT & ACCOUNT</Text>
          <View style={cardStyle}>
            {/* Export Data */}
            <Pressable style={styles.profileRowItem} disabled={fileBusy} onPress={handleExportExcel}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(37,99,235,0.2)' : '#EFF6FF' }]}>
                <AppIcon name="report" color="#2563EB" size={18} />
              </View>
              <Text style={rowLabelStyle}>Export Transactions (.xlsx)</Text>
              <Text style={styles.profileRowChevron}>›</Text>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {/* Import Data */}
            <Pressable style={styles.profileRowItem} disabled={fileBusy} onPress={handleImportExcel}>
              <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(22,163,74,0.2)' : '#F0FDF4' }]}>
                <AppIcon name="plus" color="#16A34A" size={18} />
              </View>
              <Text style={rowLabelStyle}>Import Excel File (.xlsx / .xls)</Text>
              <Text style={styles.profileRowChevron}>›</Text>
            </Pressable>

            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />

            {!!onRestoreBackup && <>
              <Pressable style={styles.profileRowItem} disabled={fileBusy} accessibilityRole="button"
                accessibilityLabel="Create encrypted backup" onPress={() => setBackupDialog({ mode: 'export' })}>
                <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(37,99,235,0.2)' : '#EFF6FF' }]}>
                  <AppIcon name="report" color="#2563EB" size={18} />
                </View>
                <Text style={rowLabelStyle}>Create encrypted backup</Text>
                <Text style={styles.profileRowChevron}>›</Text>
              </Pressable>
              <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
              <Pressable style={styles.profileRowItem} disabled={fileBusy} accessibilityRole="button"
                accessibilityLabel="Restore from backup" onPress={pickBackup}>
                <View style={[styles.profileRowIconTile, { backgroundColor: darkMode ? 'rgba(22,163,74,0.2)' : '#F0FDF4' }]}>
                  <AppIcon name="report" color="#16A34A" size={18} />
                </View>
                <Text style={rowLabelStyle}>Restore from backup</Text>
                <Text style={styles.profileRowChevron}>›</Text>
              </Pressable>
              <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
            </>}

            {/* Reset All Data */}
            <Pressable style={styles.profileRowItem} onPress={handleConfirmReset}>
              <View style={[styles.profileRowIconTile, { backgroundColor: '#FEF2F2' }]}>
                <Text style={{ fontSize: 16 }}>🗑️</Text>
              </View>
              <Text style={[rowLabelStyle, { color: '#DC2626', fontWeight: '800' }]}>Reset All Data</Text>
              <Text style={[styles.profileRowChevron, { color: '#DC2626' }]}>›</Text>
            </Pressable>

            {/* Log Out Option (For Registered Users ONLY) */}
            {!isGuest && (
              <>
                <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
                <Pressable style={styles.profileRowItem} onPress={handleConfirmLogout}>
                  <View style={[styles.profileRowIconTile, { backgroundColor: '#FEF2F2' }]}>
                    <Text style={{ fontSize: 16 }}>🚪</Text>
                  </View>
                  <Text style={[rowLabelStyle, { color: '#EF4444', fontWeight: '800' }]}>Log Out Account</Text>
                  <Text style={[styles.profileRowChevron, { color: '#EF4444' }]}>›</Text>
                </Pressable>
              </>
            )}

            {/* Delete Account Option (For BOTH Guest User and Registered Users) */}
            <View style={[styles.profileDivider, darkMode && { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
            <Pressable style={styles.profileRowItem} onPress={handleConfirmDeleteAccount}>
              <View style={[styles.profileRowIconTile, { backgroundColor: '#FEF2F2' }]}>
                <Text style={{ fontSize: 16 }}>⚠️</Text>
              </View>
              <Text style={[rowLabelStyle, { color: '#DC2626', fontWeight: '800' }]}>Delete Account</Text>
              <Text style={[styles.profileRowChevron, { color: '#DC2626' }]}>›</Text>
            </Pressable>
          </View>
        </View>

        {/* App Version Info */}
        <View style={{ alignItems: 'center', marginTop: 18, marginBottom: 20 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: darkMode ? '#64748B' : '#94A3B8', letterSpacing: 0.3 }}>
            CheckPaisa v1.0.2
          </Text>
        </View>
      </ScrollView>

      {!!backupDialog && <Modal visible transparent animationType="fade" onRequestClose={() => closeBackupDialog()}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalCenterBackdrop}>
          <View style={[styles.currencyModalCard, { width: '92%', maxHeight: '90%' }, darkMode && { backgroundColor: '#152A20' }]}>
            <ScrollView keyboardShouldPersistTaps="always" bounces={false}>
              <Text style={[styles.currencyModalTitle, darkMode && { color: '#FFF' }]}>
                {backupDialog.mode === 'export' ? 'Create encrypted backup' : 'Unlock backup'}
              </Text>
              <Text style={{ color: darkMode ? '#CBD5E1' : '#475569', marginBottom: 12 }}>
                {backupDialog.mode === 'export'
                  ? `Choose a passphrase of at least ${MIN_BACKUP_PASSPHRASE_LENGTH} characters. You’ll need it to restore this file. CheckPaisa cannot recover it.`
                  : 'Enter the passphrase used to create the file. You’ll review the restore before any data changes.'}
              </Text>
              <TextInput value={backupPassphrase} onChangeText={setBackupPassphrase}
                accessibilityLabel="Backup passphrase" placeholder="Passphrase" placeholderTextColor="#64748B"
                autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!fileBusy}
                style={[styles.addCatInput, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]} />
              {backupDialog.mode === 'export' && <TextInput value={backupConfirmation} onChangeText={setBackupConfirmation}
                accessibilityLabel="Confirm backup passphrase" placeholder="Confirm passphrase" placeholderTextColor="#64748B"
                autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!fileBusy}
                style={[styles.addCatInput, { marginTop: 10 }, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]} />}
              {!!backupError && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: darkMode ? '#FCA5A5' : '#B91C1C', marginTop: 8 }}>{backupError}</Text>}
              {!!backupStatus && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <ActivityIndicator color={green} />
                <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: darkMode ? '#CBD5E1' : '#475569' }}>{backupStatus}</Text>
              </View>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                <Pressable accessibilityRole="button" disabled={fileBusy} style={styles.addCatCancelBtn} onPress={() => closeBackupDialog()}>
                  <Text style={styles.addCatCancelText}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Continue backup" disabled={fileBusy}
                  style={[styles.addCatSaveBtn, fileBusy && { opacity: 0.6 }]} onPress={() => submitBackupPassphrase()}>
                  <Text style={styles.addCatSaveText}>{fileBusy ? 'Please wait…' : backupDialog.mode === 'export' ? 'Save backup' : 'Review restore'}</Text>
                </Pressable>
              </View>
              {backupDialog.mode === 'export' && Platform.OS === 'android' && !!FileSystem.StorageAccessFramework && !fileBusy &&
                <Pressable accessibilityRole="button" onPress={() => submitBackupPassphrase(true)} style={{ paddingVertical: 10 }}>
                  <Text style={{ color: darkMode ? '#6EE7B7' : '#047857', fontWeight: '600' }}>Share instead</Text>
                </Pressable>}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>}

      {/* Edit Profile Popup Modal */}
      <Modal visible={showEditProfileModal} transparent animationType="fade" onRequestClose={() => setShowEditProfileModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalCenterBackdrop}>
          <Pressable style={[styles.currencyModalCard, darkMode && { backgroundColor: '#152A20' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.currencyModalTitle, darkMode && { color: '#FFF' }]}>Edit Profile Details</Text>

            <Text style={[styles.addCatPickerLabel, darkMode && { color: '#CBD5E1' }]}>Full Name</Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder="Your Full Name"
              placeholderTextColor="#94A3B8"
              style={[styles.addCatInput, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
            />

            <Text style={[styles.addCatPickerLabel, darkMode && { color: '#CBD5E1' }]}>Email Address</Text>
            <TextInput
              value={editEmail}
              onChangeText={setEditEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="name@example.com"
              placeholderTextColor="#94A3B8"
              style={[styles.addCatInput, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Pressable style={styles.addCatCancelBtn} onPress={() => setShowEditProfileModal(false)}>
                <Text style={styles.addCatCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.addCatSaveBtn} onPress={handleSaveProfile}>
                <Text style={styles.addCatSaveText}>Save Changes</Text>
              </Pressable>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={showAppearanceModal} transparent animationType="fade" onRequestClose={() => setShowAppearanceModal(false)}>
        <Pressable style={styles.modalCenterBackdrop} onPress={() => setShowAppearanceModal(false)}>
          <Pressable style={[styles.currencyModalCard, darkMode && { backgroundColor: '#152A20' }]} onPress={(event) => event.stopPropagation()}>
            <Text style={[styles.currencyModalTitle, darkMode && { color: '#FFF' }]}>Appearance</Text>
            {[['system', 'System default'], ['light', 'Light'], ['dark', 'Dark']].map(([value, label]) => (
              <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: appearance === value }} onPress={() => { onSelectAppearance?.(value); setShowAppearanceModal(false); }} style={[styles.currencyOptionRow, appearance === value && styles.currencyOptionSelected, darkMode && appearance === value && { backgroundColor: '#285443' }]}>
                <Text style={[styles.currencyOptionText, darkMode && { color: '#FFF' }]}>{label}</Text>
                {appearance === value && <Text style={{ color: green, fontWeight: '800' }}>✓</Text>}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Currency Selection Modal */}
      <Modal visible={showCurrencyModal} transparent animationType="fade" onRequestClose={() => setShowCurrencyModal(false)}>
        <Pressable style={styles.modalCenterBackdrop} onPress={() => setShowCurrencyModal(false)}>
          <Pressable style={[styles.currencyModalCard, darkMode && { backgroundColor: '#152A20' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.currencyModalTitle, darkMode && { color: '#FFF' }]}>Select Preferred Currency</Text>
            {CURRENCIES.map((curr) => (
              <Pressable
                key={curr.code}
                style={[styles.currencyOptionRow, currency === curr.label && styles.currencyOptionSelected, darkMode && currency === curr.label && { backgroundColor: '#285443' }]}
                onPress={() => {
                  onSelectCurrency(curr.label);
                  setShowCurrencyModal(false);
                }}
              >
                <Text style={[styles.currencyOptionText, darkMode && { color: '#FFF' }]}>{curr.label}</Text>
                {currency === curr.label && <Text style={{ color: green, fontWeight: '800' }}>✓</Text>}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Import Data Modal */}


      {/* Bottom Navigation */}
        <View style={[styles.navigation, { height: 68 + insets.bottom, paddingBottom: insets.bottom }, darkMode && { backgroundColor: '#10241A' }]}>
          {[
            ['Home', 'home'],
            ['Reports', 'report'],
            ['Budget', 'budget'],
            ['Profile', 'user'],
          ].map(([label, icon]) => (
            <Pressable key={label} style={styles.navItem} onPress={() => navigate(label)}>
              <AppIcon name={icon} color={activeTab === label ? green : '#99A3B3'} size={23} />
              <Text style={[styles.navLabel, activeTab === label && styles.activeNavLabel]}>{label}</Text>
            </Pressable>
          ))}
        </View>

      {/* Floating Add Button */}
      <Pressable style={({ pressed }) => [styles.floatingButton, { bottom: 80 + insets.bottom }, pressed && styles.pressedButton]} onPress={onAdd}>
        <AppIcon name="plus" size={31} />
      </Pressable>

      {/* Wallet Management Modal */}
      <Modal visible={showWalletModal} transparent animationType="fade" onRequestClose={() => setShowWalletModal(false)}>
        <Pressable style={styles.modalCenterBackdrop} onPress={() => setShowWalletModal(false)}>
          <Pressable style={[styles.walletModalCard, { width: '94%', maxWidth: 440, paddingHorizontal: 16, paddingVertical: 20 }, darkMode && { backgroundColor: '#091510', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.walletModalTitle, darkMode && { color: '#fff' }]}>Manage Wallets</Text>

            <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={true}>
              {wallets.map((w) => {
                const wTx = transactions.filter((tx) => !tx.walletId || tx.walletId === w.id);
                const wInc = wTx.filter((t) => t.type === 'Income').reduce((s, t) => s + t.amount, 0);
                const wExp = wTx.filter((t) => t.type === 'Expense').reduce((s, t) => s + t.amount, 0);
                const currentBal = (w.initialBalance || 0) + wInc - wExp;
                const isSelected = w.id === activeWalletId;

                return (
                  <View key={w.id} style={[styles.walletItemCard, { paddingHorizontal: 12, paddingVertical: 10 }, darkMode && styles.darkWalletItemCard, isSelected && { borderColor: green, borderWidth: 1.5 }]}>
                    <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.walletItemName, darkMode && { color: '#fff' }]} numberOfLines={1} ellipsizeMode="tail">{w.name}</Text>
                        {w.isDefault && <Text style={styles.walletDefaultBadge}>Default</Text>}
                        {isSelected && <Text style={[styles.walletDefaultBadge, { backgroundColor: '#10B981', color: '#fff' }]}>Active</Text>}
                      </View>
                      <Text style={[styles.walletItemSub, { marginTop: 4, fontWeight: '700', fontSize: 12 }, darkMode && { color: '#CBD5E1' }]}>
                        Balance: ₹{currentBal.toLocaleString('en-IN')}
                      </Text>
                      <Text style={[styles.walletItemSub, { marginTop: 1, fontSize: 11, color: darkMode ? '#94A3B8' : '#64748B' }]}>
                        Initial: ₹{(w.initialBalance || 0).toLocaleString('en-IN')}
                      </Text>
                    </View>

                    <View style={[styles.walletItemActions, { gap: 6, flexShrink: 0 }]}>
                      <Pressable
                        style={[styles.walletActionIconBtn, { width: 34, height: 34, borderRadius: 10 }, darkMode && styles.darkWalletActionIconBtn]}
                        onPress={() => {
                          setEditingWallet(w);
                          setRenameText(w.name);
                          setRenameBalance(String(w.initialBalance || 0));
                        }}
                        hitSlop={6}
                        accessibilityLabel={`Edit ${w.name}`}
                      >
                        <AppIcon name="edit" color={darkMode ? "#A7F3D0" : "#334155"} size={16} />
                      </Pressable>

                      {!w.isDefault && w.id !== 'default_wallet' && (
                        <Pressable
                          style={[styles.walletActionIconBtn, styles.walletDeleteBtn, { width: 34, height: 34, borderRadius: 10, backgroundColor: darkMode ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2' }]}
                          onPress={() => {
                            showAlert({
                              title: 'Delete Wallet',
                              message: `Are you sure you want to delete "${w.name}"? Transactions will be preserved in your default wallet.`,
                              icon: '🗑️',
                              confirmText: 'Delete',
                              cancelText: 'Cancel',
                              isDestructive: true,
                              onConfirm: () => {
                                closeAlert();
                                onDeleteWallet?.(w.id);
                              },
                            });
                          }}
                          hitSlop={6}
                          accessibilityLabel={`Delete ${w.name}`}
                        >
                          <AppIcon name="delete" color="#EF4444" size={16} />
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <Pressable
              style={[styles.addCatTriggerButton, { marginTop: 14 }]}
              onPress={() => {
                setShowWalletModal(false);
                setShowAddWalletModal(true);
              }}
            >
              <Text style={styles.addCatTriggerText}>+ Create New Wallet</Text>
            </Pressable>

            <Pressable style={[styles.sheetClose, { marginTop: 12 }]} onPress={() => setShowWalletModal(false)}>
              <Text style={styles.sheetCloseText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Create New Wallet Modal */}
      <Modal visible={showAddWalletModal} transparent animationType="fade" onRequestClose={() => setShowAddWalletModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalCenterBackdrop}>
          <View style={[styles.currencyModalCard, { width: '92%', maxWidth: 420, padding: 20 }, darkMode && { backgroundColor: '#152A20' }]}>
            <Text style={[styles.currencyModalTitle, darkMode && { color: '#fff' }]}>Create New Wallet</Text>

            <Text style={[styles.inputLabel, darkMode && { color: '#A7F3D0' }]}>Wallet Name</Text>
            <TextInput
              style={[styles.budgetInput, { backgroundColor: '#F8FAFC', borderRadius: 12, paddingHorizontal: 12, height: 44, marginBottom: 12, fontSize: 13, fontWeight: '500' }, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
              placeholder="e.g. Bank Account, Cash, Savings"
              placeholderTextColor="#94A3B8"
              value={newWalletName}
              onChangeText={setNewWalletName}
            />

            <Text style={[styles.inputLabel, darkMode && { color: '#A7F3D0' }]}>Initial Balance (₹)</Text>
            <TextInput
              style={[styles.budgetInput, { backgroundColor: '#F8FAFC', borderRadius: 12, paddingHorizontal: 12, height: 44, marginBottom: 16, fontSize: 13, fontWeight: '500' }, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
              placeholder="0"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              value={newWalletBalance}
              onChangeText={setNewWalletBalance}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                style={[styles.addCatCancelBtn, { flex: 1 }]}
                onPress={() => {
                  setNewWalletName('');
                  setNewWalletBalance('');
                  setShowAddWalletModal(false);
                  setShowWalletModal(true);
                }}
              >
                <Text style={styles.addCatCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.addCatSaveBtn, { flex: 1 }]}
                onPress={() => {
                  if (!newWalletName.trim()) return showAlert({ title: 'Name Required', message: 'Please enter a name for your wallet.' });
                  onAddWallet?.({ name: newWalletName, initialBalance: newWalletBalance });
                  setNewWalletName('');
                  setNewWalletBalance('');
                  setShowAddWalletModal(false);
                  setShowWalletModal(true);
                }}
              >
                <Text style={styles.addCatSaveText}>Create</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Wallet Modal */}
      <Modal visible={Boolean(editingWallet)} transparent animationType="fade" onRequestClose={() => setEditingWallet(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalCenterBackdrop}>
          <View style={[styles.currencyModalCard, { width: '92%', maxWidth: 420, padding: 20 }, darkMode && { backgroundColor: '#152A20' }]}>
            <Text style={[styles.currencyModalTitle, darkMode && { color: '#fff' }]}>Edit Wallet</Text>

            <Text style={[styles.inputLabel, darkMode && { color: '#A7F3D0' }]}>Wallet Name</Text>
            <TextInput
              style={[styles.budgetInput, { backgroundColor: '#F8FAFC', borderRadius: 12, paddingHorizontal: 12, height: 44, marginBottom: 12, fontSize: 13, fontWeight: '500' }, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
              placeholder="Enter wallet name"
              placeholderTextColor="#94A3B8"
              value={renameText}
              onChangeText={setRenameText}
            />

            <Text style={[styles.inputLabel, darkMode && { color: '#A7F3D0' }]}>Initial Balance (₹)</Text>
            <TextInput
              style={[styles.budgetInput, { backgroundColor: '#F8FAFC', borderRadius: 12, paddingHorizontal: 12, height: 44, marginBottom: 16, fontSize: 13, fontWeight: '500' }, darkMode && { backgroundColor: '#040C08', borderColor: '#285443', color: '#FFF' }]}
              placeholder="0"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              value={renameBalance}
              onChangeText={setRenameBalance}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable style={[styles.addCatCancelBtn, { flex: 1 }]} onPress={() => setEditingWallet(null)}>
                <Text style={styles.addCatCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.addCatSaveBtn, { flex: 1 }]}
                onPress={() => {
                  if (!renameText.trim()) return showAlert({ title: 'Name Required', message: 'Please enter a name.' });
                  onRenameWallet?.(editingWallet.id, { name: renameText.trim(), initialBalance: renameBalance });
                  setEditingWallet(null);
                  setRenameText('');
                  setRenameBalance('');
                }}
              >
                <Text style={styles.addCatSaveText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reusable Rounded Custom Alert Modal */}
      <CustomAlertModal
        visible={alertModal.visible}
        title={alertModal.title}
        message={alertModal.message}
        icon={alertModal.icon}
        confirmText={alertModal.confirmText}
        cancelText={alertModal.cancelText}
        isDestructive={alertModal.isDestructive}
        darkMode={darkMode}
        onConfirm={alertModal.onConfirm}
        onCancel={closeAlert}
      />
    </>
  );

  if (darkMode) {
    return (
      <LinearGradient colors={['#0B2E21', '#041710', '#010805']} style={{ flex: 1 }}>
        {innerContent}
      </LinearGradient>
    );
  }

  return <View style={styles.home}>{innerContent}</View>;
}
