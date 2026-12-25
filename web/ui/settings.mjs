import {
  minCategories,
  minMerchants,
  needsReview,
  trainingStats,
} from '../../shared/classifier.mjs'
import { categoryInfo, openAccounts, syncIntervals } from '../../shared/engine.mjs'
import {
  $,
  backLink,
  backToSettings,
  btn,
  date,
  dialog,
  esc,
  field,
  icon,
  modal,
  notice,
} from './dom.mjs'
import { clock } from './bank-status.mjs'
import { plural } from './figures.mjs'
import { setTheme } from './preferences.mjs'
import { actionLine, choiceLine, factLine, group, pageLine, switchLine } from './setting-lines.mjs'
import { app, contractIdOf } from './state.mjs'
import { appGuide, codeField, showLogin } from './sign-in.mjs'
import { api, inTurn, save } from './sync.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { version } from '../../shared/version.mjs'

export const openReviews = () =>
  app.data.rows.filter((r) => needsReview(r, app.data, contractIdOf(r))).length
// How far the learning has come. It runs on its own, at the latest once a day.
function learningProgress() {
  const { ready, merchants } = app.data.mlStats || {}
  if (ready) return factLine({ title: 'Gelernt von' }, answered(merchants + ' Händlern'))
  const examples = trainingStats(app.data)
  if (examples.merchants >= minMerchants && examples.categories >= minCategories)
    return factLine({ title: 'Genug Beispiele', hint: 'Piepen lernt spätestens morgen daraus' })
  return factLine(
    {
      title: 'Braucht noch Beispiele',
      hint: 'Bestätige Buchungen von sechs Händlern aus zwei Kategorien',
    },
    answered(Math.min(examples.merchants, minMerchants) + ' von ' + minMerchants),
  )
}
const answered = (text) => '<b class="prefValue">' + text + '</b>'
export function modelSettings() {
  const enabled = app.data.mlEnabled !== false
  const open = openReviews()
  const classified = app.data.rows.filter(
    (r) => categoryInfo(r, app.data, contractIdOf(r)).model,
  ).length
  modal(
    'Automatische Zuordnung',
    backToSettings() +
      '<div class="prefs">' +
      group(
        'Kategorien lernen',
        switchLine(
          'enableModel',
          {
            symbol: 'spark',
            title: 'Aus deinen Korrekturen lernen',
            hint: 'Piepen ordnet dann auch neue Händler selbst ein',
          },
          enabled,
        ),
        enabled && open
          ? pageLine(
              'reviewModel',
              {
                symbol: 'check',
                title: 'Kategorien prüfen',
                hint: 'Jede Antwort hilft beim Lernen',
              },
              open,
              'prefBadge',
            )
          : '',
      ) +
      (enabled
        ? group(
            'Stand',
            learningProgress(),
            factLine(
              { title: 'Selbst eingeordnet' },
              answered(plural(classified, 'Buchung', 'Buchungen')),
            ),
          )
        : '') +
      '</div>',
  )
  $('#enableModel').onchange = ({ target: { checked } }) =>
    inTurn(() => {
      app.data.mlEnabled = checked
      if (!checked) {
        delete app.data.mlStats
        for (const r of app.data.rows) delete r.ml
      }
      return save(checked ? 'Lernen eingeschaltet' : 'Lernen ausgeschaltet', () => {
        modelSettings()
        $('#enableModel').focus()
      })
    })
}

// Where the settings were left for one of their pages.
let left = 0
// What only the server or the browser can say follows a moment later. Until then a line shows the
// last answer, so nothing moves on the way back from a page.
const answers = { access: '', notifications: '', backup: '' }
async function showAnswer(name, ask, line = '[data-act=' + name + ']') {
  try {
    answers[name] = await ask()
  } catch {
    return
  }
  const value = dialog.querySelector('.prefs ' + line + ' .prefValue')
  if (value) value.textContent = answers[name]
}

// A choice is saved at once and the window stays as it is. If that fails, the window is drawn
// again with what is really set.
function choose({ id, value, checked }) {
  if (id === 'theme') return setTheme(value)
  inTurn(() => {
    if (id === 'availableUntil') app.data.availableUntil = value
    else if (checked) app.data.showNotices = true
    else delete app.data.showNotices
    const notices = checked ? 'Bankhinweise werden angezeigt' : 'Bankhinweise ausgeblendet'
    return save(
      id === 'availableUntil' ? 'Zeitraum gespeichert' : notices,
      (failed) => failed && settings(),
    )
  })
}

export function settings() {
  const top = dialog.open ? left : 0
  const open = openReviews()
  modal(
    'Einstellungen',
    '<div class="prefs">' +
      group(
        'Anzeige',
        choiceLine(
          'theme',
          { symbol: 'moon', title: 'Farbschema' },
          { auto: 'Wie das Gerät', light: 'Hell', dark: 'Dunkel' },
          app.theme,
        ),
        choiceLine(
          'availableUntil',
          { symbol: 'calendar', title: 'Verfügbar bis', hint: 'Für Übersicht & Analysen' },
          { salary: 'zum Gehalt', month: 'Monatsende' },
          app.data.availableUntil || 'salary',
        ),
      ) +
      group(
        'Buchungen',
        open
          ? pageLine(
              'reviewModel',
              {
                symbol: 'check',
                title: 'Noch zu prüfen',
                hint: 'Buchungen ohne sichere Kategorie',
              },
              open,
              'prefBadge',
            )
          : '',
        pageLine('prefCategories', { symbol: 'tag', title: 'Kategorien' }),
        pageLine('manageShops', { symbol: 'shop', title: 'Händler' }),
        pageLine(
          'modelPrefs',
          {
            symbol: 'spark',
            title: 'Automatische Zuordnung',
            hint: 'Lernt aus deinen Korrekturen',
          },
          app.data.mlEnabled === false ? 'Aus' : 'An',
        ),
        pageLine('ownerSettings', {
          symbol: 'person',
          title: 'Kontoinhaber',
          hint: 'So erkennt Piepen eigene Umbuchungen',
        }),
        // Such as the notice that a new account statement is there.
        switchLine(
          'bankNotices',
          { symbol: 'list', title: 'Bankhinweise zeigen', hint: 'Meldungen ohne Betrag' },
          app.data.showNotices,
        ),
      ) +
      group(
        'Konten & Bank',
        pageLine(
          'goto-accounts',
          { symbol: 'accounts', title: 'Konten' },
          openAccounts(app.data).length,
        ),
        pageLine(
          'bankSettings',
          { symbol: 'sync', title: 'Bankabruf' },
          app.bankReady ? syncIntervals[app.syncInterval] : '',
        ),
      ) +
      group(
        'Sicherheit & Daten',
        app.managed
          ? pageLine('access', { symbol: 'key', title: 'Anmeldung & Geräte' }, answers.access) +
              pageLine(
                'notifications',
                { symbol: 'bell', title: 'Benachrichtigungen' },
                answers.notifications,
              )
          : '',
        pageLine('dataPrefs', { symbol: 'download', title: 'Daten & Backup' }),
      ) +
      (app.managed
        ? btn('lock', icon('logout') + 'Auf diesem Gerät abmelden', 'sessionAction')
        : '') +
      '<p class="appVersion">Version ' +
      version +
      '</p></div>',
  )
  dialog.scrollTop = top
  // The way back from a page leads to the same place.
  const remember = () => {
    left = dialog.scrollTop
  }
  const form = $('dialog form')
  form.onclick = remember
  form.onchange = ({ target }) => {
    remember()
    choose(target)
  }
  if (!app.managed) return
  showAnswer('access', async () => (await api('devices')).devices.length + ' angemeldet')
  showAnswer('notifications', async () =>
    pushSupported() && (await pushSubscription()) ? 'An' : 'Aus',
  )
}

export function ownerSettings() {
  modal(
    'Kontoinhaber',
    backToSettings() +
      '<p>Daran erkennt Piepen Umbuchungen zwischen deinen Konten. Trenne mehrere Namen mit Komma.</p>' +
      field(
        'Namen der Kontoinhaber',
        'names',
        (app.data.ownerNames || []).join(', '),
        'maxlength="500"',
      ),
    (f) => {
      app.data.ownerNames = [
        ...new Set(
          f.names
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ]
      return save('Kontoinhaber gespeichert', settings)
    },
  )
}

export function dataSettings() {
  modal(
    'Daten & Backup',
    backToSettings() +
      (app.managed
        ? ''
        : '<p>' +
          (app.demo ? 'Du siehst Demodaten.' : 'Nur in diesem Browser gespeichert.') +
          '</p>') +
      '<div class="prefs">' +
      (app.managed
        ? group(
            'Backup',
            factLine({ symbol: 'calendar', title: 'Tägliches Backup' }, answered(answers.backup)),
            actionLine('backup', {
              symbol: 'download',
              title: 'Backup herunterladen',
              hint: 'benötigt zum Entschlüsseln den FM_KEY',
            }),
          )
        : '') +
      (app.demo
        ? ''
        : group(
            'Buchungen',
            pageLine('importPage', {
              symbol: 'upload',
              title: 'Buchungen importieren',
              hint: 'z. B. aus Finanzguru',
            }),
            actionLine('export', {
              symbol: 'list',
              title: 'Buchungen exportieren',
              hint: 'als CSV-Datei',
            }),
          )) +
      (app.managed && app.saved && app.version === 0
        ? group(
            'Ältere lokale Daten',
            pageLine('migrate', {
              title: 'Lokale Daten übernehmen',
              hint: 'In diesem Browser liegen noch Daten aus dem lokalen Betrieb',
            }),
          )
        : '') +
      (app.managed
        ? ''
        : group(
            'Mehrere Geräte',
            '<p>Anmeldung, Synchronisation und Benachrichtigungen gibt es im Serverbetrieb. Richte ihn mit node scripts/init.mjs ein.</p>',
          )) +
      (app.managed || app.demo ? '' : btn('reset', 'Lokale Daten löschen', 'sessionAction')) +
      '</div>',
  )
  if (!app.managed) return
  const daily = async () => {
    const { at } = await api('last-backup')
    return at ? clock(at) : 'noch keins'
  }
  showAnswer('backup', daily, 'div.prefRow')
}

const pushSupported = () =>
  'PushManager' in window && 'Notification' in window && !!navigator.serviceWorker

async function pushSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription()
}

export async function notificationSettings() {
  const supported = pushSupported()
  const active = supported && !!(await pushSubscription())
  modal(
    'Benachrichtigungen',
    backToSettings() +
      '<p>Piepen meldet sich bei höheren Vertragsabbuchungen, ungewöhnlichen Ausgaben und Bankfreigaben, die in den nächsten zwei Wochen enden.</p>' +
      (supported
        ? '<p>Auf diesem Gerät: <b>' +
          (active ? 'Eingeschaltet' : 'Ausgeschaltet') +
          '</b></p>' +
          (active
            ? btn('testpush', 'Test senden') + btn('unpush', 'Ausschalten', 'danger')
            : btn('push', icon('bell') + 'Einschalten', 'primary'))
        : '<p>Dieser Browser unterstützt keine Benachrichtigungen. Auf dem iPhone füge die App zuerst über Safari zum Home-Bildschirm hinzu und öffne sie dort.</p>'),
  )
}

export async function manageAccess() {
  const { devices } = await api('devices')
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : 'unbekannt')
  const seen = (d) =>
    d
      ? new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
      : 'unbekannt'
  modal(
    'Anmeldung & Geräte',
    backToSettings() +
      '<div class="prefPart"><h3>Passwort</h3><p>Beim Ändern werden alle anderen Geräte abgemeldet.</p>' +
      btn('setPassword', 'Passwort ändern') +
      '</div>' +
      '<div class="prefPart"><h3>Zwei-Faktor-App</h3><p>Aktiv. Neues Handy oder andere App? Richte sie hier neu ein; der bisherige Code gilt danach nicht mehr.</p>' +
      btn('totpSetup', 'Andere App einrichten') +
      '</div>' +
      '<div class="prefPart"><h3>Angemeldete Geräte</h3>' +
      devices
        .map((d, i) =>
          btn(
            'device-' + i,
            '<span>' +
              esc(d.device) +
              (d.current ? ' · dieses Gerät' : '') +
              '<small>Zuletzt aktiv: ' +
              seen(d.seen) +
              ' · ' +
              (d.remember ? 'Angemeldet bis ' + when(d.until) : 'Abmeldung um ' + seen(d.until)) +
              '</small></span><b>Abmelden</b>',
            'row acct',
          ),
        )
        .join('') +
      '</div>' +
      '<div class="prefPart"><h3>Gerät verloren?</h3><p>Melde es oben ab oder beende alle Anmeldungen, auch diese hier. War die Zwei-Faktor-App nur auf diesem Gerät, richte hier eine andere ein.</p>' +
      btn('lockAll', 'Überall abmelden', 'danger') +
      '</div>',
  )
  const back = backLink('access', 'Anmeldung & Geräte')
  $('[data-act=setPassword]').onclick = () =>
    modal(
      'Passwort ändern',
      back +
        field(
          'Bisheriges Passwort',
          'current',
          '',
          'type="password" required autocomplete="current-password"',
        ) +
        field(
          'Neues Passwort',
          'password',
          '',
          'type="password" required minlength="16" maxlength="400" autocomplete="new-password"',
        ) +
        field(
          'Neues Passwort wiederholen',
          'repeat',
          '',
          'type="password" required autocomplete="new-password"',
        ) +
        '<p>' +
        passwordHint +
        ' Ein Satz aus mehreren Wörtern mit einer Zahl und einem Satzzeichen ist leicht zu merken und schwer zu erraten.</p>',
      async (f) => {
        const problem = passwordProblem(f.password)
        if (problem) throw Error(problem)
        if (f.password !== f.repeat) throw Error('Die beiden Passwörter sind verschieden.')
        await api('set-password', { current: f.current, password: f.password })
        await manageAccess()
        notice('Passwort geändert · andere Geräte abgemeldet')
      },
      'Speichern',
    )
  // A new app needs the password, so an unlocked device alone cannot take over the second factor.
  $('[data-act=totpSetup]').onclick = () =>
    modal(
      'Andere App einrichten',
      back +
        '<p>Bestätige mit deinem Passwort.</p>' +
        field(
          'Passwort',
          'password',
          '',
          'type="password" required autocomplete="current-password"',
        ),
      async (f) => {
        const setup = await api('totp-setup', { password: f.password })
        modal(
          'Andere App einrichten',
          back + appGuide(setup) + codeField('Code aus der App'),
          async (g) => {
            await api('totp-enable', { code: g.code })
            await manageAccess()
            notice('Neue Zwei-Faktor-App aktiv')
          },
          'Bestätigen',
        )
      },
      'Weiter',
    )
  devices.forEach(
    (d, i) =>
      ($('[data-act=device-' + i + ']').onclick = () =>
        modal(
          'Gerät abmelden?',
          back +
            '<p>„' +
            esc(d.device) +
            '“' +
            (d.current
              ? ' ist dieses Gerät. Du wirst sofort abgemeldet.'
              : ' muss sich danach neu anmelden.') +
            '</p>',
          async () => {
            await api('remove-device', { id: d.id })
            if (d.current) return showLogin()
            await manageAccess()
            notice('Gerät abgemeldet')
          },
          'Abmelden',
        )),
  )
}

export async function changePush(action) {
  const message = await pushAction(action)
  await notificationSettings()
  notice(message)
}

async function pushAction(action) {
  if (!pushSupported())
    throw Error('Web Push nicht verfügbar. Auf dem iPhone bitte über den Home-Bildschirm starten.')
  if (action === 'push' && (await Notification.requestPermission()) !== 'granted')
    throw Error('Benachrichtigungen wurden nicht erlaubt.')
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (action === 'push') {
    const key = Uint8Array.from(atob(app.pushKey.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    )
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await api('subscribe', sub.toJSON())
    return 'Benachrichtigungen eingeschaltet'
  }
  if (!sub) throw Error('Bitte zuerst einschalten.')
  if (action === 'unpush') {
    await api('unsubscribe', { endpoint: sub.endpoint })
    await sub.unsubscribe()
    return 'Benachrichtigungen ausgeschaltet'
  }
  await api('test-push', { endpoint: sub.endpoint })
  return 'Test gesendet'
}

export async function backup() {
  const { name, content } = await api('backup')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))]),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  notice('Backup heruntergeladen · FM_KEY separat aufbewahren')
}
