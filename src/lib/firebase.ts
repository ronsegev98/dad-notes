import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type Auth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { firebaseConfig, RECAPTCHA_SITE_KEY } from "../firebaseConfig";

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: FirebaseHandles | null = null;

/**
 * Demo mode: notes stay in this browser and there's no sign-in.
 * Automatic when there's no Firebase config; in development, http://localhost:5210/?demo forces it
 * (the AI still works there, so features can be tested without signing in).
 */
export const demoMode = !firebaseConfig || (import.meta.env.DEV && new URLSearchParams(location.search).has("demo"));

/** Returns null in demo mode (no config pasted yet). */
export function getFirebase(): FirebaseHandles | null {
  if (!firebaseConfig) return null;
  if (!handles) {
    const app = initializeApp(firebaseConfig);
    setUpAppCheck(app);
    handles = {
      app,
      auth: getAuth(app),
      // persistentLocalCache = keep a copy of the notes on the device (IndexedDB),
      // so the app opens instantly and works offline, then syncs when back online.
      db: initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      }),
    };
  }
  return handles;
}

/**
 * App Check: Firebase rejects AI requests that don't carry a token proving they come from this app.
 * Live site: reCAPTCHA (Google Cloud Fraud Defense, score-based key) makes the token invisibly.
 * Free without billing up to 10,000 checks a month.
 * Localhost: reCAPTCHA can't run there, so we use a "debug token" registered in the Firebase console.
 */
function setUpAppCheck(app: FirebaseApp) {
  if (import.meta.env.DEV) {
    // From .env.local (never committed). If missing, Firebase invents one and prints it in the
    // browser console; it then has to be registered in the console before AI calls work.
    (self as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
    // In debug mode Firebase never asks the provider for a token; this placeholder just avoids
    // loading reCAPTCHA on localhost.
    initializeAppCheck(app, {
      provider: new CustomProvider({ getToken: () => Promise.reject(new Error("unused in debug mode")) }),
    });
    return;
  }
  if (RECAPTCHA_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }
  // No key yet: sign-in and syncing still work; only summaries are refused until it's added.
}

export function signInWithGoogle(auth: Auth) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, provider);
}

export function signOutUser(auth: Auth) {
  return signOut(auth);
}
