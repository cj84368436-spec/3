#!/bin/sh
set -eu
export VITE_TOSS_TEST_ENDPOINT=https://eifblvimushksrvfhhdi.supabase.co/functions/v1/kkeujeok-toss
export VITE_TOSS_QR_LOGIN=approved
export VITE_TOSS_IAP_QR=off VITE_TOSS_IMAGE_TEST=off
npm run build
node tests/bundle.mjs --qr-login
