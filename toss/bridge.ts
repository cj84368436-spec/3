import {
  appLogin,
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
  const fileName = "kkeujeok-" + Date.now() + ".png";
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
  const url = await getTossShareLink("intoss://kkeujeok");
  await share({ message: "끄적에서 사진을 그림일기로 남겨 보세요. " + url });
}
export async function login() {
  const proof = await appLogin();
  if (!proof.authorizationCode) throw Error();
  if (demo) return;
  // Disabled unless an isolated test project has been explicitly configured.
  const endpoint = import.meta.env.VITE_TOSS_TEST_ENDPOINT;
  if (
    proof.referrer !== "SANDBOX" ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/kkeujeok-toss$/.test(
      endpoint,
    )
  )
    throw Error();
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({authorizationCode:proof.authorizationCode,referrer:proof.referrer}),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw Error();
  return (await res.json()).balance as number;
}
// Import only the simulator for payments. The native payment API is never invoked.
export async function shop(grant: (order: string, sku: string) => boolean) {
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
    if (grant(orderId, sku))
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
