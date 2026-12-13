# PLAYGRID

A game top-up storefront for Mongolia. Players pick a game, enter their in-game ID, pay with **QPay**, and collect loyalty points, coupons and achievements on every purchase. Admins manage games, products, promotions, orders and users from a built-in dashboard.

Built with **React 19**, **Vite**, and **Supabase** (Postgres, Auth, Storage, Edge Functions). Payments run through the [Botxon](https://botxon.chat) QPay gateway.

## Features

**Storefront**

- Browse, search and filter games by category and tag, with pagination
- Featured carousel on the home page and a Best Seller badge on selected game posters
- Top-up flow: choose a pack, validate the player ID against each game's own format, optionally send it as a gift
- Light and dark theme, fully responsive layout

**Payments (QPay via Botxon)**

- Real QPay invoices with QR code and bank-app deep links on mobile
- Payment is confirmed automatically by webhook, with polling as a backup
- Amounts are always taken from the database order, never from the browser
- Orders fully covered by points are confirmed server-side

**Loyalty and rewards**

- Points on every purchase, with tiers that raise the earning rate:

  | Tier     | Lifetime points | Multiplier |
  | -------- | --------------- | ---------- |
  | Bronze   | 0               | 1.0x       |
  | Silver   | 1,000           | 1.25x      |
  | Gold     | 5,000           | 1.5x       |
  | Platinum | 20,000          | 2.0x       |

- Daily spin wheel (points or coupons), coupon codes, and achievements
- Spend points as a discount at checkout

**Promotions**

- Happy Hour: timed percentage discounts for one game or all games (Ulaanbaatar time, can run past midnight)
- Coupon codes: one-time-use percentage discounts, stacked on top of Happy Hour pricing

**Admin dashboard**

- Sales statistics
- Create, edit and hide games and products, upload cover and poster images
- Mark Best Seller and Featured games
- Manage Happy Hours and coupon codes
- View orders and manage users

## Tech stack

| Area     | Tools                                                                            |
| -------- | -------------------------------------------------------------------------------- |
| Frontend | React 19, React Router 7, Vite 8                                                 |
| Backend  | Supabase: Postgres with Row Level Security, Auth, Storage, Edge Functions (Deno) |
| Payments | Botxon gateway (QPay)                                                            |
| Other    | `qrcode` for QR fallback rendering                                               |

## How a payment works

```
Browser                    Supabase                         Botxon / QPay
   |  create_order (pending)   |                                   |
   |-------------------------->|                                   |
   |  qpay-create-invoice      |  POST /invoices (amount from DB)  |
   |-------------------------->|---------------------------------->|
   |  QR + bank links          |                                   |
   |<--------------------------|                                   |
   |     customer pays in their bank app                           |
   |                           |  webhook: invoice.paid            |
   |                           |<----------------------------------|
   |                           |  verify signature, GET invoice,   |
   |                           |  match amount + orderRef,         |
   |                           |  confirm_payment -> completed     |
   |  qpay-check-invoice (every 3s, backup if webhook is missed)   |
   |-------------------------->|                                   |
```

Edge Functions:

| Function              | Purpose                                                                          |
| --------------------- | -------------------------------------------------------------------------------- |
| `qpay-create-invoice` | Creates the QPay invoice for a pending order                                     |
| `qpay-check-invoice`  | Polling fallback; confirms the order if Botxon reports it paid                   |
| `botxon-webhook`      | Receives Botxon's `invoice.paid` call (signature verified, deployed without JWT) |
| `pay-with-points`     | Confirms orders whose total is 0 after points                                    |

## Getting started

### Prerequisites

- Node.js 20 or newer
- A [Supabase](https://supabase.com) project
- A Botxon account with an API key (`gw_live_...`) and webhook secret (`whsec_...`)

### 1. Install

```bash
git clone https://github.com/Munkh-OrgilBatmunkh/Playgrid.git
cd Playgrid
npm install
```

### 2. Environment variables

Create a `.env` file in the project root. Only the public anon key belongs here.

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-public-key>
```

Never put the `service_role` key or any Botxon key in this file. Variables starting with `VITE_` are bundled into the browser.

### 3. Database

1. In the Supabase SQL Editor, create the base schema (tables, views, functions and RLS policies listed under [Database objects](#database-objects)).
2. Run the migrations from the `supabase/` folder:
   - `migration_botxon.sql` adds the invoice columns to `orders`
   - `migration_best_seller.sql` adds the Best Seller flag and `best_seller_ids()`
3. In Storage, create a **public** bucket named `game-images`.
4. To make yourself an admin, set `is_admin = true` on your row in the `profiles` table.

### 4. Edge Functions and secrets

Server-side secrets live in Supabase, not in `.env`. Use the Supabase CLI (`npx supabase ...`).

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>

npx supabase secrets set \
  BOTXON_GATEWAY_URL=https://botxon.chat \
  BOTXON_GATEWAY_KEY=gw_live_xxx \
  BOTXON_WEBHOOK_SECRET=whsec_xxx

npx supabase functions deploy qpay-create-invoice
npx supabase functions deploy qpay-check-invoice
npx supabase functions deploy pay-with-points
npx supabase functions deploy botxon-webhook --no-verify-jwt
```

Give Botxon this webhook URL:

```
https://<your-project-ref>.supabase.co/functions/v1/botxon-webhook
```

### 5. Test, then lock down

Make a small real purchase (for example a 100 MNT test product) and confirm the order becomes `completed`. Only after that, run `supabase/migration_botxon_lockdown.sql`. It stops signed-in users from calling `confirm_payment` themselves, so the only way an order becomes paid is through the server functions.

### 6. Run

```bash
npm run dev
```

## Scripts

| Command           | What it does                  |
| ----------------- | ----------------------------- |
| `npm run dev`     | Start the Vite dev server     |
| `npm run build`   | Production build into `dist/` |
| `npm run preview` | Preview the production build  |
| `npm run lint`    | Run ESLint                    |

## Project structure

```
src/
  components/      UI pieces: TopUpModal, PaymentStep, SpinWheel, GameCard, Navbar, ...
    ui/            Shared primitives: Pagination, ConfirmDialog, ImageUpload, States
  context/         AuthContext, ToastContext
  hooks/           useTheme, useDebounce
  lib/             supabase client, loyalty tiers, formatting, validators, storage helpers
  pages/           Home, Login, Profile, Rewards, password reset
    admin/         Dashboard, Games, GameForm, Promotions, Orders, Users, ProductsManager
supabase/
  functions/       Edge Functions (QPay invoice, check, webhook, pay-with-points)
  migration_*.sql  Database migrations
public/            Seed cover and poster images
```

## Database objects

The app expects these objects in your Supabase project.

- **Tables:** `games`, `products`, `categories`, `tags`, `game_tags`, `orders`, `profiles`, `happy_hours`, `coupons`, `user_coupons`, `daily_spins`, `points_log`, `achievements`, `user_achievements`
- **View:** `game_catalog`
- **Functions (RPC):** `create_order`, `confirm_payment`, `cancel_order`, `active_happy_hours`, `best_seller_ids`, `save_coupon`, `spin_wheel`, `admin_stats`, `set_user_admin`
- **Storage bucket:** `game-images` (public)

## Security notes

- The browser only ever holds the Supabase anon key. All payment secrets stay in Supabase Edge Function secrets.
- The webhook verifies Botxon's HMAC signature on the raw request body before doing anything.
- Every payment confirmation re-checks the invoice with Botxon and compares both the amount and the `orderRef` against the order.
- Points and orders can only be changed by database functions, protected by Row Level Security.
- If a Botxon key is ever exposed, contact Botxon immediately so they can revoke and reissue it.
