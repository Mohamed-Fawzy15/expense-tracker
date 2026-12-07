export const CURRENCIES = {
  EGP: { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  SAR: { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal' },
  AED: { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
};

export const EXPENSE_CATEGORIES = [
  { id: 'food', label: 'Food & Dining', color: '#f97316', icon: '🍽️' },
  { id: 'groceries', label: 'Groceries', color: '#22c55e', icon: '🛒' },
  { id: 'transport', label: 'Transport', color: '#3b82f6', icon: '🚕' },
  { id: 'bills', label: 'Rent & Bills', color: '#ef4444', icon: '🏠' },
  { id: 'shopping', label: 'Shopping', color: '#a855f7', icon: '🛍️' },
  { id: 'health', label: 'Health', color: '#ec4899', icon: '💊' },
  { id: 'fun', label: 'Entertainment', color: '#eab308', icon: '🎬' },
  { id: 'other', label: 'Other', color: '#64748b', icon: '📦' },
];

export const INCOME_CATEGORIES = [
  { id: 'salary', label: 'Salary', color: '#10b981', icon: '💼' },
  { id: 'freelance', label: 'Freelance', color: '#06b6d4', icon: '💻' },
  { id: 'gift', label: 'Gift / Bonus', color: '#8b5cf6', icon: '🎁' },
  { id: 'refund', label: 'Refund', color: '#14b8a6', icon: '↩️' },
  { id: 'other_in', label: 'Other Income', color: '#64748b', icon: '💰' },
];

export function getCategoryMeta(type, id) {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return list.find((c) => c.id === id) || list[list.length - 1];
}

export function formatMoney(amount, currencyCode = 'EGP') {
  const cur = CURRENCIES[currencyCode] || CURRENCIES.EGP;
  const num = Number(amount) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${cur.symbol} ${formatted}`;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getTodayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getMonthKey(dateOrISO = new Date()) {
  if (typeof dateOrISO === 'string' && /^\d{4}-\d{2}/.test(dateOrISO)) {
    return dateOrISO.slice(0, 7);
  }
  const d = dateOrISO instanceof Date ? dateOrISO : new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function daysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function daysRemainingInMonth(monthKey, todayISO = getTodayISO()) {
  const todayMonth = todayISO.slice(0, 7);
  const totalDays = daysInMonth(monthKey);
  if (monthKey < todayMonth) return 0;
  if (monthKey > todayMonth) return totalDays;
  const day = Number(todayISO.slice(8, 10));
  return Math.max(1, totalDays - day + 1);
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function validateTransactionInput({ type, amount, category, date }) {
  if (type !== 'expense' && type !== 'income') return 'Invalid transaction type.';
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 'Amount must be greater than 0.';
  if (!category || typeof category !== 'string') return 'Category is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return 'Valid date is required.';
  return null;
}

export function materializeRecurringForMonth(monthKey, recurringRules, appliedKeys = []) {
  const applied = new Set(appliedKeys);
  const maxDay = daysInMonth(monthKey);
  const created = [];
  const newAppliedKeys = [];

  for (const rule of recurringRules) {
    if (!rule.active) continue;
    const key = `${rule.id}:${monthKey}`;
    if (applied.has(key)) continue;

    const clampedDay = Math.min(Math.max(1, Number(rule.dayOfMonth) || 1), maxDay);
    const date = `${monthKey}-${pad2(clampedDay)}`;
    created.push({
      id: `rec_${rule.id}_${monthKey}`,
      type: rule.type,
      amount: round2(rule.amount),
      category: rule.category,
      note: rule.title,
      date,
      recurringId: rule.id,
      recurringMonth: monthKey,
    });
    newAppliedKeys.push(key);
  }

  return { created, newAppliedKeys };
}

export function summarizeMonth(transactions, monthKey, monthlyBudget = 0, todayISO = getTodayISO()) {
  const monthTx = transactions.filter((t) => typeof t.date === 'string' && t.date.startsWith(monthKey));

  let totalIncome = 0;
  let totalExpense = 0;
  const catMap = new Map();

  for (const tx of monthTx) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      const prev = catMap.get(tx.category) || { amount: 0, count: 0 };
      prev.amount += amt;
      prev.count += 1;
      catMap.set(tx.category, prev);
    }
  }

  totalIncome = round2(totalIncome);
  totalExpense = round2(totalExpense);
  const netBalance = round2(totalIncome - totalExpense);

  const budgetNum = Number(monthlyBudget) > 0 ? round2(monthlyBudget) : 0;
  let budgetTarget = 0;
  let budgetSource = 'none';
  if (budgetNum > 0) {
    budgetTarget = budgetNum;
    budgetSource = 'budget';
  } else if (totalIncome > 0) {
    budgetTarget = totalIncome;
    budgetSource = 'income';
  }

  const remaining = budgetTarget > 0 ? round2(budgetTarget - totalExpense) : netBalance;
  const spentPct = budgetTarget > 0 ? Math.round((totalExpense / budgetTarget) * 100) : 0;
  const daysLeft = daysRemainingInMonth(monthKey, todayISO);
  const safeDailySpend = daysLeft > 0 ? round2(Math.max(0, remaining) / daysLeft) : 0;

  const byCategory = Array.from(catMap.entries())
    .map(([category, data]) => ({
      category,
      amount: round2(data.amount),
      count: data.count,
      pct: totalExpense > 0 ? Math.round((data.amount / totalExpense) * 100) : 0,
      meta: getCategoryMeta('expense', category),
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    monthKey,
    count: monthTx.length,
    totalIncome,
    totalExpense,
    netBalance,
    budgetTarget,
    budgetSource,
    remaining,
    spentPct,
    daysLeft,
    safeDailySpend,
    byCategory,
    transactions: monthTx.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
  };
}
