import assert from "node:assert/strict";
import test from "node:test";
import { parseBrokerageAccounts } from "./coinbase.ts";
import { parseDestinationRpc } from "./solana.ts";

test("account cash sums available USD and USDC and ignores other coins", () => {
  const parsed = parseBrokerageAccounts({
    accounts: [
      { currency: "USD", available_balance: { value: "250.50", currency: "USD" } },
      { currency: "USDC", available_balance: { value: "10", currency: "USDC" } },
      { currency: "BTC", available_balance: { value: "0.015", currency: "BTC" } },
      { currency: "ETH", available_balance: { value: "3", currency: "ETH" } },
    ],
  });
  assert.deepEqual(parsed, { usd: 250.5, usdc: 10, btc: 0.015, quoteCash: 260.5 });
  assert.equal(parseBrokerageAccounts({}), null);
  assert.deepEqual(parseBrokerageAccounts({ accounts: [] }), { usd: 0, usdc: 0, btc: 0, quoteCash: 0 });
});

test("an empty Solana address is unread, not rejected", () => {
  const read = parseDestinationRpc(
    "9dgmpqcPC9iRRiJvEc2i8AHKoMkiM8fosH4muuRETegY",
    { result: { value: null } },
    { result: { value: [] } },
  );
  assert.equal(read?.accountExists, false);
  assert.equal(read?.usdc, 0);
  const funded = parseDestinationRpc(
    "addr",
    { result: { value: { owner: "11111111111111111111111111111111" } } },
    { result: { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: 12.5 } } } } } }] } },
  );
  assert.equal(funded?.accountExists, true);
  assert.equal(funded?.usdc, 12.5);
  assert.equal(parseDestinationRpc("addr", { error: { message: "no" } }, { result: { value: [] } }), null);
});
