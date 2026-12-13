export type AccountType = "depository" | "credit" | "loan" | "investment" | "other";

export interface Account {
  id: string;
  name: string;
  mask?: string;
  type: AccountType;
  subtype?: string;
  institution: string;
  balance: number | null;
  source: "demo" | "plaid";
  itemId?: string;
}

/**
 * amount follows Plaid's convention: positive = money leaving the account
 * (a purchase), negative = money coming in (a paycheck, a refund).
 */
export interface Transaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  name: string;
  merchant: string;
  amount: number;
  category: string;
  /** How the category was set: from the bank feed, a rule, the user, or the AI. */
  categorySource: "bank" | "rule" | "user" | "ai";
  pending: boolean;
  /** For transfers between the user's own accounts, the receiving account. */
  counterpartAccountId?: string;
  source: "demo" | "plaid";
}

export interface CategoryRule {
  id: string;
  /** Case-insensitive text matched against merchant and description. */
  match: string;
  category: string;
  createdAt: string;
}

export interface PlaidItem {
  itemId: string;
  accessToken: string;
  institution: string;
  cursor: string | null;
  lastSynced: string | null;
}

export interface Store {
  accounts: Account[];
  transactions: Transaction[];
  rules: CategoryRule[];
  categories: string[];
  items: PlaidItem[];
}
