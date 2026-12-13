# Cents

A personal budgeting app with three things at its core:

1. **Bank and card connections through Plaid** (sandbox first, production when you're ready).
2. **A money-flow (Sankey) picture**: income → accounts → card payments and savings → spending categories → merchants.
3. **An AI chat (Claude Opus 5.5)** that answers questions about your transactions and recategorizes them for you.

It runs entirely on your computer. Data is stored in `data/cents.json` (git-ignored).

## Run it

Needs Node 20 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in what you have
npm run dev                  # http://localhost:3000
```

With no keys at all, Cents loads made-up sample data so you can try the money-flow view and the table.

## Turn on the AI chat

Either sign in once with the Anthropic CLI (`ant auth login`), or put an API key from https://platform.claude.com in `.env.local` as `ANTHROPIC_API_KEY`. Restart `npm run dev`.

The chat can:
- answer questions ("How much did I spend on dining last month?", "Top merchants this year?")
- recategorize transactions ("Put all the Venmo ones under Gifts")
- save rules so future transactions are categorized automatically ("Blue Bottle is always Coffee")

It reads your data through a small set of tools (`lib/chat-tools.ts`) and never makes up numbers. Only the rows it looks up are sent to Anthropic's API.

## Connect a bank (Plaid)

1. Create a free account at https://dashboard.plaid.com and copy your **sandbox** keys (Developers → Keys).
2. Put them in `.env.local` as `PLAID_CLIENT_ID` and `PLAID_SECRET`, with `PLAID_ENV=sandbox`.
3. Restart. You'll see:
   - **Add test bank**: connects Plaid's test bank instantly with realistic sample transactions.
   - **Connect a bank (sandbox)**: opens real Plaid Link. Pick any bank and sign in with `user_good` / `pass_good`.
4. Once real accounts are in, click **Remove sample data**.

For your real accounts, Plaid requires you to apply for production access in the dashboard, then set `PLAID_ENV=production` and use the production secret.

## How the pieces fit

| Path | What it does |
| --- | --- |
| `lib/plaid.ts` | Plaid client, Link token, token exchange, `/transactions/sync` with cursors |
| `lib/sankey.ts` | Builds the flow graph (handles transfers, card payments, unpaid card balances) |
| `lib/chat-tools.ts` | Tools Claude can call: search, summarize, recategorize, add rules |
| `app/api/chat/route.ts` | Streaming chat loop with Claude Opus 5.5 |
| `lib/store.ts` | JSON-file storage; swap for SQLite or Postgres later |
| `lib/categories.ts` | Category list and Plaid category mapping |

## Security notes

`data/cents.json` holds Plaid access tokens. Keep it private and don't commit it. The app has no login, so don't expose it on a public network.
