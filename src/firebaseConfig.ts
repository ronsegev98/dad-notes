import type { FirebaseOptions } from "firebase/app";

// Paste the config from Firebase console → Project settings → Your apps → Web app.
// These values are NOT secret (every Firebase web app ships them to the browser);
// your data is protected by the rules in firestore.rules, not by hiding this.
// While this is null the app runs in "demo mode": notes stay in this browser only.
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: "AIzaSyB6z-MV57-3gwZ9hEzlknfYv0UNePp1VRg",
  authDomain: "dad-notes-b4e2e.firebaseapp.com",
  projectId: "dad-notes-b4e2e",
  storageBucket: "dad-notes-b4e2e.firebasestorage.app",
  messagingSenderId: "275470182294",
  appId: "1:275470182294:web:f92850c28d9d64f0481fb7",
};

// App Check proves requests come from this app, so nobody can copy the config above
// and use up the Gemini quota. Firebase requires it for AI Logic.
// - On localhost: the app uses a debug token from .env.local instead (see SETUP.md).
// - On the live site: the reCAPTCHA key ID from Google Cloud Fraud Defense (public, safe to commit).
export const RECAPTCHA_SITE_KEY = "6LdrST4uAAAAAG5PQ69T2OHAwZFfDo81D4d6z1ur";

// Gemini models used for meeting summaries (Firebase AI Logic, Gemini Developer API).
// Google retires models regularly; check https://firebase.google.com/docs/ai-logic/models
// Measured 30 Nov 2026 on the free tier: flash-lite answers in ~1s; 3.8-flash was overloaded
// (23s errors, one 168s reply). So flash-lite is the main model and 3.8-flash the backup.
export const AI_MODEL = "gemini-3.5-flash-lite";
export const AI_FALLBACK_MODEL = "gemini-3.8-flash";
