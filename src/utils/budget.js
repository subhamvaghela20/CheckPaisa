// Budget limits belong to the account, so compare them against spending from every wallet.
export function summarizeMonthlyBudget(transactions, budgets, expenseCategories, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const spentByCategory = new Map();
  let totalSpent = 0;

  for (const transaction of transactions) {
    if (transaction.type !== 'Expense') continue;
    const date = new Date(transaction.createdAt);
    if (!Number.isFinite(date.getTime()) || date > now || date.getFullYear() !== year || date.getMonth() !== month) continue;
    totalSpent += transaction.amount;
    spentByCategory.set(transaction.category, (spentByCategory.get(transaction.category) || 0) + transaction.amount);
  }

  const categoryBudgets = expenseCategories.flatMap((category) => {
    const entry = budgets?.[category.name];
    const amount = Number(typeof entry === 'object' && entry !== null ? entry.amount : entry);
    const isBudgetActive = category.isActive !== false && entry?.isActive !== false;
    const budget = isBudgetActive && Number.isFinite(amount) && amount > 0 ? amount : 0;
    const spent = spentByCategory.get(category.name) || 0;
    if (budget === 0 && spent === 0) return [];
    return [{
      ...category, budget, spent, isBudgetActive,
      isExceeded: budget > 0 && spent > budget,
      percentage: budget > 0 ? Math.round((spent / budget) * 100) : 0,
    }];
  });

  return {
    categoryBudgets,
    totalSpent,
    totalBudget: categoryBudgets.reduce((sum, category) => sum + category.budget, 0),
  };
}
