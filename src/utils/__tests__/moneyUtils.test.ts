import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MONEY_CATEGORIES,
  DEFAULT_MONEY_SETTINGS,
  MoneyDueItem,
  MoneySavingsEntry,
  MoneySavingsGoal,
  MoneyTransaction,
  MoneyWishlistItem,
} from '../../types/dashboard';
import {
  computeDuesTotals,
  computeMonthlyBudgetSummary,
  computeMonthlyMoneyReportStats,
  computeMoneyMonthlyOverview,
  computeSavingsGoalMetrics,
  computeTotalWantedCost,
  evaluateAffordability,
  formatMoney,
  getBudgetProgressState,
  getCoolingOffStatus,
  sanitizeMoneyLink,
  validateMoneyDues,
  validateMoneySavingsGoals,
  validateMoneySettings,
  validateMoneyTransactions,
  validateMoneyWishlist,
  validateSavingsGoalEntry,
} from '../moneyUtils';

describe('moneyUtils formatting and settings', () => {
  it('formats rupees by default and supports custom currency symbols', () => {
    expect(formatMoney(125000)).toBe('₹1,25,000');
    expect(formatMoney(-450.5, '₹')).toBe('-₹450.50');
    expect(formatMoney(1250, '$')).toBe('$1,250');
  });

  it('validates settings with defaults and bounds', () => {
    const validated = validateMoneySettings({
      currencySymbol: '€',
      categories: ['Food', 'food', 'Travel', ''],
      monthlyOverallLimit: 15000,
      categoryBudgets: { Food: 4000, Bad: -50 },
      coolingOffDays: 21,
    });
    expect(validated.currencySymbol).toBe('€');
    expect(validated.categories).toEqual(['Food', 'Travel']);
    expect(validated.monthlyOverallLimit).toBe(15000);
    expect(validated.categoryBudgets).toEqual({ Food: 4000 });
    expect(validated.coolingOffDays).toBe(21);

    const fallback = validateMoneySettings(null);
    expect(fallback.currencySymbol).toBe('₹');
    expect(fallback.categories).toEqual([...DEFAULT_MONEY_CATEGORIES]);
    expect(fallback.coolingOffDays).toBe(14);
  });

  it('sanitizes wishlist links to https/http only', () => {
    expect(sanitizeMoneyLink('https://example.com/item?id=1')).toBe('https://example.com/item?id=1');
    expect(sanitizeMoneyLink('http://example.com')).toBe('http://example.com/');
    expect(sanitizeMoneyLink('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeMoneyLink('not a url')).toBeUndefined();
  });
});

describe('expenses & budgets', () => {
  it('evaluates muted / amber / red budget states accurately', () => {
    expect(getBudgetProgressState(500, 0)).toBe('unset');
    expect(getBudgetProgressState(700, 1000)).toBe('muted');
    expect(getBudgetProgressState(750, 1000)).toBe('amber');
    expect(getBudgetProgressState(999, 1000)).toBe('amber');
    expect(getBudgetProgressState(1000, 1000)).toBe('red');
    expect(getBudgetProgressState(1250, 1000)).toBe('red');
  });

  it('computes monthly budget summary across categories and overall limit', () => {
    const txs: MoneyTransaction[] = [
      { id: '1', type: 'expense', amount: 800, category: 'Food', dateKey: '2026-11-10' },
      { id: '2', type: 'expense', amount: 400, category: 'Transport', dateKey: '2026-11-12' },
      { id: '3', type: 'income', amount: 5000, category: 'Allowance', dateKey: '2026-11-01' },
      { id: '4', type: 'expense', amount: 900, category: 'Food', dateKey: '2026-10-10' },
    ];
    const settings = {
      ...DEFAULT_MONEY_SETTINGS,
      monthlyOverallLimit: 1500,
      categoryBudgets: { Food: 1000, Transport: 1000 },
    };

    const summary = computeMonthlyBudgetSummary(txs, settings, '2026-11');
    expect(summary.overall.spent).toBe(1200);
    expect(summary.overall.percent).toBe(80);
    expect(summary.overall.state).toBe('amber');
    expect(summary.overall.remaining).toBe(300);

    const food = summary.categories.find((c) => c.category === 'Food');
    expect(food).toMatchObject({ spent: 800, limit: 1000, state: 'amber', remaining: 200 });

    const transport = summary.categories.find((c) => c.category === 'Transport');
    expect(transport).toMatchObject({ spent: 400, limit: 1000, state: 'muted', remaining: 600 });
  });

  it('computes monthly overview income, spending, net, slices, and top 3 expenses', () => {
    const txs = validateMoneyTransactions([
      { id: '1', type: 'income', amount: 10000, category: 'Allowance', dateKey: '2026-11-01' },
      { id: '2', type: 'expense', amount: 2500, category: 'Study', dateKey: '2026-11-05' },
      { id: '3', type: 'expense', amount: 1200, category: 'Food', dateKey: '2026-11-08' },
      { id: '4', type: 'expense', amount: 600, category: 'Food', dateKey: '2026-11-12' },
      { id: '5', type: 'expense', amount: 300, category: 'Transport', dateKey: '2026-11-15' },
    ]);

    const overview = computeMoneyMonthlyOverview(txs, DEFAULT_MONEY_SETTINGS, '2026-11');
    expect(overview.hasData).toBe(true);
    expect(overview.income).toBe(10000);
    expect(overview.spending).toBe(4600);
    expect(overview.net).toBe(5400);
    expect(overview.topExpenses.map((e) => e.id)).toEqual(['2', '3', '4']);
    expect(overview.categorySlices[0]).toMatchObject({ category: 'Study', amount: 2500 });
  });
});

describe('savings, dues, and wishlist', () => {
  it('computes savings progress and estimated months remaining', () => {
    const goals = validateMoneySavingsGoals([
      {
        id: 'g1',
        title: 'Laptop',
        targetAmount: 60000,
        savedAmount: 15000,
        monthlySavingAmount: 5000,
      },
      {
        id: 'g2',
        title: 'Books',
        targetAmount: 2000,
        savedAmount: 2500,
        monthlySavingAmount: 500,
      },
    ]);
    const m1 = computeSavingsGoalMetrics(goals[0]);
    expect(m1).toEqual({
      percentDone: 25,
      remainingAmount: 45000,
      estimatedMonthsRemaining: 9,
      isComplete: false,
    });
    const m2 = computeSavingsGoalMetrics(goals[1]);
    expect(m2).toEqual({
      percentDone: 100,
      remainingAmount: 0,
      estimatedMonthsRemaining: 0,
      isComplete: true,
    });
  });

  it('computes pending lent and borrowed dues totals', () => {
    const dues: MoneyDueItem[] = validateMoneyDues([
      { id: 'd1', personName: 'Aarav', direction: 'lent', amount: 1200, dateKey: '2026-11-10', status: 'pending' },
      { id: 'd2', personName: 'Meera', direction: 'borrowed', amount: 500, dateKey: '2026-11-11', status: 'pending' },
      { id: 'd3', personName: 'Kabir', direction: 'lent', amount: 900, dateKey: '2026-11-01', status: 'settled', settledDate: '2026-11-05' },
    ]);

    expect(computeDuesTotals(dues)).toEqual({
      owedToMe: 1200,
      iOwe: 500,
      net: 700,
      pendingCount: 2,
      settledCount: 1,
    });
  });

  it('enforces cooling-off lock and calculates wanted cost and affordability', () => {
    const coolActive = getCoolingOffStatus('2026-11-20', 14, '2026-11-28');
    expect(coolActive.daysElapsed).toBe(8);
    expect(coolActive.daysRemaining).toBe(6);
    expect(coolActive.isCoolingOff).toBe(true);
    expect(coolActive.canBuy).toBe(false);

    const coolDone = getCoolingOffStatus('2026-11-10', 14, '2026-11-28');
    expect(coolDone.isCoolingOff).toBe(false);
    expect(coolDone.canBuy).toBe(true);

    const wishlist: MoneyWishlistItem[] = validateMoneyWishlist([
      { id: 'w1', name: 'Desk Lamp', estimatedPrice: 1800, category: 'Study', priority: 'high', status: 'wanted', dateAdded: '2026-11-10' },
      { id: 'w2', name: 'Keyboard', estimatedPrice: 4000, category: 'Shopping', priority: 'medium', status: 'saving', dateAdded: '2026-11-01' },
      { id: 'w3', name: 'Notebook', estimatedPrice: 400, category: 'Study', priority: 'low', status: 'wanted', dateAdded: '2026-11-20' },
    ]);
    expect(computeTotalWantedCost(wishlist)).toBe(2200);

    expect(
      evaluateAffordability({
        price: 1500,
        totalSaved: 5000,
        overallMonthlyLimit: 5000,
        monthSpending: 2000,
        currencySymbol: '₹',
      }).verdict
    ).toBe('yes-budget');

    expect(
      evaluateAffordability({
        price: 4000,
        totalSaved: 6000,
        overallMonthlyLimit: 5000,
        monthSpending: 3500,
        currencySymbol: '₹',
      }).verdict
    ).toBe('yes-savings');

    expect(
      evaluateAffordability({
        price: 9000,
        totalSaved: 6000,
        overallMonthlyLimit: 5000,
        monthSpending: 3500,
        currencySymbol: '₹',
      }).verdict
    ).toBe('stretch');
  });

  it('computes monthly Money stats for Reports including goal deposits and withdrawals', () => {
    const txs: MoneyTransaction[] = [
      { id: 't1', type: 'income', amount: 8000, category: 'Allowance', dateKey: '2026-11-01' },
      { id: 't2', type: 'expense', amount: 2200, category: 'Food', dateKey: '2026-11-04' },
      { id: 't3', type: 'expense', amount: 1000, category: 'Study', dateKey: '2026-11-10' },
    ];
    const entries: MoneySavingsEntry[] = [
      { id: 'e1', goalId: 'g1', kind: 'add', amount: 2000, dateKey: '2026-11-05' },
      { id: 'e2', goalId: 'g1', kind: 'withdraw', amount: 400, dateKey: '2026-11-18' },
    ];
    const stats = computeMonthlyMoneyReportStats(txs, entries, '2026-11');
    expect(stats).toEqual({
      hasData: true,
      spending: 3200,
      income: 8000,
      net: 4800,
      savedIntoGoals: 1600,
      topCategory: { category: 'Food', amount: 2200 },
      transactionCount: 3,
    });
  });

  it('validates savings deposits, valid withdrawals, and blocks withdrawals larger than balance', () => {
    const goal = { savedAmount: 1500 };

    expect(validateSavingsGoalEntry(goal, 'add', 5000, '₹')).toEqual({
      valid: true,
      amount: 5000,
    });

    expect(validateSavingsGoalEntry(goal, 'withdraw', 1500, '₹')).toEqual({
      valid: true,
      amount: 1500,
    });

    const overWithdraw = validateSavingsGoalEntry(goal, 'withdraw', 1800, '₹');
    expect(overWithdraw.valid).toBe(false);
    expect(overWithdraw.error).toContain('Cannot withdraw more than your current saved balance');
    expect(overWithdraw.error).toContain('₹1,500');

    const emptyWithdraw = validateSavingsGoalEntry({ savedAmount: 0 }, 'withdraw', 100, '₹');
    expect(emptyWithdraw.valid).toBe(false);
    expect(emptyWithdraw.error).toBe('Nothing saved yet to withdraw from this goal.');
  });
});
