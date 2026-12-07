const STORAGE_KEY = 'pocketwise_state_v1';

// ponytail: localStorage holds ~5MB (~25k transactions). Upgrade to IndexedDB only if adding receipt images or >10k records.
export function defaultState() {
  return {
    settings: {
      currency: 'EGP',
      monthlyBudget: 0,
    },
    transactions: [],
    recurring: [],
    appliedRecurringKeys: [],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      settings: {
        currency: parsed?.settings?.currency || 'EGP',
        monthlyBudget: Number(parsed?.settings?.monthlyBudget) || 0,
      },
      transactions: Array.isArray(parsed?.transactions) ? parsed.transactions : [],
      recurring: Array.isArray(parsed?.recurring) ? parsed.recurring : [],
      appliedRecurringKeys: Array.isArray(parsed?.appliedRecurringKeys) ? parsed.appliedRecurringKeys : [],
    };
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetState() {
  const fresh = defaultState();
  saveState(fresh);
  return fresh;
}
