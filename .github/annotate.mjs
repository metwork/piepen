// Shows failed tests in the summary of a check, which anyone can read. The log needs an account.
const oneLine = (text) =>
  text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')

export default async function* (events) {
  for await (const { type, data } of events) {
    // A test that only failed because of its parts says nothing new.
    if (type !== 'test:fail' || data.details.error.failureType === 'subtestsFailed') continue
    const { cause, message } = data.details.error
    yield '::error::' + oneLine(data.name + '\n' + (cause?.stack ?? cause ?? message)) + '\n'
  }
}
