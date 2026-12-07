import assert from 'node:assert/strict';
import {
  daysInMonth,
  daysRemainingInMonth,
  formatMoney,
  materializeRecurringForMonth,
  shiftMonth,
  summarizeMonth,
  validateTransactionInput,
} from '../src/finance.js';

// 1. Money formatting
assert.equal(formatMoney(1250, 'EGP'), 'E£ 1,250');
assert.equal(formatMoney(-45.5, 'EGP'), '-E£ 45.50');
assert.equal(formatMoney(99.99, 'USD'), '$ 99.99');

// 2. Month & date helpers
assert.equal(daysInMonth('2024-02'), 29);
assert.equal(daysInMonth('2026-02'), 28);
assert.equal(shiftMonth('2026-12', 1), '2027-01');
assert.equal(shiftMonth('2026-01', -1), '2025-12');
assert.equal(daysRemainingInMonth('2026-12', '2026-12-07'), 25);
assert.equal(daysRemainingInMonth('2026-11', '2026-12-07'), 0);
assert.equal(daysRemainingInMonth('2027-01', '2026-12-07'), 31);

// 3. Validation
assert.equal(validateTransactionInput({ type: 'expense', amount: 100, category: 'food', date: '2026-12-07' }), null);
assert.notEqual(validateTransactionInput({ type: 'expense', amount: -5, category: 'food', date: '2026-12-07' }), null);
assert.notEqual(validateTransactionInput({ type: 'bad', amount: 10, category: 'food', date: '2026-12-07' }), null);

// 4. Recurring materialization (including Feb 31 clamp + idempotency)
const rules = [
  { id: 'r1', type: 'income', title: 'Salary', amount: 15000, category: 'salary', dayOfMonth: 1, active: true },
  { id: 'r2', type: 'expense', title: 'Rent', amount: 4500, category: 'bills', dayOfMonth: 31, active: true },
  { id: 'r3', type: 'expense', title: 'Paused Gym', amount: 400, category: 'health', dayOfMonth: 5, active: false },
];
const mat1 = materializeRecurringForMonth('2026-02', rules, []);
assert.equal(mat1.created.length, 2);
assert.equal(mat1.created[1].date, '2026-02-28');
const mat2 = materializeRecurringForMonth('2026-02', rules, mat1.newAppliedKeys);
assert.equal(mat2.created.length, 0);

// 5. Monthly summary + "what's left for me"
const txs = [
  { id: '1', type: 'income', amount: 15000, category: 'salary', date: '2026-12-01' },
  { id: '2', type: 'expense', amount: 4000, category: 'bills', date: '2026-12-02' },
  { id: '3', type: 'expense', amount: 1000, category: 'food', date: '2026-12-05' },
  { id: '4', type: 'expense', amount: 999, category: 'food', date: '2026-11-28' }, // other month
];
const sum = summarizeMonth(txs, '2026-12', 10000, '2026-12-07');
assert.equal(sum.totalIncome, 15000);
assert.equal(sum.totalExpense, 5000);
assert.equal(sum.netBalance, 10000);
assert.equal(sum.budgetSource, 'budget');
assert.equal(sum.remaining, 5000);
assert.equal(sum.spentPct, 50);
assert.equal(sum.daysLeft, 25);
assert.equal(sum.safeDailySpend, 200);
assert.equal(sum.byCategory[0].category, 'bills');
assert.equal(sum.byCategory[0].pct, 80);

// Fallback to income when no manual budget set
const sumIncomeFallback = summarizeMonth(txs, '2026-12', 0, '2026-12-07');
assert.equal(sumIncomeFallback.budgetSource, 'income');
assert.equal(sumIncomeFallback.remaining, 10000);

console.log('All finance engine checks passed.');
