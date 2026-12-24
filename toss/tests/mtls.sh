#!/bin/bash
set -euo pipefail
umask 077
module="$(pwd)/../supabase/functions/kkeujeok-toss/mtls.ts"
tmp=$(mktemp -d)
trap 'if [[ -n "${edge:-}" ]]; then kill "$edge" || true; fi; if [[ -n "${pid:-}" ]]; then kill "$pid" || true; fi; rm -rf "$tmp"' EXIT
cd "$tmp"
openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=LocalCA -keyout ca.key -out ca.crt -days 1 2>/dev/null
for name in server client; do
 openssl req -newkey rsa:2048 -nodes -subj /CN="$name" -keyout "$name.key" -out "$name.csr" 2>/dev/null
 openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -extfile <(printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=%sAuth\n' "$name") -out "$name.crt"
done
openssl s_server -accept 127.0.0.1:23847 -cert server.crt -key server.key -Verify 1 -CAfile ca.crt -verify_return_error -www >log 2>&1 &
pid=$!
sleep .3
deno eval "import {client} from 'file://$module';
const read=Deno.readTextFileSync,caCerts=[read('ca.crt')];
async function probe(http){
 try {const r=await fetch('https://127.0.0.1:23847/',{client:http});return r.ok && (await r.text()).includes('CN=client')}
 catch{return false}finally{http.close()}
}
if(await probe(Deno.createHttpClient({caCerts}))) throw Error('missing cert accepted');
if(!await probe(client(read('client.crt'),read('client.key'),caCerts))) throw Error('mTLS failed');
console.log('mTLS passed')"
grep -q 'peer did not return a certificate' log
if command -v edge-runtime >/dev/null; then
 mkdir main worker
 cp "$module" worker/mtls.ts
 cat >main/index.ts <<'MAIN'
Deno.serve(async req=>{
 const worker=await EdgeRuntime.userWorkers.create({
   servicePath:"./worker",memoryLimitMb:128,workerTimeoutMs:10000,
   cpuTimeSoftLimitMs:1000,cpuTimeHardLimitMs:2000,
   envVars:["ca.crt","client.crt","client.key"].map(k=>[k,Deno.readTextFileSync(k)])
 })
 return worker.fetch(req)
})
MAIN
 cat >worker/index.ts <<'WORKER'
import {client} from './mtls.ts'
Deno.serve(async()=>{
 const caCerts=[Deno.env.get('ca.crt')]
 async function probe(http){
   try{
     const res=await fetch('https://127.0.0.1:23847/',{client:http})
     return res.ok && (await res.text()).includes('CN=client')
   }catch{return false}finally{http.close()}
 }
 const denied=!await probe(Deno.createHttpClient({caCerts}))
 const ok=await probe(client(Deno.env.get('client.crt'),Deno.env.get('client.key'),caCerts))
 return new Response(denied && ok?'PASS':'FAIL')
})
WORKER
 edge-runtime start -i 127.0.0.1 -p 23848 --main-service ./main >edge.log 2>&1 &
 edge=$!
 sleep 1
 result=$(curl -fsS --max-time 12 http://127.0.0.1:23848/) || { tail -16 edge.log; exit 1; }
 [[ "$result" == PASS ]] && [[ $(grep -c 'peer did not return a certificate' log) -ge 2 ]] || { tail -15 edge.log; tail -12 log;exit 1; }
 echo 'Supabase Edge Runtime user worker mTLS passed'
fi
