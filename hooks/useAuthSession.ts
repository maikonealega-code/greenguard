import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { auth, authGateReady, isSignInRequired, subscribeAuthGate } from '../firebase';

export function useAuthSession() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [ready, setReady] = useState(Boolean(auth.currentUser));
  const [gateReady, setGateReady] = useState(false);
  const [signInRequired, setSignInRequired] = useState(isSignInRequired());

  useEffect(() => {
    let mounted = true;
    const unsubscribeAuth = onAuthStateChanged(auth, (nextUser) => {
      if (!mounted) return;
      setUser(nextUser);
      setReady(true);
    });
    const unsubscribeGate = subscribeAuthGate(setSignInRequired);
    void authGateReady.then(() => {
      if (!mounted) return;
      setSignInRequired(isSignInRequired());
      setGateReady(true);
    });

    return () => {
      mounted = false;
      unsubscribeAuth();
      unsubscribeGate();
    };
  }, []);

  return { user, ready, gateReady, signInRequired };
}