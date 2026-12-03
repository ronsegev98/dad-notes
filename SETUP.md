# Notes app: setup

Until these steps are done, the app runs in **demo mode**: notes are saved in that one browser only and the AI summary button shows a "needs setup" message. Everything below is free (Firebase's **Spark** plan), and you don't need to add a credit card.

## Run it locally

```bash
cd ~/projects/dad-notes
npm install      # downloads the libraries listed in package.json into node_modules/
npm run dev      # starts a local server at http://localhost:5210 and reloads as you edit
```

## 1. Create the Firebase project (about 5 minutes)

Firebase is Google's backend service. In this app it handles sign-in, the database that syncs notes between devices, and the Gemini AI connection.

1. Go to <https://console.firebase.google.com> and sign in with **your** Google account. You're the developer; your dad only signs in to the app itself.
2. **Create a project**, name it something like `dad-notes`, and turn **off** Google Analytics (it isn't needed).

## 2. Register the web app and paste its config

1. On the project home page, click the **Web** icon (`</>`) to add a web app. Nickname: `notes`. Leave "Firebase Hosting" unchecked.
2. Firebase shows a `firebaseConfig = { apiKey: ..., authDomain: ..., ... }` block. Copy just the `{ ... }` object.
3. Open `src/firebaseConfig.ts` and replace `null` with it:
   ```ts
   export const firebaseConfig: FirebaseOptions | null = {
     apiKey: "...",
     authDomain: "dad-notes-xxxx.firebaseapp.com",
     projectId: "dad-notes-xxxx",
     // ...the rest exactly as Firebase gave it
   };
   ```
   These values are **not secrets**. Every Firebase web app sends them to the browser, so it's safe to commit them. Your dad's notes are protected by the database rules in step 4, not by hiding this config.

## 3. Turn on Google sign-in

1. Left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab → **Google** → **Enable** → choose your email as the support email → **Save**.
3. **Settings** tab → **Authorized domains**. `localhost` is already listed. When the app goes live, add `ronsegev98.github.io` here too, or sign-in will be blocked on the live site.

## 4. Create the database (Firestore) and lock it down

1. Left menu: **Build → Firestore Database → Create database**.
2. Pick the **Standard** edition. Choose a **location** close to you (it can't be changed later). Start in **production mode**.
3. Open the **Rules** tab, delete what's there, paste the contents of [`firestore.rules`](firestore.rules), and click **Publish**.
   These rules mean a signed-in person can only read and write their own notes. Nobody else, not even other users of the same app, can see them.

## 5. Turn on the AI (Gemini, free tier)

1. Left menu: **AI Logic** (it may be listed under "Build" or "AI") → **Get started**.
2. Choose the **Gemini Developer API**, the option without billing. Firebase creates and stores the Gemini API key for you, so the key never appears in the app's code.
3. Check that the model name in `src/firebaseConfig.ts` (`AI_MODEL`) is on the current list at <https://firebase.google.com/docs/ai-logic/models>. If it isn't, change it to a current "Flash" model.

### App Check (required for AI)

Firebase turns on **App Check** for AI Logic automatically. It rejects AI requests that can't prove they came from this app, so nobody can copy the config and use up the Gemini quota.

- **On localhost (testing):** reCAPTCHA can't run on localhost, so the app sends a *debug token* from `.env.local` instead. That file is git-ignored; if it's missing, create it with one line, `VITE_APPCHECK_DEBUG_TOKEN=<any new UUID>`. Register the same value in the Firebase console: **Security → App Check → Apps** → your web app → **⋮ → Manage debug tokens → Add debug token**. Don't share the token; anyone who has it can use the AI quota.
- **On the live site:** in Google Cloud console → **Fraud Defense** (reCAPTCHA) → **Create key**: type **Web**, domain `ronsegev98.github.io`, no checkbox challenge (score-based). Free without billing up to 10,000 checks a month. Register the key ID in Firebase (**App Check → Apps → your web app → reCAPTCHA Enterprise**) and paste it into `RECAPTCHA_SITE_KEY` in `src/firebaseConfig.ts`.

Note: on the free Gemini tier, Google may use the text that's sent to improve its products. Your dad should know that before summarizing sensitive business notes.

## Meeting recording (PC only)

In a note, **Record meeting** records a Zoom or Google Meet call, writes it out as text with Gemini, and then makes the meeting summary from his notes plus the transcript.

- Works in Chrome or Edge on a computer. It's hidden on phones, because phones can't capture another app's sound.
- **Zoom app:** in the share window pick **Entire screen** and turn on **Also share system audio**. This works on Windows; on a Mac, Chrome can only capture a browser tab's sound.
- **Google Meet / Zoom in the browser:** pick the meeting's **tab** and keep **Also share tab audio** on.
- His microphone is recorded too, if he allows it.
- Audio is saved on the PC every 10 seconds and split into 20-minute files. After each file is written out, it's deleted. Only the text is kept with the note. If the browser closes before that, the note shows **Write it out now** the next time.
- Free tier: transcription uses the same Gemini quota as summaries. Google may use free-tier inputs to improve its products, and everyone in the meeting must be told it's being recorded.

## 6. Try it

Restart `npm run dev`, open <http://localhost:5210>, sign in with Google, write a note, and click **Make meeting summary**.
To test syncing: open the same address in a second browser window. Notes typed in one appear in the other within a second or two.

## Later

- **Put it online.** Deploy to GitHub Pages like your other apps, then add the domain in step 3.3.
- **Install it on his devices.** On his Android phone (Chrome): open the site → ⋮ menu → **Install app**. On his Windows PC (Chrome or Edge): click the install icon in the address bar.
- **Abuse protection (optional).** In Firebase, turn on **App Check** with reCAPTCHA so only your site can use the AI quota.
