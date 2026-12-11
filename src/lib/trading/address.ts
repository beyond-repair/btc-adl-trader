import { APPROVED_SOLANA_USDC, SOLANA_USDC_MINT } from "./types.ts";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

export type AddressCheck = {
  ok: boolean;
  reasons: string[];
};

export function inspectAddress(address: string): AddressCheck {
  const reasons: string[] = [];
  if (address.startsWith("0x")) {
    reasons.push("Ethereum-style address rejected. USDC must settle on Solana.");
  }
  if (!BASE58.test(address)) {
    reasons.push("Address is not Solana base58.");
  }
  if (address.length < 32 || address.length > 44) {
    reasons.push(`Unexpected length ${address.length}.`);
  }
  if (address !== APPROVED_SOLANA_USDC) {
    reasons.push("Address is not the owner-approved Cash App Solana destination.");
  }
  return { ok: reasons.length === 0, reasons };
}

export function assertApprovedDestination(address: string, network: string, asset: string, mint: string): AddressCheck {
  const reasons: string[] = [];
  const base = inspectAddress(address);
  reasons.push(...base.reasons);
  if (network.toLowerCase() !== "solana") {
    reasons.push(`Network ${network} rejected. Only Solana is approved.`);
  }
  if (asset.toUpperCase() !== "USDC") {
    reasons.push(`Asset ${asset} rejected. Only USDC is approved.`);
  }
  if (mint !== SOLANA_USDC_MINT) {
    reasons.push("USDC mint does not match the Solana USDC mint.");
  }
  return { ok: reasons.length === 0, reasons };
}
