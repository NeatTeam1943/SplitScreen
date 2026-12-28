# Split Screen Display - React + TypeScript + Vite + Firebase

A 4-way split screen display application featuring team timers, birthday tracking, and live stream integration.

## Features

- **Top left:** FTC countdown (Mechanic Makers 17056)
- **Top right:** FRC countdown (NeatTeam 1943)
- **Bottom left:** next birthdays
- **Bottom right:** YouTube/Twitch live stream
- **Top bar:** sign in / switch user / sign out, full screen, and the admin panel for mentors

### Who sees what

| Visitor | Timers | Live stream | Birthdays | Admin panel |
| --- | --- | --- | --- | --- |
| Not signed in | yes | - | - | - |
| Signed in, not approved yet (`none`) | yes | - | - | - |
| Team member (`teammember`) | yes | yes | yes | - |
| Mentor (`mentor`) | yes | yes | yes | yes |

A mentor approves people in the admin panel under Users. Because the timers are public, keep private details out of event titles.

## Firebase Setup

### 1. Firebase Configuration

Your Firebase config is already set in `src/firebase/config.ts`. Make sure your Firebase project is created and configured.

### 2. Firestore Database Structure

Create the following collections in Firestore:

Mentors edit all of this in the admin panel; the structure is listed for reference.

#### Collection: `events` (publicly readable)
- **Document ID:** (auto-generated)
  ```json
  {
    "board": "frc",                      // "frc" or "ftc"
    "title": "District event",
    "date": "2027-03-01T07:00:00.000Z",  // ISO date string
    "holdHours": 2                       // optional: how long to stay on screen afterwards
  }
  ```

#### Collection: `users`
- **Document ID:** the Firebase Auth uid; created on first sign-in with role `none`
  ```json
  { "email": "a@example.com", "name": "Alice", "role": "none" }  // none, teammember or mentor
  ```

#### Collection: `settings`
- **Document ID:** `birthdays`
  ```json
  { "holdHours": 2 }  // how long birthdays stay on screen
  ```

#### Collection: `birthdays`
- **Document ID:** (auto-generated)
  ```json
  {
    "name": "John Doe",
    "date": "03-15"  // Format: MM-DD or YYYY-MM-DD
  }
  ```
  Example entries:
  ```json
  { "name": "Alice", "date": "01-15" }
  { "name": "Bob", "date": "03-20" }
  { "name": "Charlie", "date": "12-25" }
  ```

#### Collection: `stream`
- **Document ID:** `link`
  ```json
  {
    "link": "https://www.youtube.com/watch?v=VIDEO_ID"
  }
  ```
  Or for Twitch:
  ```json
  {
    "link": "https://www.twitch.tv/CHANNEL_NAME"
  }
  ```
  Leave empty or don't create the document to show live streams found by The Blue Alliance.

### 3. Enable Firestore

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project
3. Go to Firestore Database
4. Create the database in production mode and publish `firestore.rules` (see [Hosting & login](#hosting--login)); never use test mode, it makes birthdays and users public

#### Collection: `infoBoard` (approved people only)
- One document per content; `infoName` is `food` or `תורנים`
  ```json
  { "infoName": "food", "sheetLink": "https://docs.google.com/spreadsheets/d/SHEET_ID/edit?gid=0#gid=0" }
  ```

A mentor chooses in the admin panel, under InfoBoard, whether each one replaces the Birthdays or the Stream quadrant (stored in `settings/infoBoard`). That is possible once its sheet can be read; “Not shown” always works.

- **New link**: a mentor pastes it in the InfoBoard tab, under Sheet. It is saved only if that sheet can be read, and reaches all open screens at once. The tab never shows the current link. This needs the current `firestore.rules` to be published.
- **Update all screens now** (InfoBoard tab) makes every open screen read both sheets again right away (`settings/infoRefresh`), for example after changing the duty list.
- The page has no server and no Google permissions, so it can only read a sheet that anyone with the link may view. A Restricted sheet shows an error, also to approved people: approval in this app gives no access to a sheet. Every approved person's browser receives the link, and its developer console shows it if a request fails.
- **תורנים**: columns A:D with the headers תאריך, תורנים, בוצע, מחליפים. Shows today and the days left until Saturday; join names with `+`.
- **food**: columns A:I, headers in row 4: one תאריך, two pairs of שם פרטי with שם משפחה beside it, and one מה מביאים (accepted variants are listed in `src/infoBoard.ts`). Other and hidden columns are ignored, and nothing to the right of I is requested. Shows today and the days left until Saturday. If the headers don't match exactly nothing is shown, and the InfoBoard tab lists the ones found.
- Dates are DD/MM/YYYY; "today" is the date in Israel. Sheets are read again every 5 minutes.
- Text has a smallest size. If the week doesn't fit, a phone scrolls the panel; a wall display shows the days in turns, 10 seconds each, with the page number (such as 2/3) in the corner. Today stays on screen, unless its own entries don't fit; then they take turns too. An entry too long even for a page of its own is shown in parts of up to four lines (such as "חלק 2/5"); after at most three parts other pages come up, unless that entry is the only one on its side (today, or the rest of the week). Short entries are repeated in between, so all of a very long entry takes a while. Today and the rest of the week go round separately; the page number is that of the one with more pages.

## Usage

1. Install dependencies: `npm install`
2. Start dev server: `npm run dev`
3. Tests: `npm test` (logic) and `npm run test:e2e` (browser; expects Playwright with Chromium to be available on the machine)

### Full screen and installing

- The page tries to go full screen when it opens. Browsers normally only allow that after a tap, so it then offers a **Tap for full screen** button. iPhone Safari has no full screen for pages; there, use Share → Add to Home Screen.
- To install the app, use the install icon in the address bar (Chrome and Edge); there is no button on the screen. In Safari on a Mac use File → Add to Dock. The app always loads from the network; it does not work offline.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

## Hosting & login

- Hosted on GitHub Pages; every push to `master` redeploys (`.github/workflows/deploy.yml`). No local server needed.
- Repo secret `VITE_TBA_API_KEY` is used at build time.
- Login: Firebase Auth with Google. Enable it in Firebase Console → Authentication → Sign-in method, and add the Pages domain (`neatteam1943.github.io`) under Authentication → Settings → Authorized domains.
- The real protection is `firestore.rules`: signed-out visitors can read `events` only, and roles decide the rest.
- **The rules are not deployed with the site.** After changing `firestore.rules`, publish it in Firebase Console → Firestore → Rules (or `firebase deploy --only firestore:rules`). Until the current version is published, signed-out visitors see a "sign in" message instead of the timers.

### Sign-in problems

- `auth/internal-error` with a message about an ad blocker, or "Google sign-in is not responding": `https://apis.google.com` cannot load. Check ad blockers, privacy extensions and the school network filter, or try another network.
- `auth/internal-error` with "gave no reason": a catch-all; Firebase doesn't say what failed. Reload first (after some failures only that helps). If it repeats, note the time, whether a Google window opened and how far it got, and find the first failed request in DevTools → Network (Preserve log, also in the Google window). Don't share the recording or request bodies: they contain tokens and emails.
- `auth/popup-blocked`: allow pop-ups for the site.
- `auth/unauthorized-domain`: add the site's domain to the authorized domains (above).
