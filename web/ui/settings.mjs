import {
  correctionLimit,
  installClassifier,
  needsReview,
  trainClassifier,
  trainingStats,
} from '../../shared/classifier.mjs'
import { categoryInfo, modelThreshold } from '../../shared/engine.mjs'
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
import { api, loadBank, passkey } from './sync.mjs'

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
    'Intelligente Kategorisierung',
    backToSettings() +
      '<label class="check"><input type="checkbox" id="enableModel" ' +
      (enabled ? 'checked' : '') +
      '>Lokales Modell verwenden</label>' +
      '<div class="modelStats">' +
      metric('Status', status) +
      metric('Verfügbare Beispiele', live.count) +
      metric('Verschiedene Händler', live.merchants || 0) +
      metric('Kategorien', live.categories || 0) +
      metric('Trainingsbuchungen', stats.ready ? stats.count : 0) +
      metric('Vom Modell zugeordnet', classified) +
      metric('Letztes Training', training) +
      metric('Neue Korrekturen', stats.pending || 0) +
      '</div>' +
      (enabled
        ? '<div><h3>Trefferquote bei neuen Händlern</h3><strong>' +
          check +
          '</strong><p>' +
          explanation +
          '</p></div>' +
          (!ready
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
  const row = (action, symbol, title, hint = '') =>
    btn(
      action,
      icon(symbol) +
        '<span>' +
        title +
        (hint ? '<small>' + hint + '</small>' : '') +
        '</span>' +
        icon('right'),
      'prefRow',
    )
  const group = (title, content) =>
    '<div class="prefGroup"><h3>' + title + '</h3><div>' + content + '</div></div>'
  const picker = pick(
    'availableUntil',
    { salary: 'Bis zur Gehaltszahlung', month: 'Bis zum 1. des Monats' },
    app.data.availableUntil || 'salary',
  )
  const finance =
    '<label class="periodPref">Verfügbarer Betrag' +
    picker +
    '</label>' +
    row('prefCategories', 'list', 'Kategorien verwalten') +
    row('manageShops', 'list', 'Händler verwalten', 'Namen, Schreibweisen und Kategorien') +
    row('modelPrefs', 'Analysen', 'Intelligente Kategorisierung', 'Training und Buchungen prüfen')
  const appearance =
    '<label class="periodPref">Farbschema' +
    pick('theme', { auto: 'Wie das Gerät', light: 'Hell', dark: 'Dunkel' }, app.theme) +
    '</label>'
  const bank =
    row('goto-konten', 'Konten', 'Konten verwalten', 'Verbinden, sortieren und bearbeiten') +
    row('bankSettings', 'sync', 'Bankanbindung', 'Abrufzeitraum und historische Buchungen')
  const data =
    row(
      'devices',
      'shield',
      'Geräte & Sicherheit',
      app.managed ? 'Passkeys, Push und Backups' : 'Geräte verbinden',
    ) + (app.demo ? '' : row('export', 'download', 'Buchungen als CSV exportieren'))
  const session = app.managed
    ? btn('lock', icon('logout') + 'Abmelden', 'sessionAction')
    : app.demo
      ? ''
      : btn('reset', 'Lokale Daten löschen', 'sessionAction danger')
  modal(
    'Einstellungen',
    '<div class="prefs">' +
      group('Auswertung', finance) +
      group('Darstellung', appearance) +
      group('Konten & Banken', bank) +
      group('Daten & Sicherheit', data) +
      '<div class="flex prefFooter"><small>' +
      (app.demo ? 'Demodaten' : app.managed ? 'Synchronisiert' : 'Lokal gespeichert') +
      '</small>' +
      session +
      '</div></div>',
  )
}

export function devicePanel() {
  if (!app.managed)
    return '<section><h2>Geräte verbinden</h2><p>Lokaler Modus · Für Passkeys, Synchronisation und Benachrichtigungen den Server mit node scripts/init.mjs einrichten.</p></section>'
  return (
    '<section><h2>Geräte & Sicherheit</h2><p class="syncLine">SQLite · Synchronisiert · Version ' +
    app.version +
    '</p>' +
    '<div class="actions bank">' +
    btn('passkeys', 'Passkeys verwalten') +
    btn('backup', 'Backup herunterladen') +
    btn('lock', 'Abmelden') +
    btn('lockAll', 'Überall abmelden') +
    '</div>' +
    '<p>Benachrichtigungen bei höheren Vertragsabbuchungen und ungewöhnlichen Ausgaben. Auf dem iPhone die App zuerst über Safari zum Home-Bildschirm hinzufügen.</p>' +
    '<div class="actions bank">' +
    btn('push', 'Push aktivieren', 'primary') +
    btn('testpush', 'Push testen') +
    btn('unpush', 'Deaktivieren') +
    '</div>' +
    (app.saved && app.version === 0
      ? '<p>Auf diesem Gerät sind ältere lokale Daten vorhanden.</p>' +
        btn('migrate', 'Lokale Daten übernehmen')
      : '') +
    '</section>'
  )
}

export async function managePasskeys() {
  const { passkeys } = await api('passkeys')
  app.hasPasskey = passkeys.length > 0
  const title = (p, i) => p.name || 'Passkey ' + (i + 1)
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : 'unbekannt')
  modal(
    'Passkeys',
    btn('devices', icon('back') + 'Geräte & Sicherheit', 'link settingsBack') +
      btn('newPasskey', icon('plus') + 'Passkey hinzufügen', 'primary') +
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
      (passkeys.length ? '' : '<p>Noch kein Passkey gespeichert.</p>'),
  )
  $('[data-act=newPasskey]').onclick = () =>
    modal(
      'Passkey hinzufügen',
      field('Gerätename', 'name', '', 'required maxlength="60" placeholder="z. B. iPhone"'),
      async (f) => {
        await passkey(true, f.name)
        await managePasskeys()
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
            '“ kann sich danach nicht mehr anmelden. Alle anderen Geräte werden sofort abgemeldet. Die Anmeldung mit dem Zugangscode bleibt möglich.</p>',
          async () => {
            await api('remove-passkey', { id: p.id })
            await managePasskeys()
            notice('Passkey entfernt')
          },
          'Entfernen',
        )),
  )
}

export async function pushAction(action) {
  if (!('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker)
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
    notice('Benachrichtigungen aktiviert')
  } else if (!sub) throw Error('Bitte zuerst Push aktivieren.')
  else if (action === 'unpush') {
    await api('unsubscribe', { endpoint: sub.endpoint })
    await sub.unsubscribe()
    notice('Push deaktiviert')
  } else {
    await api('test-push', { endpoint: sub.endpoint })
    notice('Test gesendet')
  }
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
