# Tasky – made by phenta23

Tasks, Notizen und Daily Goals – als Windows-App mit Glas-Design.

## Installer weitergeben

`Tasky-Setup-1.13.3.exe` ist der fertige Installer. Einfach an Freunde schicken.
Beim Öffnen:
1. Willkommensseite (mit Credits)
2. Installationsordner wählen (Standard: `C:\Users\<Name>\AppData\Local\Programs\Tasky`)
3. Installieren → „Start Tasky now“ → Fertig

Es werden eine Desktop-Verknüpfung und ein Startmenü-Eintrag angelegt. Deinstallieren geht über
*Windows-Einstellungen → Apps* oder `Uninstall Tasky.exe` im Installationsordner.

> Windows SmartScreen zeigt beim ersten Öffnen evtl. „Der Computer wurde durch Windows geschützt“,
> weil der Installer nicht digital signiert ist. Dann auf **Weitere Informationen → Trotzdem ausführen** klicken.

## Selbst entwickeln

1. Node.js (LTS) installieren: https://nodejs.org
2. In diesem Ordner `npm install`
3. Starten: `npm start`

### Neuen Installer bauen (unter Windows)

```
npm run dist
```

Erzeugt `dist\Tasky-Setup-<version>.exe` (über electron-builder, mit denselben Seiten und Credits).
Alternativ kann `build\tasky-installer.nsi` direkt mit NSIS kompiliert werden.

## Supabase einrichten (Team-Kategorien)

1. Konto auf https://supabase.com → neues Projekt.
2. **SQL Editor → New query** → kompletten Inhalt von `supabase/schema.sql` einfügen → **Run**.
   (Auch nach Updates einfach erneut ausführen – das Skript ist wiederholbar.)
3. **Project Settings → API**: Project URL und **anon / publishable** Key kopieren.
4. In Tasky: **Settings → Account & Sync** → einfügen → **Connect**.

Alle Freunde tragen dieselbe URL und denselben Key ein.

## Google-Login einrichten (einmalig, ca. 15 Minuten)

Nur du als Entwickler musst das einmal machen – deine Freunde klicken danach nur noch auf
„Continue with Google“.

**A) Google Cloud**
1. https://console.cloud.google.com → neues Projekt „Tasky“.
2. **APIs & Services → OAuth consent screen**: App-Name „Tasky“, deine E-Mail, Typ *External*.
   Scopes: nur `email`, `profile`, `openid`.
3. Entweder unter **Test users** die Google-Adressen deiner Freunde eintragen
   oder die App auf **In production** stellen (bei nur diesen Basis-Scopes ist keine Prüfung durch Google nötig).
4. **Credentials → Create credentials → OAuth client ID** → Typ *Web application*.
   Bei **Authorized redirect URIs** eintragen:
   `https://<dein-projekt>.supabase.co/auth/v1/callback`
5. Client ID und Client Secret kopieren.

**B) Supabase**
1. **Authentication → Sign In / Providers → Google** aktivieren, Client ID und Secret einfügen, speichern.
2. **Authentication → URL Configuration → Redirect URLs** → hinzufügen:
   `http://127.0.0.1:47821/callback`

Fertig. In Tasky öffnet „Continue with Google“ den Browser, nach dem Login geht es automatisch zurück.

## Teilen

In einer Team-Kategorie auf **Share**:
- **Invite by email**: E-Mail des Freundes eintragen. Sobald er sich mit dieser E-Mail
  (z. B. über Google) bei Tasky anmeldet, sieht er die Kategorie automatisch.
- **Invite code**: alternativ den Code schicken → Freund klickt auf **Join with code**.

## Archiv

Gelöschte Kategorien landen 30 Tage im **Archive** (unten links) und können dort
wiederhergestellt werden. Danach werden sie endgültig gelöscht.
Team-Kategorien kann nur der Besitzer löschen und wiederherstellen; Mitglieder verlassen sie nur.

## Dateien

| Datei | Inhalt |
|---|---|
| `main.js` | Fenster, Autostart, Größe/Position, Google-Login |
| `preload.js` | Verbindung Fenster ↔ App |
| `renderer/` | Oberfläche (HTML, CSS, JavaScript) |
| `renderer/sync.js` | Synchronisierung mit Supabase |
| `supabase/schema.sql` | Datenbank-Tabellen und Zugriffsregeln |
| `build/` | Icon und Installer-Skript |
