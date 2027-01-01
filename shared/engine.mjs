// Public interface of the shared calculations. Each topic lives in its own module.
export {
  insightBase,
  groupCategories,
  periodStatement,
  categoryComparison,
  categoryTrend,
  budgetStatus,
  savingsHistory,
  monthlyCosts,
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
  categoryInfo,
  category,
  learn,
  leaveOut,
  families,
  parentOf,
  labelNames,
  changeLabel,
} from './categories.mjs'
export { dayGroups, merchant, cycleKey, unnamed } from './rows.mjs'
export { choosePending } from './pending-choices.mjs'
export { isSaving, staysTransfer } from './own-payments.mjs'
export {
  prepare,
  openAccounts,
  pendingRows,
  applyBank,
  settleSince,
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
  confirmContract,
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
  scheduledPayments,
  reservedPayments,
  containsPending,
  forecast,
  captureForecast,
  accuracy,
  available,
  review,
  coverage,
  statementGroups,
  freeShare,
} from './forecast.mjs'
