# Uni-Planer

Stundenplan (auch 14-tägig: gerade/ungerade KW), Aufgaben, Übungsblätter mit Punkten und Zulassung,
Prüfungen und Noten – mit Import aus Screenshots, als installierbare App für Windows und Android,
funktioniert offline und gleicht sich über ein Konto zwischen allen Geräten ab.

- **Web-App / Windows:** https://zpanda6985.github.io (in Edge oder Chrome „App installieren“)
- **Android:** `Uni-Planer.apk` (Vollbild-App, lädt die Web-App; Updates kommen automatisch)

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `index.html` | die ganze App (HTML, CSS, JS in einer Datei) |
| `sw.js` | Service Worker: offline-Cache, Updates beim nächsten Start |
| `manifest.webmanifest`, `icons/` | App-Name, Farben, Icons |
| `.well-known/assetlinks.json` | erlaubt der APK den Vollbildmodus ohne Adresszeile |
| `android/` | Android-Projekt (Trusted Web Activity) für die APK |
| `supabase/functions/import-screenshots/` | Server-Funktion: liest Screenshots mit Claude aus |
| `tools/` | Icon-Generator und lokaler Testserver |
| `claude-artifact/` | frühere Version, die als Claude-Artifact lief |

Daten: Supabase-Projekt „Uni-Planer“, Tabelle `public.items` (eine Zeile pro Fach/Aufgabe/Prüfung,
Row Level Security: jede:r sieht nur die eigenen Zeilen). Der Schlüssel in `index.html` ist der
öffentliche „publishable key“ und darf im Code stehen.

## Screenshot-Import

Die App verkleinert die Bilder auf dem Gerät und schickt sie an die Supabase-Funktion
`import-screenshots`. Die fragt Claude (`claude-opus-5-5`) und gibt Fächer, Termine, Abgaben und
Prüfungen zurück; die App zeigt alles zur Kontrolle, bevor etwas gespeichert wird.

- Nur für angemeldete Konten (die Funktion prüft das Anmelde-Token).
- Braucht das Secret `ANTHROPIC_API_KEY` im Supabase-Dashboard unter
  Edge Functions → Secrets. Der Schlüssel steht nirgends im Code.
- Optional `IMPORT_ALLOWED_EMAILS` (kommagetrennt), damit nur bestimmte Konten importieren dürfen.
- Neu ausrollen nach Änderungen: `supabase functions deploy import-screenshots`.

## Updates ausliefern

1. `index.html` ändern, `VERSION` hochzählen.
2. Bei Änderungen an `sw.js` oder Icons zusätzlich `CACHE` in `sw.js` hochzählen.
3. Committen und pushen – alle Geräte haben die neue Version beim nächsten Start mit Internet.

Die APK muss nur neu gebaut werden, wenn sich Name, Icon oder Adresse ändern
(`android/gradlew.bat assembleRelease`). Dafür werden `android/uniplaner.keystore` und
`android/keystore.properties` gebraucht – beide liegen nur lokal, bitte sicher aufbewahren.

## Lokal testen

```powershell
node tools/serve.mjs
```

Dann http://localhost:5173 öffnen.
