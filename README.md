# Piepen

Private Finanzübersicht für mehrere Euro-Konten und Kreditkarten. Die Demo zeigt fiktive Umsätze, eine Preisänderung und eine interne Kartenabrechnung. Neue Umsätze kommen über die Banksynchronisation.

## Einstellungen

Das Profilsymbol öffnet die Einstellungen. Unter **Auswertung** wählst du den Zeitraum für verfügbare Einnahmen und kannst Kategorien nach Namen suchen. Unter **Konten & Banken** verwaltest du Konten und den Abrufzeitraum. **Daten & Sicherheit** führt zu Passkeys, Push und Backups im Serverbetrieb sowie zum CSV-Export eigener Buchungen.

## Konten verwalten

Unter **Übersicht → Konten verwalten → Sortieren** kannst du Konten innerhalb ihrer Gruppe mit den Pfeilen verschieben. Speichere die Reihenfolge für alle Geräte.

Beim Entfernen eines Bankkontos löscht Piepen dessen Buchungen aus der Finanzübersicht und schließt es von weiteren Abrufen aus. Die Bankfreigabe bleibt bestehen. Unter **Vom Abruf ausgeschlossen** kannst du das Konto wieder aktivieren. Der nächste Abruf lädt die bei der Bank verfügbaren Daten neu.

Nach **Synchronisieren** zeigt Piepen die Zahl der erfolgreichen Abrufe im Verhältnis zu allen aktiven Konten. Abgelaufene Freigaben zählen als fehlgeschlagen. Ausgeschlossene Konten zählen nicht mit.

## Navigation

- **Übersicht** zeigt die verfügbaren Einnahmen und gruppiert tägliche Konten und Sparkonten. Tippe auf ein Konto oder auf „Alle Buchungen“ in einer Gruppe. Unter **Konten verwalten** findest du die Bankanbindung und die Geräteverwaltung. Das Profilsymbol öffnet die Einstellungen.
- **Buchungen** zeigt die Umsätze aller Konten mit Suche und Filtern.
- **Verträge** gruppiert Ausgaben und Einnahmen nach Turnus. Öffne erkannte Verträge zur Prüfung oder nutze den Kalender für die nächsten 90 Tage.
- **Analysen** enthält den Saldoverlauf, die Prognose und die Ausgabenkategorien. Die **Statistik** ist auch direkt auf der Übersicht erreichbar. Sie zeigt gebuchte Beträge pro Kalendermonat und weist interne Umbuchungen separat aus.

Öffne unter **Analysen → Ausgaben** ein Ringsegment oder eine Kategorie, um die zugehörigen Buchungen im gewählten Zeitraum zu sehen. **Filter zurücksetzen** öffnet die vollständige Liste.

## Start am PC

Node.js 24 und npm verwenden. Im Projektordner einmal `npm ci` ausführen. Für eine neue Installation legt `node init.mjs` die Datei .env an. Eine vorhandene .env wird nicht überschrieben. Anschließend `node server.mjs` starten und [Piepen](http://localhost:5173/) öffnen.

1. Bei der ersten Anmeldung ausschließlich den Wert hinter FM_TOKEN aus der lokalen .env eingeben. Den Code wie ein Passwort behandeln. FM_KEY ist der separate Schlüssel zum Entschlüsseln der Daten.
2. Unter **Konten verwalten → Geräte & Sicherheit → Passkey hinzufügen** die Gerätebestätigung durchführen. Passkeys sind an den Host gebunden. Wer später zu einer eigenen Domain wechselt, meldet sich dort zuerst per FM_TOKEN an und registriert einen Passkey für diese Domain.
3. Über **Konten verwalten → Bank verbinden** die erste Bank synchronisieren. Die Demo wird nicht synchronisiert.
4. Zum Abmelden **Einstellungen → Abmelden** wählen. Anmeldesitzungen werden über HTTP-only-Cookies verwaltet und enden spätestens nach zwölf Stunden oder bei einem Serverneustart.

`node --test` prüft die Funktionen mit temporären Daten und simulierten Diensten. `node build.mjs` erstellt die lokale Einzeldatei Piepen.html neu. Die Einzeldatei sowie der Server ohne Konfiguration verwenden unverschlüsselten lokalen Browserspeicher ohne Anmeldung, Synchronisation, Bankabruf oder Push.

## Docker Compose

Die .env im Projektordner vor dem Start anlegen. Ohne lokale Node-Installation kann bei einer neuen Installation aus dem Projektordner `docker run --rm -v "${PWD}:/app" -w /app node:24-bookworm-slim node init.mjs` verwendet werden. Danach folgende Befehle ausführen. Erst den lokalen Node-Server beenden, falls Port 5173 belegt ist.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Der Container verwendet das benannte Volume finanzdaten für /data. Die native Node-Version verwendet ./data. Beim Umzug ein Backup übertragen und den bisherigen FM_KEY behalten. Das Starten eines neuen Containers übernimmt keine vorhandene native Datenbank. Nur einen Server pro Datenbestand betreiben. Der HTTP-Port ist am Host ausschließlich an die Loopback-Adresse gebunden. Für ein Update erneut mit --build starten. Keine privaten Daten in das Image kopieren.

## iPhone und HTTPS

Für die Installation auf einem anderen Gerät braucht Piepen eine vom Gerät erreichbare HTTPS-Adresse. localhost auf dem iPhone zeigt auf das iPhone selbst. Einen eigenen HTTPS-Reverse-Proxy mit unverändertem Host-Header verwenden oder den optionalen Caddy-Dienst starten. Für Caddy eine eigene Domain mit DNS zum Server, erreichbaren Ports 80 und 443 und eine bewusst eingerichtete öffentliche Freigabe verwenden. Bei privater Nutzung kann stattdessen ein eigener HTTPS-Zugang im privaten Netz dienen.

1. In .env FM_ORIGIN auf die vollständige Basisadresse wie `https://finanzen.example.org` setzen, ohne abschließenden Schrägstrich. FM_CONTACT durch eine eigene Kontaktadresse im Format `mailto:ich@example.org` ersetzen.
2. Bei Verwendung von Caddy mit `docker compose -f compose.yaml -f compose.https.yaml up -d --build` starten. Ein externer Proxy benötigt nur die erste Compose-Datei. Niemals das Projektverzeichnis als statische Website ausliefern oder Callback-Parameter protokollieren.
3. In Safari über **Teilen → Zum Home-Bildschirm** installieren. Die installierte App öffnen, anmelden und einen Passkey hinzufügen. iOS entscheidet, ob Face ID, Touch ID oder der Gerätecode verwendet wird. Piepen erhält keine biometrischen Daten.
4. Unter **Konten verwalten → Geräte & Sicherheit → Push aktivieren** zustimmen und **Push testen** wählen. [WebKit dokumentiert Web Push für Home-Bildschirm-Web-Apps ab iOS 16.4](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/). Die App benötigt eine Serververbindung für Datenzugriff und Anmeldung. Der Service Worker speichert nur statische App-Dateien.

## Synchronisation und Benachrichtigungen

Ein privater Benutzer mit mehreren Geräten. SQLite speichert den gemeinsamen Finanzstand, die Bankdaten, Passkeys und Push-Abos in getrennten verschlüsselten Datensätzen. Die Serverversion speichert neue Finanzdaten nicht im localStorage. Ältere lokale Kopien bleiben am ursprünglichen Browser und der ursprünglichen Adresse erhalten. Bei einem leeren Server kann die App lokale Daten unter Konten übernehmen, wenn sie im selben Browser unter derselben Adresse verfügbar sind. Der Wechsel zwischen 127.0.0.1 und localhost wechselt den Browserspeicher.

Änderungen werden sofort gespeichert. Aktive Geräte prüfen alle 15 Sekunden und bei Rückkehr zur App auf neue Versionen. Während der Bearbeitung bleibt das Formular unverändert. Bei einem Konflikt gewinnt der zuerst gespeicherte Stand. Die App lädt diesen Stand neu und die abgewiesene Änderung muss erneut eingegeben werden.

Push meldet neue höhere Vertragsabbuchungen sowie auffällige Einzelausgaben der letzten sieben Tage. Ab drei früheren Zahlungen an denselben Partner in 90 Tagen gilt das Dreifache des Medianbetrags mit einer Untergrenze von 50 €. Sonst gilt 300 €. Umbuchungen und Vertragszahlungen sind vom Ausreißertest ausgenommen. Der erste Datenbestand löst keine Hinweise aus. Nachrichten enthalten keine Händlernamen oder Beträge. Push-Abos bleiben nach dem Abmelden erhalten. Vor Geräteweitergabe Push deaktivieren und abmelden.

## Verschlüsselte Backups

SQLite-Datei und Backups liegen unter data bzw. /data. Die Anwendung verschlüsselt die Nutzdaten mit AES-256-GCM. Schlüssel für die Datensätze und das Backup werden getrennt aus FM_KEY abgeleitet. .env, private PEM-Dateien und FM_KEY vertraulich behandeln. **Ohne den ursprünglichen FM_KEY ist keine Wiederherstellung möglich.**

- Der Server prüft beim Start sowie stündlich, ob für den aktuellen UTC-Tag bereits eine Sicherung vorliegt. Ab dem ersten eigenen Datenbestand bleiben 30 automatische Tagessicherungen unter backups erhalten.
- **Konten verwalten → Backup herunterladen** erstellt zusätzlich eine manuelle .fmb-Datei. Manuelle Sicherungen bleiben auch auf dem Server, bis sie separat entfernt werden. Regelmäßig eine Kopie außerhalb des Servers aufbewahren. FM_KEY getrennt davon sichern.
- Das Backup enthält auch Bankverbindungen, Passkey-Registrierungen und Push-Abos. Die .env, Bank-PEM und laufende Browseranmeldungen sind nicht enthalten. Abgelaufene Bankfreigaben müssen erneuert werden.
- Native Wiederherstellung mit dem ursprünglichen FM_KEY in .env und `node restore.mjs sicherung.fmb wiederhergestellt`. Nur ein leeres Ziel verwenden. Nach erfolgreicher Prüfung den Server stoppen, FM_DATA in .env auf den neuen Ordner setzen und den Server starten.
- Für Docker in einem **neuen Compose-Projekt mit leerem Volume** und dem ursprünglichen FM_KEY die Sicherung unter secrets/sicherung.fmb ablegen. Dann `docker compose build`, `docker compose run --rm piepen node restore.mjs /run/secrets/sicherung.fmb /data` und `docker compose up -d` ausführen. Vor dem Wechsel das bisherige Volume aufbewahren.

## Enable Banking einrichten

1. Im [Control Panel](https://enablebanking.com/cp/) eine eigene Anwendung registrieren. Die bestehende Actual-Budget-Konfiguration unverändert lassen. Für Tests Sandbox wählen. Für private Echtdaten die eigenen Konten gemäß den [Nutzungsbedingungen](https://enablebanking.com/terms/) als Linked Accounts freischalten. Für weitere Nutzer jeweils eigene Anwendungen und Schlüssel verwenden.
2. Als Redirect URL für den lokalen PC `http://localhost:5173/callback` eintragen, sofern vom Anbieter akzeptiert. Alternativ eine eigene HTTPS-Adresse mit dem Pfad /callback konfigurieren. Die Adresse muss vom Gerät aus erreichbar sein und exakt mit der Serverkonfiguration übereinstimmen.
3. Den privaten RSA-Schlüssel als PEM außerhalb des Projekts ablegen. Im Projektordner `node setup.mjs` ausführen. Application ID, Dateipfad und optional die HTTPS-Basisadresse eingeben. Der Assistent erstellt eine neue .env mit EB_APP_ID, EB_KEY_FILE, FM_ORIGIN, FM_TOKEN und FM_KEY. Bestehende Dateien werden nicht überschrieben. FM_TOKEN ist ein zufälliger Zugangscode für das eigene Gerät. FM_KEY schützt den Serverdatenbestand. Beide getrennt von öffentlichen Dateien und zusammen mit dem privaten Schlüssel sicher aufbewahren. Keinen dieser Werte in Issues oder Chats posten.
4. Den bisherigen Server beenden und `node server.mjs` erneut starten. In **Konten verwalten → Bankdienst entsperren** den FM_TOKEN aus der lokalen .env eingeben. Dann **Bank verbinden**, Land und Bank wählen und den Kontozugriff freigeben. Der Server verwendet nur die [Kontoinformations-API](https://enablebanking.com/docs/api/reference/). PIN und TAN gehören ausschließlich in den Freigabeprozess der Bank.
5. Die Bank legt verfügbare Konten, Historie, Limits und Gültigkeit fest. Der erste Abruf fragt standardmäßig ein Jahr ab. Folgeabrufe beginnen mit 14 Tagen Überlappung. Nur gebuchte Euro-Umsätze werden übernommen. Pro Konto hat ein gebuchter Saldo Vorrang. „Ersatzsaldo“ kennzeichnet einen erwarteten oder verfügbaren Saldo, der beispielsweise Kreditrahmen oder Vormerkungen enthalten kann. Vor der Nutzung mit der Bank vergleichen.
6. Solange der Prozess läuft, prüft er alle 15 Minuten, ob acht Stunden seit dem letzten Abrufversuch vergangen sind. Neustarts holen fällige Abrufe nach. **Synchronisieren** startet eine zusätzliche Abfrage. Status und Fehler stehen unter Konten. Nach Ablauf erneut verbinden. **Trennen** beendet die gewählte Sitzung und entfernt die Abrufdaten der Verbindung. Bereits übernommene Buchungen bleiben im gemeinsamen Finanzstand erhalten.

## CSV-Export

Unter **Einstellungen** lassen sich bestehende Umsätze als CSV mit Kontospalte exportieren. Frühere lokale Konten und Buchungen bleiben erhalten. Kategorien und Vertragszuordnungen lassen sich weiterhin bearbeiten.

## Bankhistorie

Unter **Einstellungen → Bankanbindung** stehen 90 Tage, 180 Tage sowie 1, 2, 3 und 5 Kalenderjahre zur Auswahl. **Als Standard speichern** legt den Erstabruf neuer Konten für die gesamte Installation fest. Die Einstellung ist auch vor der ersten Bankverbindung verfügbar und wird verschlüsselt in SQLite gesichert.

Für ein bestehendes Konto den Zeitraum und das Konto wählen und **Historische Buchungen nachladen** drücken. Die einmalige Abfrage läuft vom gewählten Startdatum bis heute, ohne den Standard zu ändern. Piepen führt die gelieferten Seiten nach Buchungskennung zusammen und zeigt die Anzahl neuer Buchungen sowie das älteste gespeicherte Buchungsdatum. Bei einem kürzeren Zeitraum bleiben ältere Daten erhalten. Banken können die verfügbare Historie und die Anzahl der Abrufe begrenzen. Auch ein erfolgreicher Abruf garantiert keine vollständige Historie.

## Analyse

Unter **Buchungen → Kategorien** lassen sich Haupt- und Unterkategorien mit Farbe und Symbol anlegen. Gelernte Regeln gelten auch rückwirkend für automatisch kategorisierte Buchungen. Der Filter einer Hauptkategorie umfasst ihre Unterkategorien.

Unter **Konten** gibt es Girokonto und Sparkonto. Bestehende Tagesgeldkonten werden als Sparkonto geführt, alle übrigen Konten einschließlich Kreditkarten als Girokonto. Namen und Salden bleiben erhalten.

Unter **Analysen → Prognose** kannst du das Gesamtvermögen oder ein einzelnes Konto für 30, 60 oder 90 Tage prüfen. Piepen zeigt den niedrigsten erwarteten Stand und meldet, wann der Saldo unter null fällt. Künftige interne Umbuchungen sind nicht eingeplant.

### Verfügbare Einnahmen

Unter **Einstellungen → Verfügbare Einnahmen** bestimmst du den Zeitraum. **Bis zum 1. des Monats** beginnt am ersten Kalendertag des aktuellen Monats. **Bis zur Gehaltszahlung** beginnt am Tag des letzten gebuchten Gehaltseingangs und reicht bis zum Tag vor dem nächsten erwarteten Gehalt. Ohne erkannte Serie schätzt Piepen den nächsten Termin einen Monat nach dem Eingang. Fehlt der Eingang am erwarteten Termin, zeigt Piepen „Gehalt ausstehend“. Der Zeitraum wechselt erst mit der Buchung.

Die Statistik zählt gebuchte und erwartete Einnahmen im Zeitraum zusammen und zieht gebuchte Ausgaben, erwartete Abbuchungen und geschätzte Alltagsausgaben ab. **Erwartete Zahlungen** listet die erkannten und manuell geplanten Vertragstermine mit Betrag und Datum auf. Heute fällige, noch offene Zahlungen zählen mit. Die Alltagsschätzung beginnt morgen. Bei der Gehaltseinstellung gehört das nächste Gehalt bereits zum Folgezeitraum. Interne Umbuchungen und frühere Guthaben bleiben außen vor. Der separate Monatssaldo zeigt nur gebuchte Umsätze des Kalendermonats.

### Verträge

Unter **Verträge → Vertrag hinzufügen** lassen sich Ausgaben und Einnahmen auch ohne bisherige Buchung planen. Wähle Konto, Zahlungspartner, Betrag, ersten Termin und Intervall. Für eine Gehaltszahlung wähle **Einnahme** und die Vertragskategorie **Gehalt**. Sie erzeugt keine Umsätze und verändert den aktuellen Saldo nicht.

Piepen gruppiert nach normalisiertem Partnernamen, Konto und Zahlungsrichtung. Verwende den Partnernamen aus der Bankbuchung und bei Bedarf einen separaten Anzeigenamen. Pro Kombination gibt es eine Serie. Bereits bis zu vier Tage früher gebuchte Zahlungen überspringen den anstehenden manuellen Termin. Ein Vertrag lässt sich durch Antippen bearbeiten. Bei erkannten Serien bleiben Zahlungspartner, Richtung und Konto an die Buchungen gebunden. Der Anzeigename, die Vertragskategorie, das Intervall, der Tag und der Planbetrag lassen sich anpassen. Manuell angelegte Verträge können auch wieder gelöscht werden.

**Vertragsende** ist der letzte Tag, an dem Piepen eine Zahlung einplant. Trage beim Bearbeiten eines Vertrags ein vergangenes oder zukünftiges Datum ein und speichere. Unter **Verträge → Gekündigt** findest du alle Verträge mit Enddatum. Serien ohne weitere Termine bleiben unter **Keine weiteren Zahlungen** bearbeitbar. Mit **Kündigung zurücknehmen** und **Speichern** entfernst du das Enddatum. Die Einstellung ändert nur die Planung in Piepen. Die Buchungshistorie bleibt erhalten.

### Tagesprognose

Die Seite Analysen zeigt neben dem Verlauf den gesamten gewählten Zukunftszeitraum. Unter **Analysen → Prognose** kannst du mit dem Finger oder der Maus über das Diagramm fahren. Mit der Tastatur funktionieren Pfeiltasten, Pos1 und Ende. Der Zahlungskalender zeigt wochenweise den Tagesendsaldo. Öffne einen Tag für die Einzelposten. Rot und Grün markieren regelmäßige Ausgaben und Einnahmen, der violette Ring den niedrigsten Tagesstand. Zahlungen am selben Tag werden im Diagramm saldiert.

- **Fixkosten** berücksichtigt nur regelmäßige Ein- und Auszahlungen am erwarteten Termin.
- **Realistisch** ergänzt die geschätzten Alltagsausgaben je Kategorie. Diese Ansicht gilt auch für die Analysen und den freien Betrag bis zum Gehalt.
- **Vorsichtig** erhöht die Alltagsschätzung je nach Schwankung der Wochenbeträge um 15 bis 60 Prozent. Bei kurzer Historie oder fehlendem Vergleichswert gelten 45 Prozent. Die Schattierung zeigt die Spanne zwischen entsprechend niedrigeren und höheren Alltagsausgaben. Sie gibt keine Eintrittswahrscheinlichkeit an.

Piepen nutzt bis zu 90 Tage Buchungen. Nach sechs Wochen erhalten neuere Ausgaben mehr Gewicht (Halbwertszeit 45 Tage). Vier ähnliche Einkaufstermine einer Kategorie im Abstand von sieben oder 14 Tagen können einen eigenen Rhythmus ergeben. Bei mindestens vier Einkaufstagen und vier Wochen Historie fließen sonst Wochentage ein. Mit mindestens drei Gehaltseingängen und acht Wochen Historie kann zusätzlich die Woche nach dem Gehalt berücksichtigt werden. Bei wenig Daten bleibt die Schätzung gleichmäßig. Einmalige Ausgaben können trotz Begrenzung der Wochenwerte die Prognose verzerren.

### Prognosevergleich

Der laufende Server hält pro Berliner Kalendertag die letzte realistische Gesamtprognose für 1, 7, 30, 60 und 90 Tage fest. Er prüft dies stündlich und aktualisiert den heutigen Eintrag beim Speichern. Das Archiv gehört zu den verschlüsselten Finanzdaten und deren Backups. Es umfasst heute und bis zu 90 vergangene Tage. Bei geänderter Kontenzusammensetzung beginnt der Vergleich neu. Im lokalen Einzeldateimodus entstehen Einträge nur beim Speichern. Die Demo speichert keine Historie.

Unter **Analysen → Prognose → Prognosevergleich** stehen die damaligen Schätzungen dem aktuell bekannten Gesamtsaldo gegenüber. Noch ausstehende Buchungen können die Differenz im Tagesverlauf ändern. Ab 21 abgeschlossenen Tagesvergleichen korrigiert Piepen wiederholte Abweichungen je Kategorie um höchstens 20 Prozent. Mindestens zwei eindeutige Terminvergleiche können den geschätzten Abbuchungstag um bis zu vier Tage verschieben. Ein manuell gewählter Tag hat Vorrang.

Unter **Analysen → Prognose → Prognosevergleich → Rückrechnung** zeigt Piepen Ausgaben ohne konkrete Kategorie und vergleicht den heutigen Gesamtsaldo mit einer rückgerechneten 30-Tage-Prognose. Dafür werden nur frühere Umsätze mit den heutigen Regeln ausgewertet. Der Startsaldo wird aus dem aktuellen Gesamtsaldo und den Buchungen rekonstruiert. Die Trefferzahl prüft Zahlungspartner, Konto, Richtung und Termin mit vier Tagen Toleranz. Betragsabweichungen wirken sich auf den Saldo aus. Zwei ähnliche Einkäufe im Abstand eines Monats reichen bei Lebensmitteln, Shopping, Gastronomie und Mobilität ohne Abo-Hinweis nicht mehr zur automatischen Vertragserkennung.

- Kategorien basieren auf Name und Verwendungszweck. Piepen erkennt zum Beispiel „Imbiss“ als Essen & Trinken, „Baeckerei“ als Lebensmittel und „Friseure“ als Körperpflege. Die Regeln gelten auch für vorhandene Buchungen mit automatischer Zuordnung. Beim Bearbeiten einer Kategorie lernt die App standardmäßig den normalisierten Partnernamen über Konten hinweg. Für eine Ausnahme das Häkchen entfernen. Eine explizite Buchungskategorie hat Vorrang.
- Interne Umbuchungen benötigen unterschiedlich zugeordnete Konten, entgegengesetzte identische Beträge, höchstens vier Tage Abstand und einen Hinweis wie Gegen-IBAN, Buchungstext oder gleichen Namen am selben Tag. Fehlt ein eindeutiger Hinweis, erscheint unter **Buchungen** ein Vorschlag zur Prüfung. Die App paart jede Seite höchstens einmal. Unter Buchungen kann die Zuordnung ausgeschlossen oder die Kategorie Umbuchung gewählt werden.
- Pro Partner, Konto und Richtung erkennt die App Serien im Abstand von 1, 2, 3, 6 oder 12 Monaten mit vier Tagen Toleranz. Betragsabweichungen über 15 Prozent benötigen drei regelmäßige Termine oder eine manuelle Zuordnung. Erhöhungen sind Hinweise auf höhere Abbuchungen und können auch durch variable Kosten entstehen.
- Unter **Verträge** lassen sich Serien bestätigen, ablehnen und bearbeiten. Unregelmäßige Vorschläge werden erst nach Bestätigung eingeplant. Die Prognose verwendet den letzten Betrag oder den eingetragenen Planbetrag. Ein optionaler Fälligkeitstag ändert nur die Planung. Erhöhungen ab einem Cent beziehen sich weiterhin auf die tatsächlichen Abbuchungen. Sonstige Ausgaben beziehen sich auf höchstens 90 Tage. Ab vier vollständigen Wochen werden außergewöhnliche Wochen auf das Doppelte des mittleren Wochenwerts begrenzt. Ist dieser null, werden dafür mindestens drei Wochen mit Ausgaben benötigt. Kurze Datenreihen können die Schätzung verzerren.
- „Verfügbare Einnahmen“ ist eine Schätzung über alle Konten. Die Deckung eines einzelnen Girokontos kann abweichen.

## Lizenz

Für Piepen ist noch keine Open-Source-Lizenz festgelegt.
