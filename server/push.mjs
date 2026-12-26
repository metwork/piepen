// Sends notifications to the devices that asked for them.
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { translator } from '../shared/language.mjs'
import { languageOf } from './access.mjs'
import { RequestError } from './errors.mjs'
import { logError } from './log.mjs'

// What a notification says about each alert.
const news = {
  test: 'Notifications are active.',
  price: 'A contract has become more expensive.',
  expense: 'Unusual expense detected.',
  consentEnding: 'A bank consent ends soon.',
  consentEnded: 'A bank consent has ended.',
}
// The services of the browsers. A notification is sent to no other address.
const domains = [
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'notify.windows.com',
]
function isAccepted(sub) {
  const url = URL.parse(String(sub?.endpoint))
  return (
    url?.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    domains.some((d) => url.hostname === d || url.hostname.endsWith('.' + d)) &&
    sub.keys?.auth &&
    sub.keys?.p256dh
  )
}

export function pushService(db, subject, send = sendNotification) {
  let pair = db.read('vapid')
  if (!pair) {
    pair = generateVAPIDKeys()
    db.put('vapid', pair)
  }
  const subscriptions = () => db.read('subscriptions', [])
  function remove(endpoint) {
    db.put(
      'subscriptions',
      subscriptions().filter((s) => s.endpoint !== endpoint),
    )
  }
  function subscribe(sub) {
    if (!isAccepted(sub))
      throw new RequestError('The notification service of this browser is not supported.', 400)
    db.put('subscriptions', [...subscriptions().filter((s) => s.endpoint !== sub.endpoint), sub])
  }
  // Tells all devices, or only the one with this endpoint.
  async function notify(alerts, endpoint) {
    const devices = subscriptions().filter((s) => !endpoint || s.endpoint === endpoint)
    if (endpoint && !devices.length)
      throw new RequestError('This device is not registered for notifications.', 404)
    const t = await translator(languageOf(db))
    const lines = Object.keys(news).filter((alert) => alerts.includes(alert))
    const body = lines.map((alert) => t(news[alert])).join(' ')
    await Promise.all(
      devices.map(async (sub) => {
        try {
          await send(sub, JSON.stringify({ alerts, body }), {
            vapidDetails: { subject, ...pair },
            TTL: 86400,
            timeout: 15000,
          })
        } catch (e) {
          if ([404, 410].includes(e.statusCode)) {
            remove(sub.endpoint)
            if (!endpoint) return
          }
          if (endpoint) throw e
          logError('Push delivery failed', e, 'warn')
        }
      }),
    )
  }
  return { subscribe, remove, notify, publicKey: pair.publicKey }
}
