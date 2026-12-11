export const BROKERAGE_HOST = "api.coinbase.com";
export const BROKERAGE_PREFIX = "/api/v3/brokerage";

export const COINBASE_PATHS = {
  publicProduct: `${BROKERAGE_PREFIX}/market/products/BTC-USD`,
  accounts: `${BROKERAGE_PREFIX}/accounts`,
  orders: `${BROKERAGE_PREFIX}/orders`,
  fills: `${BROKERAGE_PREFIX}/orders/historical/fills`,
  keyPermissions: `${BROKERAGE_PREFIX}/key_permissions`,
  convertQuote: `${BROKERAGE_PREFIX}/convert/quote`,
} as const;

export function jwtUri(method: "GET" | "POST", path: string): string {
  if (!path.startsWith(BROKERAGE_PREFIX)) throw new Error("Refusing a path outside brokerage");
  return `${method} ${BROKERAGE_HOST}${path}`;
}

export type BrokerageProduct = {
  product: "BTC-USD";
  price: number;
  status: string;
  tradingDisabled: boolean;
};

export function parseBrokerageProduct(raw: unknown): BrokerageProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { product_id?: unknown; price?: unknown; status?: unknown; trading_disabled?: unknown };
  if (row.product_id !== "BTC-USD") return null;
  const price = Number(row.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    product: "BTC-USD",
    price,
    status: typeof row.status === "string" && row.status ? row.status : "unknown",
    tradingDisabled: row.trading_disabled === true,
  };
}

export type KeyPermissions = {
  canView: boolean;
  canTrade: boolean;
  canTransfer: boolean;
};

export function parseKeyPermissions(raw: unknown): KeyPermissions | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { can_view?: unknown; can_trade?: unknown; can_transfer?: unknown };
  if (typeof row.can_view !== "boolean") return null;
  return {
    canView: row.can_view,
    canTrade: row.can_trade === true,
    canTransfer: row.can_transfer === true,
  };
}

export type AccountCash = {
  usd: number;
  usdc: number;
  btc: number;
  quoteCash: number;
};

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Available USD, USDC, and BTC. Other coins are ignored. */
export function parseBrokerageAccounts(raw: unknown): AccountCash | null {
  if (!raw || typeof raw !== "object") return null;
  const accounts = (raw as { accounts?: unknown }).accounts;
  if (!Array.isArray(accounts)) return null;
  let usd = 0;
  let usdc = 0;
  let btc = 0;
  for (const row of accounts) {
    if (!row || typeof row !== "object") continue;
    const currency = String((row as { currency?: unknown }).currency ?? "").toUpperCase();
    const value = Number((row as { available_balance?: { value?: unknown } }).available_balance?.value);
    if (!Number.isFinite(value) || value < 0) continue;
    if (currency === "USD") usd += value;
    else if (currency === "USDC") usdc += value;
    else if (currency === "BTC") btc += value;
  }
  return {
    usd: money(usd),
    usdc: money(usdc),
    btc: Math.round(btc * 1e8) / 1e8,
    quoteCash: money(usd + usdc),
  };
}

export type MarketOrderRequest = {
  clientOrderId: string;
  side: "BUY" | "SELL";
  /** For BUY: quote size in USD. For SELL: base size in BTC. */
  size: number;
};

export type OrderPayload = {
  client_order_id: string;
  product_id: "BTC-USD";
  side: "BUY" | "SELL";
  order_configuration: {
    market_market_ioc: {
      quote_size?: string;
      base_size?: string;
    };
  };
};

/** Build a market IOC order body. Rejects zero or negative sizes. */
export function buildMarketOrder(req: MarketOrderRequest): OrderPayload | null {
  if (!req.clientOrderId || req.clientOrderId.length < 8 || req.clientOrderId.length > 64) return null;
  if (req.side !== "BUY" && req.side !== "SELL") return null;
  if (!Number.isFinite(req.size) || req.size <= 0) return null;
  const sizeStr = req.size.toFixed(req.side === "BUY" ? 2 : 8);
  const config: OrderPayload["order_configuration"]["market_market_ioc"] = {};
  if (req.side === "BUY") config.quote_size = sizeStr;
  else config.base_size = sizeStr;
  return {
    client_order_id: req.clientOrderId,
    product_id: "BTC-USD",
    side: req.side,
    order_configuration: { market_market_ioc: config },
  };
}

export type OrderResult = {
  success: boolean;
  orderId?: string;
  error?: string;
};

export function parseOrderResponse(raw: unknown): OrderResult {
  if (!raw || typeof raw !== "object") return { success: false, error: "Empty response" };
  const row = raw as { success?: unknown; order_id?: unknown; error_response?: { error?: unknown; message?: unknown } };
  if (row.success === true && typeof row.order_id === "string") {
    return { success: true, orderId: row.order_id };
  }
  const msg = row.error_response?.message ?? row.error_response?.error ?? "Order rejected";
  return { success: false, error: String(msg) };
}

function b64url(value: Buffer | string): string {
  const buf = typeof value === "string" ? Buffer.from(value) : value;
  return buf.toString("base64url");
}

function derToRaw(der: Buffer): Buffer {
  let offset = 2;
  if ((der[1]! & 0x80) !== 0) offset = 2 + (der[1]! & 0x7f);
  if (der[offset] !== 0x02) throw new Error("JWT signature was not an EC signature");
  const rLen = der[offset + 1] ?? 0;
  let r = der.subarray(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  if (der[offset] !== 0x02) throw new Error("JWT signature was not an EC signature");
  const sLen = der[offset + 1] ?? 0;
  let s = der.subarray(offset + 2, offset + 2 + sLen);
  if (r[0] === 0) r = r.subarray(1);
  if (s[0] === 0) s = s.subarray(1);
  if (r.length > 32 || s.length > 32) throw new Error("JWT signature was not P-256");
  const raw = Buffer.alloc(64);
  raw.set(r, 32 - r.length);
  raw.set(s, 64 - s.length);
  return raw;
}

export async function signRestJwt(keyName: string, pem: string, method: "GET" | "POST", path: string): Promise<string> {
  if (!keyName || keyName.length > 300) throw new Error("API key name is missing");
  if (!pem.includes("PRIVATE KEY")) throw new Error("API secret is not an EC private key");
  const { createSign, randomBytes } = await import("node:crypto");
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: "ES256",
    kid: keyName,
    nonce: randomBytes(16).toString("hex"),
    typ: "JWT",
  };
  const payload = {
    sub: keyName,
    iss: "cdp",
    nbf: now,
    exp: now + 120,
    uri: jwtUri(method, path),
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sign = createSign("SHA256");
  sign.update(signingInput);
  sign.end();
  return `${signingInput}.${b64url(derToRaw(sign.sign(pem)))}`;
}