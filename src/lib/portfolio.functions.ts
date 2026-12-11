import { createServerFn } from "@tanstack/react-start";
import {
  applyCommand,
  replay,
  SERVER_PORTFOLIO_LIMITS,
  type PortfolioCommand,
  type PortfolioEvent,
} from "./trading/portfolio.ts";

export type PortfolioSubmission = {
  events: PortfolioEvent[];
  command: PortfolioCommand;
};

/**
 * Server-side portfolio command. The client cannot submit an accepted order
 * directly. Buy and sell limits are the server limits, not the payload's.
 * This function does not place exchange orders.
 */
export const submitPortfolioCommand = createServerFn({ method: "POST" })
  .inputValidator((data: PortfolioSubmission) => data)
  .handler(async ({ data }) => {
    try {
      const state = replay(data.events);
      const command =
        data.command.kind === "stage-buy" || data.command.kind === "sell"
          ? { ...data.command, limits: SERVER_PORTFOLIO_LIMITS }
          : data.command;
      const result = applyCommand(state, command);
      return { ok: result.status !== "ignored", status: result.status, error: result.error, events: result.state.events };
    } catch (error) {
      return { ok: false, status: "ignored" as const, error: error instanceof Error ? error.message : "ledger rejected", events: data.events };
    }
  });
