/**
 * Shared Credit Limit & ITV (Purchase Percentage) calculation helpers.
 */

function normalizeItvPercent(value, fallback = 100) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return Math.min(100, Math.max(1, Math.round(num)));
}

function calculateUsableItvLimit(creditLimit, itvLimitPercent = 100) {
  const limit = Math.max(0, Number(creditLimit) || 0);
  const pct = normalizeItvPercent(itvLimitPercent, 100);
  return Math.max(0, Math.round((limit * pct) / 100));
}

function calculateItvSummary(creditLimit, itvLimitPercent = 100, usedAmount = 0) {
  const cardLimit = Math.max(0, Number(creditLimit) || 0);
  const itvPercent = normalizeItvPercent(itvLimitPercent, 100);
  const usableLimit = calculateUsableItvLimit(cardLimit, itvPercent);
  const used = Math.max(0, Number(usedAmount) || 0);
  const availableCredit = Math.max(0, usableLimit - used);
  const usagePercent = usableLimit > 0 ? Math.min(100, Math.round((used / usableLimit) * 100)) : 0;

  return {
    cardLimit,
    itvPercent,
    usableLimit,
    usedAmount: used,
    availableCredit,
    usagePercent,
  };
}

module.exports = {
  normalizeItvPercent,
  calculateUsableItvLimit,
  calculateItvSummary,
};
