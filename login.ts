import type { SupabaseClient } from '@supabase/supabase-js';
type Auth = Pick<SupabaseClient['auth'], 'signInWithOtp'|'verifyOtp'|'signInWithPassword'>;
export type Method = 'request'|'verify'|'password';

// Password access uses normal Supabase sessions, never a built-in test identity.
export async function authenticate(auth: Auth, method: Method, address:string, secret:string) {
  const email=address.trim();
  if (!email || (method !== 'request' && !secret.trim())) throw Error('Incomplete input');
  const result=method==='request' ? await auth.signInWithOtp({email})
    : method==='verify' ? await auth.verifyOtp({email,token:secret.trim(),type:'email'})
    : await auth.signInWithPassword({email,password:secret});
  if (result.error || (method!=='request' && !result.data.session)) throw Error('Sign in failed');
}
