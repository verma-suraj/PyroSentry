// ─────────────────────────────────────────────────────────────
//  FIREBASE CONFIG
//  Shared with the Smart EV Charger project — PyroSentry's
//  data lives under the /pyrosentry/* subtree so the two
//  apps don't trample on each other's status/control/logs.
// ─────────────────────────────────────────────────────────────

export const firebaseConfig = {
  apiKey:            "AIzaSyBVMCK9IyHSNeM4dmoPYnL2fAb8T-u3jRc",
  authDomain:        "smart-ev-charger-90cea.firebaseapp.com",
  databaseURL:       "https://smart-ev-charger-90cea-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId:         "smart-ev-charger-90cea",
  storageBucket:     "smart-ev-charger-90cea.firebasestorage.app",
  messagingSenderId: "917543986754",
  appId:             "1:917543986754:web:d54a180822965228aa6fdb"
};

// All PyroSentry data is namespaced under this root path,
// so the same Firebase project can host multiple apps.
// Keep this in sync with FB_BASE in firmware/firmware.ino.
export const DB_PREFIX = "pyrosentry";

/*
  ─── REALTIME DATABASE RULES ─────────────────────────────────

  In the Firebase console → Realtime Database → Rules, make
  sure the pyrosentry subtree is readable & writable. Either
  add a block for it on top of your existing EV rules:

      {
        "rules": {
          "status":     { ".read": true, ".write": true },
          "control":    { ".read": true, ".write": true },
          "logs":       { ".read": true, ".write": true },
          "pyrosentry": { ".read": true, ".write": true }
        }
      }

  …or, if you're in pure test mode, just open everything:

      { "rules": { ".read": true, ".write": true } }
*/
