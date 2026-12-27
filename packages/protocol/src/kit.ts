/** What a team needs to build one of the concept bots. Written by packages/cad-import/scripts/build-robot-kit.ts. */
export interface RobotKit {
  /** Day the shop prices were read, YYYY-MM-DD. */
  pricesRead: string;
  /** The exchange rate on that day. */
  rupeesPerDollar: number;
  /** What a team should know before it spends money. */
  problems: string[];
  prints: {
    name: string;
    count: number;
    material: string;
    walls: number;
    /** % */
    infill: number;
    /** Weight of one, printed solid: the most filament it can take. */
    grams: number;
    /** mm */
    size: [number, number, number];
    /** Its name inside prints.zip. */
    file: string;
  }[];
  buy: {
    name: string;
    /** How many to order: packs, for things sold in packs. */
    count: number;
    /** US dollars each. */
    price: number;
    url?: string;
    note?: string;
    /** The price is an estimate, not read from a shop. */
    guess?: true;
  }[];
  /** Parts a workshop has to cut or machine. */
  make: {
    name: string;
    count: number;
    material: string;
    by: string;
    /** US dollars for all of them, always a rough guess. */
    price: number;
  }[];
}

/** US dollars: prices read from shops, and everything that is only an estimate. */
export function kitCost(kit: RobotKit): { read: number; guessed: number; total: number } {
  const sum = (lines: { count: number; price: number }[]) => lines.reduce((t, l) => t + l.count * l.price, 0);
  const read = sum(kit.buy.filter((b) => !b.guess));
  const guessed = sum(kit.buy.filter((b) => b.guess)) + kit.make.reduce((t, m) => t + m.price, 0);
  return { read, guessed, total: read + guessed };
}
