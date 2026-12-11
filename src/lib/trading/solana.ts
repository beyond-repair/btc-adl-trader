export type DestinationRead = {
  address: string;
  accountExists: boolean;
  usdc: number;
};

/** Public RPC results for one address. A missing account is an unread address, not proof it is wrong. */
export function parseDestinationRpc(address: string, accountRpc: unknown, tokenRpc: unknown): DestinationRead | null {
  if (!accountRpc || typeof accountRpc !== "object" || !tokenRpc || typeof tokenRpc !== "object") return null;
  if ("error" in accountRpc || "error" in tokenRpc) return null;
  const accountResult = (accountRpc as { result?: unknown }).result;
  const tokenResult = (tokenRpc as { result?: unknown }).result;
  if (!accountResult || typeof accountResult !== "object") return null;
  if (!tokenResult || typeof tokenResult !== "object") return null;
  const list = (tokenResult as { value?: unknown }).value;
  if (!Array.isArray(list)) return null;
  let usdc = 0;
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const info = (row as { account?: { data?: { parsed?: { info?: { tokenAmount?: { uiAmount?: unknown } } } } } }).account
      ?.data?.parsed?.info?.tokenAmount?.uiAmount;
    const amount = Number(info);
    if (Number.isFinite(amount) && amount >= 0) usdc += amount;
  }
  return {
    address,
    accountExists: (accountResult as { value?: unknown }).value != null,
    usdc: Math.round(usdc * 1e6) / 1e6,
  };
}