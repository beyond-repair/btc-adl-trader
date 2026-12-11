//#region node_modules/.nitro/vite/services/ssr/assets/types-C1sg_twV.js
var FEE_SCHEDULE_AS_OF = "2026-09-16";
/** Entry-tier spot rates from Coinbase's 16 Sep 2026 post. The VIP ladder is not public. */
var ENTRY_TIERS = [
	{
		region: "US",
		label: "United States",
		maker: .005,
		taker: .009
	},
	{
		region: "EU_UK",
		label: "EU and UK",
		maker: .0025,
		taker: .005
	},
	{
		region: "INTL",
		label: "Brazil, India, other international",
		maker: 9e-4,
		taker: .001
	}
];
var NEXT_TIER_VOLUME_USD = 1e4;
function entryTier(region = "US") {
	return ENTRY_TIERS.find((row) => row.region === region) ?? ENTRY_TIERS[0];
}
var STRATEGY_VERSION = "adl-btc-1.1.0";
var APPROVED_SOLANA_USDC = "9dgmpqcPC9iRRiJvEc2i8AHKoMkiM8fosH4muuRETegY";
var SOLANA_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
var DEFAULT_CONFIG = {
	strategyVersion: STRATEGY_VERSION,
	startingCapital: 1e3,
	riskPerTrade: .005,
	maxDailyLoss: .02,
	maxDrawdown: .05,
	maxConcurrent: 1,
	minRewardRisk: 1.5,
	maxPositionPct: .25,
	takerFee: entryTier("US").taker,
	slippageBps: 5,
	atrMult: 1.5,
	payoutRatio: .1,
	minWithdrawalUsd: 10,
	minCashBuffer: 25,
	minNotionalUsd: 10
};
//#endregion
export { NEXT_TIER_VOLUME_USD as a, entryTier as c, FEE_SCHEDULE_AS_OF as i, DEFAULT_CONFIG as n, SOLANA_USDC_MINT as o, ENTRY_TIERS as r, STRATEGY_VERSION as s, APPROVED_SOLANA_USDC as t };
