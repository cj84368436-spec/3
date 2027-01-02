// Order lists are hints only. The server independently verifies each order.
// Never complete a pending grant when its response was lost or inconclusive.
type Order = { orderId: string; sku: string };
type Reader = {
  getPendingOrders: () => Promise<{ orders: Order[] }>;
  completeProductGrant: (p: {
    params: { orderId: string };
  }) => Promise<boolean>;
  getCompletedOrRefundedOrders: (p: {
    key?: string | null;
  }) => Promise<{
    orders: (Order & { status: string })[];
    hasNext: boolean;
    nextKey?: string | null;
  }>;
};
export async function reconcile(
  reader: Reader,
  verify: (order: Order) => Promise<boolean>,
) {
  const pending = await reader.getPendingOrders();
  let key: string | null | undefined;
  const seen = new Set<string>();
  for (let i = 0; i < 5; i++) {
    const history = await reader.getCompletedOrRefundedOrders({ key });
    for (const item of history.orders) {
      if (item.status === "REFUNDED" && !seen.has(item.orderId)) {
        await verify(item);
        seen.add(item.orderId);
      }
    }
    if (!history.hasNext || !history.nextKey || key === history.nextKey) break;
    key = history.nextKey;
  }
  for (const item of pending.orders) {
    if (seen.has(item.orderId)) continue;
    seen.add(item.orderId);
    if (await verify(item)) {
      if (
        !(await reader.completeProductGrant({
          params: { orderId: item.orderId },
        }))
      )
        throw Error("pending");
    }
  }
}
