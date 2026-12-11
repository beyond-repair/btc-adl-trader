import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
  COINBASE_PATHS,
  jwtUri,
  parseBrokerageProduct,
  parseKeyPermissions,
  signRestJwt,
  buildMarketOrder,
  parseOrderResponse,
} from "./coinbase.ts";

test("brokerage JWT uri matches Coinbase CDP format", () => {
  assert.equal(
    jwtUri("GET", COINBASE_PATHS.keyPermissions),
    "GET api.coinbase.com/api/v3/brokerage/key_permissions",
  );
  assert.throws(() => jwtUri("GET", "/v2/accounts"));
});

test("public product parse keeps BTC-USD price and rejects a substitute", () => {
  const parsed = parseBrokerageProduct({
    product_id: "BTC-USD",
    price: "59942.5",
    status: "online",
    trading_disabled: false,
  });
  assert.equal(parsed?.price, 59942.5);
  assert.equal(parsed?.tradingDisabled, false);
  assert.equal(parseBrokerageProduct({ product_id: "ETH-USD", price: "1" }), null);
  assert.equal(parseBrokerageProduct({ product_id: "BTC-USD", price: "0" }), null);
});

test("permissions require an explicit view flag", () => {
  assert.deepEqual(parseKeyPermissions({ can_view: true, can_trade: false }), {
    canView: true,
    canTrade: false,
    canTransfer: false,
  });
  assert.equal(parseKeyPermissions({ can_trade: true }), null);
});

test("market order builder rejects bad sizes and builds quote or base", () => {
  const buy = buildMarketOrder({ clientOrderId: "test-order-001", side: "BUY", size: 1.5 });
  assert.equal(buy?.side, "BUY");
  assert.equal(buy?.order_configuration.market_market_ioc.quote_size, "1.50");
  assert.equal(buildMarketOrder({ clientOrderId: "x", side: "BUY", size: 1 }), null);
  assert.equal(buildMarketOrder({ clientOrderId: "test-order-002", side: "BUY", size: 0 }), null);
  const sell = buildMarketOrder({ clientOrderId: "test-order-003", side: "SELL", size: 0.00001 });
  assert.equal(sell?.order_configuration.market_market_ioc.base_size, "0.00001000");
});

test("order response parse keeps success and error", () => {
  assert.deepEqual(parseOrderResponse({ success: true, order_id: "abc" }), { success: true, orderId: "abc" });
  assert.equal(parseOrderResponse({ success: false, error_response: { message: "insufficient" } }).error, "insufficient");
  assert.equal(parseOrderResponse(null).success, false);
});

test("ES256 JWT signs the brokerage uri and expires in two minutes", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const token = await signRestJwt("organizations/o/apiKeys/k", pem, "GET", COINBASE_PATHS.accounts);
  const [h, p, s] = token.split(".");
  assert.equal(token.split(".").length, 3);
  const header = JSON.parse(Buffer.from(h, "base64url").toString()) as { alg: string; kid: string };
  const payload = JSON.parse(Buffer.from(p, "base64url").toString()) as { iss: string; uri: string; exp: number; nbf: number };
  assert.equal(header.alg, "ES256");
  assert.equal(header.kid, "organizations/o/apiKeys/k");
  assert.equal(payload.iss, "cdp");
  assert.equal(payload.uri, "GET api.coinbase.com/api/v3/brokerage/accounts");
  assert.equal(payload.exp - payload.nbf, 120);
  const verify = createVerify("SHA256");
  verify.update(`${h}.${p}`);
  verify.end();
  const raw = Buffer.from(s, "base64url");
  const r = raw.subarray(0, 32);
  const sigS = raw.subarray(32);
  const encodeInt = (n: Buffer) => {
    const body = n[0] & 0x80 ? Buffer.concat([Buffer.from([0]), n]) : n;
    return Buffer.concat([Buffer.from([0x02, body.length]), body]);
  };
  const rEnc = encodeInt(r);
  const sEnc = encodeInt(sigS);
  const body = Buffer.concat([rEnc, sEnc]);
  const der = Buffer.concat([Buffer.from([0x30, body.length]), body]);
  assert.equal(verify.verify(publicKey, der), true);
});