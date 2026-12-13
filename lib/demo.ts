import type { Account, Transaction } from "./types";

/**
 * Made-up sample data so Cents works with no bank connected.
 * Deterministic: the same seed always gives the same transactions.
 */

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function buildDemoData(today = new Date()): { accounts: Account[]; transactions: Transaction[] } {
  const rand = mulberry32(42);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const amt = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) * 100) / 100;

  const accounts: Account[] = [
    { id: "demo_checking", name: "Everyday Checking", mask: "4821", type: "depository", subtype: "checking", institution: "Demo Bank", balance: 4210.55, source: "demo" },
    { id: "demo_savings", name: "High-Yield Savings", mask: "9930", type: "depository", subtype: "savings", institution: "Demo Bank", balance: 12850.0, source: "demo" },
    { id: "demo_card", name: "Rewards Visa", mask: "1177", type: "credit", subtype: "credit card", institution: "Demo Card Co", balance: 1386.42, source: "demo" },
  ];

  const txns: Transaction[] = [];
  let n = 0;
  const add = (t: Omit<Transaction, "id" | "pending" | "source" | "categorySource">) =>
    txns.push({ ...t, id: `demo_t${++n}`, pending: false, source: "demo", categorySource: "bank" });

  // Four months back to today.
  const start = new Date(today.getFullYear(), today.getMonth() - 3, 1);
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const day = d.getDate();
    const date = iso(d);
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

    // Income: paycheck on the 1st and 15th, side gig sometimes.
    if (day === 1 || day === 15)
      add({ accountId: "demo_checking", date, name: "ACME CORP PAYROLL DIRECT DEP", merchant: "Acme Corp", amount: -3150, category: "Income" });
    if (day === 20 && rand() < 0.7)
      add({ accountId: "demo_checking", date, name: "UPWORK ESCROW PAYMENT", merchant: "Upwork", amount: -amt(300, 900), category: "Income" });

    // Fixed bills from checking.
    if (day === 1) add({ accountId: "demo_checking", date, name: "MAPLE APTS RENT ACH", merchant: "Maple Apartments", amount: 2100, category: "Housing" });
    if (day === 5) add({ accountId: "demo_checking", date, name: "CITY POWER & LIGHT", merchant: "City Power & Light", amount: amt(70, 140), category: "Bills & Utilities" });
    if (day === 8) add({ accountId: "demo_checking", date, name: "COMCAST XFINITY", merchant: "Xfinity", amount: 79.99, category: "Bills & Utilities" });
    if (day === 12) add({ accountId: "demo_checking", date, name: "STATE FARM INSURANCE", merchant: "State Farm", amount: 142.5, category: "Bills & Utilities" });
    if (day === 16) add({ accountId: "demo_checking", date, name: "ONLINE TRANSFER TO SAVINGS", merchant: "Transfer to Savings", amount: 600, category: "Transfer", counterpartAccountId: "demo_savings" });
    if (day === 16) add({ accountId: "demo_savings", date, name: "ONLINE TRANSFER FROM CHECKING", merchant: "Transfer from Checking", amount: -600, category: "Transfer" });
    if (day === lastDay) add({ accountId: "demo_savings", date, name: "INTEREST PAYMENT", merchant: "Demo Bank", amount: -amt(38, 45), category: "Income" });

    // Credit card payment: checking -> card on the 25th.
    if (day === 25) {
      const p = amt(1600, 2400);
      add({ accountId: "demo_checking", date, name: "RWDS VISA AUTOPAY", merchant: "Rewards Visa Payment", amount: p, category: "Credit Card Payment", counterpartAccountId: "demo_card" });
      add({ accountId: "demo_card", date, name: "PAYMENT THANK YOU", merchant: "Payment", amount: -p, category: "Credit Card Payment" });
    }

    // Subscriptions on the card.
    if (day === 3) add({ accountId: "demo_card", date, name: "NETFLIX.COM", merchant: "Netflix", amount: 15.49, category: "Subscriptions" });
    if (day === 9) add({ accountId: "demo_card", date, name: "SPOTIFY USA", merchant: "Spotify", amount: 11.99, category: "Subscriptions" });
    if (day === 14) add({ accountId: "demo_card", date, name: "PLANET FITNESS", merchant: "Planet Fitness", amount: 24.99, category: "Health" });
    if (day === 22) add({ accountId: "demo_card", date, name: "ICLOUD STORAGE APPLE.COM/BILL", merchant: "Apple", amount: 2.99, category: "Subscriptions" });

    // Day-to-day spending on the card.
    if (rand() < 0.28) { const [name, merchant] = pick([["TRADER JOE'S #552", "Trader Joe's"], ["WHOLE FOODS MKT", "Whole Foods"], ["SAFEWAY 1123", "Safeway"]]); add({ accountId: "demo_card", date, name, merchant, amount: amt(35, 160), category: "Groceries" }); }
    if (rand() < 0.35) {
      const m = pick(["Chipotle", "Sweetgreen", "Joe's Pizza", "Thai Basil", "Shake Shack", "DoorDash"]);
      add({ accountId: "demo_card", date, name: m.toUpperCase(), merchant: m, amount: amt(12, 68), category: "Dining" });
    }
    if (rand() < 0.4) add({ accountId: "demo_card", date, name: "STARBUCKS STORE 0412", merchant: "Starbucks", amount: amt(4.5, 9), category: "Coffee" });
    if (rand() < 0.12) { const [name, merchant] = pick([["SHELL OIL 5521", "Shell"], ["CHEVRON 0093", "Chevron"]]); add({ accountId: "demo_card", date, name, merchant, amount: amt(40, 70), category: "Transportation" }); }
    if (rand() < 0.1) add({ accountId: "demo_card", date, name: "UBER *TRIP", merchant: "Uber", amount: amt(11, 38), category: "Transportation" });
    if (rand() < 0.16) {
      const m = pick(["Amazon", "Target", "Best Buy", "Uniqlo"]);
      add({ accountId: "demo_card", date, name: `${m.toUpperCase()} PURCHASE`, merchant: m, amount: amt(15, 180), category: "Shopping" });
    }
    if (rand() < 0.05) { const [name, merchant] = pick([["AMC THEATRES", "AMC"], ["TICKETMASTER", "Ticketmaster"], ["STEAM GAMES", "Steam"]]); add({ accountId: "demo_card", date, name, merchant, amount: amt(18, 120), category: "Entertainment" }); }
    if (rand() < 0.04) add({ accountId: "demo_card", date, name: "CVS PHARMACY", merchant: "CVS", amount: amt(8, 45), category: "Health" });
    // A few deliberately uncategorized ones for the AI to sort out.
    if (rand() < 0.04) add({ accountId: "demo_card", date, name: pick(["SQ *BLUE BOTTLE", "PAYPAL *ETSY", "SQ *FARMERS MKT", "VENMO *J SMITH"]), merchant: "", amount: amt(6, 60), category: "Other" });
  }

  // One trip and one refund for variety.
  const mid = new Date(today.getFullYear(), today.getMonth() - 1, 10);
  add({ accountId: "demo_card", date: iso(mid), name: "UNITED AIRLINES", merchant: "United Airlines", amount: 486.2, category: "Travel" });
  add({ accountId: "demo_card", date: iso(new Date(mid.getTime() + 3 * 864e5)), name: "MARRIOTT HOTELS", merchant: "Marriott", amount: 612.75, category: "Travel" });
  add({ accountId: "demo_card", date: iso(new Date(mid.getTime() + 9 * 864e5)), name: "AMAZON REFUND", merchant: "Amazon", amount: -42.18, category: "Shopping" });

  for (const t of txns) if (!t.merchant) t.merchant = t.name;
  txns.sort((a, b) => b.date.localeCompare(a.date));
  return { accounts, transactions: txns };
}
