import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../reconcile.ts";

test("callback lost and network interrupted after grant: complete only on verified retry", async () => {
  const item = { orderId: "one", sku: "small" };
  let verified = 0,
    finished = 0;
  const reader = {
    getPendingOrders: async () => ({ orders: [item, item] }),
    completeProductGrant: async ({ params }) => {
      assert.equal(params.orderId, "one");
      finished++;
      return true;
    },
    getCompletedOrRefundedOrders: async () => ({ orders: [], hasNext: false }),
  };
  const verify = async () => {
    if (!verified++) throw Error("offline");
    return true;
  };
  await assert.rejects(reconcile(reader, verify));
  assert.equal(finished, 0);
  await reconcile(reader, verify);
  assert.equal(finished, 1);
  assert.equal(verified, 2);
});
test("refund on next page supersedes pending hint, unverified orders are not completed", async () => {
  const order = { orderId: "one", sku: "small" };
  const seen = [];
  await reconcile(
    {
      getPendingOrders: async () => ({
        orders: [order, { ...order, orderId: "two" }],
      }),
      completeProductGrant: async () => assert.fail(),
      getCompletedOrRefundedOrders: async ({ key }) =>
        key
          ? { orders: [{ ...order, status: "REFUNDED" }], hasNext: false }
          : { orders: [], hasNext: true, nextKey: "next" },
    },
    async (item) => {
      seen.push(item.orderId);
      return false;
    },
  );
  assert.deepEqual(seen, ["one", "two"]);
});
