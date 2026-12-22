import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyB2UpbdZvmUGQG_3DO5y-hb0e8CHf2K-s4",
  authDomain: "splitscreen-8f8b3.firebaseapp.com",
  projectId: "splitscreen-8f8b3",
  storageBucket: "splitscreen-8f8b3.firebasestorage.app",
  messagingSenderId: "925569815300",
  appId: "1:925569815300:web:5dd18a4f304d14a1007651",
  measurementId: "G-NCCL6CLWLD"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig)

// Initialize Firebase services
export const auth = getAuth(app)
export const db = getFirestore(app)

// Always signed out, for the public timers only. On phones and Safari, getAuth() first loads a Google
// script, and `db` waits for it, forever if a network filter swallows the request. This instance has
// no auth to wait for, so the timers load regardless, and sign-in keeps its normal popup behaviour.
export const publicDb = getFirestore(initializeApp(firebaseConfig, 'public-timers'))

// Initialize Analytics (only in browser environment)
let analytics: ReturnType<typeof getAnalytics> | null = null
if (typeof window !== 'undefined') {
  analytics = getAnalytics(app)
}

export { analytics }

export default app
