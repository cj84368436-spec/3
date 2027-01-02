#!/bin/sh
set -eu
export VITE_TOSS_TEST_ENDPOINT=https://eifblvimushksrvfhhdi.supabase.co/functions/v1/kkeujeok-toss
export VITE_TOSS_QR_LOGIN=approved
export VITE_TOSS_IAP_QR=off VITE_TOSS_IMAGE_TEST=off
profile=${1:-login}
case "$profile" in
  login) ;;
  image) export VITE_TOSS_IMAGE_TEST=sandbox ;;
  iap) export VITE_TOSS_IAP_QR=approved ;;
  *) exit 2 ;;
esac
npm run build
node tests/bundle.mjs "--qr-$profile"
mkdir -p dist-qr
cp doodlet.ait "dist-qr/doodlet-qr-$profile.ait"
