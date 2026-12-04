import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  ExternalLink,
  HandCoins,
  Pencil,
  PiggyBank,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { getTodayKey } from '../data/initialData';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import {
  DashboardView,
  DEFAULT_INCOME_CATEGORIES,
  MoneyDueDirection,
  MoneyDueItem,
  MoneySavingsEntry,
  MoneySavingsEntryKind,
  MoneySavingsGoal,
  MoneySettings,
  MoneySubTab,
  MoneyTransaction,
  MoneyTransactionType,
  MoneyWishlistItem,
  MoneyWishlistPriority,
  MoneyWishlistStatus,
} from '../types/dashboard';
import {
  computeDuesTotals,
  computeMoneyMonthlyOverview,
  computeMonthlyBudgetSummary,
  computeSavingsGoalMetrics,
  computeTotalWantedCost,
  evaluateAffordability,
  formatMoney,
  getCoolingOffStatus,
  listMoneyMonthKeys,
  roundMoney,
  sanitizeMoneyLink,
  validateSavingsGoalEntry,
} from '../utils/moneyUtils';
import { formatMonthTitle, formatShortMonthDay } from '../utils/reportUtils';
import { DoodleHeaderScene } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';

export interface MoneyTransactionInput {
  type: MoneyTransactionType;
  amount: number;
  category: string;
  note?: string;
  dateKey: string;
}

export interface MoneySavingsGoalInput {
  title: string;
  targetAmount: number;
  targetDate?: string;
  monthlySavingAmount?: number;
}

export interface MoneyDueInput {
  personName: string;
  direction: MoneyDueDirection;
  amount: number;
  dateKey: string;
  note?: string;
}

export interface MoneyWishlistInput {
  name: string;
  estimatedPrice: number;
  link?: string;
  category: string;
  priority: MoneyWishlistPriority;
  notes?: string;
}

interface MoneyViewProps {
  transactions: MoneyTransaction[];
  savingsGoals: MoneySavingsGoal[];
  savingsEntries: MoneySavingsEntry[];
  dues: MoneyDueItem[];
  wishlist: MoneyWishlistItem[];
  moneySettings: MoneySettings;
  onUpdateMoneySettings: (patch: Partial<MoneySettings>) => void;
  onCreateTransaction: (input: MoneyTransactionInput) => void;
  onUpdateTransaction: (id: string, patch: Partial<MoneyTransaction>) => void;
  onDeleteTransaction: (id: string) => void;
  onCreateSavingsGoal: (input: MoneySavingsGoalInput) => void;
  onUpdateSavingsGoal: (id: string, patch: Partial<MoneySavingsGoal>) => void;
  onDeleteSavingsGoal: (id: string) => void;
  onRecordSavingsEntry: (
    goalId: string,
    kind: MoneySavingsEntryKind,
    amount: number,
    dateKey: string,
    note?: string
  ) => void;
  onCreateDue: (input: MoneyDueInput) => void;
  onUpdateDue: (id: string, patch: Partial<MoneyDueItem>) => void;
  onToggleSettleDue: (id: string) => void;
  onDeleteDue: (id: string) => void;
  onCreateWishlistItem: (input: MoneyWishlistInput) => void;
  onUpdateWishlistItem: (id: string, patch: Partial<MoneyWishlistItem>) => void;
  onDeleteWishlistItem: (id: string) => void;
  onMoveWishlistToSavings: (itemId: string) => void;
  onMarkWishlistBought: (itemId: string) => void;
}

const MONEY_SUBTABS: ReadonlyArray<{ id: MoneySubTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'budget', label: 'Budget' },
  { id: 'savings', label: 'Savings' },
  { id: 'dues', label: 'Dues' },
  { id: 'wishlist', label: 'Wishlist' },
];

const PRIORITY_META: Record<
  MoneyWishlistPriority,
  { label: string; colorClass: string }
> = {
  high: { label: 'High', colorClass: 'cadence-status-danger' },
  medium: { label: 'Medium', colorClass: 'cadence-status-warning' },
  low: { label: 'Low', colorClass: 'cadence-text-muted' },
};

export function MoneyView({
  transactions,
  savingsGoals,
  savingsEntries,
  dues,
  wishlist,
  moneySettings,
  onUpdateMoneySettings,
  onCreateTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onCreateSavingsGoal,
  onUpdateSavingsGoal,
  onDeleteSavingsGoal,
  onRecordSavingsEntry,
  onCreateDue,
  onUpdateDue,
  onToggleSettleDue,
  onDeleteDue,
  onCreateWishlistItem,
  onUpdateWishlistItem,
  onDeleteWishlistItem,
  onMoveWishlistToSavings,
  onMarkWishlistBought,
}: MoneyViewProps) {
  const isDoodle = useIsDoodleTheme();
  const todayKey = getTodayKey();
  const currentMonthKey = todayKey.slice(0, 7);
  const currency = moneySettings.currencySymbol;

  const [subTab, setSubTab] = useState<MoneySubTab>('overview');
  const availableMonths = useMemo(
    () => listMoneyMonthKeys(transactions, savingsEntries, currentMonthKey),
    [transactions, savingsEntries, currentMonthKey]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);

  useEffect(() => {
    if (!availableMonths.includes(selectedMonth)) {
      setSelectedMonth(availableMonths[0] ?? currentMonthKey);
    }
  }, [availableMonths, selectedMonth, currentMonthKey]);

  const [notice, setNotice] = useState<string | null>(null);
  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  // Shared monthly calculations
  const overview = useMemo(
    () => computeMoneyMonthlyOverview(transactions, moneySettings, selectedMonth),
    [transactions, moneySettings, selectedMonth]
  );
  const currentMonthOverview = useMemo(
    () => computeMoneyMonthlyOverview(transactions, moneySettings, currentMonthKey),
    [transactions, moneySettings, currentMonthKey]
  );
  const budgetSummary = useMemo(
    () => computeMonthlyBudgetSummary(transactions, moneySettings, selectedMonth),
    [transactions, moneySettings, selectedMonth]
  );
  const duesTotals = useMemo(() => computeDuesTotals(dues), [dues]);
  const totalSavedAllGoals = useMemo(
    () => roundMoney(savingsGoals.reduce((sum, g) => sum + g.savedAmount, 0)),
    [savingsGoals]
  );
  const totalTargetsAllGoals = useMemo(
    () => roundMoney(savingsGoals.reduce((sum, g) => sum + g.targetAmount, 0)),
    [savingsGoals]
  );
  const totalWantedCost = useMemo(() => computeTotalWantedCost(wishlist), [wishlist]);

  const [hoveredSliceCategory, setHoveredSliceCategory] = useState<string | null>(null);

  // ---------------- Expenses State ----------------
  const [txType, setTxType] = useState<MoneyTransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState(
    () => moneySettings.categories[0] ?? 'Food'
  );
  const [txDate, setTxDate] = useState(todayKey);
  const [txNote, setTxNote] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editTxDraft, setEditTxDraft] = useState<{
    type: MoneyTransactionType;
    amount: string;
    category: string;
    dateKey: string;
    note: string;
  } | null>(null);

  // Category manager inline state (shared in Expenses/Budget)
  const [categoryPanelOpen, setCategoryPanelOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  useEffect(() => {
    if (txType === 'expense' && !moneySettings.categories.includes(txCategory)) {
      setTxCategory(moneySettings.categories[0] ?? 'Other');
    }
  }, [txType, moneySettings.categories, txCategory]);

  const handleSwitchTxType = (nextType: MoneyTransactionType) => {
    setTxType(nextType);
    if (nextType === 'income') {
      if (!DEFAULT_INCOME_CATEGORIES.includes(txCategory)) {
        setTxCategory(DEFAULT_INCOME_CATEGORIES[0]);
      }
    } else if (!moneySettings.categories.includes(txCategory)) {
      setTxCategory(moneySettings.categories[0] ?? 'Food');
    }
  };

  const handleSubmitTransaction = (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    onCreateTransaction({
      type: txType,
      amount: roundMoney(amt),
      category: txCategory.trim() || 'Other',
      note: txNote.trim() || undefined,
      dateKey: txDate || todayKey,
    });
    setTxAmount('');
    setTxNote('');
    flashNotice(txType === 'expense' ? 'Expense added' : 'Income added');
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.dateKey.slice(0, 7) !== selectedMonth) return false;
      if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
      return true;
    });
  }, [transactions, selectedMonth, txTypeFilter]);

  const groupedTransactions = useMemo(() => {
    const groups = new Map<string, MoneyTransaction[]>();
    for (const tx of filteredTransactions) {
      const list = groups.get(tx.dateKey) ?? [];
      list.push(tx);
      groups.set(tx.dateKey, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredTransactions]);

  // ---------------- Budget State ----------------
  const [overallLimitDraft, setOverallLimitDraft] = useState(
    moneySettings.monthlyOverallLimit > 0 ? String(moneySettings.monthlyOverallLimit) : ''
  );
  const [catBudgetDrafts, setCatBudgetDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setOverallLimitDraft(
      moneySettings.monthlyOverallLimit > 0 ? String(moneySettings.monthlyOverallLimit) : ''
    );
  }, [moneySettings.monthlyOverallLimit]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const cat of moneySettings.categories) {
      const val = moneySettings.categoryBudgets[cat];
      next[cat] = val && val > 0 ? String(val) : '';
    }
    setCatBudgetDrafts(next);
  }, [moneySettings.categories, moneySettings.categoryBudgets]);

  const handleSaveOverallLimit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number(overallLimitDraft);
    const nextVal = Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed) : 0;
    onUpdateMoneySettings({ monthlyOverallLimit: nextVal });
    flashNotice('Monthly overall limit saved');
  };

  const handleSaveCategoryLimit = (category: string) => {
    const raw = catBudgetDrafts[category] ?? '';
    const parsed = Number(raw);
    const nextBudgets = { ...moneySettings.categoryBudgets };
    if (Number.isFinite(parsed) && parsed > 0) {
      nextBudgets[category] = roundMoney(parsed);
    } else {
      delete nextBudgets[category];
    }
    onUpdateMoneySettings({ categoryBudgets: nextBudgets });
    flashNotice(`Saved ${category} budget`);
  };

  const handleAddMoneyCategory = (e: FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim().slice(0, 60);
    if (!clean) return;
    if (moneySettings.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setNewCategoryName('');
      return;
    }
    onUpdateMoneySettings({
      categories: [...moneySettings.categories, clean].slice(0, 30),
    });
    setNewCategoryName('');
    flashNotice(`Added "${clean}"`);
  };

  const handleRemoveMoneyCategory = (category: string) => {
    if (moneySettings.categories.length <= 1) return;
    const nextCats = moneySettings.categories.filter((c) => c !== category);
    const nextBudgets = { ...moneySettings.categoryBudgets };
    delete nextBudgets[category];
    onUpdateMoneySettings({
      categories: nextCats,
      categoryBudgets: nextBudgets,
    });
    flashNotice(`Removed "${category}"`);
  };

  // ---------------- Savings State ----------------
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [goalMonthlyAmt, setGoalMonthlyAmt] = useState('');
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalActionDrafts, setGoalActionDrafts] = useState<
    Record<string, { kind: MoneySavingsEntryKind; amount: string; note: string }>
  >({});
  const [goalActionErrors, setGoalActionErrors] = useState<Record<string, string>>({});

  const handleSubmitGoal = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = goalTitle.trim();
    const parsedTarget = Number(goalTarget);
    if (!cleanTitle || !Number.isFinite(parsedTarget) || parsedTarget <= 0) return;
    const parsedMonthly = Number(goalMonthlyAmt);
    const payload: MoneySavingsGoalInput = {
      title: cleanTitle,
      targetAmount: roundMoney(parsedTarget),
      targetDate: goalTargetDate || undefined,
      monthlySavingAmount:
        Number.isFinite(parsedMonthly) && parsedMonthly > 0
          ? roundMoney(parsedMonthly)
          : undefined,
    };

    if (editingGoalId) {
      onUpdateSavingsGoal(editingGoalId, payload);
      setEditingGoalId(null);
      flashNotice('Savings goal updated');
    } else {
      onCreateSavingsGoal(payload);
      flashNotice('Savings goal created');
    }
    setGoalTitle('');
    setGoalTarget('');
    setGoalTargetDate('');
    setGoalMonthlyAmt('');
  };

  const startEditGoal = (g: MoneySavingsGoal) => {
    setEditingGoalId(g.id);
    setGoalTitle(g.title);
    setGoalTarget(String(g.targetAmount));
    setGoalTargetDate(g.targetDate ?? '');
    setGoalMonthlyAmt(g.monthlySavingAmount ? String(g.monthlySavingAmount) : '');
  };

  // ---------------- Dues State ----------------
  const [dueDirection, setDueDirection] = useState<MoneyDueDirection>('lent');
  const [duePerson, setDuePerson] = useState('');
  const [dueAmount, setDueAmount] = useState('');
  const [dueDate, setDueDate] = useState(todayKey);
  const [dueNote, setDueNote] = useState('');
  const [dueFilter, setDueFilter] = useState<'pending' | 'settled' | 'all'>('pending');
  const [editingDueId, setEditingDueId] = useState<string | null>(null);

  const handleSubmitDue = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = duePerson.trim();
    const amt = Number(dueAmount);
    if (!cleanName || !Number.isFinite(amt) || amt <= 0) return;
    const payload: MoneyDueInput = {
      personName: cleanName,
      direction: dueDirection,
      amount: roundMoney(amt),
      dateKey: dueDate || todayKey,
      note: dueNote.trim() || undefined,
    };

    if (editingDueId) {
      onUpdateDue(editingDueId, payload);
      setEditingDueId(null);
      flashNotice('Due updated');
    } else {
      onCreateDue(payload);
      flashNotice('Due logged');
    }
    setDuePerson('');
    setDueAmount('');
    setDueNote('');
  };

  const filteredDues = useMemo(() => {
    return dues.filter((d) => (dueFilter === 'all' ? true : d.status === dueFilter));
  }, [dues, dueFilter]);

  // ---------------- Wishlist State ----------------
  const [wishName, setWishName] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [wishLink, setWishLink] = useState('');
  const [wishCategory, setWishCategory] = useState(
    () => moneySettings.categories.find((c) => c === 'Shopping') ?? moneySettings.categories[0] ?? 'Shopping'
  );
  const [wishPriority, setWishPriority] = useState<MoneyWishlistPriority>('medium');
  const [wishNotes, setWishNotes] = useState('');
  const [wishFilter, setWishFilter] = useState<'active' | 'bought' | 'dropped' | 'all'>('active');
  const [editingWishId, setEditingWishId] = useState<string | null>(null);
  const [expandedAffordId, setExpandedAffordId] = useState<string | null>(null);
  const [coolingDaysDraft, setCoolingDaysDraft] = useState(String(moneySettings.coolingOffDays));

  useEffect(() => {
    setCoolingDaysDraft(String(moneySettings.coolingOffDays));
  }, [moneySettings.coolingOffDays]);

  const handleCommitCoolingDays = () => {
    const parsed = Number(coolingDaysDraft);
    const nextDays =
      Number.isFinite(parsed) && parsed >= 0
        ? Math.min(365, Math.round(parsed))
        : moneySettings.coolingOffDays;
    setCoolingDaysDraft(String(nextDays));
    if (nextDays !== moneySettings.coolingOffDays) {
      onUpdateMoneySettings({ coolingOffDays: nextDays });
      flashNotice(`Cooling-off set to ${nextDays} days`);
    }
  };

  const handleSubmitWishlist = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = wishName.trim();
    const amt = Number(wishPrice);
    if (!cleanName || !Number.isFinite(amt) || amt <= 0) return;
    const cleanLink = sanitizeMoneyLink(wishLink);
    const payload: MoneyWishlistInput = {
      name: cleanName,
      estimatedPrice: roundMoney(amt),
      link: cleanLink,
      category: wishCategory || 'Shopping',
      priority: wishPriority,
      notes: wishNotes.trim() || undefined,
    };

    if (editingWishId) {
      onUpdateWishlistItem(editingWishId, payload);
      setEditingWishId(null);
      flashNotice('Wishlist item updated');
    } else {
      onCreateWishlistItem(payload);
      flashNotice('Added to wishlist');
    }
    setWishName('');
    setWishPrice('');
    setWishLink('');
    setWishNotes('');
    setWishPriority('medium');
  };

  const filteredWishlist = useMemo(() => {
    const prioOrder: Record<MoneyWishlistPriority, number> = { high: 0, medium: 1, low: 2 };
    return wishlist
      .filter((item) => {
        if (wishFilter === 'all') return true;
        if (wishFilter === 'active') return item.status === 'wanted' || item.status === 'saving';
        return item.status === wishFilter;
      })
      .sort((a, b) => prioOrder[a.priority] - prioOrder[b.priority] || b.dateAdded.localeCompare(a.dateAdded));
  }, [wishlist, wishFilter]);

  const activeWishlistPreview = useMemo(() => {
    const prioOrder: Record<MoneyWishlistPriority, number> = { high: 0, medium: 1, low: 2 };
    return wishlist
      .filter((item) => item.status === 'wanted' || item.status === 'saving')
      .sort((a, b) => prioOrder[a.priority] - prioOrder[b.priority] || b.dateAdded.localeCompare(a.dateAdded))
      .slice(0, 3);
  }, [wishlist]);

  const hasAnyMoneyData =
    transactions.length > 0 ||
    savingsGoals.length > 0 ||
    dues.length > 0 ||
    wishlist.length > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="editorial-rise editorial-rise-1 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">LEDGER</span>
            <span className="editorial-kicker-text">Personal Finance</span>
          </span>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Money
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manual tracking for expenses, budgets, savings, dues, and wishlist — no bank or card details stored
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Check className="w-3.5 h-3.5 cadence-status-success" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {(subTab === 'overview' || subTab === 'expenses' || subTab === 'budget') && (
            <select
              aria-label="Filter by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="cadence-input px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthTitle(mk, 'long')}
                </option>
              ))}
            </select>
          )}

          {isDoodle && <DoodleHeaderScene tab={DashboardView.Money} />}
        </div>
      </div>

      {/* Sub-navigation */}
      <nav
        aria-label="Money sections"
        className="editorial-rise editorial-rise-1 inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121927]"
      >
        {MONEY_SUBTABS.map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* ==================== 1. OVERVIEW ==================== */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {!hasAnyMoneyData ? (
            <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <EmptyStateIllustration
                kind="money"
                title="No financial entries yet"
                description="Log your first expense or income, set monthly category budgets, or track savings goals, dues, and wishlist items."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSubTab('expenses')}
                      className="cadence-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Log first expense</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubTab('savings')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <PiggyBank className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add savings goal</span>
                    </button>
                  </div>
                }
              />
            </section>
          ) : (
            <>
              {/* Summary Metrics Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Income · {formatMonthTitle(selectedMonth, 'short')}</span>
                    <TrendingUp className="w-3.5 h-3.5 cadence-status-success" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {overview.income > 0 ? formatMoney(overview.income, currency) : '—'}
                  </p>
                  <p className="text-[11px] cadence-text-muted mt-1">
                    {overview.income > 0 ? 'Logged this month' : 'No income logged'}
                  </p>
                </div>

                <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Spending · {formatMonthTitle(selectedMonth, 'short')}</span>
                    <TrendingDown className="w-3.5 h-3.5 cadence-status-danger" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {overview.spending > 0 ? formatMoney(overview.spending, currency) : '—'}
                  </p>
                  <p className="text-[11px] cadence-text-muted mt-1 tabular-nums">
                    {overview.overallLimit > 0
                      ? `${budgetSummary.overall.percent}% of ${formatMoney(overview.overallLimit, currency)} limit`
                      : overview.spending > 0
                        ? 'No monthly limit set'
                        : 'No expenses logged'}
                  </p>
                </div>

                <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Net</span>
                    <Wallet className="w-3.5 h-3.5 cadence-text-muted" aria-hidden="true" />
                  </div>
                  <p
                    className={`mt-2 font-mono tabular-nums text-xl font-semibold ${
                      !overview.hasData
                        ? 'cadence-text-muted'
                        : overview.net >= 0
                          ? 'cadence-status-success'
                          : 'cadence-status-danger'
                    }`}
                  >
                    {overview.hasData
                      ? `${overview.net > 0 ? '+' : ''}${formatMoney(overview.net, currency)}`
                      : '—'}
                  </p>
                  <p className="text-[11px] cadence-text-muted mt-1">
                    {overview.hasData ? `${overview.transactionCount} transactions` : 'No cashflow data'}
                  </p>
                </div>

                <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Total saved</span>
                    <PiggyBank className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {savingsGoals.length > 0 ? formatMoney(totalSavedAllGoals, currency) : '—'}
                  </p>
                  <p className="text-[11px] cadence-text-muted mt-1 tabular-nums">
                    {savingsGoals.length > 0
                      ? `of ${formatMoney(totalTargetsAllGoals, currency)} across ${savingsGoals.length} ${
                          savingsGoals.length === 1 ? 'goal' : 'goals'
                        }`
                      : 'No savings goals yet'}
                  </p>
                </div>
              </div>

              {/* Donut Chart + Top 3 Expenses */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <section className="lg:col-span-7 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Spending by category
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatMonthTitle(selectedMonth, 'long')} breakdown
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubTab('expenses')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Add / view all
                    </button>
                  </div>

                  {overview.categorySlices.length === 0 ? (
                    <div className="py-10 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                      <p className="text-xs cadence-text-muted">
                        No expenses logged in {formatMonthTitle(selectedMonth, 'long')}.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center gap-6">
                      {/* SVG Donut Chart */}
                      {(() => {
                        const r = 56;
                        const c = 2 * Math.PI * r;
                        let offsetAcc = 0;
                        const hovered = overview.categorySlices.find(
                          (s) => s.category === hoveredSliceCategory
                        );

                        return (
                          <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                            <svg
                              viewBox="0 0 150 150"
                              className="w-44 h-44 -rotate-90"
                              role="img"
                              aria-label="Monthly spending by category donut chart"
                            >
                              <circle
                                cx="75"
                                cy="75"
                                r={r}
                                fill="none"
                                stroke="var(--cadence-svg-gridline)"
                                strokeWidth="18"
                              />
                              {overview.categorySlices.map((slice) => {
                                const frac = overview.spending > 0 ? slice.amount / overview.spending : 0;
                                const segLen = frac * c;
                                const dashArray = `${Math.max(2, segLen - 1.5)} ${c}`;
                                const dashOffset = -offsetAcc;
                                offsetAcc += segLen;
                                const isActive = hoveredSliceCategory === slice.category;

                                return (
                                  <circle
                                    key={slice.category}
                                    cx="75"
                                    cy="75"
                                    r={r}
                                    fill="none"
                                    stroke={slice.colorVar}
                                    strokeWidth={isActive ? 22 : 18}
                                    strokeDasharray={dashArray}
                                    strokeDashoffset={dashOffset}
                                    className="transition-all duration-150 cursor-pointer"
                                    onMouseEnter={() => setHoveredSliceCategory(slice.category)}
                                    onMouseLeave={() => setHoveredSliceCategory(null)}
                                  />
                                );
                              })}
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                              <span className="text-[10px] uppercase tracking-wider cadence-text-muted truncate max-w-[90px]">
                                {hovered ? hovered.category : 'Total'}
                              </span>
                              <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {formatMoney(hovered ? hovered.amount : overview.spending, currency)}
                              </span>
                              {hovered && (
                                <span className="text-[10px] font-mono text-slate-500">
                                  {hovered.percent}%
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Category Legend */}
                      <div className="flex-1 w-full space-y-2">
                        {overview.categorySlices.map((slice) => (
                          <div
                            key={slice.category}
                            onMouseEnter={() => setHoveredSliceCategory(slice.category)}
                            onMouseLeave={() => setHoveredSliceCategory(null)}
                            className="flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: slice.colorVar }}
                                aria-hidden="true"
                              />
                              <span className="text-slate-700 dark:text-slate-300 truncate">
                                {slice.category}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                              {formatMoney(slice.amount, currency)}{' '}
                              <span className="cadence-text-muted">
                                ({slice.percent}%)
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* Top 3 Expenses */}
                <section className="lg:col-span-5 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Top 3 expenses
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Largest outflows in {formatMonthTitle(selectedMonth, 'short')}
                      </p>
                    </div>
                  </div>

                  {overview.topExpenses.length === 0 ? (
                    <div className="py-10 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                      <p className="text-xs cadence-text-muted">
                        No expenses recorded this month.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {overview.topExpenses.map((tx, idx) => (
                        <li
                          key={tx.id}
                          className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              <span className="cadence-text-muted font-mono mr-1.5">
                                #{idx + 1}
                              </span>
                              {tx.note || tx.category}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {tx.category} · {formatShortMonthDay(tx.dateKey)}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                            {formatMoney(tx.amount, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* Savings Progress + Dues Totals + Next Wishlist Items */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Savings Progress */}
                <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Savings progress
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSubTab('savings')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Manage
                    </button>
                  </div>

                  {savingsGoals.length === 0 ? (
                    <p className="text-xs cadence-text-muted py-4">
                      No savings goals added yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {savingsGoals.slice(0, 3).map((goal) => {
                        const m = computeSavingsGoalMetrics(goal);
                        return (
                          <div key={goal.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                {goal.title}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                {m.percentDone}%
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${goal.title} savings progress`}
                              aria-valuenow={m.percentDone}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                            >
                              <div
                                className="h-full rounded-full transition-[width]"
                                style={{
                                  width: `${m.percentDone}%`,
                                  backgroundColor: 'var(--cadence-area-body)',
                                }}
                              />
                            </div>
                            <p className="text-[11px] font-mono tabular-nums cadence-text-muted">
                              {formatMoney(goal.savedAmount, currency)} /{' '}
                              {formatMoney(goal.targetAmount, currency)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Dues Totals */}
                <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Dues
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSubTab('dues')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Open dues
                    </button>
                  </div>

                  {dues.length === 0 ? (
                    <p className="text-xs cadence-text-muted py-4">
                      No pending lent or borrowed entries.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-slate-400">
                          I&apos;m owed (lent)
                        </span>
                        <span className="font-mono tabular-nums font-semibold cadence-status-success">
                          {formatMoney(duesTotals.owedToMe, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-slate-400">
                          I owe (borrowed)
                        </span>
                        <span className="font-mono tabular-nums font-semibold cadence-status-danger">
                          {formatMoney(duesTotals.iOwe, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Net pending ({duesTotals.pendingCount})
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {duesTotals.net > 0 ? '+' : ''}
                          {formatMoney(duesTotals.net, currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                {/* Next Wishlist Items */}
                <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Next on wishlist
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSubTab('wishlist')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      View all
                    </button>
                  </div>

                  {activeWishlistPreview.length === 0 ? (
                    <p className="text-xs cadence-text-muted py-4">
                      No active wishlist items.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {activeWishlistPreview.map((item) => {
                        const cool = getCoolingOffStatus(
                          item.dateAdded,
                          moneySettings.coolingOffDays,
                          todayKey
                        );
                        return (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] cadence-text-muted">
                                {PRIORITY_META[item.priority].label} · {cool.label}
                              </p>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                              {formatMoney(item.estimatedPrice, currency)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== 2. EXPENSES ==================== */}
      {subTab === 'expenses' && (
        <div className="space-y-5">
          {/* Fast Add Card */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Transaction type"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                <button
                  type="button"
                  aria-pressed={txType === 'expense'}
                  onClick={() => handleSwitchTxType('expense')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    txType === 'expense'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Expense
                </button>
                <button
                  type="button"
                  aria-pressed={txType === 'income'}
                  onClick={() => handleSwitchTxType('income')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    txType === 'income'
                      ? 'bg-white dark:bg-slate-900 cadence-status-success shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Income
                </button>
              </div>

              <button
                type="button"
                aria-expanded={categoryPanelOpen}
                onClick={() => setCategoryPanelOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
              >
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{categoryPanelOpen ? 'Done editing categories' : 'Edit categories'}</span>
              </button>
            </div>

            {categoryPanelOpen && (
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Expense Categories
                </p>
                <div className="flex flex-wrap gap-2">
                  {moneySettings.categories.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      <span>{cat}</span>
                      {moneySettings.categories.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMoneyCategory(cat)}
                          aria-label={`Remove ${cat}`}
                          className="cadence-text-muted hover:text-[color:var(--cadence-status-danger)]"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddMoneyCategory} className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="New category name"
                    maxLength={60}
                    className="cadence-input flex-1 px-3 py-1.5 rounded-lg text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                  >
                    Add
                  </button>
                </form>
              </div>
            )}

            <form onSubmit={handleSubmitTransaction} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="250"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  {(txType === 'income'
                    ? Array.from(new Set([...DEFAULT_INCOME_CATEGORIES, ...moneySettings.categories]))
                    : moneySettings.categories
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="Lunch, metro pass, course..."
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="submit"
                  aria-label={txType === 'expense' ? 'Add expense' : 'Add income'}
                  className="cadence-btn-primary w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span className="sm:hidden">Add</span>
                </button>
              </div>
            </form>
          </section>

          {/* Filter Strip + Transactions List */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatMonthTitle(selectedMonth, 'long')}
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Spent {formatMoney(overview.spending, currency)} · Income{' '}
                  {formatMoney(overview.income, currency)}
                </span>
              </div>

              <div
                role="group"
                aria-label="Filter transactions by type"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                {(['all', 'expense', 'income'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={txTypeFilter === kind}
                    onClick={() => setTxTypeFilter(kind)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                      txTypeFilter === kind
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {kind}
                  </button>
                ))}
              </div>
            </div>

            {groupedTransactions.length === 0 ? (
              <div className="py-10 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                <p className="text-xs cadence-text-muted">
                  No entries for {formatMonthTitle(selectedMonth, 'long')}.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedTransactions.map(([dateKey, items]) => {
                  const dayOut = items
                    .filter((i) => i.type === 'expense')
                    .reduce((s, i) => s + i.amount, 0);
                  const dayIn = items
                    .filter((i) => i.type === 'income')
                    .reduce((s, i) => s + i.amount, 0);

                  return (
                    <div key={dateKey} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 px-1">
                        <span>{formatShortMonthDay(dateKey)} ({dateKey})</span>
                        <span className="font-mono tabular-nums">
                          {dayOut > 0 ? `-${formatMoney(dayOut, currency)}` : ''}
                          {dayOut > 0 && dayIn > 0 ? ' · ' : ''}
                          {dayIn > 0 ? `+${formatMoney(dayIn, currency)}` : ''}
                        </span>
                      </div>

                      <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-lg border border-slate-200/80 dark:border-slate-800">
                        {items.map((tx) => {
                          const isEditing = editingTxId === tx.id && editTxDraft;
                          if (isEditing && editTxDraft) {
                            return (
                              <li key={tx.id} className="p-3 bg-slate-50/70 dark:bg-slate-900/30">
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                  <select
                                    value={editTxDraft.type}
                                    onChange={(e) =>
                                      setEditTxDraft({
                                        ...editTxDraft,
                                        type: e.target.value as MoneyTransactionType,
                                      })
                                    }
                                    className="sm:col-span-2 cadence-input px-2.5 py-1.5 rounded text-xs"
                                  >
                                    <option value="expense">Expense</option>
                                    <option value="income">Income</option>
                                  </select>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    value={editTxDraft.amount}
                                    onChange={(e) =>
                                      setEditTxDraft({ ...editTxDraft, amount: e.target.value })
                                    }
                                    className="sm:col-span-2 cadence-input px-2.5 py-1.5 rounded text-xs font-mono"
                                  />
                                  <select
                                    value={editTxDraft.category}
                                    onChange={(e) =>
                                      setEditTxDraft({ ...editTxDraft, category: e.target.value })
                                    }
                                    className="sm:col-span-2 cadence-input px-2.5 py-1.5 rounded text-xs"
                                  >
                                    {Array.from(
                                      new Set([
                                        ...moneySettings.categories,
                                        ...DEFAULT_INCOME_CATEGORIES,
                                        editTxDraft.category,
                                      ])
                                    ).map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="date"
                                    value={editTxDraft.dateKey}
                                    onChange={(e) =>
                                      setEditTxDraft({ ...editTxDraft, dateKey: e.target.value })
                                    }
                                    className="sm:col-span-2 cadence-input px-2.5 py-1.5 rounded text-xs font-mono"
                                  />
                                  <input
                                    type="text"
                                    value={editTxDraft.note}
                                    onChange={(e) =>
                                      setEditTxDraft({ ...editTxDraft, note: e.target.value })
                                    }
                                    placeholder="Note"
                                    className="sm:col-span-2 cadence-input px-2.5 py-1.5 rounded text-xs"
                                  />
                                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const amt = Number(editTxDraft.amount);
                                        if (!Number.isFinite(amt) || amt <= 0) return;
                                        onUpdateTransaction(tx.id, {
                                          type: editTxDraft.type,
                                          amount: roundMoney(amt),
                                          category: editTxDraft.category,
                                          dateKey: editTxDraft.dateKey,
                                          note: editTxDraft.note.trim() || undefined,
                                        });
                                        setEditingTxId(null);
                                        setEditTxDraft(null);
                                        flashNotice('Entry updated');
                                      }}
                                      className="cadence-btn-primary px-2.5 py-1 rounded text-xs font-medium"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTxId(null);
                                        setEditTxDraft(null);
                                      }}
                                      className="px-2 py-1 rounded text-xs text-slate-500 hover:text-slate-900"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              </li>
                            );
                          }

                          return (
                            <li
                              key={tx.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                            >
                              <div className="min-w-0 flex items-center gap-3">
                                <span
                                  aria-hidden="true"
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                    tx.type === 'income'
                                      ? 'bg-emerald-500/10 cadence-status-success'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {tx.type === 'income' ? (
                                    <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {tx.note || tx.category}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {tx.category}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span
                                  className={`font-mono tabular-nums text-sm font-semibold ${
                                    tx.type === 'income'
                                      ? 'cadence-status-success'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {tx.type === 'income' ? '+' : '-'}
                                  {formatMoney(tx.amount, currency)}
                                </span>

                                <button
                                  type="button"
                                  aria-label={`Edit ${tx.note || tx.category}`}
                                  onClick={() => {
                                    setEditingTxId(tx.id);
                                    setEditTxDraft({
                                      type: tx.type,
                                      amount: String(tx.amount),
                                      category: tx.category,
                                      dateKey: tx.dateKey,
                                      note: tx.note ?? '',
                                    });
                                  }}
                                  className="p-1.5 rounded cadence-text-muted hover:text-slate-800 dark:hover:text-slate-100"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${tx.note || tx.category}`}
                                  onClick={() => onDeleteTransaction(tx.id)}
                                  className="p-1.5 rounded cadence-text-muted hover:text-[color:var(--cadence-status-danger)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== 3. BUDGET ==================== */}
      {subTab === 'budget' && (
        <div className="space-y-5">
          {/* Overall Monthly Limit */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Overall Monthly Limit · {formatMonthTitle(selectedMonth, 'short')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Spent {formatMoney(budgetSummary.overall.spent, currency)}
                  {budgetSummary.overall.limit > 0
                    ? ` of ${formatMoney(budgetSummary.overall.limit, currency)} (${budgetSummary.overall.percent}%)`
                    : ' · No overall limit set'}
                </p>
              </div>

              <form onSubmit={handleSaveOverallLimit} className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="1"
                  aria-label="Overall monthly limit"
                  value={overallLimitDraft}
                  onChange={(e) => setOverallLimitDraft(e.target.value)}
                  placeholder={`Limit (${currency})`}
                  className="cadence-input w-36 px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                >
                  Save
                </button>
              </form>
            </div>

            <div className="space-y-1.5">
              <div
                className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                role="progressbar"
                aria-label="Overall monthly budget usage"
                aria-valuenow={Math.min(100, budgetSummary.overall.percent)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    budgetSummary.overall.state === 'red'
                      ? 'bg-[color:var(--cadence-status-danger)]'
                      : budgetSummary.overall.state === 'amber'
                        ? 'bg-[color:var(--cadence-status-warning)]'
                        : 'bg-slate-500 dark:bg-slate-400'
                  }`}
                  style={{
                    width: `${
                      budgetSummary.overall.limit > 0
                        ? Math.min(100, Math.max(2, budgetSummary.overall.percent))
                        : 0
                    }%`,
                  }}
                />
              </div>

              {budgetSummary.overall.limit > 0 && (
                <p
                  className={`text-xs font-mono tabular-nums ${
                    budgetSummary.overall.state === 'red'
                      ? 'cadence-status-danger'
                      : budgetSummary.overall.state === 'amber'
                        ? 'cadence-status-warning'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {budgetSummary.overall.remaining >= 0
                    ? `${formatMoney(budgetSummary.overall.remaining, currency)} remaining this month`
                    : `${formatMoney(Math.abs(budgetSummary.overall.remaining), currency)} over limit`}
                </p>
              )}
            </div>
          </section>

          {/* Per-Category Monthly Budgets */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Category Budgets
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bars turn amber at 75% and red at 100% of each category limit
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {budgetSummary.categories.map((row) => {
                const barClass =
                  row.state === 'red'
                    ? 'bg-[color:var(--cadence-status-danger)]'
                    : row.state === 'amber'
                      ? 'bg-[color:var(--cadence-status-warning)]'
                      : 'bg-slate-500 dark:bg-slate-400';

                const textStateClass =
                  row.state === 'red'
                    ? 'cadence-status-danger'
                    : row.state === 'amber'
                      ? 'cadence-status-warning'
                      : 'text-slate-500 dark:text-slate-400';

                return (
                  <div key={row.category} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center justify-between sm:justify-start gap-3">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {row.category}
                        </span>
                        <span className={`text-xs font-mono tabular-nums ${textStateClass}`}>
                          {formatMoney(row.spent, currency)}
                          {row.limit > 0
                            ? ` / ${formatMoney(row.limit, currency)} (${row.percent}%)`
                            : ' spent · no limit'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`${row.category} monthly budget`}
                          value={catBudgetDrafts[row.category] ?? ''}
                          onChange={(e) =>
                            setCatBudgetDrafts((prev) => ({
                              ...prev,
                              [row.category]: e.target.value,
                            }))
                          }
                          onBlur={() => handleSaveCategoryLimit(row.category)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          placeholder={`Limit (${currency})`}
                          className="cadence-input w-28 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryLimit(row.category)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Set
                        </button>
                      </div>
                    </div>

                    <div
                      className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                      role="progressbar"
                      aria-label={`${row.category} budget progress`}
                      aria-valuenow={Math.min(100, row.percent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ${barClass}`}
                        style={{
                          width: `${
                            row.limit > 0
                              ? Math.min(100, Math.max(row.spent > 0 ? 3 : 0, row.percent))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== 4. SAVINGS ==================== */}
      {subTab === 'savings' && (
        <div className="space-y-5">
          {/* Add / Edit Savings Goal */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingGoalId ? 'Edit savings goal' : 'New savings goal'}
              </h2>
              {editingGoalId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoalId(null);
                    setGoalTitle('');
                    setGoalTarget('');
                    setGoalTargetDate('');
                    setGoalMonthlyAmt('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitGoal} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Goal title
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Emergency fund, Laptop, Trip..."
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target ({currency})
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="50000"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Monthly plan (opt.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={goalMonthlyAmt}
                  onChange={(e) => setGoalMonthlyAmt(e.target.value)}
                  placeholder="5000"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target date (opt.)
                </label>
                <input
                  type="date"
                  value={goalTargetDate}
                  onChange={(e) => setGoalTargetDate(e.target.value)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="submit"
                  className="cadence-btn-primary w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors"
                >
                  {editingGoalId ? 'Save' : 'Add'}
                </button>
              </div>
            </form>
          </section>

          {/* Goals List */}
          {savingsGoals.length === 0 ? (
            <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl">
              <EmptyStateIllustration
                kind="money"
                compact
                title="No savings goals yet"
                description="Create a goal above or move an item from your Wishlist in one click."
              />
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savingsGoals.map((goal) => {
                const metrics = computeSavingsGoalMetrics(goal);
                const draft = goalActionDrafts[goal.id] ?? {
                  kind: 'add' as MoneySavingsEntryKind,
                  amount: '',
                  note: '',
                };
                const goalEntries = savingsEntries
                  .filter((e) => e.goalId === goal.id)
                  .slice(0, 4);

                return (
                  <article
                    key={goal.id}
                    className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {goal.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {goal.targetDate && (
                              <span>Target {formatShortMonthDay(goal.targetDate)}</span>
                            )}
                            {goal.monthlySavingAmount && goal.monthlySavingAmount > 0 && (
                              <>
                                {goal.targetDate && <span aria-hidden="true">·</span>}
                                <span className="font-mono tabular-nums">
                                  {formatMoney(goal.monthlySavingAmount, currency)}/mo ·{' '}
                                  {metrics.isComplete
                                    ? 'Goal reached'
                                    : `~${metrics.estimatedMonthsRemaining} mo left`}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditGoal(goal)}
                            aria-label={`Edit ${goal.title}`}
                            className="p-1.5 rounded cadence-text-muted hover:text-slate-800 dark:hover:text-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSavingsGoal(goal.id)}
                            aria-label={`Delete ${goal.title}`}
                            className="p-1.5 rounded cadence-text-muted hover:text-[color:var(--cadence-status-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                            {formatMoney(goal.savedAmount, currency)}
                            <span className="text-xs font-normal cadence-text-muted">
                              {' '}
                              / {formatMoney(goal.targetAmount, currency)}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold cadence-status-success">
                            {metrics.percentDone}%
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`${goal.title} savings progress`}
                          aria-valuenow={metrics.percentDone}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-300"
                            style={{
                              width: `${metrics.percentDone}%`,
                              backgroundColor: metrics.isComplete
                                ? 'var(--cadence-area-body)'
                                : 'var(--cadence-area-study)',
                            }}
                          />
                        </div>
                      </div>

                      {/* Add / Withdraw Form */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const validation = validateSavingsGoalEntry(
                            goal,
                            draft.kind,
                            Number(draft.amount),
                            currency
                          );
                          if (!validation.valid) {
                            setGoalActionErrors((prev) => ({
                              ...prev,
                              [goal.id]: validation.error ?? 'Enter a valid amount.',
                            }));
                            return;
                          }
                          setGoalActionErrors((prev) => {
                            if (!prev[goal.id]) return prev;
                            const next = { ...prev };
                            delete next[goal.id];
                            return next;
                          });
                          onRecordSavingsEntry(
                            goal.id,
                            draft.kind,
                            validation.amount,
                            todayKey,
                            draft.note.trim() || undefined
                          );
                          setGoalActionDrafts((prev) => ({
                            ...prev,
                            [goal.id]: { ...draft, amount: '', note: '' },
                          }));
                          flashNotice(
                            draft.kind === 'add' ? 'Added to savings' : 'Withdrawn from savings'
                          );
                        }}
                        className="pt-2 flex flex-wrap items-center gap-2"
                      >
                        <select
                          aria-label={`Entry type for ${goal.title}`}
                          value={draft.kind}
                          onChange={(e) => {
                            const nextKind = e.target.value as MoneySavingsEntryKind;
                            setGoalActionDrafts((prev) => ({
                              ...prev,
                              [goal.id]: {
                                ...draft,
                                kind: nextKind,
                              },
                            }));
                            setGoalActionErrors((prev) => {
                              if (!prev[goal.id]) return prev;
                              const next = { ...prev };
                              delete next[goal.id];
                              return next;
                            });
                          }}
                          className="cadence-input px-2 py-1.5 rounded-md text-xs"
                        >
                          <option value="add">+ Add</option>
                          <option value="withdraw">- Withdraw</option>
                        </select>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          required
                          aria-label={`Amount for ${goal.title}`}
                          aria-invalid={Boolean(goalActionErrors[goal.id])}
                          value={draft.amount}
                          onChange={(e) => {
                            const nextAmount = e.target.value;
                            setGoalActionDrafts((prev) => ({
                              ...prev,
                              [goal.id]: { ...draft, amount: nextAmount },
                            }));
                            setGoalActionErrors((prev) => {
                              if (!prev[goal.id]) return prev;
                              const next = { ...prev };
                              delete next[goal.id];
                              return next;
                            });
                          }}
                          placeholder={`Amount (${currency})`}
                          className="cadence-input w-28 px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums"
                        />
                        <input
                          type="text"
                          maxLength={200}
                          value={draft.note}
                          onChange={(e) =>
                            setGoalActionDrafts((prev) => ({
                              ...prev,
                              [goal.id]: { ...draft, note: e.target.value },
                            }))
                          }
                          placeholder="Note (opt.)"
                          className="cadence-input flex-1 min-w-[90px] px-2.5 py-1.5 rounded-md text-xs"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                        >
                          Update
                        </button>
                        {goalActionErrors[goal.id] && (
                          <p
                            role="alert"
                            className="w-full text-xs font-medium cadence-status-danger"
                          >
                            {goalActionErrors[goal.id]}
                          </p>
                        )}
                      </form>
                    </div>

                    {goalEntries.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
                        <p className="text-[11px] font-medium cadence-text-muted">
                          Recent activity
                        </p>
                        <ul className="space-y-1">
                          {goalEntries.map((entry) => (
                            <li
                              key={entry.id}
                              className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
                            >
                              <span className="truncate">
                                {formatShortMonthDay(entry.dateKey)}
                                {entry.note ? ` · ${entry.note}` : ''}
                              </span>
                              <span
                                className={`font-mono tabular-nums font-medium shrink-0 ${
                                  entry.kind === 'add'
                                    ? 'cadence-status-success'
                                    : 'cadence-status-danger'
                                }`}
                              >
                                {entry.kind === 'add' ? '+' : '-'}
                                {formatMoney(entry.amount, currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 5. DUES ==================== */}
      {subTab === 'dues' && (
        <div className="space-y-5">
          {/* Totals Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">I&apos;m owed (lent)</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold cadence-status-success">
                {formatMoney(duesTotals.owedToMe, currency)}
              </p>
            </div>
            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">I owe (borrowed)</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold cadence-status-danger">
                {formatMoney(duesTotals.iOwe, currency)}
              </p>
            </div>
            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Net pending</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                {duesTotals.net > 0 ? '+' : ''}
                {formatMoney(duesTotals.net, currency)}
              </p>
            </div>
          </div>

          {/* Add / Edit Due */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div
                role="group"
                aria-label="Due direction"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                <button
                  type="button"
                  aria-pressed={dueDirection === 'lent'}
                  onClick={() => setDueDirection('lent')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    dueDirection === 'lent'
                      ? 'bg-white dark:bg-slate-900 cadence-status-success shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Lent to someone
                </button>
                <button
                  type="button"
                  aria-pressed={dueDirection === 'borrowed'}
                  onClick={() => setDueDirection('borrowed')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    dueDirection === 'borrowed'
                      ? 'bg-white dark:bg-slate-900 cadence-status-danger shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Borrowed from someone
                </button>
              </div>

              {editingDueId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDueId(null);
                    setDuePerson('');
                    setDueAmount('');
                    setDueNote('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitDue} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Person name
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={duePerson}
                  onChange={(e) => setDuePerson(e.target.value)}
                  placeholder="Name"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount ({currency})
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={dueAmount}
                  onChange={(e) => setDueAmount(e.target.value)}
                  placeholder="500"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={dueNote}
                  onChange={(e) => setDueNote(e.target.value)}
                  placeholder="Dinner split, textbook..."
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="submit"
                  className="cadence-btn-primary w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors"
                >
                  {editingDueId ? 'Save' : 'Add'}
                </button>
              </div>
            </form>
          </section>

          {/* Dues List */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Entries
              </h2>
              <div
                role="group"
                aria-label="Filter dues"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                {(['pending', 'settled', 'all'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={dueFilter === st}
                    onClick={() => setDueFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                      dueFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredDues.length === 0 ? (
              <div className="py-10 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                <p className="text-xs cadence-text-muted">
                  No {dueFilter === 'all' ? '' : dueFilter} dues entries.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredDues.map((due) => (
                  <li
                    key={due.id}
                    className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          due.direction === 'lent'
                            ? 'bg-emerald-500/10 cadence-status-success'
                            : 'bg-rose-500/10 cadence-status-danger'
                        }`}
                      >
                        <HandCoins className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {due.direction === 'lent'
                            ? `${due.personName} owes me`
                            : `I owe ${due.personName}`}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {formatShortMonthDay(due.dateKey)}
                          {due.note ? ` · ${due.note}` : ''}
                          {due.status === 'settled' && due.settledDate
                            ? ` · Settled ${formatShortMonthDay(due.settledDate)}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-semibold ${
                          due.status === 'settled'
                            ? 'line-through cadence-text-muted'
                            : due.direction === 'lent'
                              ? 'cadence-status-success'
                              : 'cadence-status-danger'
                        }`}
                      >
                        {formatMoney(due.amount, currency)}
                      </span>

                      <button
                        type="button"
                        onClick={() => onToggleSettleDue(due.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          due.status === 'settled'
                            ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            : 'border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                        }`}
                      >
                        {due.status === 'settled' ? 'Reopen' : 'Settle'}
                      </button>

                      <button
                        type="button"
                        aria-label={`Edit due with ${due.personName}`}
                        onClick={() => {
                          setEditingDueId(due.id);
                          setDueDirection(due.direction);
                          setDuePerson(due.personName);
                          setDueAmount(String(due.amount));
                          setDueDate(due.dateKey);
                          setDueNote(due.note ?? '');
                        }}
                        className="p-1.5 rounded cadence-text-muted hover:text-slate-800 dark:hover:text-slate-100"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete due with ${due.personName}`}
                        onClick={() => onDeleteDue(due.id)}
                        className="p-1.5 rounded cadence-text-muted hover:text-[color:var(--cadence-status-danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ==================== 6. WISHLIST ==================== */}
      {subTab === 'wishlist' && (
        <div className="space-y-5">
          {/* Wishlist Header Summary & Cooling-Off Control */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total wanted cost</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                {formatMoney(totalWantedCost, currency)}
              </p>
              <p className="text-[11px] cadence-text-muted mt-0.5">
                {wishlist.filter((w) => w.status === 'wanted').length} wanted items
              </p>
            </div>

            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Available funds reference</p>
              <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                Savings: {formatMoney(totalSavedAllGoals, currency)}
              </p>
              <p className="text-[11px] font-mono tabular-nums cadence-text-muted mt-0.5">
                {currentMonthOverview.budgetRemaining !== null
                  ? `Month budget left: ${formatMoney(Math.max(0, currentMonthOverview.budgetRemaining), currency)}`
                  : 'No monthly overall limit set'}
              </p>
            </div>

            <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cooling-off lock
                </p>
                <p className="text-[11px] cadence-text-muted mt-0.5">
                  Days as &ldquo;thinking&rdquo; before Buy unlocks
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min={0}
                  max={365}
                  aria-label="Cooling-off days"
                  value={coolingDaysDraft}
                  onChange={(e) => setCoolingDaysDraft(e.target.value)}
                  onBlur={handleCommitCoolingDays}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="cadence-input w-16 px-2 py-1 rounded-md text-xs font-mono tabular-nums text-center"
                />
                <span className="text-xs text-slate-500">d</span>
              </div>
            </div>
          </div>

          {/* Add / Edit Wishlist Item */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingWishId ? 'Edit wishlist item' : 'Add to wishlist'}
              </h2>
              {editingWishId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingWishId(null);
                    setWishName('');
                    setWishPrice('');
                    setWishLink('');
                    setWishNotes('');
                    setWishPriority('medium');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitWishlist} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Item name
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={wishName}
                  onChange={(e) => setWishName(e.target.value)}
                  placeholder="Mechanical keyboard, Chair, Course..."
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Price ({currency})
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={wishPrice}
                  onChange={(e) => setWishPrice(e.target.value)}
                  placeholder="3500"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={wishCategory}
                  onChange={(e) => setWishCategory(e.target.value)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  {moneySettings.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Priority
                </label>
                <select
                  value={wishPriority}
                  onChange={(e) => setWishPriority(e.target.value as MoneyWishlistPriority)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="cadence-btn-primary w-full px-3 py-2 rounded-lg text-xs font-medium transition-colors"
                >
                  {editingWishId ? 'Save changes' : 'Add item'}
                </button>
              </div>

              <div className="sm:col-span-5">
                <input
                  type="url"
                  maxLength={500}
                  value={wishLink}
                  onChange={(e) => setWishLink(e.target.value)}
                  placeholder="Product link https://... (optional)"
                  className="cadence-input w-full px-3 py-1.5 rounded-lg text-xs"
                />
              </div>

              <div className="sm:col-span-7">
                <input
                  type="text"
                  maxLength={1000}
                  value={wishNotes}
                  onChange={(e) => setWishNotes(e.target.value)}
                  placeholder="Why you want it / notes (optional)"
                  className="cadence-input w-full px-3 py-1.5 rounded-lg text-xs"
                />
              </div>
            </form>
          </section>

          {/* Wishlist Items List */}
          <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Items
              </h2>
              <div
                role="group"
                aria-label="Filter wishlist items"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
              >
                {(
                  [
                    { id: 'active', label: 'Active' },
                    { id: 'bought', label: 'Bought' },
                    { id: 'dropped', label: 'Dropped' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={wishFilter === f.id}
                    onClick={() => setWishFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      wishFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredWishlist.length === 0 ? (
              <div className="py-10 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                <p className="text-xs cadence-text-muted">
                  No wishlist items in this view.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredWishlist.map((item) => {
                  const cool = getCoolingOffStatus(
                    item.dateAdded,
                    moneySettings.coolingOffDays,
                    todayKey
                  );
                  const afford = evaluateAffordability({
                    price: item.estimatedPrice,
                    totalSaved: totalSavedAllGoals,
                    overallMonthlyLimit: moneySettings.monthlyOverallLimit,
                    monthSpending: currentMonthOverview.spending,
                    currencySymbol: currency,
                  });
                  const safeLink = sanitizeMoneyLink(item.link);
                  const isActive = item.status === 'wanted' || item.status === 'saving';

                  return (
                    <article
                      key={item.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {item.name}
                              </h3>
                              {safeLink && (
                                <a
                                  href={safeLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open link for ${item.name}`}
                                  className="cadence-text-muted hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.category} ·{' '}
                              <span className={PRIORITY_META[item.priority].colorClass}>
                                {PRIORITY_META[item.priority].label} priority
                              </span>{' '}
                              · Added {formatShortMonthDay(item.dateAdded)}
                            </p>
                          </div>

                          <span className="font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                            {formatMoney(item.estimatedPrice, currency)}
                          </span>
                        </div>

                        {item.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {item.notes}
                          </p>
                        )}

                        {/* Status, Cooling-off & Affordability row */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] pt-1">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 capitalize">
                            <Target className="w-3 h-3 cadence-text-muted" aria-hidden="true" />
                            {item.status}
                            {item.status === 'bought' && item.boughtDate
                              ? ` (${formatShortMonthDay(item.boughtDate)})`
                              : ''}
                          </span>

                          {isActive && (() => {
                            const affordDetailId = `wishlist-afford-detail-${item.id}`;
                            const isAffordOpen = expandedAffordId === item.id;
                            return (
                              <>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                  ·
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 font-medium ${
                                    cool.isCoolingOff
                                      ? 'cadence-status-warning'
                                      : 'cadence-status-success'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  {cool.label}
                                </span>

                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                  ·
                                </span>
                                <button
                                  type="button"
                                  title={afford.detail}
                                  aria-expanded={isAffordOpen}
                                  aria-describedby={affordDetailId}
                                  onClick={() =>
                                    setExpandedAffordId((prev) =>
                                      prev === item.id ? null : item.id
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 font-medium text-left hover:underline ${
                                    afford.verdict === 'yes-budget' || afford.verdict === 'yes-savings'
                                      ? 'cadence-status-success'
                                      : afford.verdict === 'stretch'
                                        ? 'cadence-status-danger'
                                        : 'cadence-text-muted'
                                  }`}
                                >
                                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                                  <span>{afford.label}</span>
                                </button>
                                {!isAffordOpen && (
                                  <span id={affordDetailId} className="sr-only">
                                    {afford.detail}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        {isActive && expandedAffordId === item.id && (
                          <p
                            id={`wishlist-afford-detail-${item.id}`}
                            className="text-[11px] text-slate-500 dark:text-slate-400"
                          >
                            {afford.detail}
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.status === 'wanted' && (
                            <button
                              type="button"
                              onClick={() => {
                                onMoveWishlistToSavings(item.id);
                                flashNotice(`Moved "${item.name}" to Savings`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            >
                              <PiggyBank className="w-3 h-3" aria-hidden="true" />
                              <span>Move to Savings</span>
                            </button>
                          )}

                          {item.status === 'saving' && (
                            <button
                              type="button"
                              onClick={() => setSubTab('savings')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <PiggyBank className="w-3 h-3" aria-hidden="true" />
                              <span>View in Savings</span>
                            </button>
                          )}

                          {isActive && (
                            <button
                              type="button"
                              disabled={!cool.canBuy}
                              title={
                                cool.canBuy
                                  ? 'Mark bought and log as expense'
                                  : `Cooling-off active: unlocks in ${cool.daysRemaining}d`
                              }
                              onClick={() => {
                                onMarkWishlistBought(item.id);
                                flashNotice(`Marked "${item.name}" bought & logged expense`);
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                                cool.canBuy
                                  ? 'cadence-btn-success'
                                  : 'bg-slate-100 dark:bg-slate-800 cadence-text-muted cursor-not-allowed'
                              }`}
                            >
                              <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {cool.canBuy ? 'Mark Bought' : `Buy (${cool.daysRemaining}d)`}
                              </span>
                            </button>
                          )}

                          {isActive ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWishlistItem(item.id, {
                                  status: 'dropped' as MoneyWishlistStatus,
                                })
                              }
                              className="px-2 py-1 rounded-md text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Drop
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateWishlistItem(item.id, {
                                  status: 'wanted' as MoneyWishlistStatus,
                                  boughtDate: undefined,
                                })
                              }
                              className="px-2 py-1 rounded-md text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Restore
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => {
                              setEditingWishId(item.id);
                              setWishName(item.name);
                              setWishPrice(String(item.estimatedPrice));
                              setWishLink(item.link ?? '');
                              setWishCategory(item.category);
                              setWishPriority(item.priority);
                              setWishNotes(item.notes ?? '');
                            }}
                            className="p-1.5 rounded cadence-text-muted hover:text-slate-800 dark:hover:text-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${item.name}`}
                            onClick={() => onDeleteWishlistItem(item.id)}
                            className="p-1.5 rounded cadence-text-muted hover:text-[color:var(--cadence-status-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
