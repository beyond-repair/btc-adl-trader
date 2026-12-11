import { emaSeries, macdSeries, rsiSeries, roundTo } from "./indicators.ts";
import type { Candle } from "./types.ts";

export const DEFAULT_DESK_SCRIPT = `entry when crossover(ema(close, 9), ema(close, 21)) and rsi(close, 14) < 60
exit when crossunder(ema(close, 9), ema(close, 21)) or rsi(close, 14) > 70
`;

type Node =
  | { k: "num"; v: number }
  | { k: "src"; name: "open" | "high" | "low" | "close" | "volume" }
  | { k: "call"; name: string; args: Node[] }
  | { k: "cmp"; op: ">" | "<" | ">=" | "<="; left: Node; right: Node }
  | { k: "and" | "or"; left: Node; right: Node };

type Tok = { k: "id" | "num" | "op" | "end"; v: string };

const OPS = new Set([">", "<", ">=", "<=", "(", ")", ","]);

export type ScriptTrade = {
  entryTime: number;
  exitTime: number;
  entry: number;
  exit: number;
  qty: number;
  fees: number;
  pnl: number;
};

export type ScriptRun = {
  ok: true;
  trades: ScriptTrade[];
  net: number;
  fees: number;
  markedUsdc: number;
  bars: number;
};

function tokenize(source: string): Tok[] {
  const out: Tok[] = [];
  const text = source.replace(/#.+$/gm, "");
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c <= " ") {
      i += 1;
      continue;
    }
    if (c === ">" || c === "<") {
      const two = text.slice(i, i + 2);
      if (two === ">=" || two === "<=") {
        out.push({ k: "op", v: two });
        i += 2;
        continue;
      }
      out.push({ k: "op", v: c });
      i += 1;
      continue;
    }
    if (OPS.has(c)) {
      out.push({ k: "op", v: c });
      i += 1;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && text[i + 1]! >= "0" && text[i + 1]! <= "9")) {
      let j = i + 1;
      while (j < text.length && ((text[j]! >= "0" && text[j]! <= "9") || text[j] === ".")) j += 1;
      out.push({ k: "num", v: text.slice(i, j) });
      i = j;
      continue;
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_") {
      let j = i + 1;
      while (j < text.length && /[A-Za-z0-9_]/.test(text[j]!)) j += 1;
      out.push({ k: "id", v: text.slice(i, j) });
      i = j;
      continue;
    }
    throw new Error(`Unexpected '${c}' in the script.`);
  }
  out.push({ k: "end", v: "" });
  return out;
}

function parse(source: string): { entry: Node[]; exit: Node[] } {
  const toks = tokenize(source);
  let i = 0;
  const peek = () => toks[i]!;
  const eat = (k?: Tok["k"], v?: string) => {
    const t = peek();
    if (k && t.k !== k) throw new Error(`Expected ${v ?? k}, found '${t.v || "end"}'.`);
    if (v && t.v !== v) throw new Error(`Expected ${v}, found '${t.v || "end"}'.`);
    i += 1;
    return t;
  };
  const expr = (): Node => or();
  const or = (): Node => {
    let left = and();
    while (peek().k === "id" && peek().v === "or") {
      eat("id", "or");
      left = { k: "or", left, right: and() };
    }
    return left;
  };
  const and = (): Node => {
    let left = cmp();
    while (peek().k === "id" && peek().v === "and") {
      eat("id", "and");
      left = { k: "and", left, right: cmp() };
    }
    return left;
  };
  const cmp = (): Node => {
    const left = primary();
    const op = peek();
    if (op.k === "op" && (op.v === ">" || op.v === "<" || op.v === ">=" || op.v === "<=")) {
      eat("op");
      return { k: "cmp", op: op.v as ">" | "<" | ">=" | "<=", left, right: primary() };
    }
    return left;
  };
  const primary = (): Node => {
    const t = peek();
    if (t.k === "num") {
      eat("num");
      const v = Number(t.v);
      if (!Number.isFinite(v)) throw new Error(`Bad number ${t.v}.`);
      return { k: "num", v };
    }
    if (t.k === "id" && (t.v === "open" || t.v === "high" || t.v === "low" || t.v === "close" || t.v === "volume")) {
      eat("id");
      return { k: "src", name: t.v };
    }
    if (t.k === "id") {
      const name = eat("id").v;
      eat("op", "(");
      const args: Node[] = [];
      if (!(peek().k === "op" && peek().v === ")")) {
        args.push(expr());
        while (peek().k === "op" && peek().v === ",") {
          eat("op", ",");
          args.push(expr());
        }
      }
      eat("op", ")");
      return { k: "call", name, args };
    }
    throw new Error(`Unexpected '${t.v || "end"}' in the script.`);
  };
  const entry: Node[] = [];
  const exit: Node[] = [];
  while (peek().k !== "end") {
    const which = eat("id").v;
    if (which !== "entry" && which !== "exit") throw new Error(`Expected entry or exit, found '${which}'.`);
    eat("id", "when");
    const node = expr();
    (which === "entry" ? entry : exit).push(node);
  }
  if (entry.length === 0 || exit.length === 0) throw new Error("The script needs one entry line and one exit line.");
  return { entry, exit };
}

function smaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function numSeries(node: Node, candles: Candle[], memo: Map<Node, (number | null)[]>): (number | null)[] {
  const hit = memo.get(node);
  if (hit) return hit;
  let out: (number | null)[];
  if (node.k === "num") out = candles.map(() => node.v);
  else if (node.k === "src") out = candles.map((c) => c[node.name]);
  else if (node.k === "call" && (node.name === "ema" || node.name === "sma" || node.name === "rsi")) {
    const src = numSeries(node.args[0]!, candles, memo);
    const period = literal(node.args[1]!);
    const values = src.map((v) => v ?? NaN);
    if (values.some((v) => !Number.isFinite(v))) throw new Error(`${node.name} needs a price series.`);
    if (node.name === "ema") out = emaSeries(values, period);
    else if (node.name === "sma") out = smaSeries(values, period);
    else out = rsiSeries(values, period);
  } else if (node.k === "call" && node.name === "macd") {
    const src = numSeries(node.args[0]!, candles, memo).map((v) => v ?? NaN);
    const fast = literal(node.args[1]!);
    const slow = literal(node.args[2]!);
    const signal = literal(node.args[3]!);
    out = macdSeries(src, fast, slow, signal).map((p) => p?.hist ?? null);
  } else if (node.k === "call" && (node.name === "crossover" || node.name === "crossunder")) {
    throw new Error(`${node.name} is a condition, not a price.`);
  } else throw new Error("That expression is not a price.");
  memo.set(node, out);
  return out;
}

function literal(node: Node): number {
  if (node.k !== "num" || !Number.isInteger(node.v) || node.v < 1) throw new Error("A length must be a whole number.");
  return node.v;
}

function boolSeries(node: Node, candles: Candle[], memo: Map<Node, (number | null)[]>): boolean[] {
  if (node.k === "and" || node.k === "or") {
    const left = boolSeries(node.left, candles, memo);
    const right = boolSeries(node.right, candles, memo);
    return left.map((v, i) => (node.k === "and" ? v && right[i]! : v || right[i]!));
  }
  if (node.k === "cmp") {
    const left = numSeries(node.left, candles, memo);
    const right = numSeries(node.right, candles, memo);
    return left.map((v, i) => {
      const b = right[i];
      if (v == null || b == null) return false;
      if (node.op === ">") return v > b;
      if (node.op === "<") return v < b;
      if (node.op === ">=") return v >= b;
      return v <= b;
    });
  }
  if (node.k === "call" && (node.name === "crossover" || node.name === "crossunder")) {
    const left = numSeries(node.args[0]!, candles, memo);
    const right = numSeries(node.args[1]!, candles, memo);
    return candles.map((_, i) => {
      if (i === 0) return false;
      const a0 = left[i - 1];
      const b0 = right[i - 1];
      const a1 = left[i];
      const b1 = right[i];
      if (a0 == null || b0 == null || a1 == null || b1 == null) return false;
      return node.name === "crossover" ? a0 <= b0 && a1 > b1 : a0 >= b0 && a1 < b1;
    });
  }
  throw new Error("A condition has to compare two values, or use and, or, crossover, or crossunder.");
}

/** Run an in-house script on candles already in memory. No network. */
export function runDeskScript(
  source: string,
  candles: Candle[],
  takerFee = 0.009,
  capital = 1000,
): ScriptRun | { ok: false; error: string } {
  try {
    const program = parse(source);
    const memo = new Map<Node, (number | null)[]>();
    const entry = candles.map(() => false);
    const exit = candles.map(() => false);
    for (const rule of program.entry) {
      boolSeries(rule, candles, memo).forEach((on, i) => {
        if (on) entry[i] = true;
      });
    }
    for (const rule of program.exit) {
      boolSeries(rule, candles, memo).forEach((on, i) => {
        if (on) exit[i] = true;
      });
    }
    let cash = capital;
    let qty = 0;
    let basis = 0;
    let entryPrice = 0;
    let entryTime = 0;
    let feeIn = 0;
    let fees = 0;
    const trades: ScriptTrade[] = [];
    for (let i = 0; i < candles.length; i++) {
      const price = candles[i]!.close;
      const rate = Math.max(0, takerFee);
      if (qty === 0 && entry[i]) {
        feeIn = roundTo((cash * rate) / (1 + rate), 8);
        const qtyNext = roundTo((cash - feeIn) / price, 8);
        if (qtyNext > 0 && cash > 0) {
          qty = qtyNext;
          basis = cash;
          entryPrice = price;
          entryTime = candles[i]!.time;
          fees = roundTo(fees + feeIn, 8);
          cash = 0;
        }
      } else if (qty > 0 && (exit[i] || i === candles.length - 1)) {
        const gross = qty * price;
        const feeOut = roundTo(gross * rate, 8);
        const proceeds = roundTo(gross - feeOut, 8);
        trades.push({
          entryTime,
          exitTime: candles[i]!.time,
          entry: entryPrice,
          exit: price,
          qty,
          fees: roundTo(feeIn + feeOut, 8),
          pnl: roundTo(proceeds - basis, 8),
        });
        fees = roundTo(fees + feeOut, 8);
        cash = proceeds;
        qty = 0;
      }
    }
    const closedNet = roundTo(
      trades.reduce((sum, trade) => sum + trade.pnl, 0),
      2,
    );
    return {
      ok: true,
      trades,
      net: closedNet,
      fees: roundTo(fees, 2),
      markedUsdc: roundTo(Math.max(0, closedNet) * 0.1, 2),
      bars: candles.length,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The script failed." };
  }
}

/** A fixed sample so the desk can run with the network off. */
export function sampleCandles(): Candle[] {
  const out: Candle[] = [];
  let price = 100;
  for (let i = 0; i < 80; i++) {
    const drift = i < 40 ? -0.4 : 0.8;
    const wave = Math.sin(i / 3) * 0.6;
    const next = Math.max(1, price + drift + wave);
    out.push({
      time: 1_700_000_000 + i * 3600,
      open: roundTo(price, 2),
      high: roundTo(Math.max(price, next) + 0.2, 2),
      low: roundTo(Math.min(price, next) - 0.2, 2),
      close: roundTo(next, 2),
      volume: 10 + (i % 5),
    });
    price = next;
  }
  return out;
}
