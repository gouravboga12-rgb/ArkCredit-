/**
 * Shared Credit Limit, LTV (Loan-to-Value Purchase Percentage), and Payment Settlement helpers.
 */

function normalizeLtvPercent(value, fallback = 100) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return Math.min(100, Math.max(1, Math.round(num)));
}

function calculateUsableLtvLimit(creditLimit, ltvLimitPercent = 100) {
  const limit = Math.max(0, Number(creditLimit) || 0);
  const pct = normalizeLtvPercent(ltvLimitPercent, 100);
  return Math.max(0, Math.round((limit * pct) / 100));
}

function calculateLtvSummary(creditLimit, ltvLimitPercent = 100, usedAmount = 0) {
  const cardLimit = Math.max(0, Number(creditLimit) || 0);
  const ltvPercent = normalizeLtvPercent(ltvLimitPercent, 100);
  const usableLimit = calculateUsableLtvLimit(cardLimit, ltvPercent);
  const used = Math.max(0, Number(usedAmount) || 0);
  const availableCredit = Math.max(0, usableLimit - used);
  const usagePercent = usableLimit > 0 ? Math.min(100, Math.round((used / usableLimit) * 100)) : 0;

  return {
    cardLimit,
    ltvPercent,
    usableLimit,
    usedAmount: used,
    availableCredit,
    usagePercent,
  };
}

/**
 * Settles a payment against a DuesPlan document by paying pending late payment fees first,
 * then crediting the remainder toward EMI principal / remaining weeks without balance drift.
 */
function applyPaymentToPlanDoc(plan, paidAmount) {
  const numAmount = Math.max(0, Number(paidAmount) || 0);
  const pendingLateFee = Math.max(0, Number(plan.overdueAmount) || 0);
  const lateFeePaid = Math.min(numAmount, pendingLateFee);
  const newOverdueAmount = Math.max(0, pendingLateFee - lateFeePaid);
  const emiCredit = Math.max(0, numAmount - lateFeePaid);

  const currentOutstanding = Math.max(0, Number(plan.outstandingAmount) || 0);
  const actualEmiApplied = Math.min(currentOutstanding, emiCredit);
  const newOutstanding = Math.max(0, currentOutstanding - actualEmiApplied);

  const totalEmis = Math.max(1, Number(plan.totalEmis) || 4);
  const prevRemaining = Math.max(1, Number(plan.remainingEmis) || 1);
  const prevPartialPaid = Math.max(0, Number(plan.partialEmiPaid) || 0);
  const creditPool = prevPartialPaid + actualEmiApplied;
  const emiAmt = Number(plan.emiAmount) > 0 ? Number(plan.emiAmount) : (creditPool || numAmount || 1);

  let emisCovered = 0;
  let newPartialEmiPaid = 0;
  if (newOutstanding === 0) {
    emisCovered = prevRemaining;
    newPartialEmiPaid = 0;
  } else if (creditPool > 0 && emiAmt > 0) {
    emisCovered = Math.min(prevRemaining, Math.floor((creditPool + 0.01) / emiAmt));
    const leftover = Math.max(0, Math.round(creditPool - emisCovered * emiAmt));
    newPartialEmiPaid = emisCovered >= prevRemaining ? 0 : Math.min(newOutstanding, leftover);
  }

  const newRemainingEmis = Math.max(0, prevRemaining - emisCovered);
  const isCompleted = newOutstanding === 0 || newRemainingEmis === 0;

  let nextEmiDate = plan.nextEmiDate || '';
  if (isCompleted) {
    nextEmiDate = '';
    newPartialEmiPaid = 0;
  } else if (emisCovered > 0) {
    const existingNext = plan.nextEmiDate ? new Date(plan.nextEmiDate) : null;
    if (existingNext && !isNaN(existingNext.getTime())) {
      if (plan.frequency === 'monthly') {
        const day = existingNext.getDate();
        existingNext.setMonth(existingNext.getMonth() + emisCovered);
        if (existingNext.getDate() !== day) existingNext.setDate(0);
      } else {
        existingNext.setDate(existingNext.getDate() + 7 * emisCovered);
      }
      nextEmiDate = existingNext.toISOString().split('T')[0];
    } else {
      const paidCount = Math.max(0, totalEmis - newRemainingEmis);
      const baseDateStr =
        plan.firstEmiDate ||
        plan.startDate ||
        (plan.createdAt ? String(plan.createdAt).split('T')[0] : '2026-11-02');
      const base = new Date(baseDateStr);
      const validBase = isNaN(base.getTime()) ? new Date('2026-11-02') : base;
      const nextDate = new Date(validBase);
      nextDate.setDate(validBase.getDate() + 7 * paidCount);
      nextEmiDate = nextDate.toISOString().split('T')[0];
    }
  }

  const remainingManualWeeks = isCompleted
    ? 0
    : Math.max(0, (Number(plan.missedWeeks) || 0) - emisCovered);
  const remainingManualMonths = isCompleted
    ? 0
    : Math.max(0, (Number(plan.missedMonths) || 0) - emisCovered);

  return {
    lateFeePaid,
    emiAmountApplied: actualEmiApplied,
    emisCovered,
    newPartialEmiPaid,
    newOverdueAmount: isCompleted ? 0 : newOverdueAmount,
    newOutstanding: isCompleted ? 0 : newOutstanding,
    newRemainingEmis: isCompleted ? 0 : newRemainingEmis,
    newStatus: isCompleted ? 'completed' : 'active',
    nextEmiDate,
    missedWeeks: remainingManualWeeks,
    missedMonths: remainingManualMonths,
  };
}

module.exports = {
  normalizeLtvPercent,
  calculateUsableLtvLimit,
  calculateLtvSummary,
  applyPaymentToPlanDoc,
  // Backward-compatible aliases
  normalizeItvPercent: normalizeLtvPercent,
  calculateUsableItvLimit: calculateUsableLtvLimit,
  calculateItvSummary: calculateLtvSummary,
};
