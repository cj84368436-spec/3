type Item = { sku: string; type: string; displayAmount: string };
export function matchProducts(
  items: Item[],
  catalog: { n: number; sku: string }[],
) {
  if (
    !Array.isArray(catalog) ||
    catalog.length !== 2 ||
    new Set(catalog.map((p) => p.sku)).size !== 2
  )
    throw Error("catalog");
  return [10, 25].flatMap((n) => {
    const sku = catalog.find((p) => p.n === n)?.sku;
    if (typeof sku !== "string" || !sku.trim()) throw Error("catalog");
    const rows = items.filter((item) => item.sku === sku);
    const item = rows[0];
    return rows.length === 1 &&
      item.type === "CONSUMABLE" &&
      item.displayAmount?.trim()
      ? [{ sku, n, displayAmount: item.displayAmount }]
      : [];
  });
}
type Start = (args: {
  options: {
    sku: string;
    processProductGrant: (order: { orderId: string }) => Promise<boolean>;
  };
  onEvent: (event: { type: "success"; data: { orderId: string } }) => void;
  onError: (error: unknown) => void;
}) => () => void;

export function checkout(
  start: Start,
  sku: string,
  verify: (id: string) => Promise<boolean>,
  timeout = 120000,
) {
  return new Promise<void>((resolve, reject) => {
    let done = false,
      stop: (() => void) | undefined,
      order = "",
      grant: Promise<boolean> | undefined;
    const finish = (ok = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      queueMicrotask(() => {
        try {
          stop?.();
        } catch {
          /* already closed */
        }
      });
      if (ok) resolve();
      else reject(Error("check order"));
    };
    const timer = setTimeout(() => finish(), timeout);
    try {
      stop = start({
        options: {
          sku,
          async processProductGrant({ orderId }) {
            if (done || !orderId || (order && order !== orderId)) return false;
            order = orderId;
            grant ??= Promise.resolve()
              .then(() => verify(orderId))
              .catch(() => false);
            const ok = await grant;
            if (!ok) finish();
            return !done && ok;
          },
        },
        onEvent: async (event) => {
          const same =
            event.type === "success" &&
            !!order &&
            event.data?.orderId === order;
          finish(same && (await grant) === true);
        },
        onError: () => finish(),
      });
    } catch {
      finish();
    }
  });
}
