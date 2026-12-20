// Records why something failed without writing financial data to the log.
// Parser messages can quote the input, so only their type is kept.
export function describe(error) {
  if (!(error instanceof Error)) return String(typeof error)
  const code = error.code || error.cause?.code
  const message =
    error instanceof SyntaxError
      ? ''
      : String(error.message || '')
          .replace(/\s+/g, ' ')
          .slice(0, 200)
  return [error.name, code, message].filter(Boolean).join(': ')
}

export function logError(context, error, level = 'error') {
  console[level](new Date().toISOString() + ' ' + context + ' – ' + describe(error))
}
