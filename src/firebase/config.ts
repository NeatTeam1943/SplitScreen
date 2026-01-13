import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getAnalytics } from "firebase/analytics";

// Your web app's Firebase configuration
// Replace these values with your Firebase project configuration
const firebaseConfig = {
    apiKey: "AIzaSyBh-cQ3wVvTziNXI1gtkMoazPemMO5miJg",
    authDomain: "splitscreen-6adda.firebaseapp.com",
    projectId: "splitscreen-6adda",
    storageBucket: "splitscreen-6adda.firebasestorage.app",
    messagingSenderId: "12875216844",
    appId: "1:12875216844:web:7f0e6f5465b66857c34f69",
    measurementId: "G-ZYDNVZHFNW"
  };
  

// Initialize Firebase
const app = initializeApp(firebaseConfig)

// Initialize Firebase services
export const auth = getAuth(app)
export const db = getFirestore(app)

// Initialize Analytics (only in browser environment)
let analytics: ReturnType<typeof getAnalytics> | null = null
if (typeof window !== 'undefined') {
  analytics = getAnalytics(app)
}

export { analytics }

export default app
