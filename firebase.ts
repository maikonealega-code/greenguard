import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  // @ts-ignore - exported at runtime in React Native builds, missing from some type versions
  getReactNativePersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: "AIzaSyB7KxId5ViX4d9Lc1MO5Emk9E-Wgcr69n4",
  authDomain: "greenguard-42a3b.firebaseapp.com",
  projectId: "greenguard-42a3b",
  storageBucket: "greenguard-42a3b.firebasestorage.app",
  messagingSenderId: "1000158417158",
  appId: "1:1000158417158:web:c22085a74adc1ffb00ce87"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Web persists the signed-in user by itself. On Android/iOS we must give Firebase
// AsyncStorage, otherwise the login is forgotten every time the app restarts.
function createAuth(): Auth {
  if (Platform.OS === 'web') return getAuth(app);
  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch {
    // Already initialised (e.g. after a fast refresh)
    return getAuth(app);
  }
}
export const auth = createAuth();

// Wait once for Firebase Auth to restore any persisted login session from AsyncStorage.
export function waitForAuthInit(timeoutMs = 3500): Promise<User | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    let done = false;
    const finish = (u: User | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(u);
    };
    const timer = setTimeout(() => finish(auth.currentUser), timeoutMs);
    const unsubscribe = onAuthStateChanged(auth, (user) => finish(user));
  });
}

// The signed-in citizen's UID right now, or wait until someone signs in.
// Anonymous leftovers from older builds are ignored. Call this each time you need the UID
// (My Reports, report submit, offline sync, announcements) so it is never stale.
export function getUid(): Promise<string> {
  const u = auth.currentUser;
  if (u && !u.isAnonymous) return Promise.resolve(u.uid);
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user && !user.isAnonymous) {
        unsubscribe();
        resolve(user.uid);
      }
    });
  });
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

// Resolves with the citizen's UID as soon as a non-anonymous user is signed in.
// Never rejects and never times out on its own — report.tsx / offlineSync race it
// against a 4s timeout and fall back to the offline queue when it doesn't resolve.
export const uidReady: Promise<string> = new Promise((resolve) => {
  const check = (user: User | null) => {
    if (user && !user.isAnonymous) resolve(user.uid);
  };
  check(auth.currentUser);
  onAuthStateChanged(auth, check);
});

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
  }
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function sendResetEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signInWithGoogleWeb(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signInWithGoogleIdToken(idToken: string): Promise<User> {
  const credential = GoogleAuthProvider.credential(idToken);
  const cred = await signInWithCredential(auth, credential);
  return cred.user;
}

export async function signOutCitizen(): Promise<void> {
  await signOut(auth);
}

export async function getCurrentUid(): Promise<string> {
  const u = auth.currentUser;
  if (u && !u.isAnonymous) return u.uid;
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user && !user.isAnonymous) {
        unsubscribe();
        resolve(user.uid);
      }
    });
  });
}

const SIGN_IN_REQUIRED_KEY = 'greenguard:sign_in_required_after_logout';
let signInRequired = false;
const authGateSubscribers = new Set<(required: boolean) => void>();

function updateSignInRequired(required: boolean) {
  signInRequired = required;
  authGateSubscribers.forEach((listener) => listener(required));
}

export const authGateReady: Promise<void> = AsyncStorage.getItem(SIGN_IN_REQUIRED_KEY)
  .then((storedValue) => updateSignInRequired(storedValue === 'true'))
  .catch(() => updateSignInRequired(false));

export function isSignInRequired(): boolean {
  return signInRequired;
}

export function subscribeAuthGate(listener: (required: boolean) => void): () => void {
  authGateSubscribers.add(listener);
  return () => authGateSubscribers.delete(listener);
}

export async function clearSignInRequirement(): Promise<void> {
  updateSignInRequired(false);
  try {
    await AsyncStorage.removeItem(SIGN_IN_REQUIRED_KEY);
  } catch {
    // A restored password account clears this flag again on the next app start.
  }
}

export async function signOutAndRequireSignIn(): Promise<void> {
  await AsyncStorage.setItem(SIGN_IN_REQUIRED_KEY, 'true');
  updateSignInRequired(true);
  try {
    await signOut(auth);
  } catch (error) {
    await clearSignInRequirement();
    throw error;
  }
}

void authGateReady.then(() => {
  onAuthStateChanged(auth, (user) => {
    if (user && !user.isAnonymous && signInRequired) void clearSignInRequirement();
  });
});