import { Redirect } from 'expo-router';

import { useAuth } from '@/lib/auth';

// Fair Central's sign-in page returns here (<scheme>://auth?code=…). The sign-in
// screen that opened the browser finishes signing in; this only moves on: to
// Home once signed in, otherwise back to Sign in (never to a screen the person
// can't open yet, which would bounce back here).
export default function AuthReturn() {
  const { status } = useAuth();
  if (status === 'loading') return null;
  return <Redirect href={status === 'signedIn' ? '/' : '/sign-in'} />;
}
