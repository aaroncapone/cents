import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { loadStore, updateStore, newId, ensureCategory } from "./store";
import { filterTransactions, spendingSummary, incomeTotal, round } from "./query";

type Tool = Anthropic.Beta.BetaTool;

const dateProp = (desc: string) => ({ anyOf: [{ type: "string" }, { type: "null" }], description: `${desc} (YYYY-MM-DD), or null for no limit.` });

export const tools: Tool[] = [
  {
    name: "list_accounts",
    description: "List the user's bank and credit card accounts with balances and ids.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    name: "list_categories",
    description: "List all spending categories and the user's auto-categorization rules.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    name: "search_transactions",
    description:
      "Find transactions. Amounts: positive = money out (purchase), negative = money in (income, refund). " +
      "Transfers between the user's own accounts are excluded unless include_transfers is true or a transfer category is requested. " +
      "Returns at most `limit` rows plus the total count and sum of all matches.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        query: { anyOf: [{ type: "string" }, { type: "null" }], description: "Text to match in merchant or description, or null." },
        category: { anyOf: [{ type: "string" }, { type: "null" }], description: "Exact category name, or null." },
        account_id: { anyOf: [{ type: "string" }, { type: "null" }], description: "Account id from list_accounts, or null." },
        start_date: dateProp("Earliest date"),
        end_date: dateProp("Latest date"),
        min_amount: { anyOf: [{ type: "number" }, { type: "null" }] },
        max_amount: { anyOf: [{ type: "number" }, { type: "null" }] },
        include_transfers: { type: "boolean" },
        limit: { type: "integer", description: "Max rows to return, 1-200." },
      },
      required: ["query", "category", "account_id", "start_date", "end_date", "min_amount", "max_amount", "include_transfers", "limit"],
      additionalProperties: false,
    },
  },
  {
    name: "spending_summary",
    description:
      "Total net spending (purchases minus refunds; excludes income and transfers) grouped by category, merchant, month or account, plus total income for the same period.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        group_by: { type: "string", enum: ["category", "merchant", "month", "account"] },
        category: { anyOf: [{ type: "string" }, { type: "null" }], description: "Only this category, or null for all." },
        start_date: dateProp("Earliest date"),
        end_date: dateProp("Latest date"),
      },
      required: ["group_by", "category", "start_date", "end_date"],
      additionalProperties: false,
    },
  },
  {
    name: "set_category",
    description:
      "Change the category of specific transactions by id. Use a category from list_categories; a new name creates a new category. " +
      "Only do this when the user asked you to categorize or recategorize.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        transaction_ids: { type: "array", items: { type: "string" } },
        category: { type: "string" },
      },
      required: ["transaction_ids", "category"],
      additionalProperties: false,
    },
  },
  {
    name: "add_category_rule",
    description:
      "Save a rule so that future transactions whose merchant or description contains `match` (case-insensitive) get `category`. " +
      "With apply_to_existing, also recategorizes matching past transactions. Only do this when the user wants a lasting rule.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        match: { type: "string" },
        category: { type: "string" },
        apply_to_existing: { type: "boolean" },
      },
      required: ["match", "category", "apply_to_existing"],
      additionalProperties: false,
    },
  },
];

const nul = <T extends z.ZodType>(s: T) => s.nullable().transform((v) => v ?? undefined);
const schemas = {
  list_accounts: z.object({}),
  list_categories: z.object({}),
  search_transactions: z.object({
    query: nul(z.string()),
    category: nul(z.string()),
    account_id: nul(z.string()),
    start_date: nul(z.string()),
    end_date: nul(z.string()),
    min_amount: nul(z.number()),
    max_amount: nul(z.number()),
    include_transfers: z.boolean(),
    limit: z.number().int(),
  }),
  spending_summary: z.object({
    group_by: z.enum(["category", "merchant", "month", "account"]),
    category: nul(z.string()),
    start_date: nul(z.string()),
    end_date: nul(z.string()),
  }),
  set_category: z.object({ transaction_ids: z.array(z.string()).min(1), category: z.string().min(1) }),
  add_category_rule: z.object({ match: z.string().min(2), category: z.string().min(1), apply_to_existing: z.boolean() }),
};

export type ToolName = keyof typeof schemas;

/** Runs a tool and returns a JSON string for the tool_result. Throws on invalid input. */
export function runTool(name: string, rawInput: unknown): string {
  if (!(name in schemas)) throw new Error(`Unknown tool ${name}`);
  const input: unknown = schemas[name as ToolName].parse(rawInput);

  switch (name as ToolName) {
    case "list_accounts": {
      const s = loadStore();
      return JSON.stringify(s.accounts.map(({ id, name, mask, type, subtype, institution, balance }) => ({ id, name, mask, type, subtype, institution, balance })));
    }
    case "list_categories": {
      const s = loadStore();
      return JSON.stringify({ categories: s.categories, rules: s.rules.map(({ match, category }) => ({ match, category })) });
    }
    case "search_transactions": {
      const i = input as z.infer<(typeof schemas)["search_transactions"]>;
      const s = loadStore();
      const acct = new Map(s.accounts.map((a) => [a.id, a.name]));
      const rows = filterTransactions(s, i);
      const limit = Math.min(Math.max(i.limit, 1), 200);
      return JSON.stringify({
        total_matches: rows.length,
        sum_of_amounts: round(rows.reduce((x, t) => x + t.amount, 0)),
        transactions: rows.slice(0, limit).map((t) => ({
          id: t.id,
          date: t.date,
          merchant: t.merchant,
          description: t.name,
          amount: t.amount,
          category: t.category,
          account: acct.get(t.accountId),
          pending: t.pending || undefined,
        })),
      });
    }
    case "spending_summary": {
      const i = input as z.infer<(typeof schemas)["spending_summary"]>;
      const s = loadStore();
      return JSON.stringify({ ...spendingSummary(s, i.group_by, i), total_income: incomeTotal(s, i) });
    }
    case "set_category": {
      const i = input as z.infer<(typeof schemas)["set_category"]>;
      const ids = new Set(i.transaction_ids);
      const changed = updateStore((s) => {
        ensureCategory(s, i.category);
        let n = 0;
        for (const t of s.transactions)
          if (ids.has(t.id)) {
            t.category = i.category;
            t.categorySource = "ai";
            n++;
          }
        return n;
      });
      return JSON.stringify({ updated: changed, not_found: i.transaction_ids.length - changed });
    }
    case "add_category_rule": {
      const i = input as z.infer<(typeof schemas)["add_category_rule"]>;
      const result = updateStore((s) => {
        ensureCategory(s, i.category);
        s.rules = s.rules.filter((r) => r.match.toLowerCase() !== i.match.toLowerCase());
        s.rules.push({ id: newId("rule"), match: i.match, category: i.category, createdAt: new Date().toISOString() });
        let n = 0;
        if (i.apply_to_existing) {
          const m = i.match.toLowerCase();
          for (const t of s.transactions)
            if (`${t.merchant} ${t.name}`.toLowerCase().includes(m) && t.categorySource !== "user") {
              t.category = i.category;
              t.categorySource = "rule";
              n++;
            }
        }
        return n;
      });
      return JSON.stringify({ rule_saved: true, existing_transactions_updated: result });
    }
  }
}

/** Tools that change data; the UI refreshes after these run. */
export const WRITE_TOOLS = new Set(["set_category", "add_category_rule"]);
