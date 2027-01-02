import {sharedMode} from "../kkeujeok-api/shared.mjs";
export function mode(env) {
  const shared=sharedMode(env);
  const sandbox = !shared.requested && env.TOSS_ENV === "sandbox" && env.TOSS_TEST_ENABLED === "approved"
    && !env.TOSS_RELEASE && !env.TOSS_PUBLIC_IAP && !env.TOSS_PUBLIC_IMAGE;
  const project = env.TOSS_PRODUCTION_REF;
  const production = env.TOSS_ENV === "production" && env.TOSS_RELEASE === "approved"
    && env.TOSS_POLICY_VERSION === "transfer-v3"
    && /^[a-z]{20}$/.test(project ?? "") && (shared.requested ? shared.live : project !== "eifblvimushksrvfhhdi")
    && env.SUPABASE_URL === "https://" + project + ".supabase.co"
    && (env.TOSS_UNLINK_BASIC?.length ?? 0) >= 32
    && /^[1-8]$/.test(env.TOSS_TRUSTED_XFF_HOPS ?? "")
    && ["free","disabled"].includes(env.TOSS_WELCOME_MODE)
    && !["TOSS_TEST_ENABLED","TOSS_QR_LOGIN","TOSS_IAP_QR","TOSS_IMAGE_TEST",
      "TOSS_IMAGE_TEST_UID","TOSS_IAP_TEST_UID"].some(k=>env[k]);
  const enabled = (sandbox || production) && (env.TOSS_HMAC_SECRET?.length ?? 0) >= 32;
  const qr = production || (sandbox && env.TOSS_QR_LOGIN === "approved");
  return {
    enabled, production, qr, since:shared.since,
    origin: production ? "https://doodlet.apps.tossmini.com" : "https://doodlet.private-apps.tossmini.com",
    publicImages: enabled && production && env.TOSS_PUBLIC_IMAGE === "approved" &&
      env.TRANSFER_NOTICE_APPROVED === "v3",
    canBuy: uid => enabled && qr && !!uid && (production ?
      env.TOSS_PUBLIC_IAP === "approved" :
      env.TOSS_IAP_QR === "approved" && uid === env.TOSS_IAP_TEST_UID)
  };
}
