// Loads Firebase (only when js/firebase-config.js has a config) and keeps
// one app, auth and Firestore for the whole page. Firestore keeps a copy on
// the phone (IndexedDB), so changes made offline are sent when the internet
// comes back.

import { FIREBASE_CONFIG } from './firebase-config.js?v=20261212langprofile';

export const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
// Tests of the phone-only mode set globalThis.MOVEWELL_PHONE_ONLY (tests/phone-only.mjs).
export const online = Boolean(FIREBASE_CONFIG?.apiKey) && !globalThis.MOVEWELL_PHONE_ONLY;
export { FIREBASE_CONFIG };

let ready = null;
export function firebase() {
  if (!online) return Promise.reject(new Error('Online accounts are off'));
  ready ??= (async () => {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-firestore.js'),
    ]);
    const app = appMod.initializeApp(FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    auth.useDeviceLanguage(); // reset emails in the phone's language (Thai or English)
    let db;
    try {
      db = fsMod.initializeFirestore(app, {
        localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
      });
    } catch {
      db = fsMod.getFirestore(app); // private browsing: no offline copy
    }
    if (FIREBASE_CONFIG.emulators) {
      // Local testing only (see tests/sync.browser.mjs).
      authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fsMod.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
    return { ...appMod, ...authMod, ...fsMod, app, auth, db };
  })();
  ready.catch(() => { ready = null; }); // try again next time (e.g. first load offline)
  return ready;
}

// Waits for Firebase to say who is signed in on this phone (or null).
export async function currentAuthUser() {
  const f = await firebase();
  await f.auth.authStateReady();
  return f.auth.currentUser;
}
