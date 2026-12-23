import {
  correctionLimit,
  installClassifier,
  needsReview,
  trainClassifier,
  trainingStats,
} from '../../shared/classifier.mjs'
import { categoryInfo, historyRanges, modelThreshold } from '../../shared/engine.mjs'
import {
  $,
  backToSettings,
  btn,
  date,
  dialog,
  esc,
  field,
  icon,
  modal,
  notice,
  pick,
} from './dom.mjs'
import { render } from './render.mjs'
import { app, contractIdOf, storage } from './state.mjs'
import { api, loadBank, showLogin, totpSteps } from './sync.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'

const openReviews = () =>
  app.data.rows.filter((r) => needsReview(r, app.data, contractIdOf(r))).length
export function modelSettings(message = '') {
  const enabled = app.data.mlEnabled !== false
  const live = trainingStats(app.data),
    stats = app.data.mlStats || {},
    evaluation = stats.validation
  const count = openReviews()
  const classified = app.data.rows.filter(
    (r) => categoryInfo(r, app.data, contractIdOf(r)).model,
  ).length
  const metric = (label, value) =>
    '<div class="flex periodLine"><span>' + label + '</span><b>' + esc(value) + '</b></div>'
  const ready = live.categories >= 2 && live.merchants >= 6
  const status = !enabled
    ? 'Deaktiviert'
    : app.trainingStatus === 'running'
      ? 'Training läuft …'
      : app.trainingStatus === 'failed'
        ? 'Training fehlgeschlagen'
        : stats.ready
          ? 'Aktiv'
          : ready
            ? 'Bereit zum Trainieren'
            : 'Lernphase'
  const check = evaluation
    ? Math.round((100 * evaluation.hits) / evaluation.total) + ' %'
    : 'Noch keine Messung'
  const explanation = evaluation
    ? evaluation.hits +
      ' von ' +
      evaluation.total +
      ' Buchungen bei ' +
      evaluation.merchants +
      ' zurückgehaltenen Händlern richtig erkannt. Die Testhändler waren beim Training für diese Messung ausgeschlossen.'
    : 'Die Messung braucht Händler, die beim Testtraining nicht vorkommen.'
  const training = stats.trainedAt
    ? new Date(stats.trainedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
    : 'Noch nie'
  modal(
    'Automatische Zuordnung',
    backToSettings() +
      '<label class="check"><input type="checkbox" id="enableModel" ' +
      (enabled ? 'checked' : '') +
      '>Lokales Modell verwenden</label>' +
      '<div class="modelStats">' +
      metric('Status', status) +
      (enabled
        ? metric('Vom Modell zugeordnet', classified) +
          metric('Trefferquote bei neuen Händlern', check)
        : '') +
      '</div>' +
      (enabled
        ? (!ready
            ? '<p>Für den Start brauchst du mindestens sechs verschiedene Händler und zwei Kategorien. Öffne eine Buchung und bestätige oder ändere ihre Kategorie.</p>'
            : '') +
          '<p id="trainingMessage" aria-live="polite">' +
          esc(message) +
          '</p>' +
          (count
            ? btn(
                'reviewModel',
                count + (count === 1 ? ' Buchung prüfen' : ' Buchungen prüfen'),
                'primary',
              )
            : '<small>Keine offenen Buchungen zur Prüfung.</small>') +
          (!app.managed || !app.demo ? btn('trainModel', 'Jetzt trainieren') : '') +
          '<details><summary>Trainingsdetails</summary>' +
          metric('Verfügbare Beispiele', live.count) +
          metric('Verschiedene Händler', live.merchants || 0) +
          metric('Kategorien', live.categories || 0) +
          metric('Trainingsbuchungen', stats.ready ? stats.count : 0) +
          metric('Letztes Training', training) +
          metric('Neue Korrekturen', stats.pending || 0) +
          '<p>' +
          explanation +
          '</p></details>' +
          '<details><summary>Wie lernt Piepen?</summary><p>Bestätigte Kategorien und deine Händlerregeln liefern die Beispiele. Eigene Vorhersagen lernt das Modell erst nach Bestätigung. Ab einem Modellwert von ' +
          Math.round(modelThreshold * 100) +
          ' % übernimmt Piepen den Vorschlag. Der Wert ist keine garantierte Trefferquote.</p>' +
          '<p>Das Training läuft nach Bankimporten, nach ' +
          correctionLimit +
          ' Korrekturen und täglich ' +
          (app.managed ? 'auf deinem Server' : 'bei geöffneter App') +
          '. Piepen nutzt bis zu 4.000 Beispiele, höchstens acht pro Händler. Keine Daten gehen an externe KI-Dienste.</p></details>'
        : '<p>Deine Regeln und manuellen Kategorien bleiben erhalten.</p>'),
  )
  if ($('#trainingMessage') && !message) $('#trainingMessage').hidden = true
}

export async function trainNow() {
  const button = $('[data-act=trainModel]'),
    hint = $('#trainingMessage')
  button.disabled = true
  hint.hidden = false
  hint.textContent = 'Training läuft …'
  try {
    if (app.managed && !app.demo) {
      const response = await loadBank('train', { version: app.version })
      if (!response) throw Error('Bitte warte, bis das Speichern beendet ist.')
    } else {
      await new Promise((resolve) => setTimeout(resolve, 30))
      if (!button.isConnected || !dialog.open) return
      installClassifier(app.data, trainClassifier(app.data))
      if (!app.demo) localStorage.setItem(storage, JSON.stringify(app.data))
      render()
    }
    if (button.isConnected && dialog.open)
      modelSettings(
        app.data.mlStats?.ready
          ? 'Training abgeschlossen.'
          : 'Noch nicht genug bestätigte Beispiele.',
      )
  } catch (error) {
    hint.textContent = error.message
  } finally {
    button.disabled = false
  }
}

export function settings() {
  const row = (action, symbol, title, value = '') =>
    btn(
      action,
      icon(symbol) +
        '<span>' +
        title +
        '</span>' +
        (value ? '<b class="prefValue">' + value + '</b>' : '') +
        icon('right'),
      'prefRow',
    )
  const choice = (id, symbol, title, items, value) =>
    '<label class="prefRow prefPick">' +
    icon(symbol) +
    '<span>' +
    title +
    '</span>' +
    pick(id, items, value) +
    '</label>'
  const group = (title, content) =>
    '<div class="prefGroup"><h3>' + title + '</h3><div>' + content + '</div></div>'
  const open = openReviews()
  const learning = app.data.mlEnabled === false ? 'Aus' : open ? open + ' zu prüfen' : 'An'
  const security = app.managed
    ? row('access', 'key', 'Anmeldung & Geräte') +
      row('notifications', 'bell', 'Benachrichtigungen')
    : ''
  modal(
    'Einstellungen',
    '<div class="prefs">' +
      group(
        'Anzeige',
        choice(
          'theme',
          'moon',
          'Farbschema',
          { auto: 'Wie das Gerät', light: 'Hell', dark: 'Dunkel' },
          app.theme,
        ) +
          choice(
            'availableUntil',
            'calendar',
            'Verfügbar',
            { salary: 'Bis zum Gehalt', month: 'Bis Monatsende' },
            app.data.availableUntil || 'salary',
          ) +
          // Zero-amount messages such as an account statement notice.
          choice(
            'bankNotices',
            'list',
            'Bankhinweise',
            { '': 'Ausblenden', show: 'In Buchungen zeigen' },
            app.data.showNotices ? 'show' : '',
          ),
      ) +
      group(
        'Kategorien',
        row('prefCategories', 'tag', 'Kategorien') +
          row('manageShops', 'shop', 'Händler') +
          row('modelPrefs', 'analysis', 'Automatische Zuordnung', learning),
      ) +
      group(
        'Konten & Bank',
        row('ownerSettings', 'accounts', 'Eigene Namen') +
          row('goto-accounts', 'accounts', 'Konten', app.data.accounts.length) +
          row(
            'bankSettings',
            'sync',
            'Bankabruf',
            app.managed ? historyRanges[app.historyRange] : '',
          ),
      ) +
      group('Sicherheit & Daten', security + row('dataPrefs', 'download', 'Daten & Backup')) +
      (app.managed
        ? btn('lock', icon('logout') + 'Auf diesem Gerät abmelden', 'sessionAction')
        : '') +
      '</div>',
  )
}

export function dataSettings() {
  const status = app.managed
    ? 'Synchronisiert mit deinem Server · Version ' + app.version
    : app.demo
      ? 'Du siehst Demodaten.'
      : 'Nur in diesem Browser gespeichert.'
  const part = (title, text, button) =>
    '<div class="prefPart"><h3>' + title + '</h3><p>' + text + '</p>' + button + '</div>'
  modal(
    'Daten & Backup',
    backToSettings() +
      '<p>' +
      status +
      '</p>' +
      (app.managed
        ? part(
            'Backup',
            'Verschlüsselte Sicherung aller Daten. Zum Wiederherstellen brauchst du auch den FM_KEY aus deiner Serverkonfiguration.',
            btn('backup', icon('download') + 'Backup herunterladen'),
          )
        : part(
            'Mehrere Geräte',
            'Anmeldung, Synchronisation und Benachrichtigungen gibt es im Serverbetrieb. Richte ihn mit node scripts/init.mjs ein.',
            '',
          )) +
      (app.demo
        ? ''
        : part(
            'Buchungen exportieren',
            'Tabelle mit allen Buchungen, zum Beispiel für Excel.',
            btn('export', icon('download') + 'CSV herunterladen'),
          )) +
      (app.managed && app.saved && app.version === 0
        ? part(
            'Ältere lokale Daten',
            'In diesem Browser liegen noch Daten aus dem lokalen Betrieb.',
            btn('migrate', 'Lokale Daten übernehmen'),
          )
        : '') +
      (!app.managed && !app.demo
        ? part(
            'Daten löschen',
            'Entfernt alle Buchungen und Regeln aus diesem Browser.',
            btn('reset', 'Lokale Daten löschen', 'danger'),
          )
        : ''),
  )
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
      '<div class="prefPart"><h3>Gerät verloren?</h3><p>Melde es oben ab oder beende alle Anmeldungen, auch diese hier. War die Zwei-Faktor-App nur auf diesem Gerät, richte hier eine andere ein. Ohne Zugriff hilft das Zurücksetzen auf dem Server: <code>node scripts/reset-access.mjs</code></p>' +
      btn('lockAll', 'Überall abmelden', 'danger') +
      '</div>',
  )
  $('[data-act=setPassword]').onclick = () =>
    modal(
      'Passwort ändern',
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
          totpSteps(setup) +
            field(
              'Zwei-Faktor-Code',
              'code',
              '',
              'required inputmode="numeric" autocomplete="one-time-code" maxlength="7"',
            ),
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
  notice('Backup erstellt · FM_KEY separat aufbewahren')
}
