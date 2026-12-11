export const KRAKEN_STARTER_TAKER = 0.004;

export type VenueName = "coinbase" | "kraken";

export type CrossQuote = {
  buyVenue: VenueName;
  sellVenue: VenueName;
  grossPerBtc: number;
  feePerBtc: number;
  slipPerBtc: number;
  netPerBtc: number;
};

export type SizePace = {
  notional: number;
  btc: number;
  perCross: number;
  earnedPerMinute: number;
  meetsDollar: boolean;
};

export function betterCross(
  coinbase: { bid: number; ask: number },
  kraken: { bid: number; ask: number },
  coinbaseFee: number,
  krakenFee: number,
  slippageBps: number,
): CrossQuote {
  const coinbaseToKraken = leg("coinbase", coinbase.ask, coinbaseFee, "kraken", kraken.bid, krakenFee, slippageBps);
  const krakenToCoinbase = leg("kraken", kraken.ask, krakenFee, "coinbase", coinbase.bid, coinbaseFee, slippageBps);
  return coinbaseToKraken.netPerBtc >= krakenToCoinbase.netPerBtc ? coinbaseToKraken : krakenToCoinbase;
}

/** What one max-size cross would pay if repeated every minute. A loss is not income. */
export function paceAtSize(netPerBtc: number, equity: number, maxPositionPct: number, price: number): SizePace {
  const notional = Math.max(0, equity) * Math.max(0, maxPositionPct);
  const btc = price > 0 ? notional / price : 0;
  const perCross = btc * netPerBtc;
  const earnedPerMinute = perCross > 0 ? perCross : 0;
  return {
    notional,
    btc,
    perCross,
    earnedPerMinute,
    meetsDollar: earnedPerMinute >= 1,
  };
}

function leg(
  buyVenue: VenueName,
  buyAsk: number,
  buyFee: number,
  sellVenue: VenueName,
  sellBid: number,
  sellFee: number,
  slippageBps: number,
): CrossQuote {
  const grossPerBtc = sellBid - buyAsk;
  const feePerBtc = buyAsk * buyFee + sellBid * sellFee;
  const slipPerBtc = (buyAsk + sellBid) * (slippageBps / 10_000);
  return {
    buyVenue,
    sellVenue,
    grossPerBtc,
    feePerBtc,
    slipPerBtc,
    netPerBtc: grossPerBtc - feePerBtc - slipPerBtc,
  };
}
