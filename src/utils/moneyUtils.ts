import {
  DEFAULT_MONEY_CATEGORIES,
  DEFAULT_MONEY_SETTINGS,
  MoneyDueDirection,
  MoneyDueItem,
  MoneyDueStatus,
  MoneySavingsEntry,
  MoneySavingsEntryKind,
  MoneySavingsGoal,
  MoneySettings,
  MoneyTransaction,
  MoneyTransactionType,
  MoneyWishlistItem,
  MoneyWishlistPriority,
  MoneyWishlistStatus,
} from '../types/dashboard';
import { normalizeDateKey, parseDateKeyLocal } from './taskUtils';

export const MONEY_CURRENCY_PRESETS: ReadonlyArray<{
  symbol: string;
  label: string;
}> = [
  { symbol: '₹', label: 'Indian Rupee (₹)' },
  { symbol: '$', label: 'US Dollar ($)' },
  { symbol: '€', label: 'Euro (€)' },
  { symbol: '£', label: 'British Pound (£)' },
  { symbol: '¥', label: 'Japanese Yen (¥)' },
  { symbol: 'A$', label: 'Australian Dollar (A$)' },
  { symbol: 'C$', label: 'Canadian Dollar (C$)' },
  { symbol: 'S$', label: 'Singapore Dollar (S$)' },
];

export type BudgetProgressState = 'unset' | 'muted' | 'amber' | 'red';

export interface BudgetRowSummary {
  category: string;
  spent: number;
  limit: number;
  ratio: number;
  percent: number;
  remaining: number;
  state: BudgetProgressState;
}

export interface CategorySlice {
  category: string;
  amount: number;
  percent: number;
  colorVar: string;
}

export interface CoolingOffEvaluation {
  daysElapsed: number;
  daysRemaining: number;
  isCoolingOff: boolean;
  canBuy: boolean;
  label: string;
}

export type AffordabilityVerdict = 'yes-budget' | 'yes-savings' | 'stretch' | 'no-data';

export interface AffordabilityEvaluation {
  verdict: AffordabilityVerdict;
  label: string;
  detail: string;
}

export interface MoneyMonthlyOverview {
  monthKey: string;
  hasData: boolean;
  income: number;
  spending: number;
  net: number;
  transactionCount: number;
  categorySlices: CategorySlice[];
  topExpenses: MoneyTransaction[];
  overallLimit: number;
  budgetRemaining: number | null;
  budgetState: BudgetProgressState;
}

const DONUT_COLOR_VARS: readonly string[] = [
  'var(--cadence-area-study)',
  'var(--cadence-area-body)',
  'var(--cadence-area-mind)',
  'var(--cadence-area-people)',
  'var(--cadence-area-skills)',
  'var(--cadence-area-projects)',
  'var(--cadence-area-muted)',
];

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function sanitizeCurrencySymbol(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_MONEY_SETTINGS.currencySymbol;
  const trimmed = raw.trim().slice(0, 8);
  return trimmed || DEFAULT_MONEY_SETTINGS.currencySymbol;
}

export function formatMoney(amount: number, currencySymbol = DEFAULT_MONEY_SETTINGS.currencySymbol): string {
  const safeSymbol = sanitizeCurrencySymbol(currencySymbol);
  const safeVal = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const sign = safeVal < 0 ? '-' : '';
  const abs = Math.abs(safeVal);
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
  const locale = safeSymbol === '₹' ? 'en-IN' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(abs);
  return `${sign}${safeSymbol}${formatted}`;
}

export function sanitizeMoneyLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function validateMoneySettings(raw: unknown): MoneySettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_MONEY_SETTINGS,
      categories: [...DEFAULT_MONEY_CATEGORIES],
      categoryBudgets: {},
    };
  }
  const obj = raw as Partial<MoneySettings>;
  const currencySymbol = sanitizeCurrencySymbol(obj.currencySymbol);

  const rawCats = Array.isArray(obj.categories) ? obj.categories : [...DEFAULT_MONEY_CATEGORIES];
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const item of rawCats) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 60);
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    categories.push(clean);
    if (categories.length >= 30) break;
  }
  if (categories.length === 0) {
    categories.push(...DEFAULT_MONEY_CATEGORIES);
  }

  const rawLimit = Number(obj.monthlyOverallLimit);
  const monthlyOverallLimit =
    Number.isFinite(rawLimit) && rawLimit >= 0 ? Math.min(1_000_000_000, roundMoney(rawLimit)) : 0;

  const categoryBudgets: Record<string, number> = {};
  if (obj.categoryBudgets && typeof obj.categoryBudgets === 'object') {
    let count = 0;
    for (const [k, v] of Object.entries(obj.categoryBudgets)) {
      if (count >= 30) break;
      const cleanKey = k.trim().slice(0, 60);
      const num = Number(v);
      if (cleanKey && Number.isFinite(num) && num >= 0) {
        categoryBudgets[cleanKey] = Math.min(1_000_000_000, roundMoney(num));
        count += 1;
      }
    }
  }

  const rawCooling = Number(obj.coolingOffDays);
  const coolingOffDays =
    Number.isFinite(rawCooling) && rawCooling >= 0
      ? Math.min(365, Math.round(rawCooling))
      : DEFAULT_MONEY_SETTINGS.coolingOffDays;

  return {
    currencySymbol,
    categories,
    monthlyOverallLimit,
    categoryBudgets,
    coolingOffDays,
  };
}

export function validateMoneyTransactions(raw: unknown): MoneyTransaction[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, MoneyTransaction>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<MoneyTransaction>;
    if (typeof r.id !== 'string' || !r.id.trim()) continue;
    const type: MoneyTransactionType = r.type === 'income' ? 'income' : 'expense';
    const amount = Number(r.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) continue;
    const dateKey = normalizeDateKey(r.dateKey);
    if (!dateKey) continue;
    const category =
      typeof r.category === 'string' && r.category.trim()
        ? r.category.trim().slice(0, 60)
        : 'Other';
    const note =
      typeof r.note === 'string' && r.note.trim() ? r.note.trim().slice(0, 300) : undefined;
    const wishlistItemId =
      typeof r.wishlistItemId === 'string' && r.wishlistItemId.trim()
        ? r.wishlistItemId.trim().slice(0, 128)
        : undefined;

    byId.set(r.id, {
      id: r.id.trim().slice(0, 128),
      type,
      amount: roundMoney(amount),
      category,
      ...(note ? { note } : {}),
      dateKey,
      ...(wishlistItemId ? { wishlistItemId } : {}),
      ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
      ...(typeof r.updatedAt === 'string' ? { updatedAt: r.updatedAt } : {}),
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    const byDate = b.dateKey.localeCompare(a.dateKey);
    if (byDate !== 0) return byDate;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });
}

export function validateMoneySavingsGoals(raw: unknown): MoneySavingsGoal[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, MoneySavingsGoal>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<MoneySavingsGoal>;
    if (typeof r.id !== 'string' || !r.id.trim()) continue;
    const title = typeof r.title === 'string' ? r.title.trim().slice(0, 160) : '';
    if (!title) continue;
    const targetAmount = Number(r.targetAmount);
    if (!Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 1_000_000_000) {
      continue;
    }
    const rawSaved = Number(r.savedAmount);
    const savedAmount =
      Number.isFinite(rawSaved) && rawSaved >= 0
        ? Math.min(1_000_000_000, roundMoney(rawSaved))
        : 0;
    const targetDate = normalizeDateKey(r.targetDate);
    const rawMonthly = Number(r.monthlySavingAmount);
    const monthlySavingAmount =
      r.monthlySavingAmount !== undefined && Number.isFinite(rawMonthly) && rawMonthly > 0
        ? Math.min(1_000_000_000, roundMoney(rawMonthly))
        : undefined;
    const wishlistItemId =
      typeof r.wishlistItemId === 'string' && r.wishlistItemId.trim()
        ? r.wishlistItemId.trim().slice(0, 128)
        : undefined;

    byId.set(r.id, {
      id: r.id.trim().slice(0, 128),
      title,
      targetAmount: roundMoney(targetAmount),
      savedAmount,
      ...(targetDate ? { targetDate } : {}),
      ...(monthlySavingAmount !== undefined ? { monthlySavingAmount } : {}),
      ...(wishlistItemId ? { wishlistItemId } : {}),
      ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
      ...(typeof r.updatedAt === 'string' ? { updatedAt: r.updatedAt } : {}),
    });
  }
  return Array.from(byId.values());
}

export function validateMoneySavingsEntries(raw: unknown): MoneySavingsEntry[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, MoneySavingsEntry>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<MoneySavingsEntry>;
    if (typeof r.id !== 'string' || !r.id.trim()) continue;
    if (typeof r.goalId !== 'string' || !r.goalId.trim()) continue;
    const kind: MoneySavingsEntryKind = r.kind === 'withdraw' ? 'withdraw' : 'add';
    const amount = Number(r.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) continue;
    const dateKey = normalizeDateKey(r.dateKey);
    if (!dateKey) continue;
    const note =
      typeof r.note === 'string' && r.note.trim() ? r.note.trim().slice(0, 200) : undefined;
    byId.set(r.id, {
      id: r.id.trim().slice(0, 128),
      goalId: r.goalId.trim().slice(0, 128),
      kind,
      amount: roundMoney(amount),
      dateKey,
      ...(note ? { note } : {}),
      ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
    });
  }
  return Array.from(byId.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

export function validateMoneyDues(raw: unknown): MoneyDueItem[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, MoneyDueItem>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<MoneyDueItem>;
    if (typeof r.id !== 'string' || !r.id.trim()) continue;
    const personName = typeof r.personName === 'string' ? r.personName.trim().slice(0, 120) : '';
    if (!personName) continue;
    const direction: MoneyDueDirection = r.direction === 'borrowed' ? 'borrowed' : 'lent';
    const status: MoneyDueStatus = r.status === 'settled' ? 'settled' : 'pending';
    const amount = Number(r.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) continue;
    const dateKey = normalizeDateKey(r.dateKey);
    if (!dateKey) continue;
    const note =
      typeof r.note === 'string' && r.note.trim() ? r.note.trim().slice(0, 300) : undefined;
    const settledDate = status === 'settled' ? normalizeDateKey(r.settledDate) : undefined;

    byId.set(r.id, {
      id: r.id.trim().slice(0, 128),
      personName,
      direction,
      amount: roundMoney(amount),
      dateKey,
      ...(note ? { note } : {}),
      status,
      ...(settledDate ? { settledDate } : {}),
      ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
      ...(typeof r.updatedAt === 'string' ? { updatedAt: r.updatedAt } : {}),
    });
  }
  return Array.from(byId.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

const VALID_PRIORITIES = new Set<MoneyWishlistPriority>(['low', 'medium', 'high']);
const VALID_WISHLIST_STATUSES = new Set<MoneyWishlistStatus>([
  'wanted',
  'saving',
  'bought',
  'dropped',
]);

export function validateMoneyWishlist(raw: unknown): MoneyWishlistItem[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, MoneyWishlistItem>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<MoneyWishlistItem>;
    if (typeof r.id !== 'string' || !r.id.trim()) continue;
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 160) : '';
    if (!name) continue;
    const estimatedPrice = Number(r.estimatedPrice);
    if (!Number.isFinite(estimatedPrice) || estimatedPrice <= 0 || estimatedPrice > 1_000_000_000) {
      continue;
    }
    const category =
      typeof r.category === 'string' && r.category.trim()
        ? r.category.trim().slice(0, 60)
        : 'Shopping';
    const priority: MoneyWishlistPriority = VALID_PRIORITIES.has(r.priority as MoneyWishlistPriority)
      ? (r.priority as MoneyWishlistPriority)
      : 'medium';
    const status: MoneyWishlistStatus = VALID_WISHLIST_STATUSES.has(r.status as MoneyWishlistStatus)
      ? (r.status as MoneyWishlistStatus)
      : 'wanted';
    const dateAdded = normalizeDateKey(r.dateAdded);
    if (!dateAdded) continue;
    const link = sanitizeMoneyLink(r.link);
    const notes =
      typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim().slice(0, 1000) : undefined;
    const boughtDate = status === 'bought' ? normalizeDateKey(r.boughtDate) : undefined;
    const savingsGoalId =
      typeof r.savingsGoalId === 'string' && r.savingsGoalId.trim()
        ? r.savingsGoalId.trim().slice(0, 128)
        : undefined;
    const expenseTxId =
      typeof r.expenseTxId === 'string' && r.expenseTxId.trim()
        ? r.expenseTxId.trim().slice(0, 128)
        : undefined;

    byId.set(r.id, {
      id: r.id.trim().slice(0, 128),
      name,
      estimatedPrice: roundMoney(estimatedPrice),
      ...(link ? { link } : {}),
      category,
      priority,
      ...(notes ? { notes } : {}),
      status,
      dateAdded,
      ...(boughtDate ? { boughtDate } : {}),
      ...(savingsGoalId ? { savingsGoalId } : {}),
      ...(expenseTxId ? { expenseTxId } : {}),
      ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
      ...(typeof r.updatedAt === 'string' ? { updatedAt: r.updatedAt } : {}),
    });
  }
  return Array.from(byId.values()).sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
}

export function getBudgetProgressState(spent: number, limit: number): BudgetProgressState {
  if (!Number.isFinite(limit) || limit <= 0) return 'unset';
  const safeSpent = Math.max(0, spent);
  const ratio = safeSpent / limit;
  if (ratio >= 1) return 'red';
  if (ratio >= 0.75) return 'amber';
  return 'muted';
}

export function computeMonthlyBudgetSummary(
  transactions: MoneyTransaction[],
  settings: MoneySettings,
  monthKey: string
): {
  overall: {
    spent: number;
    limit: number;
    ratio: number;
    percent: number;
    remaining: number;
    state: BudgetProgressState;
  };
  categories: BudgetRowSummary[];
} {
  const spentByCategory = new Map<string, number>();
  let totalSpent = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.dateKey.slice(0, 7) !== monthKey) continue;
    totalSpent = roundMoney(totalSpent + tx.amount);
    spentByCategory.set(tx.category, roundMoney((spentByCategory.get(tx.category) ?? 0) + tx.amount));
  }

  const allCategoryNames = Array.from(
    new Set([
      ...settings.categories,
      ...Object.keys(settings.categoryBudgets),
      ...Array.from(spentByCategory.keys()),
    ])
  );

  const categories: BudgetRowSummary[] = allCategoryNames.map((category) => {
    const spent = spentByCategory.get(category) ?? 0;
    const limit = settings.categoryBudgets[category] ?? 0;
    const ratio = limit > 0 ? spent / limit : 0;
    const percent = limit > 0 ? Math.round(ratio * 100) : 0;
    const remaining = limit > 0 ? roundMoney(limit - spent) : 0;
    return {
      category,
      spent,
      limit,
      ratio,
      percent,
      remaining,
      state: getBudgetProgressState(spent, limit),
    };
  });

  const overallLimit = settings.monthlyOverallLimit;
  const overallRatio = overallLimit > 0 ? totalSpent / overallLimit : 0;

  return {
    overall: {
      spent: totalSpent,
      limit: overallLimit,
      ratio: overallRatio,
      percent: overallLimit > 0 ? Math.round(overallRatio * 100) : 0,
      remaining: overallLimit > 0 ? roundMoney(overallLimit - totalSpent) : 0,
      state: getBudgetProgressState(totalSpent, overallLimit),
    },
    categories,
  };
}

export function computeSavingsGoalMetrics(goal: MoneySavingsGoal): {
  percentDone: number;
  remainingAmount: number;
  estimatedMonthsRemaining: number | null;
  isComplete: boolean;
} {
  const remainingAmount = Math.max(0, roundMoney(goal.targetAmount - goal.savedAmount));
  const rawPct = goal.targetAmount > 0 ? (goal.savedAmount / goal.targetAmount) * 100 : 0;
  const percentDone = Math.min(100, Math.max(0, Math.round(rawPct)));
  const isComplete = goal.savedAmount >= goal.targetAmount;

  let estimatedMonthsRemaining: number | null = null;
  if (goal.monthlySavingAmount && goal.monthlySavingAmount > 0) {
    estimatedMonthsRemaining = isComplete
      ? 0
      : Math.ceil(remainingAmount / goal.monthlySavingAmount);
  }

  return {
    percentDone,
    remainingAmount,
    estimatedMonthsRemaining,
    isComplete,
  };
}

export interface SavingsEntryValidationResult {
  valid: boolean;
  amount: number;
  error?: string;
}

export function validateSavingsGoalEntry(
  goal: Pick<MoneySavingsGoal, 'savedAmount'>,
  kind: MoneySavingsEntryKind,
  rawAmount: number,
  currencySymbol = '₹'
): SavingsEntryValidationResult {
  const cleanAmount = Math.min(1_000_000_000, roundMoney(rawAmount));
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return {
      valid: false,
      amount: 0,
      error: 'Enter an amount greater than 0.',
    };
  }

  const currentBalance = Math.max(0, roundMoney(goal.savedAmount));
  if (kind === 'withdraw' && cleanAmount > currentBalance) {
    return {
      valid: false,
      amount: cleanAmount,
      error:
        currentBalance <= 0
          ? 'Nothing saved yet to withdraw from this goal.'
          : `Cannot withdraw more than your current saved balance (${formatMoney(currentBalance, currencySymbol)}).`,
    };
  }

  return {
    valid: true,
    amount: cleanAmount,
  };
}

export function computeDuesTotals(dues: MoneyDueItem[]): {
  owedToMe: number;
  iOwe: number;
  net: number;
  pendingCount: number;
  settledCount: number;
} {
  let owedToMe = 0;
  let iOwe = 0;
  let pendingCount = 0;
  let settledCount = 0;

  for (const due of dues) {
    if (due.status === 'settled') {
      settledCount += 1;
      continue;
    }
    pendingCount += 1;
    if (due.direction === 'lent') {
      owedToMe = roundMoney(owedToMe + due.amount);
    } else {
      iOwe = roundMoney(iOwe + due.amount);
    }
  }

  return {
    owedToMe,
    iOwe,
    net: roundMoney(owedToMe - iOwe),
    pendingCount,
    settledCount,
  };
}

export function diffCalendarDays(fromDateKey: string, toDateKey: string): number {
  const a = parseDateKeyLocal(fromDateKey);
  const b = parseDateKeyLocal(toDateKey);
  if (!a || !b) return 0;
  const aUtc = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const bUtc = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.floor((bUtc - aUtc) / (24 * 60 * 60 * 1000));
}

export function getCoolingOffStatus(
  dateAdded: string,
  coolingOffDays: number,
  todayKey: string
): CoolingOffEvaluation {
  const safeCoolDays = Math.max(0, Math.round(coolingOffDays));
  const daysElapsed = Math.max(0, diffCalendarDays(dateAdded, todayKey));
  const daysRemaining = Math.max(0, safeCoolDays - daysElapsed);
  const isCoolingOff = safeCoolDays > 0 && daysRemaining > 0;
  return {
    daysElapsed,
    daysRemaining,
    isCoolingOff,
    canBuy: !isCoolingOff,
    label: isCoolingOff
      ? `Thinking · ${daysRemaining}d left`
      : safeCoolDays === 0
        ? 'Ready'
        : 'Ready to buy',
  };
}

export function evaluateAffordability(params: {
  price: number;
  totalSaved: number;
  overallMonthlyLimit: number;
  monthSpending: number;
  currencySymbol: string;
}): AffordabilityEvaluation {
  const { price, totalSaved, overallMonthlyLimit, monthSpending, currencySymbol } = params;
  const hasBudget = overallMonthlyLimit > 0;
  const budgetRemaining = hasBudget ? roundMoney(overallMonthlyLimit - monthSpending) : null;

  if (!hasBudget && totalSaved <= 0) {
    return {
      verdict: 'no-data',
      label: 'No budget/savings',
      detail: 'Set a monthly limit or log savings to check affordability.',
    };
  }

  if (budgetRemaining !== null && budgetRemaining >= price) {
    return {
      verdict: 'yes-budget',
      label: 'Fits budget',
      detail: `${formatMoney(budgetRemaining, currencySymbol)} left in monthly budget`,
    };
  }

  if (totalSaved >= price) {
    return {
      verdict: 'yes-savings',
      label: 'Covered by savings',
      detail:
        budgetRemaining !== null
          ? `Exceeds monthly budget (${formatMoney(Math.max(0, budgetRemaining), currencySymbol)} left), covered by ${formatMoney(totalSaved, currencySymbol)} saved`
          : `Covered by ${formatMoney(totalSaved, currencySymbol)} total savings`,
    };
  }

  const maxAvailable = Math.max(budgetRemaining ?? 0, totalSaved);
  const shortfall = roundMoney(price - Math.max(0, maxAvailable));
  return {
    verdict: 'stretch',
    label: `${formatMoney(shortfall, currencySymbol)} short`,
    detail:
      budgetRemaining !== null
        ? `Budget left: ${formatMoney(Math.max(0, budgetRemaining), currencySymbol)} · Savings: ${formatMoney(totalSaved, currencySymbol)}`
        : `Total savings: ${formatMoney(totalSaved, currencySymbol)}`,
  };
}

export function computeTotalWantedCost(wishlist: MoneyWishlistItem[]): number {
  return roundMoney(
    wishlist
      .filter((item) => item.status === 'wanted')
      .reduce((sum, item) => sum + item.estimatedPrice, 0)
  );
}

export function computeMoneyMonthlyOverview(
  transactions: MoneyTransaction[],
  settings: MoneySettings,
  monthKey: string
): MoneyMonthlyOverview {
  const monthTx = transactions.filter((t) => t.dateKey.slice(0, 7) === monthKey);
  let income = 0;
  let spending = 0;
  const byCategory = new Map<string, number>();
  const expensesOnly: MoneyTransaction[] = [];

  for (const tx of monthTx) {
    if (tx.type === 'income') {
      income = roundMoney(income + tx.amount);
    } else {
      spending = roundMoney(spending + tx.amount);
      byCategory.set(tx.category, roundMoney((byCategory.get(tx.category) ?? 0) + tx.amount));
      expensesOnly.push(tx);
    }
  }

  const sortedCategories = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]);
  const categorySlices: CategorySlice[] = sortedCategories.map(([category, amount], idx) => ({
    category,
    amount,
    percent: spending > 0 ? Math.round((amount / spending) * 100) : 0,
    colorVar: DONUT_COLOR_VARS[idx % DONUT_COLOR_VARS.length],
  }));

  const topExpenses = [...expensesOnly]
    .sort((a, b) => b.amount - a.amount || b.dateKey.localeCompare(a.dateKey))
    .slice(0, 3);

  const overallLimit = settings.monthlyOverallLimit;
  const budgetRemaining = overallLimit > 0 ? roundMoney(overallLimit - spending) : null;

  return {
    monthKey,
    hasData: monthTx.length > 0,
    income,
    spending,
    net: roundMoney(income - spending),
    transactionCount: monthTx.length,
    categorySlices,
    topExpenses,
    overallLimit,
    budgetRemaining,
    budgetState: getBudgetProgressState(spending, overallLimit),
  };
}

export function listMoneyMonthKeys(
  transactions: MoneyTransaction[],
  savingsEntries: MoneySavingsEntry[],
  currentMonthKey: string
): string[] {
  const set = new Set<string>([currentMonthKey]);
  for (const tx of transactions) {
    if (tx.dateKey.length >= 7) {
      set.add(tx.dateKey.slice(0, 7));
    }
  }
  for (const entry of savingsEntries) {
    if (entry.dateKey.length >= 7) {
      set.add(entry.dateKey.slice(0, 7));
    }
  }
  return Array.from(set)
    .filter((mk) => /^\d{4}-\d{2}$/.test(mk))
    .sort((a, b) => b.localeCompare(a));
}

export function computeMonthlyMoneyReportStats(
  transactions: MoneyTransaction[],
  savingsEntries: MoneySavingsEntry[],
  monthKey: string
): {
  hasData: boolean;
  spending: number;
  income: number;
  net: number;
  savedIntoGoals: number;
  topCategory: { category: string; amount: number } | null;
  transactionCount: number;
} {
  let spending = 0;
  let income = 0;
  let transactionCount = 0;
  const byCategory = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.dateKey.slice(0, 7) !== monthKey) continue;
    transactionCount += 1;
    if (tx.type === 'income') {
      income = roundMoney(income + tx.amount);
    } else {
      spending = roundMoney(spending + tx.amount);
      byCategory.set(tx.category, roundMoney((byCategory.get(tx.category) ?? 0) + tx.amount));
    }
  }

  let savedIntoGoals = 0;
  let savingsEntryCount = 0;
  for (const entry of savingsEntries) {
    if (entry.dateKey.slice(0, 7) !== monthKey) continue;
    savingsEntryCount += 1;
    savedIntoGoals = roundMoney(
      savedIntoGoals + (entry.kind === 'add' ? entry.amount : -entry.amount)
    );
  }

  let topCategory: { category: string; amount: number } | null = null;
  for (const [category, amount] of byCategory.entries()) {
    if (!topCategory || amount > topCategory.amount) {
      topCategory = { category, amount };
    }
  }

  return {
    hasData: transactionCount > 0 || savingsEntryCount > 0,
    spending,
    income,
    net: roundMoney(income - spending),
    savedIntoGoals,
    topCategory,
    transactionCount,
  };
}
