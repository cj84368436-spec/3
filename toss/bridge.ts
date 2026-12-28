import { reconcile } from "./reconcile";
import {
  appLogin,
  IAP,
  fetchAlbumPhotos,
  openCamera,
  saveBase64Data,
  share,
  getTossShareLink,
  User,
} from "@apps-in-toss/web-framework";
import { filmProducts } from "../recovery";
export const packs = filmProducts.map(({ n, price }) => ({
  n,
  price,
  sku: import.meta.env.DEV ? "mock-kkeujeok-" + n : "",
}));
export const demo = import.meta.env.DEV && location.hostname === "127.0.0.1";
export async function scope() {
  const { hash } = await User.getAnonymousKey();
  if (!hash) throw Error();
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(hash),
  );
  return (
    "kkeujeok.v1." +
    Array.from(new Uint8Array(bytes))
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}
export async function pick(camera: boolean) {
  const method = camera ? openCamera : fetchAlbumPhotos;
  const permission = await method.getPermission();
  if (
    permission !== "allowed" &&
    (await method.openPermissionDialog()) !== "allowed"
  )
    throw Error("permission");
  const opts = { base64: true, maxWidth: 1440 };
  const photo = camera
    ? await openCamera(opts)
    : (await fetchAlbumPhotos({ ...opts, maxCount: 1 }))[0];
  if (!photo?.dataUri) return "";
  const data = photo.dataUri;
  const src = data.startsWith("data:image/")
    ? data
    : "data:image/jpeg;base64," + data;
  const img = new Image();
  img.src = src;
  await img.decode();
  return src;
}
export async function exportImage(png: string, send: boolean) {
  const fileName = "doodlet-" + Date.now() + ".png";
  if (send) {
    const file = new File([await (await fetch(png)).blob()], fileName, {
      type: "image/png",
    });
    if (!navigator.canShare?.({ files: [file] })) throw Error("unsupported");
    await navigator.share({ files: [file] });
  } else
    await saveBase64Data({
      data: png.split(",")[1],
      fileName,
      mimeType: "image/png",
    });
}
export async function shareApp() {
  const url = await getTossShareLink("intoss://doodlet");
  await share({ message: "끄적끄적에서 사진을 그림일기로 남겨 보세요. " + url });
}
const endpoint = import.meta.env.VITE_TOSS_TEST_ENDPOINT;
let token = "";
async function exchange(path: string, orderId?: string) {
  const { authorizationCode, referrer } = await appLogin();
  if (
    !authorizationCode ||
    referrer !== "SANDBOX" ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/kkeujeok-toss$/.test(
      endpoint,
    ) ||
    (path && !token)
  )
    throw Error();
  const res = await fetch(endpoint + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(path ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ authorizationCode, referrer, orderId }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401 && path) {
    token = "";
    window.dispatchEvent(new Event("kkeujeok:expired"));
  }
  if (!res.ok) throw Error();
  return res.json();
}
export async function login() {
  if (demo) {
    if (!(await appLogin()).authorizationCode) throw Error();
    return;
  }
  const data = await exchange("");
  if (
    !/^ts1_[a-f0-9]{64}$/.test(data.session) ||
    !Number.isSafeInteger(data.balance)
  )
    throw Error();
  token = data.session;
  return data.balance as number;
}
export async function withdraw() {
  if (!token || !(await exchange("/delete")).deleted) throw Error();
  token = "";
}
export async function report(job: string, reason: string) {
  if (!token) throw Error();
  const res = await fetch(
    endpoint.replace(/kkeujeok-toss$/, "kkeujeok-api/reports"),
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ job, reason }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!res.ok) throw Error();
}
let running = false;
export async function restore(
  set: (n: number) => void,
  grant: (id: string, sku: string) => Promise<boolean>,
) {
  if (running || (!demo && !token)) return;
  running = true;
  try {
    if (import.meta.env.DEV && demo) {
      const mock = await import("@apps-in-toss/devtools/mock");
      for (const { orderId, sku } of (await mock.IAP.getPendingOrders())
        .orders) {
        if (await grant(orderId, sku))
          await mock.IAP.completeProductGrant({ params: { orderId } });
      }
      return;
    }
    if (
      !token ||
      !IAP.getPendingOrders.isSupported() ||
      !IAP.getCompletedOrRefundedOrders.isSupported()
    )
      return;
    await reconcile(IAP, async ({ orderId }) => {
      const previous = token;
      const data = await exchange("/order", orderId);
      if (!token || previous !== token || !Number.isSafeInteger(data.balance))
        throw Error();
      set(data.balance);
      return data.granted === true;
    });
  } finally {
    running = false;
  }
}
// Import only the simulator for payments. The native payment API is never invoked.
export async function shop(grant: (order: string, sku: string) => Promise<boolean>) {
  if (!import.meta.env.DEV || !demo) throw Error();
  const { aitState, IAP } = await import("@apps-in-toss/devtools/mock");
  aitState.patch("iap", {
    products: packs.map(({ sku, n, price }) => ({
      sku,
      type: "CONSUMABLE",
      displayName: "필름 " + n + "장",
      displayAmount: price,
      description: "필름",
      iconUrl: "",
    })),
  });
  const { products } = await IAP.getProductItemList();
  const { orders } = await IAP.getPendingOrders();
  for (const { orderId, sku } of orders) {
    if (await grant(orderId, sku))
      await IAP.completeProductGrant({ params: { orderId } });
  }
  return {
    products,
    buy: (sku: string) =>
      new Promise<void>((resolve, reject) => {
        const stop = IAP.createOneTimePurchaseOrder({
          options: {
            sku,
            processProductGrant: ({ orderId }) => grant(orderId, sku),
          },
          onEvent: () => {
            stop();
            resolve();
          },
          onError: (e) => {
            stop();
            reject(e);
          },
        });
      }),
  };
}

export interface PurchaseLot {
  id: string;
  credited: string;
  units: number;
  used: number;
  reserved: number;
  remaining: number;
  recovered: number;
  legacy: boolean;
  receipt: string | null;
  status: "review" | "confirmed" | "closed" | null;
  reason: string | null;
}
export async function refundReview(request?: { lot: string; reason: string }) {
  if (!token || demo) throw Error();
  const response = await fetch(
    endpoint.replace(/kkeujeok-toss$/, "kkeujeok-api/refunds"),
    {
      method: request ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: request ? JSON.stringify(request) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (response.status === 401) {
    token = "";
    window.dispatchEvent(new Event("kkeujeok:expired"));
  }
  if (!response.ok) throw Error();
  return response.json();
}

export const imageTest = !demo && import.meta.env.VITE_TOSS_IMAGE_TEST === "sandbox" &&
  endpoint === "https://eifblvimushksrvfhhdi.supabase.co/functions/v1/kkeujeok-toss";

export async function imageRequest(path: string, body?: Blob, ack = false) {
  if (!imageTest || !token) throw Error("login");
  const active = token;
  const response = await fetch(endpoint.replace(/kkeujeok-toss$/, "kkeujeok-api") + path, {
    method: body || ack ? "POST" : "GET",
    headers: { Authorization: "Bearer " + active,
      ...(body ? {"Content-Type":"image/jpeg","x-consent":"transfer-v2"} : {}) },
    body, redirect:"error", signal:AbortSignal.timeout(20000),
  });
  if (active !== token) throw Error("login");
  if (response.status === 401) {
    token = "";
    window.dispatchEvent(new Event("kkeujeok:expired"));
  }
  if (!response.ok) throw Error(String(response.status));
  return response;
}
