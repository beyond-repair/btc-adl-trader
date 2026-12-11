export type Seat = "operator" | "guest";

export const PLATFORM_FEE = 0.1;

function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

export type SeatSplit = {
  seat: Seat;
  feeRate: number;
  toOperator: number;
  traderKeeps: number;
  note: string;
};

/** Closed profit only. A loss marks nothing. Nothing in this split is transferred. */
export function seatSplit(closedProfit: number, seat: Seat): SeatSplit {
  const profit = cents(Math.max(0, closedProfit));
  if (seat === "operator") {
    const toOperator = cents(profit * PLATFORM_FEE);
    return {
      seat,
      feeRate: 0,
      toOperator,
      traderKeeps: cents(profit - toOperator),
      note: "Operator seat. No platform fee. The 10% mark is this account's own Cash App sweep, and it is not sent.",
    };
  }
  const toOperator = cents(profit * PLATFORM_FEE);
  return {
    seat,
    feeRate: PLATFORM_FEE,
    toOperator,
    traderKeeps: cents(profit - toOperator),
    note: "Guest seat. 10% of closed profit is marked for the operator. The guest keeps the rest. Nothing is sent.",
  };
}
