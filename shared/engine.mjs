// Public interface of the shared calculations. Each topic lives in its own module.
export {
  periodFinder,
  insightBase,
  periodStatement,
  categoryComparison,
  categoryTrend,
  budgetStatus,
  savingsHistory,
  monthlyCosts,
  monthlyIncome,
  fixedCosts,
  unusual,
  yearReview,
  emergencyFund,
  reserveMonths,
} from './insights.mjs'
export { hideNews, highExpenses, news, priceIncreases } from './news.mjs'
export { special } from './category-names.mjs'
export { historyRanges, syncIntervals, iso, day, month, sum, cents } from './dates.mjs'
export {
  rules,
  learnedCategory,
  modelThreshold,
  categoryInfo,
  category,
  learn,
  leaveOut,
  families,
  parentOf,
  labelNames,
  changeLabel,
} from './categories.mjs'
export { key, dayGroups, merchant, cycleKey, unnamed } from './rows.mjs'
export {
  prepare,
  openAccounts,
  applyBank,
  bookingKey,
  rowKey,
  projected,
  counterpart,
  accountNumber,
  otherSide,
  setTransfer,
} from './ledger.mjs'
export {
  partnerKey,
  partnerName,
  payeeName,
  contractGroups,
  withGroupCache,
} from './contract-groups.mjs'
export {
  setContract,
  beginContract,
  bookingContracts,
  dropContract,
  leaveAccount,
  removeAccount,
  looseId,
  contracts,
  paymentStart,
  pastPeriod,
  salaryStarts,
  irregular,
} from './contracts.mjs'
export {
  paymentContracts,
  paymentKey,
  setPaymentExcluded,
  payments,
  pendingRows,
  scheduledPayments,
  reservedPayments,
  containsPending,
  forecast,
  captureForecast,
  accuracy,
  available,
  review,
  coverage,
  monthlyGroups,
  expectedIncome,
  statementGroups,
  freeShare,
} from './forecast.mjs'
