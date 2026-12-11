export const FEE_SCHEDULE_AS_OF = "2026-09-16";

export const FEE_SCHEDULE_SOURCE =
  "https://www.coinbase.com/blog/were-lowering-fees-for-many-active-traders-on-coinbase-advanced";

export type FeeRegion = "US" | "EU_UK" | "INTL";

export type EntryTier = {
  region: FeeRegion;
  label: string;
  maker: number;
  taker: number;
};

/** Entry-tier spot rates from Coinbase's 16 Sep 2026 post. The VIP ladder is not public. */
export const ENTRY_TIERS: readonly EntryTier[] = [
  { region: "US", label: "United States", maker: 0.005, taker: 0.009 },
  { region: "EU_UK", label: "EU and UK", maker: 0.0025, taker: 0.005 },
  { region: "INTL", label: "Brazil, India, other international", maker: 0.0009, taker: 0.001 },
];

export const NEXT_TIER_VOLUME_USD = 10_000;

export function entryTier(region: FeeRegion = "US"): EntryTier {
  return ENTRY_TIERS.find((row) => row.region === region) ?? ENTRY_TIERS[0]!;
}

/** Immediate fills pay taker on the buy and taker on the sell. */
export function takerRoundTrip(region: FeeRegion = "US"): number {
  return entryTier(region).taker * 2;
}
