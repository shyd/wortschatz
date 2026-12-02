# Wortschatz

Eine digitale Schatzkiste für den Grundschulunterricht. Lehrkräfte öffnen eine Kiste mit Motto, Kinder treten per QR-Code oder Beitrittscode bei. Der private Leitungslink gewährt Zugriff auf die Sammlung und Moderation.

## Lokal ausprobieren

Mit Node.js 22 LTS oder neuer im Projektordner starten.

```sh
npm ci
npm run demo
```

Dann http://localhost:3000 öffnen, eine Kiste erstellen und den Kinderlink in einem zweiten Browserfenster öffnen. Die lokale Vorschau verwendet die produktive Raumlogik in einer flüchtigen PostgreSQL-Datenbank (PGlite). Änderungen werden lokal per Abfrage übertragen. Beim Beenden der Vorschau verfallen ihre Kisten.

## Supabase und Vercel

1. In einem eigenen Supabase-Projekt die SQL-Dateien aus `supabase/migrations` in numerischer Reihenfolge als Migration ausführen. Die zweite Migration richtet mit pg_cron die stündliche Bereinigung ein.
2. In Supabase die Data API für das Schema `public` aktivieren. Das interne Schema `wortschatz` bleibt privat. In den Realtime-Einstellungen öffentliche Kanäle deaktivieren. Die App nutzt private Broadcast-Kanäle. [Supabase Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization)
3. Das Repository als Next.js-Projekt in Vercel importieren. `NEXT_PUBLIC_SUPABASE_URL` und `NEXT_PUBLIC_SUPABASE_ANON_KEY` auf Projekt-URL und öffentlichen anon-Schlüssel (JWT) setzen. Die App benötigt ausschließlich den öffentlichen Schlüssel. Für den lokalen Betrieb mit diesem Backend die Werte in `.env.local` eintragen und `npm run dev` starten.
4. In Vercel bauen und `wortschatz.rathje.io` als Domain hinzufügen. Beim DNS-Anbieter den von Vercel für das Projekt angezeigten Eintrag setzen.
5. Auf zwei Geräten eine Kiste öffnen, einen Beitrag einsenden und eine Schreibpause setzen. Zur Prüfung des echten Live-Kanals müssen beide Änderungen innerhalb einer Sekunde sichtbar werden. Auf dem Schul-iPad zusätzlich Kamera-Beitritt, Bildschirmtastatur, Autokorrektur, Ruhezustand und Bildschirmspiegelung prüfen.

## Daten und Rechte

Die Rollenprüfung findet in PostgreSQL statt. Kinder können nur die eigenen Beiträge lesen. Der Leitungslink enthält einen zufälligen Schlüssel im URL-Fragment. Der QR-Code enthält ausschließlich den Kinderlink. Safari merkt sich die Leitungslinks auf diesem Gerät. Bei gemeinsam genutzten Lehrkraft-iPads haben alle Personen mit demselben Browserprofil Zugriff auf dessen gespeicherte Links.

Die Datenbank speichert die Zugangsschlüssel gehasht. Broadcasts enthalten nur einen Änderungshinweis. Jeder Browser lädt danach seinen erlaubten Ausschnitt nach. Rundenkennung und Beitrags-ID schützen vor verspäteten oder wiederholten Einsendungen. Nach 90 Tagen Inaktivität ist die Kiste geschlossen. Der nächste stündliche Bereinigungslauf löscht ihre Daten. Reine Hintergrundaktualisierungen verlängern die Frist nicht.

## Prüfungen

```sh
npm test
npm run build
npx playwright install webkit chromium
# Bei laufender Vorschau in einem zweiten Terminal
npx playwright test --workers=1
```

Mit `WORTSCHATZ_TEST_URL` lässt sich der Browsertest auch gegen eine bereitgestellte Testinstanz ausführen. Er erstellt und löscht dafür eine eigene Schatzkiste.

Für die separate Laufzeitmessung gegen echtes Supabase die beiden öffentlichen Projektvariablen in der Umgebung setzen und `node tests/realtime.mjs` ausführen. Der Test verbindet 30 Kinder und eine Lehrkraft, sendet 30 Beiträge gleichzeitig und misst bis zum vollständigen, durch Broadcast ausgelösten Abruf der Lehrkraft. Anschließend löscht er die Testkiste.

## Schrift

Wortschatz verwendet Andika von SIL International unter der SIL Open Font License 1.1. Der [Lizenztext](public/licenses/Andika-OFL.txt) gilt für die Schriftdateien.
