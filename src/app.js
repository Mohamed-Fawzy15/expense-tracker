import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  formatMoney,
  formatMonthLabel,
  getCategoryMeta,
  getMonthKey,
  getTodayISO,
  materializeRecurringForMonth,
  round2,
  shiftMonth,
  summarizeMonth,
  validateTransactionInput,
} from './finance.js';
import { loadState, resetState, saveState } from './storage.js';

let state = loadState();
let currentMonth = getMonthKey();
let currentTab = 'home';
let formType = 'expense';
let formCategory = EXPENSE_CATEGORIES[0].id;
let deferredInstallPrompt = null;

const viewRoot = document.getElementById('view-root');
const monthLabelEl = document.getElementById('month-label');
const addModal = document.getElementById('add-modal');
const txForm = document.getElementById('tx-form');
const txAmount = document.getElementById('tx-amount');
const txNote = document.getElementById('tx-note');
const txDate = document.getElementById('tx-date');
const txError = document.getElementById('tx-error');
const formCurrency = document.getElementById('form-currency');
const categoryGrid = document.getElementById('category-grid');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeId(prefix = 'tx') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function syncRecurringForCurrentMonth() {
  const { created, newAppliedKeys } = materializeRecurringForMonth(
    currentMonth,
    state.recurring,
    state.appliedRecurringKeys
  );
  if (created.length > 0) {
    state.transactions.push(...created);
    state.appliedRecurringKeys.push(...newAppliedKeys);
    saveState(state);
  }
}

function renderDonut(byCategory, totalExpense, currency) {
  const r = 74;
  const cx = 105;
  const cy = 105;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const slices = byCategory
    .map((item) => {
      const len = totalExpense > 0 ? (item.amount / totalExpense) * circumference : 0;
      const circle = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent"
        stroke="${item.meta.color}" stroke-width="24"
        stroke-dasharray="${len} ${circumference - len}"
        stroke-dashoffset="${-offset}"
        transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
      return circle;
    })
    .join('');

  return `
    <div class="donut-wrap">
      <svg class="donut-svg" viewBox="0 0 210 210" role="img" aria-label="Spending breakdown chart">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="#1c2842" stroke-width="24" />
        ${slices}
        <text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="#94a3b8" font-size="12">Total Spent</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#f1f5f9" font-size="16" font-weight="700">
          ${esc(formatMoney(totalExpense, currency))}
        </text>
      </svg>
    </div>
  `;
}

function renderTxItem(tx, currency) {
  const meta = getCategoryMeta(tx.type, tx.category);
  const sign = tx.type === 'income' ? '+' : '-';
  const title = tx.note ? tx.note : meta.label;
  const recBadge = tx.recurringId ? ' • 🔁' : '';
  return `
    <div class="tx-item">
      <div class="tx-badge" style="border: 1px solid ${meta.color}44">${meta.icon}</div>
      <div class="tx-info">
        <div class="tx-title">${esc(title)}</div>
        <div class="tx-meta">${esc(meta.label)} • ${esc(tx.date)}${recBadge}</div>
      </div>
      <div class="tx-right">
        <span class="tx-amt ${tx.type}">${sign}${esc(formatMoney(tx.amount, currency))}</span>
        <button class="del-btn" data-del-tx="${esc(tx.id)}" type="button" aria-label="Delete">🗑</button>
      </div>
    </div>
  `;
}

function renderHome(sum, currency) {
  const progressClass = sum.spentPct >= 100 ? 'danger' : sum.spentPct >= 75 ? 'warn' : '';
  const clampedPct = Math.min(100, Math.max(0, sum.spentPct));

  let budgetHint = 'Set a monthly budget in Settings or add income to track what is left.';
  if (sum.budgetSource === 'budget') {
    budgetHint = `${sum.spentPct}% of ${formatMoney(sum.budgetTarget, currency)} monthly budget used`;
  } else if (sum.budgetSource === 'income') {
    budgetHint = `${sum.spentPct}% of ${formatMoney(sum.budgetTarget, currency)} monthly income spent`;
  }

  let safePill = '';
  if (sum.budgetTarget > 0) {
    if (sum.remaining < 0) {
      safePill = `<div class="safe-pill danger">Over by ${esc(formatMoney(Math.abs(sum.remaining), currency))}</div>`;
    } else if (sum.daysLeft > 0) {
      safePill = `<div class="safe-pill">Safe to spend: ${esc(formatMoney(sum.safeDailySpend, currency))} / day (${sum.daysLeft}d left)</div>`;
    } else {
      safePill = `<div class="safe-pill">Month ended with ${esc(formatMoney(sum.remaining, currency))} saved</div>`;
    }
  }

  const listHtml = sum.transactions.length
    ? sum.transactions.map((tx) => renderTxItem(tx, currency)).join('')
    : `<div class="card empty-state">No expenses or income in ${esc(formatMonthLabel(currentMonth))} yet.<br/>Tap <strong>+</strong> to log your first entry.</div>`;

  return `
    <section class="card hero-card">
      <div class="hero-top">
        <span class="label-muted">Left For You</span>
        <span class="label-muted">${sum.budgetSource === 'budget' ? 'Budget Mode' : sum.budgetSource === 'income' ? 'Income Mode' : 'No Limit Set'}</span>
      </div>
      <div class="hero-amount ${sum.remaining < 0 ? 'negative' : ''}">
        ${esc(formatMoney(sum.remaining, currency))}
      </div>
      <p class="hero-sub">${esc(budgetHint)}</p>
      <div class="progress-track">
        <div class="progress-fill ${progressClass}" style="width: ${clampedPct}%"></div>
      </div>
      ${safePill}
    </section>

    <section class="stats-row">
      <div class="card">
        <div class="label-muted">Income</div>
        <div class="stat-value income">${esc(formatMoney(sum.totalIncome, currency))}</div>
      </div>
      <div class="card">
        <div class="label-muted">Spent</div>
        <div class="stat-value expense">${esc(formatMoney(sum.totalExpense, currency))}</div>
      </div>
    </section>

    <section>
      <div class="section-title">
        <span>Activity (${sum.count})</span>
      </div>
      <div class="tx-list">${listHtml}</div>
    </section>
  `;
}

function renderCharts(sum, currency) {
  if (!sum.byCategory.length) {
    return `<div class="card empty-state">No spending recorded in ${esc(formatMonthLabel(currentMonth))} yet.<br/>Add expenses to see where your money goes.</div>`;
  }

  const rows = sum.byCategory
    .map(
      (c) => `
      <div class="cat-row">
        <div class="cat-row-top">
          <span>${c.meta.icon} <strong>${esc(c.meta.label)}</strong> <span class="tx-meta">(${c.count})</span></span>
          <span><strong>${esc(formatMoney(c.amount, currency))}</strong> <span class="tx-meta">${c.pct}%</span></span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width:${c.pct}%; background:${c.meta.color}"></div>
        </div>
      </div>
    `
    )
    .join('');

  return `
    <section class="card">
      <div class="label-muted">Where Your Money Went</div>
      ${renderDonut(sum.byCategory, sum.totalExpense, currency)}
      <div>${rows}</div>
    </section>
  `;
}

function renderRecurring(currency) {
  const curSymbol = (CURRENCIES[currency] || CURRENCIES.EGP).symbol;
  const rulesHtml = state.recurring.length
    ? state.recurring
        .map((r) => {
          const meta = getCategoryMeta(r.type, r.category);
          const sign = r.type === 'income' ? '+' : '-';
          return `
            <div class="tx-item">
              <div class="tx-badge">${meta.icon}</div>
              <div class="tx-info">
                <div class="tx-title">${esc(r.title)}</div>
                <div class="tx-meta">Day ${r.dayOfMonth} every month • ${esc(meta.label)}</div>
              </div>
              <div class="tx-right">
                <span class="tx-amt ${r.type}">${sign}${esc(formatMoney(r.amount, currency))}</span>
                <button class="toggle-btn ${r.active ? 'on' : ''}" data-toggle-rec="${esc(r.id)}" type="button">
                  ${r.active ? 'On' : 'Paused'}
                </button>
                <button class="del-btn" data-del-rec="${esc(r.id)}" type="button" aria-label="Delete rule">🗑</button>
              </div>
            </div>
          `;
        })
        .join('')
    : `<div class="card empty-state">No recurring bills or salary yet.<br/>Add rent, salary, internet, or subscriptions below.</div>`;

  const catOptions = [
    ...EXPENSE_CATEGORIES.map((c) => `<option value="expense:${c.id}">${c.icon} Expense — ${esc(c.label)}</option>`),
    ...INCOME_CATEGORIES.map((c) => `<option value="income:${c.id}">${c.icon} Income — ${esc(c.label)}</option>`),
  ].join('');

  return `
    <section>
      <div class="section-title"><span>Monthly Bills & Salary (${state.recurring.length})</span></div>
      <div class="tx-list">${rulesHtml}</div>
    </section>

    <section class="card">
      <div class="section-title"><span>Add Recurring Item</span></div>
      <form id="rec-form">
        <label class="field">
          <span>Title</span>
          <input id="rec-title" type="text" required maxlength="50" placeholder="Monthly Salary, Rent, Internet..." />
        </label>
        <div class="row-2">
          <label class="field">
            <span>Amount (${esc(curSymbol)})</span>
            <input id="rec-amount" type="number" inputmode="decimal" step="0.01" min="0.01" required placeholder="0.00" />
          </label>
          <label class="field">
            <span>Day of month (1–31)</span>
            <input id="rec-day" type="number" min="1" max="31" value="1" required />
          </label>
        </div>
        <label class="field">
          <span>Type & Category</span>
          <select id="rec-cat">${catOptions}</select>
        </label>
        <button type="submit" class="btn-primary full-width">Add Recurring Rule</button>
      </form>
    </section>
  `;
}

function renderSettings() {
  const currencyOptions = Object.values(CURRENCIES)
    .map(
      (c) => `<option value="${c.code}" ${c.code === state.settings.currency ? 'selected' : ''}>
        ${c.code} (${c.symbol}) — ${c.name}
      </option>`
    )
    .join('');

  const curSymbol = (CURRENCIES[state.settings.currency] || CURRENCIES.EGP).symbol;

  return `
    <section class="card">
      <div class="section-title"><span>Budget & Currency</span></div>
      <form id="settings-form">
        <label class="field">
          <span>Currency</span>
          <select id="set-currency">${currencyOptions}</select>
        </label>
        <label class="field">
          <span>Monthly Budget Limit (${esc(curSymbol)}) — leave 0 to use monthly income</span>
          <input id="set-budget" type="number" inputmode="decimal" min="0" step="1" value="${state.settings.monthlyBudget || ''}" placeholder="e.g. 10000" />
        </label>
        <button type="submit" class="btn-primary full-width">Save Settings</button>
      </form>
    </section>

    ${
      deferredInstallPrompt
        ? `<section class="card">
            <div class="section-title"><span>Install App</span></div>
            <p class="hero-sub">Install PocketWise on your home screen for instant offline access.</p>
            <button id="install-pwa" type="button" class="btn-secondary full-width">Install to Device</button>
          </section>`
        : ''
    }

    <section class="card">
      <div class="section-title"><span>Data & Privacy</span></div>
      <p class="hero-sub">All data is stored locally on this device. Nothing is sent to any server.</p>
      <button id="reset-all" type="button" class="btn-danger full-width">Reset All Data</button>
    </section>
  `;
}

function render() {
  syncRecurringForCurrentMonth();
  monthLabelEl.textContent = formatMonthLabel(currentMonth);

  const currency = state.settings.currency;
  const sum = summarizeMonth(state.transactions, currentMonth, state.settings.monthlyBudget, getTodayISO());

  if (currentTab === 'home') viewRoot.innerHTML = renderHome(sum, currency);
  else if (currentTab === 'charts') viewRoot.innerHTML = renderCharts(sum, currency);
  else if (currentTab === 'recurring') viewRoot.innerHTML = renderRecurring(currency);
  else viewRoot.innerHTML = renderSettings();

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === currentTab);
  });

  bindViewEvents();
}

function bindViewEvents() {
  viewRoot.querySelectorAll('[data-del-tx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delTx;
      state.transactions = state.transactions.filter((t) => t.id !== id);
      saveState(state);
      render();
    });
  });

  viewRoot.querySelectorAll('[data-toggle-rec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleRec;
      const rule = state.recurring.find((r) => r.id === id);
      if (rule) {
        rule.active = !rule.active;
        saveState(state);
        render();
      }
    });
  });

  viewRoot.querySelectorAll('[data-del-rec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delRec;
      state.recurring = state.recurring.filter((r) => r.id !== id);
      saveState(state);
      render();
    });
  });

  const recForm = document.getElementById('rec-form');
  if (recForm) {
    recForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('rec-title').value.trim();
      const amount = Number(document.getElementById('rec-amount').value);
      const dayOfMonth = Number(document.getElementById('rec-day').value);
      const [type, category] = document.getElementById('rec-cat').value.split(':');
      if (!title || !Number.isFinite(amount) || amount <= 0) return;
      state.recurring.push({
        id: makeId('rec'),
        type,
        category,
        title,
        amount: round2(amount),
        dayOfMonth: Math.min(31, Math.max(1, Math.round(dayOfMonth || 1))),
        active: true,
      });
      saveState(state);
      render();
    });
  }

  const settingsForm = document.getElementById('settings-form');
  if (settingsForm) {
    settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.currency = document.getElementById('set-currency').value;
      const budgetVal = Number(document.getElementById('set-budget').value);
      state.settings.monthlyBudget = Number.isFinite(budgetVal) && budgetVal > 0 ? round2(budgetVal) : 0;
      saveState(state);
      render();
    });
  }

  const installBtn = document.getElementById('install-pwa');
  if (installBtn && deferredInstallPrompt) {
    installBtn.addEventListener('click', async () => {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      render();
    });
  }

  const resetBtn = document.getElementById('reset-all');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (confirm('Delete all transactions, recurring rules, and settings?')) {
        state = resetState();
        render();
      }
    });
  }
}

// Quick-Add Modal Logic
function renderCategoryChips() {
  const list = formType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!list.some((c) => c.id === formCategory)) formCategory = list[0].id;
  categoryGrid.innerHTML = list
    .map(
      (c) => `
      <button type="button" class="chip ${c.id === formCategory ? 'selected' : ''}" data-cat="${c.id}">
        <span>${c.icon}</span><span>${esc(c.label)}</span>
      </button>
    `
    )
    .join('');

  categoryGrid.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      formCategory = chip.dataset.cat;
      renderCategoryChips();
    });
  });
}

function openAddModal() {
  formType = 'expense';
  formCategory = EXPENSE_CATEGORIES[0].id;
  formCurrency.textContent = (CURRENCIES[state.settings.currency] || CURRENCIES.EGP).symbol;
  txAmount.value = '';
  txNote.value = '';
  const today = getTodayISO();
  txDate.value = today.startsWith(currentMonth) ? today : `${currentMonth}-01`;
  txError.classList.add('hidden');
  document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === formType));
  renderCategoryChips();
  addModal.classList.remove('hidden');
  setTimeout(() => txAmount.focus(), 50);
}

function closeAddModal() {
  addModal.classList.add('hidden');
}

document.getElementById('fab-add').addEventListener('click', openAddModal);
document.getElementById('close-modal').addEventListener('click', closeAddModal);
addModal.addEventListener('click', (e) => {
  if (e.target === addModal) closeAddModal();
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    formType = btn.dataset.type;
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === formType));
    renderCategoryChips();
  });
});

txForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const payload = {
    type: formType,
    amount: Number(txAmount.value),
    category: formCategory,
    note: txNote.value.trim(),
    date: txDate.value,
  };
  const err = validateTransactionInput(payload);
  if (err) {
    txError.textContent = err;
    txError.classList.remove('hidden');
    return;
  }

  state.transactions.push({
    id: makeId('tx'),
    ...payload,
    amount: round2(payload.amount),
  });
  saveState(state);
  currentMonth = getMonthKey(payload.date);
  closeAddModal();
  render();
});

document.getElementById('prev-month').addEventListener('click', () => {
  currentMonth = shiftMonth(currentMonth, -1);
  render();
});

document.getElementById('next-month').addEventListener('click', () => {
  currentMonth = shiftMonth(currentMonth, 1);
  render();
});

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    render();
  });
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (currentTab === 'settings') render();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

render();
