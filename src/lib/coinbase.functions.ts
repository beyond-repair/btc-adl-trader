import { createServerFn } from "@tanstack/react-start";
import { APPROVED_SOLANA_USDC, SOLANA_USDC_MINT } from "./trading/types.ts";
import {
  BROKERAGE_HOST,
  COINBASE_PATHS,
  parseBrokerageAccounts,
  parseBrokerageProduct,
  parseKeyPermissions,
  signRestJwt,
  type AccountCash,
  type KeyPermissions,
  type OrderResult,
} from "./trading/coinbase.ts";
import { authorizeExecution } from "./trading/risk.ts";
import { parseDestinationRpc, type DestinationRead } from "./trading/solana.ts";

export type CoinbaseLink = {
  checkedAt: string;
  publicBook:
    | { ok: true; product: "BTC-USD"; price: number; status: string; tradingDisabled: boolean }
    | { ok: false; error: string };
  account:
    | { state: "not_configured" }
    | { state: "linked"; permissions: KeyPermissions }
    | { state: "rejected"; error: string };
  balances:
    | { state: "not_configured" }
    | { state: "needs_view" }
    | { state: "read"; cash: AccountCash }
    | { state: "rejected"; error: string };
  destination: { state: "read"; read: DestinationRead } | { state: "unreachable" };
  ordersArmed: boolean;
  cashAppSend: "not_on_advanced_trade";
};

async function readPublicProduct(): Promise<CoinbaseLink["publicBook"]> {
  try {
    const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.publicProduct}`, {
      headers: { accept: "application/json", "user-agent": "adl-btc-trader" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, error: `Brokerage returned ${res.status}` };
    const parsed = parseBrokerageProduct(await res.json());
    if (!parsed) return { ok: false, error: "Brokerage product was not BTC-USD" };
    return { ok: true, ...parsed };
  } catch {
    return { ok: false, error: "Brokerage could not be reached" };
  }
}

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch("https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function readDestination(): Promise<CoinbaseLink["destination"]> {
  try {
    const [account, tokens] = await Promise.all([
      rpc("getAccountInfo", [APPROVED_SOLANA_USDC, { encoding: "base64" }]),
      rpc("getTokenAccountsByOwner", [APPROVED_SOLANA_USDC, { mint: SOLANA_USDC_MINT }, { encoding: "jsonParsed" }]),
    ]);
    const read = parseDestinationRpc(APPROVED_SOLANA_USDC, account, tokens);
    if (!read) return { state: "unreachable" };
    return { state: "read", read };
  } catch {
    return { state: "unreachable" };
  }
}

async function readBalances(keyName: string, secret: string, canView: boolean): Promise<CoinbaseLink["balances"]> {
  if (!canView) return { state: "needs_view" };
  try {
    const token = await signRestJwt(keyName, secret, "GET", COINBASE_PATHS.accounts);
    const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.accounts}?limit=250`, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { state: "rejected", error: `Accounts returned ${res.status}` };
    const cash = parseBrokerageAccounts(await res.json());
    if (!cash) return { state: "rejected", error: "Account list was not readable" };
    return { state: "read", cash };
  } catch {
    return { state: "rejected", error: "Account list could not be read" };
  }
}

export const fetchCoinbaseLink = createServerFn({ method: "GET" }).handler(async (): Promise<CoinbaseLink> => {
  const [publicBook, destination] = await Promise.all([readPublicProduct(), readDestination()]);
  const keyName = process.env.COINBASE_API_KEY_NAME?.trim() ?? "";
  const secret = (process.env.COINBASE_API_KEY_SECRET ?? "").replace(/\\n/g, "\n").trim();
  const checkedAt = new Date().toISOString();
  const base = { checkedAt, publicBook, destination, ordersArmed: false, cashAppSend: "not_on_advanced_trade" as const };
  if (!keyName || !secret) return { ...base, account: { state: "not_configured" }, balances: { state: "not_configured" } };
  try {
    const token = await signRestJwt(keyName, secret, "GET", COINBASE_PATHS.keyPermissions);
    const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.keyPermissions}`, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        ...base,
        account: { state: "rejected", error: `Coinbase refused the key (${res.status})` },
        balances: { state: "rejected", error: "Balances were not read." },
      };
    }
    const permissions = parseKeyPermissions(await res.json());
    if (!permissions) {
      return {
        ...base,
        account: { state: "rejected", error: "Permissions response was not readable" },
        balances: { state: "rejected", error: "Balances were not read." },
      };
    }
    const balances = await readBalances(keyName, secret, permissions.canView);
    // Live orders require full acceptance gates + explicit owner authorization.
    // API can_trade is capability only, never sufficient authorization.
    const ordersArmed = false;
    return { ...base, ordersArmed, account: { state: "linked", permissions }, balances };
  } catch {
    return {
      ...base,
      account: { state: "rejected", error: "The key could not be used" },
      balances: { state: "rejected", error: "Balances were not read." },
    };
  }
});

export type PlaceOrderInput = {
  side: "BUY" | "SELL";
  size: number;
  clientOrderId: string;
};

export const placeMarketOrder = createServerFn({ method: "POST" })
  .inputValidator((data: PlaceOrderInput) => data)
  .handler(async ({ data }): Promise<OrderResult> => {
    const decision = authorizeExecution(
      {
        positionNotional: null,
        maxPositionNotional: null,
        orderNotional: Number.isFinite(data.size) ? data.size : null,
        maxOrderNotional: null,
        availableBalance: null,
        dailyLoss: null,
        maxDailyLoss: null,
        drawdown: null,
        maxDrawdown: null,
        marketDataAgeMs: null,
        maxMarketDataAgeMs: null,
        duplicate: null,
        systemHalted: null,
        gatesPassed: null,
        ownerAuthorized: null,
      },
      "live",
    );
    return {
      success: false,
      error: `Live orders are disabled. ${decision.reasons[0] ?? "Rejected."}`,
    };
  });