import type { SupabaseClient } from '@supabase/supabase-js';
type Auth = SupabaseClient['auth'];
type SignIn = Pick<Auth, 'signInWithOtp'|'verifyOtp'|'setSession'>;
type Review = Pick<Auth,'signInWithPassword'|'signOut'>;
export type Method = 'request'|'verify'|'password';

// An isolated, memory-only client prevents a rejected login from switching
// the active diary. The server independently authorizes every API request.
export async function authenticate(auth: SignIn, method: Method, address:string, secret:string, review?:Review) {
  const email=address.trim();
  if (!email || (method !== 'request' && !secret.trim())) throw Error('Incomplete input');
  if(method==='password'){
    if(!review)throw Error('Sign in failed');
    const {data,error}=await review.signInWithPassword({email,password:secret});
    const until=data?.user?.app_metadata?.doodlet_review_until;
    const session=data?.session;
    if(error || !session || !Number.isSafeInteger(until) || until<=Math.floor(Date.now()/1000)){
      if(session)await review.signOut({scope:'local'});
      throw Error('Sign in failed');
    }
    const adopted=await auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
    if(adopted.error || !adopted.data.session)throw Error('Sign in failed');
    return;
  }
  const result=method==='request' ? await auth.signInWithOtp({email})
    : await auth.verifyOtp({email,token:secret.trim(),type:'email'});
  if (result.error || (method==='verify' && !result.data.session)) throw Error('Sign in failed');
}
