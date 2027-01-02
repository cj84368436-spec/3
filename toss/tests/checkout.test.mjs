import test from "node:test";
import assert from "node:assert/strict";
import { checkout, matchProducts } from "../checkout.ts";
const catalog = [
  { n: 10, sku: "s" },
  { n: 25, sku: "l" },
];
const item = { sku: "s", type: "CONSUMABLE", displayAmount: "1,903원" };
test("use only unique server-mapped consumables and SDK price", () => {
  assert.deepEqual(matchProducts([item, { ...item, sku: "x" }], catalog), [
    { sku: "s", n: 10, displayAmount: "1,903원" },
  ]);
  assert.deepEqual(matchProducts([item, item], catalog), []);
  assert.deepEqual(
    matchProducts([{ ...item, type: "SUBSCRIPTION" }], catalog),
    [],
  );
  assert.throws(() => matchProducts([item], [catalog[0], catalog[0]]));
});
const data = { orderId: "a" };
const event = { type: "success", data };
test("duplicate callbacks verify once; success waits for same order", async () => {
  let calls = 0,
    closed = 0;
  await checkout(
    ({ options, onEvent }) => {
      const grant = options.processProductGrant;
      Promise.all([grant(data), grant(data)]).then((ok) => {
        assert.deepEqual(ok, [true, true]);
        onEvent(event);
      });
      return () => closed++;
    },
    "s",
    async () => {
      calls++;
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.equal(closed, 1);
});
for (const mode of [
  "cancel",
  "timeout",
  "missing grant",
  "wrong id",
  "offline",
  "unverified",
]) {
  test(mode + " cannot report success", async () => {
    let closed = 0;
    await assert.rejects(
      checkout(
        ({ options, onEvent, onError }) => {
          if (mode === "cancel") onError(Error());
          else if (mode === "missing grant") onEvent(event);
          else if (mode !== "timeout")
            options
              .processProductGrant(data)
              .then(() =>
                onEvent(
                  mode === "wrong id"
                    ? { ...event, data: { orderId: "b" } }
                    : event,
                ),
              );
          return () => closed++;
        },
        "s",
        async () => {
          if (mode === "offline") throw Error();
          return mode !== "unverified";
        },
        50,
      ),
    );
    assert.equal(closed, 1);
  });
}
