# Split Screen Display - React + TypeScript + Vite + Firebase

A 4-way split screen display application featuring team timers, birthday tracking, and live stream integration.

## Features

- **Screen 1:** FTC Team Mechanic Makers 17056 styled timer with Firebase end date
- **Screen 2:** FRC Team NeatTeam 1943 styled timer with Firebase end date
- **Screen 3:** Birthday tracker with Firebase birthdays list, showing next birthday countdown
- **Screen 4:** YouTube/Twitch stream embed from Firebase link

## Firebase Setup

### 1. Firebase Configuration

Your Firebase config is already set in `src/firebase/config.ts`. Make sure your Firebase project is created and configured.

### 2. Firestore Database Structure

Create the following collections in Firestore:

#### Collection: `timers`
- **Document ID:** `screen1`
  ```json
  {
    "endDate": "2024-12-31T23:59:59Z"  // ISO date string
  }
  ```
- **Document ID:** `screen2`
  ```json
  {
    "endDate": "2024-12-31T23:59:59Z"  // ISO date string
  }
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
  Leave empty or don't create the document to show black screen.

### 3. Enable Firestore

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project
3. Go to Firestore Database
4. Create database → Start in test mode (or configure security rules for production)

## Usage

1. Install dependencies: `npm install`
2. Start dev server: `npm run dev`
3. The app will automatically connect to Firebase and display:
   - Real-time countdown timers for both teams
   - Next birthday countdown (combines multiple birthdays on same day)
   - Live stream if link is provided in Firebase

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
- Real protection is `firestore.rules` (only listed emails can read; no client writes). Edit the email list, then publish it in Firebase Console → Firestore → Rules (or `firebase deploy --only firestore:rules`).
