import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../components/AppIcon';
import { VoiceMicButton } from '../components/VoiceMicButton';
import { categories } from '../data/appData';
import { formatTime, groupTransactionsByDate } from '../utils/date';
import { green, styles } from '../styles/styles';

export function HomeScreen({
  transactions,
  budgets,
  user,
  darkMode = false,
  onAdd,
  onOpenTransaction,
  onNavigate,
  customCategories = [],
  onVoiceAdd,
  wallets = [],
  activeWalletId = 'default_wallet',
  onSelectWallet,
}) {
  const [activeTab, setActiveTab] = useState('Home');
  const [showWalletDropdown, setShowWalletDropdown] = useState(false);
  const insets = useSafeAreaInsets();
  const displayCategories = customCategories.length > 0 ? customCategories : categories;

  const activeWallet = wallets.find((w) => w.id === activeWalletId) || wallets[0] || {
    id: 'default_wallet',
    name: 'Main Wallet',
    initialBalance: 0,
  };

  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    fadeAnim.setValue(0.5);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [activeWalletId]);

  const now = new Date();
  const walletTransactions = transactions.filter((item) => {
    const transactionDate = new Date(item.createdAt);
    return (!item.walletId || item.walletId === activeWallet.id) && !Number.isNaN(transactionDate.getTime()) && transactionDate <= now;
  });

  const income = walletTransactions.filter((item) => item.type === 'Income').reduce((total, item) => total + item.amount, 0);
  const expense = walletTransactions.filter((item) => item.type === 'Expense').reduce((total, item) => total + item.amount, 0);
  const balance = (activeWallet.initialBalance || 0) + income - expense;

  const userName = user?.name || 'Siddharajsinh';
  const initial = userName.charAt(0).toUpperCase();
  const hour = now.getHours();
  const greetingMessage = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  // Current calendar month expense calculation for Monthly Budget
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const currentMonthExpense = walletTransactions
    .filter((item) => {
      if (item.type !== 'Expense') return false;
      const d = new Date(item.createdAt);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    })
    .reduce((total, item) => total + item.amount, 0);

  const totalBudget = Object.entries(budgets || {}).reduce((sum, [name, entry]) => {
    const category = customCategories.find((item) => item.name === name);
    const amount = Number(typeof entry === 'object' && entry !== null ? entry.amount : entry);
    return category?.isActive !== false && entry?.isActive !== false && Number.isFinite(amount) ? sum + amount : sum;
  }, 0);
  const budgetProgress = totalBudget > 0 ? Math.min((currentMonthExpense / totalBudget) * 100, 100) : 0;

  const navigate = (tab) => {
    setActiveTab(tab);
    onNavigate?.(tab);
  };

  const groupedTransactions = groupTransactionsByDate(walletTransactions);

  // 1. Dark Mode Theme Layout
  if (false) {
    return (
      <LinearGradient colors={['#0B2E21', '#041710', '#010805']} style={{ flex: 1 }}>
        <View style={styles.exactAuthGlowTopRight} pointerEvents="none" />

        <ScrollView style={styles.homeMainScroll} contentContainerStyle={[styles.darkHomeScrollContent, { paddingBottom: 110 + insets.bottom }]} showsVerticalScrollIndicator={false}>
          {/* Top Hero Header Block */}
          <View style={[styles.darkHomeHero, { paddingTop: insets.top + 12 }]}>
            <View style={[styles.homeTopRow, styles.darkUserGreetingHighlight]}>
              <LinearGradient colors={['#10B981', '#059669']} style={styles.darkHomeAvatar}>
                <Text style={styles.darkHomeAvatarText}>{initial}</Text>
              </LinearGradient>
              <View style={styles.greeting}>
                <Text style={styles.darkHomeGreetingSmall}>{greetingMessage}</Text>
                <Text style={styles.darkHomeGreetingName}>{userName}</Text>
              </View>
            </View>

            {/* Centered Wallet Dropdown Pill (Matching Screenshot Attachment) */}
            <Pressable
              style={styles.darkWalletDropdownPill}
              onPress={() => setShowWalletDropdown(true)}
            >
              <AppIcon name="wallet" color="#10B981" size={19} />
              <Text style={styles.darkWalletDropdownText}>{activeWallet.name}</Text>
              <Text style={styles.walletDropdownChevron}>∨</Text>
            </Pressable>

            <Animated.View style={{ opacity: fadeAnim }}>
              <Text style={styles.darkHomeBalanceLabel}>Total Balance ({activeWallet.name})</Text>
              <Text style={styles.darkHomeBalance}>₹{balance.toLocaleString('en-IN')}</Text>

              {/* Income / Expense Summary Cards */}
              <View style={styles.summaryRow}>
                <View style={styles.darkIncomeSummaryCardLightGreen}>
                  <Text style={styles.darkHomeIncomeLabel}>↘  Income</Text>
                  <Text style={styles.darkHomeIncomeValue}>₹{income.toLocaleString('en-IN')}</Text>
                </View>
                <View style={styles.darkExpenseSummaryCardLightRed}>
                  <Text style={styles.darkHomeExpenseLabel}>↗  Expense</Text>
                  <Text style={styles.darkHomeExpenseValue}>₹{expense.toLocaleString('en-IN')}</Text>
                </View>
              </View>
            </Animated.View>
          </View>

          {/* Monthly Budget Card */}
          <View style={styles.homeSummarySection}>
            <Pressable style={styles.darkHomeBudgetCard} onPress={() => navigate('Budget')}>
              <View style={styles.budgetHeading}>
                <Text style={styles.darkHomeBudgetTitle}>Monthly Budget</Text>
                <Text style={styles.darkHomeBudgetAmount}>
                  {totalBudget > 0 ? `₹${currentMonthExpense.toLocaleString('en-IN')} / ₹${totalBudget.toLocaleString('en-IN')}` : 'Not set'}
                </Text>
              </View>
              <View style={styles.darkHomeProgressTrack}>
                <LinearGradient
                  colors={currentMonthExpense > totalBudget && totalBudget > 0 ? ['#EF4444', '#DC2626'] : ['#10B981', '#059669']}
                  style={[styles.darkHomeProgressFill, { width: `${budgetProgress}%` }]}
                />
              </View>
              <Text style={styles.darkHomeBudgetHint}>
                {totalBudget > 0
                  ? currentMonthExpense > totalBudget
                    ? '⚠️ Budget limit exceeded!'
                    : `${Math.round(budgetProgress)}% of monthly budget used`
                  : 'Tap to set category budgets'}
              </Text>
            </Pressable>
          </View>

          {/* Recent Transactions Header */}
          <View style={styles.darkHomeTransactionHeader}>
            <Text style={styles.darkHomeTransactionTitle}>Recent Transactions</Text>
          </View>

          {/* Date-Wise Grouped Transactions List */}
          {transactions.length === 0 ? (
            <View style={styles.darkHomeEmptyCard}>
              <View style={styles.darkHomeEmptyIconTile}>
                <Text style={{ fontSize: 22, color: '#10B981', fontWeight: '900' }}>₹</Text>
              </View>
              <Text style={styles.darkHomeEmptyTitle}>No transactions yet</Text>
              <Text style={styles.darkHomeEmptyMessage}>Tap the + button below to add your first transaction.</Text>
            </View>
          ) : (
            groupedTransactions.map((group) => (
              <View key={group.label}>
                {/* Date Group Header */}
                <View style={styles.dateGroupHeaderRow}>
                  <Text style={styles.darkDateGroupHeaderLabel}>{group.label}</Text>
                </View>

                {group.data.map((transaction) => {
                  const catObj = displayCategories.find((item) => item.name === transaction.category);
                  const iconColor = transaction.type === 'Income' ? '#10B981' : '#EF4444';
                  const txTime = formatTime(new Date(transaction.createdAt));

                  return (
                    <Pressable key={transaction.id} style={styles.darkHomeTransactionRow} onPress={() => onOpenTransaction(transaction)}>
                      <View style={[styles.darkHomeCatIconTile, { backgroundColor: transaction.type === 'Income' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)' }]}>
                        <AppIcon name={catObj?.icon || 'other'} color={iconColor} size={20} />
                      </View>

                      <View style={styles.transactionRowText}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text numberOfLines={2} style={[styles.darkHomeRowTitle, { flexShrink: 1 }]}>{transaction.category}</Text>
                          {transaction.isRecurring ? (
                            <View style={{ backgroundColor: 'rgba(16,185,129,0.2)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 }}>
                              <Text style={{ fontSize: 10, color: '#10B981', fontWeight: '800' }}>🔄</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.darkHomeRowSub}>{txTime}</Text>
                        {transaction.note ? <Text style={styles.darkHomeRowNote}>{transaction.note}</Text> : null}
                      </View>

                      <Text style={[styles.darkHomeRowAmount, transaction.type === 'Income' && styles.darkHomeIncomeAmountText]}>
                        {transaction.type === 'Expense' ? '-' : '+'}₹{transaction.amount.toLocaleString('en-IN')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))
          )}
        </ScrollView>

        {/* Bottom Navigation */}
        <View style={[styles.darkHomeNavContainer, { height: 68 + insets.bottom, paddingBottom: insets.bottom }]}>
          {[
            ['Home', 'home'],
            ['Reports', 'report'],
            ['Budget', 'budget'],
            ['Profile', 'user'],
          ].map(([label, icon]) => (
            <Pressable key={label} style={styles.navItem} onPress={() => navigate(label)} accessibilityRole="tab" accessibilityState={{ selected: activeTab === label }} accessibilityLabel={`${label} tab`}>
              <AppIcon name={icon} color={activeTab === label ? '#10B981' : '#64748B'} size={23} />
              <Text style={[styles.navLabel, activeTab === label && { color: '#10B981', fontWeight: '800' }]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Floating Add Button */}
        <Pressable style={({ pressed }) => [styles.floatingButton, { bottom: 80 + insets.bottom }, pressed && styles.pressedButton]} onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add transaction">
          <AppIcon name="plus" size={31} />
        </Pressable>

        {/* Floating Voice Mic Button */}
        <VoiceMicButton categories={displayCategories} onTransactionParsed={onVoiceAdd} />

        {/* Centered Wallet Dropdown Modal */}
        <Modal visible={showWalletDropdown} transparent animationType="fade" onRequestClose={() => setShowWalletDropdown(false)}>
          <Pressable style={styles.modalCenterBackdrop} onPress={() => setShowWalletDropdown(false)}>
            <View style={[styles.walletModalCard, { width: '82%' }, darkMode && { backgroundColor: '#091510', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' }]}>
              <Text style={[styles.walletModalTitle, darkMode && { color: '#fff' }]}>Select Wallet</Text>
              <ScrollView style={{ maxHeight: 260 }}>
                {wallets.map((w) => {
                  const isSel = w.id === activeWallet.id;
                  return (
                    <Pressable
                      key={w.id}
                      onPress={() => {
                        onSelectWallet?.(w.id);
                        setShowWalletDropdown(false);
                      }}
                      style={[
                        styles.currencyOptionRow,
                        isSel && styles.currencyOptionSelected,
                        darkMode && isSel && { backgroundColor: 'rgba(16,185,129,0.2)' },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <AppIcon name="wallet" color={isSel ? '#10B981' : '#64748B'} size={18} />
                        <Text style={[styles.currencyOptionText, darkMode && { color: '#fff' }, isSel && { color: green, fontWeight: '800' }]}>
                          {w.name}
                        </Text>
                      </View>
                      {w.isDefault && <Text style={styles.walletDefaultBadge}>Default</Text>}
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable style={[styles.sheetClose, { marginTop: 14 }]} onPress={() => setShowWalletDropdown(false)}>
                <Text style={styles.sheetCloseText}>Close</Text>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      </LinearGradient>
    );
  }

  // 2. Light Mode Theme Layout (Original White & Emerald Theme)
  return (
    <View style={[styles.home, darkMode && { backgroundColor: '#081710' }]}>
      <ScrollView style={styles.homeMainScroll} contentContainerStyle={[styles.homeMainScrollContent, { paddingBottom: 110 + insets.bottom }]} showsVerticalScrollIndicator={false}>
        <View style={[styles.homeHero, { paddingTop: insets.top + 12 }, darkMode && { backgroundColor: '#102A21' }]}>
          <View style={[styles.homeTopRow, styles.homeUserGreetingHighlight]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
            <View style={styles.greeting}>
              <Text style={styles.greetingSmall}>{greetingMessage}</Text>
              <Text style={styles.greetingName}>{userName}</Text>
            </View>
          </View>
          {/* Centered Wallet Dropdown Pill (Matching Screenshot Attachment) */}
          <Pressable
            style={styles.walletDropdownPill}
            onPress={() => setShowWalletDropdown(true)}
          >
            <AppIcon name="wallet" color="#10B981" size={19} />
            <Text style={styles.walletDropdownText}>{activeWallet.name}</Text>
            <Text style={styles.walletDropdownChevron}>∨</Text>
          </Pressable>

          <Animated.View style={{ opacity: fadeAnim }}>
            <Text style={styles.balanceLabel}>Total Balance ({activeWallet.name})</Text>
            <Text style={styles.balance}>₹{balance.toLocaleString('en-IN')}</Text>
            <View style={styles.summaryRow}>
              <View style={[styles.incomeSummaryCardLightGreen, darkMode && { backgroundColor: '#123D2D', borderColor: '#256B4D' }]}>
                <Text style={[styles.incomeSummaryLabelLightGreen, darkMode && { color: '#86EFAC' }]}>↘  Income</Text>
                <Text style={[styles.incomeSummaryValueLightGreen, darkMode && { color: '#DCFCE7' }]}>₹{income.toLocaleString('en-IN')}</Text>
              </View>
              <View style={[styles.expenseSummaryCardLightRed, darkMode && { backgroundColor: '#472426', borderColor: '#854047' }]}>
                <Text style={[styles.expenseSummaryLabelLightRed, darkMode && { color: '#FCA5A5' }]}>↗  Expense</Text>
                <Text style={[styles.expenseSummaryValueLightRed, darkMode && { color: '#FEE2E2' }]}>₹{expense.toLocaleString('en-IN')}</Text>
              </View>
            </View>
          </Animated.View>
        </View>

        <View style={styles.homeSummarySection}>
          <Pressable style={[styles.budgetCard, darkMode && { backgroundColor: '#152A20' }]} onPress={() => navigate('Budget')}>
            <View style={styles.budgetHeading}>
              <Text style={[styles.budgetTitle, darkMode && { color: '#F1F5F9' }]}>Monthly Budget</Text>
              <Text style={styles.budgetAmount}>
                {totalBudget > 0 ? `₹${currentMonthExpense.toLocaleString('en-IN')} / ₹${totalBudget.toLocaleString('en-IN')}` : 'Not set'}
              </Text>
            </View>
            <View style={[styles.progressTrack, darkMode && { backgroundColor: '#30483A' }]}>
              <View style={[styles.progressZero, { width: `${budgetProgress}%`, backgroundColor: currentMonthExpense > totalBudget && totalBudget > 0 ? '#EF4444' : green }]} />
            </View>
            <Text style={styles.budgetHint}>
              {totalBudget > 0
                ? currentMonthExpense > totalBudget
                  ? '⚠️ Budget limit exceeded!'
                  : `${Math.round(budgetProgress)}% of monthly budget used`
                : 'Tap to set category budgets'}
            </Text>
          </Pressable>
        </View>

        {/* Recent Transactions Header */}
        <View style={[styles.stickyTransactionHeader, darkMode && { backgroundColor: '#081710' }]}>
          <Text style={[styles.transactionTitle, darkMode && { color: '#F1F5F9' }]}>Recent Transactions</Text>
        </View>

        {/* Date-Wise Grouped Transactions List */}
        {transactions.length === 0 ? (
          <View style={styles.emptyTransactions}>
            <View style={styles.emptyIcon}>
              <Text style={styles.emptyIconText}>₹</Text>
            </View>
            <Text style={[styles.emptyTitle, darkMode && { color: '#F1F5F9' }]}>No transactions yet</Text>
            <Text style={styles.emptyMessage}>Tap the + button below to add your first transaction.</Text>
          </View>
        ) : (
          groupedTransactions.map((group) => (
            <View key={group.label}>
              {/* Date Group Header */}
              <View style={styles.dateGroupHeaderRow}>
                <Text style={styles.dateGroupHeaderLabel}>{group.label}</Text>
              </View>

              {group.data.map((transaction) => {
                const catObj = displayCategories.find((item) => item.name === transaction.category);
                const txTime = formatTime(new Date(transaction.createdAt));

                return (
                  <Pressable key={transaction.id} style={[styles.transactionRow, { marginHorizontal: 20 }, darkMode && { backgroundColor: '#152A20' }]} onPress={() => onOpenTransaction(transaction)}>
                    <View style={[styles.transactionCategoryIcon, transaction.type === 'Income' && { backgroundColor: '#E6F9F2' }]}>
                      <AppIcon
                        name={catObj?.icon || 'other'}
                        color={transaction.type === 'Income' ? green : '#EF5A5A'}
                        size={21}
                      />
                    </View>
                    <View style={styles.transactionRowText}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text numberOfLines={2} style={[styles.transactionRowTitle, { flexShrink: 1 }, darkMode && { color: '#F1F5F9' }]}>{transaction.category}</Text>
                        {transaction.isRecurring ? (
                          <View style={{ backgroundColor: 'rgba(16,185,129,0.15)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 }}>
                            <Text style={{ fontSize: 10, color: green, fontWeight: '800' }}>🔄</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.transactionRowSub}>{txTime}</Text>
                      {transaction.note ? <Text style={styles.transactionRowNote}>{transaction.note}</Text> : null}
                    </View>
                    <Text style={[styles.transactionAmount, transaction.type === 'Income' && styles.incomeAmount]}>
                      {transaction.type === 'Expense' ? '-' : '+'}₹{transaction.amount.toLocaleString('en-IN')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>

      {/* Bottom Navigation */}
      <View style={[styles.navigation, { height: 68 + insets.bottom, paddingBottom: insets.bottom }, darkMode && { backgroundColor: '#10241A' }]}>
        {[
          ['Home', 'home'],
          ['Reports', 'report'],
          ['Budget', 'budget'],
          ['Profile', 'user'],
        ].map(([label, icon]) => (
          <Pressable key={label} style={styles.navItem} onPress={() => navigate(label)} accessibilityRole="tab" accessibilityState={{ selected: activeTab === label }} accessibilityLabel={`${label} tab`}>
            <AppIcon name={icon} color={activeTab === label ? green : '#99A3B3'} size={23} />
            <Text style={[styles.navLabel, activeTab === label && styles.activeNavLabel]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Floating Add Button */}
      <Pressable style={({ pressed }) => [styles.floatingButton, { bottom: 80 + insets.bottom }, pressed && styles.pressedButton]} onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add transaction">
        <AppIcon name="plus" size={31} />
      </Pressable>

      {/* Floating Voice Mic Button */}
      <VoiceMicButton categories={displayCategories} onTransactionParsed={onVoiceAdd} />

      {/* Centered Wallet Dropdown Modal */}
      <Modal visible={showWalletDropdown} transparent animationType="fade" onRequestClose={() => setShowWalletDropdown(false)}>
        <Pressable style={styles.modalCenterBackdrop} onPress={() => setShowWalletDropdown(false)}>
          <View style={[styles.walletModalCard, { width: '82%' }, darkMode && { backgroundColor: '#091510', borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' }]}>
            <Text style={[styles.walletModalTitle, darkMode && { color: '#fff' }]}>Select Wallet</Text>
            <ScrollView style={{ maxHeight: 260 }}>
              {wallets.map((w) => {
                const isSel = w.id === activeWallet.id;
                return (
                  <Pressable
                    key={w.id}
                    onPress={() => {
                      onSelectWallet?.(w.id);
                      setShowWalletDropdown(false);
                    }}
                    style={[
                      styles.currencyOptionRow,
                      isSel && styles.currencyOptionSelected,
                      darkMode && isSel && { backgroundColor: 'rgba(16,185,129,0.2)' },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <AppIcon name="wallet" color={isSel ? '#10B981' : '#64748B'} size={18} />
                      <Text style={[styles.currencyOptionText, darkMode && { color: '#fff' }, isSel && { color: green, fontWeight: '800' }]}>
                        {w.name}
                      </Text>
                    </View>
                    {w.isDefault && <Text style={styles.walletDefaultBadge}>Default</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable style={[styles.sheetClose, { marginTop: 14 }]} onPress={() => setShowWalletDropdown(false)}>
              <Text style={styles.sheetCloseText}>Close</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}
