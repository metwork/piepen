// The notifications on this device.
import { t } from '../../shared/language.mjs'
import { api } from './api.mjs'
import { backToSettings, btn, icon, modal, notice } from './dom.mjs'
import { app } from './state.mjs'

export const pushSupported = () =>
  'PushManager' in window && 'Notification' in window && !!navigator.serviceWorker

export async function pushSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription()
}

export async function notificationSettings() {
  const supported = pushSupported()
  const active = supported && !!(await pushSubscription())
  modal(
    t('Notifications'),
    backToSettings() +
      '<p>' +
      t(
        'Piepen lets you know about higher contract payments, unusual expenses and bank consents that end within the next two weeks.',
      ) +
      '</p>' +
      (supported
        ? '<p>' +
          t('On this device:') +
          ' <b>' +
          (active ? t('Turned on') : t('Turned off')) +
          '</b></p>' +
          (active
            ? btn('testpush', t('Send a test')) + btn('unpush', t('Turn off'), 'danger')
            : btn('push', icon('bell') + t('Turn on'), 'primary'))
        : '<p>' +
          t(
            'This browser does not support notifications. On an iPhone, first add the app to the Home Screen in Safari and open it there.',
          ) +
          '</p>'),
  )
}

export async function changePush(action) {
  const message = await pushAction(action)
  await notificationSettings()
  notice(message)
}

export const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
async function pushAction(action) {
  if (!pushSupported())
    throw Error(
      t('Web push is not available. On an iPhone, please open the app from the Home Screen.'),
    )
  if (action === 'push' && (await Notification.requestPermission()) !== 'granted')
    throw Error(t('Notifications were not allowed.'))
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (action === 'push') {
    const key = bytes(app.pushKey.replaceAll('-', '+').replaceAll('_', '/'))
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await api('subscribe', sub.toJSON())
    return t('Notifications turned on')
  }
  if (!sub) throw Error(t('Please turn them on first.'))
  if (action === 'unpush') {
    await api('unsubscribe', { endpoint: sub.endpoint })
    await sub.unsubscribe()
    return t('Notifications turned off')
  }
  await api('test-push', { endpoint: sub.endpoint })
  return t('Test sent')
}
