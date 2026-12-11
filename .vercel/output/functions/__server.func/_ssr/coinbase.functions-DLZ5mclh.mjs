import { t as createServerFn } from "./ssr.mjs";
import { t as createServerRpc } from "./createServerRpc-A6pJPYTF.mjs";
import { o as SOLANA_USDC_MINT, t as APPROVED_SOLANA_USDC } from "./types-C1sg_twV.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/coinbase.functions-DLZ5mclh.js
var BROKERAGE_HOST = "api.coinbase.com";
var BROKERAGE_PREFIX = "/api/v3/brokerage";
var COINBASE_PATHS = {
	publicProduct: `${BROKERAGE_PREFIX}/market/products/BTC-USD`,
	accounts: `${BROKERAGE_PREFIX}/accounts`,
	orders: `${BROKERAGE_PREFIX}/orders`,
	fills: `${BROKERAGE_PREFIX}/orders/historical/fills`,
	keyPermissions: `${BROKERAGE_PREFIX}/key_permissions`,
	convertQuote: `${BROKERAGE_PREFIX}/convert/quote`
};
function jwtUri(method, path) {
	if (!path.startsWith("/api/v3/brokerage")) throw new Error("Refusing a path outside brokerage");
	return `${method} ${BROKERAGE_HOST}${path}`;
}
function parseBrokerageProduct(raw) {
	if (!raw || typeof raw !== "object") return null;
	const row = raw;
	if (row.product_id !== "BTC-USD") return null;
	const price = Number(row.price);
	if (!Number.isFinite(price) || price <= 0) return null;
	return {
		product: "BTC-USD",
		price,
		status: typeof row.status === "string" && row.status ? row.status : "unknown",
		tradingDisabled: row.trading_disabled === true
	};
}
function parseKeyPermissions(raw) {
	if (!raw || typeof raw !== "object") return null;
	const row = raw;
	if (typeof row.can_view !== "boolean") return null;
	return {
		canView: row.can_view,
		canTrade: row.can_trade === true,
		canTransfer: row.can_transfer === true
	};
}
function money(value) {
	return Math.round(value * 100) / 100;
}
/** Available USD, USDC, and BTC. Other coins are ignored. */
function parseBrokerageAccounts(raw) {
	if (!raw || typeof raw !== "object") return null;
	const accounts = raw.accounts;
	if (!Array.isArray(accounts)) return null;
	let usd = 0;
	let usdc = 0;
	let btc = 0;
	for (const row of accounts) {
		if (!row || typeof row !== "object") continue;
		const currency = String(row.currency ?? "").toUpperCase();
		const value = Number(row.available_balance?.value);
		if (!Number.isFinite(value) || value < 0) continue;
		if (currency === "USD") usd += value;
		else if (currency === "USDC") usdc += value;
		else if (currency === "BTC") btc += value;
	}
	return {
		usd: money(usd),
		usdc: money(usdc),
		btc: Math.round(btc * 1e8) / 1e8,
		quoteCash: money(usd + usdc)
	};
}
function b64url(value) {
	return (typeof value === "string" ? Buffer.from(value) : value).toString("base64url");
}
function derToRaw(der) {
	let offset = 2;
	if ((der[1] & 128) !== 0) offset = 2 + (der[1] & 127);
	if (der[offset] !== 2) throw new Error("JWT signature was not an EC signature");
	const rLen = der[offset + 1] ?? 0;
	let r = der.subarray(offset + 2, offset + 2 + rLen);
	offset = offset + 2 + rLen;
	if (der[offset] !== 2) throw new Error("JWT signature was not an EC signature");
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
async function signRestJwt(keyName, pem, method, path) {
	if (!keyName || keyName.length > 300) throw new Error("API key name is missing");
	if (!pem.includes("PRIVATE KEY")) throw new Error("API secret is not an EC private key");
	const { createSign, randomBytes } = await import("node:crypto");
	const now = Math.floor(Date.now() / 1e3);
	const header = {
		alg: "ES256",
		kid: keyName,
		nonce: randomBytes(16).toString("hex"),
		typ: "JWT"
	};
	const payload = {
		sub: keyName,
		iss: "cdp",
		nbf: now,
		exp: now + 120,
		uri: jwtUri(method, path)
	};
	const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
	const sign = createSign("SHA256");
	sign.update(signingInput);
	sign.end();
	return `${signingInput}.${b64url(derToRaw(sign.sign(pem)))}`;
}
function finite(value) {
	return value != null && Number.isFinite(value);
}
function authorizeExecution(snapshot, mode, intent = "increase") {
	const reasons = [];
	const reducing = intent === "reduce";
	if (!finite(snapshot.orderNotional) || snapshot.orderNotional < 0) reasons.push("order size is unknown");
	if (!finite(snapshot.maxOrderNotional) || snapshot.maxOrderNotional < 0) reasons.push("maximum order size is unknown");
	else if (finite(snapshot.orderNotional) && snapshot.orderNotional > snapshot.maxOrderNotional + 1e-9) reasons.push("order exceeds maximum size");
	if (!reducing) {
		if (!finite(snapshot.positionNotional) || snapshot.positionNotional < 0) reasons.push("position exposure is unknown");
		if (!finite(snapshot.maxPositionNotional) || snapshot.maxPositionNotional < 0) reasons.push("maximum position is unknown");
		else if (finite(snapshot.positionNotional) && finite(snapshot.orderNotional) && snapshot.positionNotional + snapshot.orderNotional > snapshot.maxPositionNotional + 1e-9) reasons.push("order exceeds position exposure");
		if (!finite(snapshot.availableBalance) || snapshot.availableBalance < 0) reasons.push("available balance is unknown");
		else if (finite(snapshot.orderNotional) && snapshot.orderNotional > snapshot.availableBalance + 1e-9) reasons.push("insufficient balance");
		if (!finite(snapshot.dailyLoss)) reasons.push("daily loss is unknown");
		else if (!finite(snapshot.maxDailyLoss)) reasons.push("daily loss limit is unknown");
		else if (snapshot.dailyLoss >= snapshot.maxDailyLoss) reasons.push("daily loss breach");
		if (!finite(snapshot.drawdown)) reasons.push("drawdown is unknown");
		else if (!finite(snapshot.maxDrawdown)) reasons.push("drawdown limit is unknown");
		else if (snapshot.drawdown >= snapshot.maxDrawdown) reasons.push("drawdown breach");
		if (snapshot.systemHalted == null) reasons.push("halt state is unknown");
		else if (snapshot.systemHalted) reasons.push("system halt");
	} else if (snapshot.systemHalted == null) reasons.push("halt state is unknown");
	if (!finite(snapshot.marketDataAgeMs) || snapshot.marketDataAgeMs < 0) reasons.push("market data freshness is unknown");
	else if (!finite(snapshot.maxMarketDataAgeMs)) reasons.push("market data age limit is unknown");
	else if (snapshot.marketDataAgeMs > snapshot.maxMarketDataAgeMs) reasons.push("stale market data");
	if (snapshot.duplicate == null) reasons.push("duplicate status is unknown");
	else if (snapshot.duplicate) reasons.push("duplicate execution");
	if (snapshot.gatesPassed == null || snapshot.ownerAuthorized == null) reasons.push("authorization state is unknown");
	else if (mode === "live" && (snapshot.gatesPassed !== true || snapshot.ownerAuthorized !== true)) reasons.push("acceptance gates have not passed or owner has not authorized");
	if (mode === "live") {
		reasons.push("LIVE_ORDER_ALLOWED is false");
		return {
			allowed: false,
			reasons
		};
	}
	return {
		allowed: reasons.length === 0,
		reasons
	};
}
/** Public RPC results for one address. A missing account is an unread address, not proof it is wrong. */
function parseDestinationRpc(address, accountRpc, tokenRpc) {
	if (!accountRpc || typeof accountRpc !== "object" || !tokenRpc || typeof tokenRpc !== "object") return null;
	if ("error" in accountRpc || "error" in tokenRpc) return null;
	const accountResult = accountRpc.result;
	const tokenResult = tokenRpc.result;
	if (!accountResult || typeof accountResult !== "object") return null;
	if (!tokenResult || typeof tokenResult !== "object") return null;
	const list = tokenResult.value;
	if (!Array.isArray(list)) return null;
	let usdc = 0;
	for (const row of list) {
		if (!row || typeof row !== "object") continue;
		const info = row.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
		const amount = Number(info);
		if (Number.isFinite(amount) && amount >= 0) usdc += amount;
	}
	return {
		address,
		accountExists: accountResult.value != null,
		usdc: Math.round(usdc * 1e6) / 1e6
	};
}
async function readPublicProduct() {
	try {
		const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.publicProduct}`, {
			headers: {
				accept: "application/json",
				"user-agent": "adl-btc-trader"
			},
			signal: AbortSignal.timeout(8e3)
		});
		if (!res.ok) return {
			ok: false,
			error: `Brokerage returned ${res.status}`
		};
		const parsed = parseBrokerageProduct(await res.json());
		if (!parsed) return {
			ok: false,
			error: "Brokerage product was not BTC-USD"
		};
		return {
			ok: true,
			...parsed
		};
	} catch {
		return {
			ok: false,
			error: "Brokerage could not be reached"
		};
	}
}
async function rpc(method, params) {
	const res = await fetch("https://api.mainnet-beta.solana.com", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params
		}),
		signal: AbortSignal.timeout(8e3)
	});
	if (!res.ok) throw new Error(String(res.status));
	return res.json();
}
async function readDestination() {
	try {
		const [account, tokens] = await Promise.all([rpc("getAccountInfo", [APPROVED_SOLANA_USDC, { encoding: "base64" }]), rpc("getTokenAccountsByOwner", [
			APPROVED_SOLANA_USDC,
			{ mint: SOLANA_USDC_MINT },
			{ encoding: "jsonParsed" }
		])]);
		const read = parseDestinationRpc(APPROVED_SOLANA_USDC, account, tokens);
		if (!read) return { state: "unreachable" };
		return {
			state: "read",
			read
		};
	} catch {
		return { state: "unreachable" };
	}
}
async function readBalances(keyName, secret, canView) {
	if (!canView) return { state: "needs_view" };
	try {
		const token = await signRestJwt(keyName, secret, "GET", COINBASE_PATHS.accounts);
		const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.accounts}?limit=250`, {
			headers: {
				accept: "application/json",
				authorization: `Bearer ${token}`
			},
			signal: AbortSignal.timeout(8e3)
		});
		if (!res.ok) return {
			state: "rejected",
			error: `Accounts returned ${res.status}`
		};
		const cash = parseBrokerageAccounts(await res.json());
		if (!cash) return {
			state: "rejected",
			error: "Account list was not readable"
		};
		return {
			state: "read",
			cash
		};
	} catch {
		return {
			state: "rejected",
			error: "Account list could not be read"
		};
	}
}
var fetchCoinbaseLink_createServerFn_handler = createServerRpc({
	id: "9f524c90d3373fb302ec1383c9a3b2e6ab41608bece97af06f92e8021da836ec",
	name: "fetchCoinbaseLink",
	filename: "src/lib/coinbase.functions.ts"
}, (opts) => fetchCoinbaseLink.__executeServer(opts));
var fetchCoinbaseLink = createServerFn({ method: "GET" }).handler(fetchCoinbaseLink_createServerFn_handler, async () => {
	const [publicBook, destination] = await Promise.all([readPublicProduct(), readDestination()]);
	const keyName = process.env.COINBASE_API_KEY_NAME?.trim() ?? "";
	const secret = (process.env.COINBASE_API_KEY_SECRET ?? "").replace(/\\n/g, "\n").trim();
	const base = {
		checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
		publicBook,
		destination,
		ordersArmed: false,
		cashAppSend: "not_on_advanced_trade"
	};
	if (!keyName || !secret) return {
		...base,
		account: { state: "not_configured" },
		balances: { state: "not_configured" }
	};
	try {
		const token = await signRestJwt(keyName, secret, "GET", COINBASE_PATHS.keyPermissions);
		const res = await fetch(`https://${BROKERAGE_HOST}${COINBASE_PATHS.keyPermissions}`, {
			headers: {
				accept: "application/json",
				authorization: `Bearer ${token}`
			},
			signal: AbortSignal.timeout(8e3)
		});
		if (!res.ok) return {
			...base,
			account: {
				state: "rejected",
				error: `Coinbase refused the key (${res.status})`
			},
			balances: {
				state: "rejected",
				error: "Balances were not read."
			}
		};
		const permissions = parseKeyPermissions(await res.json());
		if (!permissions) return {
			...base,
			account: {
				state: "rejected",
				error: "Permissions response was not readable"
			},
			balances: {
				state: "rejected",
				error: "Balances were not read."
			}
		};
		const balances = await readBalances(keyName, secret, permissions.canView);
		const ordersArmed = false;
		return {
			...base,
			ordersArmed,
			account: {
				state: "linked",
				permissions
			},
			balances
		};
	} catch {
		return {
			...base,
			account: {
				state: "rejected",
				error: "The key could not be used"
			},
			balances: {
				state: "rejected",
				error: "Balances were not read."
			}
		};
	}
});
var placeMarketOrder_createServerFn_handler = createServerRpc({
	id: "b8b7065d06f691004e36f9db137bcc7b1d952e2dcf251312a914023c74b47baf",
	name: "placeMarketOrder",
	filename: "src/lib/coinbase.functions.ts"
}, (opts) => placeMarketOrder.__executeServer(opts));
var placeMarketOrder = createServerFn({ method: "POST" }).inputValidator((data) => data).handler(placeMarketOrder_createServerFn_handler, async ({ data }) => {
	return {
		success: false,
		error: `Live orders are disabled. ${authorizeExecution({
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
			ownerAuthorized: null
		}, "live").reasons[0] ?? "Rejected."}`
	};
});
//#endregion
export { fetchCoinbaseLink_createServerFn_handler, placeMarketOrder_createServerFn_handler };
