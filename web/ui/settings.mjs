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
import { app, storage } from './state.mjs'
import { api, loadBank, passkey, showLogin } from './sync.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'

export function modelSettings(message = '') {
  const enabled = app.data.mlEnabled !== false
  const live = trainingStats(app.data),
    stats = app.data.mlStats || {},
    evaluation = stats.validation
  const count = app.data.rows.filter((r) => needsReview(r, app.data)).length
  const classified = app.data.rows.filter((r) => categoryInfo(r, app.data).model).length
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
      if (!response) throw Error('Bitte warte, bis die Synchronisierung beendet ist.')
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
  const open = app.data.rows.filter((r) => needsReview(r, app.data)).length
  const learning = app.data.mlEnabled === false ? 'Aus' : open ? open + ' zu prüfen' : 'An'
  const security = app.managed
    ? row('passkeys', 'key', 'Anmeldung & Geräte') +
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
          ),
      ) +
      group(
        'Kategorien',
        row('prefCategories', 'tag', 'Kategorien') +
          row('manageShops', 'shop', 'Händler') +
          row('modelPrefs', 'Analysen', 'Automatische Zuordnung', learning),
      ) +
      group(
        'Konten & Bank',
        row('ownerSettings', 'Konten', 'Eigene Namen') +
          row('goto-konten', 'Konten', 'Konten', app.data.accounts.length) +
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
            'Passkeys, Synchronisation und Benachrichtigungen gibt es im Serverbetrieb. Richte ihn mit node scripts/init.mjs ein.',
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
      '<p>Piepen meldet sich bei höheren Vertragsabbuchungen und ungewöhnlichen Ausgaben.</p>' +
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
  const [{ passkeys, codeLogin, password, totp }, { devices }] = await Promise.all([
    api('passkeys'),
    api('devices'),
  ])
  Object.assign(app, { hasPasskey: passkeys.length > 0, codeLogin, passwordSet: password, totp })
  const title = (p, i) => p.name || 'Passkey ' + (i + 1)
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : 'unbekannt')
  const seen = (d) =>
    d
      ? new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
      : 'unbekannt'
  const otherSignIn = password || passkeys.length > 0
  modal(
    'Anmeldung & Geräte',
    backToSettings() +
      '<div class="prefPart"><h3>Passwort</h3><p>' +
      (password
        ? 'Du meldest dich mit deinem Passwort an. Beim Ändern werden alle anderen Geräte abgemeldet.'
        : 'Lege ein Passwort fest, damit du den langen Zugangscode nicht mehr brauchst.') +
      '</p>' +
      btn(
        'setPassword',
        password ? 'Passwort ändern' : 'Passwort festlegen',
        password ? '' : 'primary',
      ) +
      '</div>' +
      '<div class="prefPart"><h3>Zwei-Faktor-App</h3><p>' +
      (!password
        ? 'Verfügbar, sobald ein Passwort festgelegt ist.'
        : totp
          ? 'Aktiv. Bei der Anmeldung brauchst du zusätzlich den Zwei-Faktor-Code aus deiner Authenticator-App.'
          : 'Zusätzlich zum Passwort ein 6-stelliger Code aus einer App wie Aegis, 2FAS oder Google Authenticator. Empfohlen, wenn Piepen aus dem Internet erreichbar ist.') +
      '</p>' +
      (password
        ? totp
          ? btn('totpOff', 'Abschalten', 'danger')
          : btn('totpSetup', 'Einrichten', 'primary')
        : '') +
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
      '<div class="prefPart"><h3>Zugangscode</h3>' +
      '<label class="check"><input type="checkbox" id="codeLogin" ' +
      (codeLogin ? 'checked' : '') +
      (otherSignIn ? '' : ' disabled') +
      '>Anmeldung mit Zugangscode erlauben</label>' +
      '<p>' +
      (otherSignIn
        ? 'Der Zugangscode ist FM_TOKEN aus der Serverkonfiguration. ' +
          (codeLogin
            ? totp
              ? '<b>Er umgeht die Zwei-Faktor-App.</b> Schalte ihn ab, sobald die Anmeldung mit Passwort und Zwei-Faktor-Code auf deinen Geräten klappt. '
              : 'Schalte ihn ab, sobald die Anmeldung mit Passwort auf deinen Geräten klappt. '
            : 'Er ist abgeschaltet. ') +
          'Hast du dein Passwort vergessen, ersetze FM_TOKEN in der Serverkonfiguration und starte den Server neu. Dann ist er wieder erlaubt.'
        : 'Abschalten ist möglich, sobald ein Passwort festgelegt ist.') +
      '</p></div>' +
      '<details class="prefPart passkeyPart"' +
      (passkeys.length ? ' open' : '') +
      '><summary><h3>Passkeys (optional)</h3>' +
      icon('down') +
      '</summary>' +
      passkeys
        .map((p, i) =>
          btn(
            'passkey-' + i,
            '<span>' +
              esc(title(p, i)) +
              '<small>Hinzugefügt: ' +
              when(p.created) +
              ' · Zuletzt verwendet: ' +
              when(p.lastUsed) +
              '</small></span><b>Entfernen</b>',
            'row acct',
          ),
        )
        .join('') +
      (passkeys.length ? '' : '<p>Ein Passkey meldet dieses Gerät ohne Passwort an.</p>') +
      btn('newPasskey', icon('plus') + 'Passkey hinzufügen') +
      '</details>' +
      '<div class="prefPart"><h3>Gerät verloren?</h3><p>Melde es oben ab oder beende alle Anmeldungen, auch diese hier.</p>' +
      btn('lockAll', 'Überall abmelden', 'danger') +
      '</div>',
  )
  $('#codeLogin').onchange = async (e) => {
    try {
      await api('code-login', { allowed: e.target.checked })
      notice(
        e.target.checked
          ? 'Anmeldung mit Zugangscode erlaubt'
          : 'Anmeldung mit Zugangscode abgeschaltet',
      )
    } catch (error) {
      notice(error.message)
    }
    await manageAccess()
  }
  $('[data-act=setPassword]').onclick = () =>
    modal(
      password ? 'Passwort ändern' : 'Passwort festlegen',
      (password
        ? field(
            'Bisheriges Passwort',
            'current',
            '',
            'type="password" required autocomplete="current-password"',
          )
        : '') +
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
        notice(password ? 'Passwort geändert · andere Geräte abgemeldet' : 'Passwort festgelegt')
      },
      'Speichern',
    )
  $('[data-act=totpSetup]')?.addEventListener('click', async () => {
    try {
      const { secret, uri, qr } = await api('totp-setup')
      modal(
        'Zwei-Faktor-App einrichten',
        // The server builds the SVG from the otpauth link only, so it holds no user text.
        '<ol class="totpSteps"><li>Scanne den QR-Code mit deiner Authenticator-App.<div class="totpQr">' +
          qr +
          '</div>Auf dem Handy selbst öffnet dieser Link die App direkt: <a href="' +
          esc(uri) +
          '">In der App öffnen</a></li><li>Oder gib den Schlüssel von Hand ein:<code class="totpSecret">' +
          esc(secret.match(/.{1,4}/g).join(' ')) +
          '</code></li><li>Gib zur Bestätigung den angezeigten Code ein.</li></ol>' +
          field(
            'Zwei-Faktor-Code',
            'code',
            '',
            'required inputmode="numeric" autocomplete="one-time-code" maxlength="7"',
          ),
        async (f) => {
          await api('totp-enable', { code: f.code })
          await manageAccess()
          notice('Zwei-Faktor-App aktiv')
        },
        'Bestätigen',
      )
    } catch (error) {
      notice(error.message)
    }
  })
  $('[data-act=totpOff]')?.addEventListener('click', () =>
    modal(
      'Zwei-Faktor-App abschalten?',
      '<p>Danach reicht dein Passwort für die Anmeldung.</p>' +
        field(
          'Passwort',
          'password',
          '',
          'type="password" required autocomplete="current-password"',
        ),
      async (f) => {
        await api('totp-disable', { password: f.password })
        await manageAccess()
        notice('Zwei-Faktor-App abgeschaltet')
      },
      'Abschalten',
    ),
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
  $('[data-act=newPasskey]').onclick = () =>
    modal(
      'Passkey hinzufügen',
      field('Gerätename', 'name', '', 'required maxlength="60" placeholder="z. B. iPhone"'),
      async (f) => {
        await passkey(true, f.name)
        await manageAccess()
        notice('Passkey gespeichert')
      },
      'Hinzufügen',
    )
  passkeys.forEach(
    (p, i) =>
      ($('[data-act=passkey-' + i + ']').onclick = () =>
        modal(
          'Passkey entfernen?',
          '<p>„' +
            esc(title(p, i)) +
            '“ kann sich danach nicht mehr mit diesem Passkey anmelden. Alle anderen Geräte werden sofort abgemeldet.</p>',
          async () => {
            await api('remove-passkey', { id: p.id })
            await manageAccess()
            notice('Passkey entfernt')
          },
          'Entfernen',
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
