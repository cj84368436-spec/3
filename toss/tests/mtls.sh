#!/bin/bash
set -euo pipefail
umask 077
module="$(pwd)/../supabase/functions/kkeujeok-toss/mtls.ts"
tmp=$(mktemp -d)
trap 'if [[ -n "${pid:-}" ]]; then kill "$pid" || true; fi; rm -rf "$tmp"' EXIT
cd "$tmp"
openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=LocalCA -keyout ca.key -out ca.crt -days 1 2>/dev/null
for name in server client; do
 openssl req -newkey rsa:2048 -nodes -subj /CN="$name" -keyout "$name.key" -out "$name.csr" 2>/dev/null
 openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 -extfile <(printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=%sAuth\n' "$name") -out "$name.crt"
done
openssl s_server -accept 127.0.0.1:38487 -cert server.crt -key server.key -Verify 1 -CAfile ca.crt -verify_return_error -www >log 2>&1 &
pid=$!
sleep .3
deno eval "import {client} from 'file://$module';
const read=Deno.readTextFileSync,caCerts=[read('ca.crt')];
async function probe(http){
 try {const r=await fetch('https://127.0.0.1:38487/',{client:http});return r.ok && (await r.text()).includes('CN=client')}
 catch{return false}finally{http.close()}
}
if(await probe(Deno.createHttpClient({caCerts}))) throw Error('missing cert accepted');
if(!await probe(client(read('client.crt'),read('client.key'),caCerts))) throw Error('mTLS failed');
console.log('mTLS passed')"
grep -q 'peer did not return a certificate' log
