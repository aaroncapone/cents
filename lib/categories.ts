/** Categories that represent moving money between your own accounts. */
export const TRANSFER_CATEGORIES = new Set(["Transfer", "Credit Card Payment"]);
export const INCOME_CATEGORY = "Income";

export const DEFAULT_CATEGORIES = [
  "Income",
  "Housing",
  "Groceries",
  "Dining",
  "Transportation",
  "Shopping",
  "Bills & Utilities",
  "Entertainment",
  "Subscriptions",
  "Health",
  "Travel",
  "Coffee",
  "Personal Care",
  "Fees",
  "Gifts & Donations",
  "Other",
  "Transfer",
  "Credit Card Payment",
];

/** Plaid personal_finance_category.primary -> Cents category. */
const PLAID_PRIMARY: Record<string, string> = {
  INCOME: "Income",
  TRANSFER_IN: "Transfer",
  TRANSFER_OUT: "Transfer",
  LOAN_PAYMENTS: "Bills & Utilities",
  BANK_FEES: "Fees",
  ENTERTAINMENT: "Entertainment",
  FOOD_AND_DRINK: "Dining",
  GENERAL_MERCHANDISE: "Shopping",
  HOME_IMPROVEMENT: "Housing",
  MEDICAL: "Health",
  PERSONAL_CARE: "Personal Care",
  GENERAL_SERVICES: "Other",
  GOVERNMENT_AND_NON_PROFIT: "Gifts & Donations",
  TRANSPORTATION: "Transportation",
  TRAVEL: "Travel",
  RENT_AND_UTILITIES: "Bills & Utilities",
};

/** Plaid detailed categories that deserve a more specific Cents category. */
const PLAID_DETAILED: Record<string, string> = {
  FOOD_AND_DRINK_GROCERIES: "Groceries",
  FOOD_AND_DRINK_COFFEE: "Coffee",
  RENT_AND_UTILITIES_RENT: "Housing",
  LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: "Credit Card Payment",
  LOAN_PAYMENTS_MORTGAGE_PAYMENT: "Housing",
  ENTERTAINMENT_TV_AND_MOVIES: "Subscriptions",
  ENTERTAINMENT_MUSIC_AND_AUDIO: "Subscriptions",
};

export function mapPlaidCategory(primary?: string | null, detailed?: string | null): string {
  if (detailed && PLAID_DETAILED[detailed]) return PLAID_DETAILED[detailed];
  if (primary && PLAID_PRIMARY[primary]) return PLAID_PRIMARY[primary];
  return "Other";
}

/**
 * Fixed category -> color slot (color follows the entity, never its rank).
 * Slots index the 8-hue categorical palette in globals.css; anything else is neutral.
 */
const CATEGORY_SLOT: Record<string, number> = {
  Housing: 1,
  Dining: 2,
  Groceries: 3,
  Transportation: 4,
  Shopping: 5,
  "Bills & Utilities": 6,
  Entertainment: 7,
  Travel: 8,
};

export function categoryColorVar(category: string): string {
  const slot = CATEGORY_SLOT[category];
  return slot ? `var(--series-${slot})` : "var(--series-other)";
}
