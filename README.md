# Werkstatt-Planer

Persönlicher **SMART-Ziel- & Timeblocking-Planer** im „Arts and Crafts“-Stil als rein statische iPhone-Web-App (PWA).

- **100 % lokal & privat:** Kein Backend, kein Login, keine Server-Datenbank. Alle Daten liegen ausschließlich lokal auf deinem Gerät (IndexedDB) und lassen sich jederzeit per 1-Klick als JSON-Backup sichern.
- **Offline-fähig:** Dank Service Worker (`sw.js`) startet und funktioniert die App auch im Flugmodus.
- **Suchmaschinen-Ausschluss:** `<meta name="robots" content="noindex, nofollow">` ist fest hinterlegt.

---

## Deployment in 3 Schritten

Alle Pfade in der App sind zu 100 % relativ (`./...`). Es ist kein Build-Schritt erforderlich – du kannst den kompletten Ordner unverändert hochladen.

### Option A: Eigene HTTPS-Website (Subdomain oder Unterordner)
1. **Ordnerinhalt hochladen:** Lade alle Dateien und Unterordner (`index.html`, `manifest.json`, `sw.js`, `styles.css`, `js/`, `assets/`) per FTP/SFTP oder Web-Hosting-Panel in das gewünschte Verzeichnis deiner HTTPS-Domain (z. B. `https://deinedomain.de/planer/`).
2. **HTTPS prüfen:** Rufe die URL im Browser auf (Service Worker und Home-Screen-Installation erfordern HTTPS).
3. **Auf dem iPhone installieren:** Folge der kurzen Anleitung unten.

### Option B: GitHub Pages
1. **Repository anlegen & hochladen:** Erstelle ein GitHub-Repository und lade den gesamten Ordnerinhalt in den `main`-Branch hoch (z. B. direkt über die GitHub-Weboberfläche *Add file → Upload files*).
2. **GitHub Pages aktivieren:** Öffne im Repository *Settings → Pages*, wähle als Source **Deploy from a branch**, Branch **`main`** und Ordner **`/ (root)`**, dann **Save**.
3. **App öffnen:** Nach 1–2 Minuten ist die App unter `https://<dein-name>.github.io/<repo-name>/` per HTTPS erreichbar.

---

## Installation auf dem iPhone

1. Öffne die URL der App in **Safari** auf deinem iPhone.
2. Tippe unten in der Leiste auf das **Teilen-Symbol** (Quadrat mit Pfeil nach oben).
3. Wähle **„Zum Home-Bildschirm“** und bestätige rechts oben mit **„Hinzufügen“**.

Danach startet der Werkstatt-Planer direkt vom Home-Bildschirm im Vollbildmodus – inklusive Offline-Modus.

---

## Backup & eigene Grafiken

- **Regelmäßige Sicherung:** Unter **Bilanz → 1-Klick-JSON-Backup → Backup exportieren** kannst du jederzeit eine datierte `.json`-Datei über das iOS-Teilen-Menü in Apple „Dateien“ oder iCloud Drive ablegen und bei Bedarf wieder importieren.
- **Neustart ohne Demo-Daten:** Unter **Bilanz → Daten & Neustart → „Demo-Daten leeren / Komplett neu starten“** startest du mit einer leeren Werkstatt.
- **Eigene Grafiken:** Alle Dateien im Ordner `./assets/` können bei Bedarf 1:1 durch eigene Grafiken ersetzt werden. Fehlt eine Datei, greift automatisch ein passender SVG-Fallback.
