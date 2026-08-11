# Kapkabai Farm — Launch Setup Guide

## 1. Create your admin login (one-time, in Firebase Console)

The dashboard no longer has any public sign-up. You create your own login by hand:

1. Firebase Console → your project (`smartcampus-dbit`) → **Authentication** → **Users** → **Add user**.
2. Enter your own email + a strong password. Click Add.
3. Copy the **User UID** shown for that new user.
4. Go to **Firestore Database** → **Data** tab → **Start collection** → collection ID: `admins`.
5. Document ID: paste the UID you copied. Add any field, e.g. `name: "Mark"`. Save.

That's it — only accounts with both a Firebase Auth login **and** a matching `admins/{uid}` document can open `admin.html`. Repeat steps 1–5 for anyone else you want to have admin access. To revoke access, just delete their `admins/{uid}` document (their login still exists but the dashboard will show "Access Denied").

## 2. Publish the Firestore security rules

This is the part that actually protects your data (the login screen only guards the UI, not the database itself).

1. Firebase Console → **Firestore Database** → **Rules** tab.
2. Replace everything with the contents of `firestore.rules` (included in this delivery).
3. Click **Publish**.

Rules summary:
- `admins` — only readable by the account itself, never writable from the browser.
- `members` — a signed-up user can create/read/update only their own profile, and can't change their own `status`/`disabled`/`role`. Admins have full access.
- `users` (login credentials issued on approval) — admin-only.
- `enterprises`, `production_logs`, `inventory_items`, `labour_logs` — admin-only.
- `farm_metrics` — public read (for dashboard widgets), admin write.
- `products` — public read (storefront), admin write.
- `orders` — a buyer can create/read only their own order; only admins can update (dispatch) or read all orders.

## 3. What changed and why

| Area | What was wrong | What I did |
|---|---|---|
| Admin login | None at all — anyone with the URL saw the full dashboard | Real Firebase Auth sign-in + `admins/{uid}` whitelist gate |
| Orders showing "-" for customer | `shop.html` saves `buyerName`, `admin.html` was reading `customerName` | Fixed to read `buyerName` (with fallback), added phone/email column |
| Total Revenue vs P&L mismatch | Two unrelated numbers (order revenue vs demo enterprise revenue) | Top KPI now sums directly from the same `enterprises` records that drive the P&L cards |
| Milk / Dairy duplicate entities | Two enterprise rows tracking the same income | Added a "Merge Duplicate Entities" button that consolidates them into one `Dairy Enterprise` record |
| Members management | Only delete existed | Added Enable/Disable + Edit for approved members |
| Employees | No separate view | New "Employees" tab (Farm Worker / Partner Farmer / Business Partner roles), same approve → credentials flow |
| Customer approval gate | Firebase Auth account is created immediately at signup on `join.html`, so people could shop before being "approved" in admin.html | `shop.html` now checks `status` on the member profile: pending members see a holding screen, disabled members are signed out with a message |
| PDF export | CSV only | Added a "Download Report PDF" button (jsPDF) alongside the existing CSV export |
| Contrast / readability | Muted gray subtext was borderline low-contrast | Darkened the muted color token sitewide |
| Quick actions / date filters / weather | Missing | Added Quick Action buttons on the dashboard, a date-range filter (Today/Week/Month/Custom) on Orders, and a live weather line (via the free Open-Meteo API, no key needed) in the alerts card |

## 5. Round 2 fixes (login bug + full production hardening)

| Area | What was wrong | What I did |
|---|---|---|
| Admin login always failing | `admin.html` had a completely different, invalid Firebase `apiKey` than every other page — it looked like a placeholder someone pasted by mistake, so Firebase Auth could never actually be reached | Replaced it with the real key used across `shop.html`/`join.html`/`production.html` |
| Login bypass | If Firebase failed to load, the old login screen quietly let you into the dashboard anyway with fake data | Removed entirely — a failed connection now shows a clear "Connection Error / Reload" screen, no way around sign-in |
| Fake demo dataset | `loadDemoData()` seeded made-up KES 880,000 numbers when Firebase wasn't reachable | Deleted the function and every call to it |
| Silent local-only fallbacks | Adding an enterprise or updating milk/harvest metrics while "offline" would fake success without ever saving to Firestore | Removed — these actions now always require a real write, or show an honest error |
| **Fake employee/customer credentials** | Approving a member generated a random username + **plaintext password stored in Firestore** in a `users` collection — but nothing anywhere actually used that collection to log anyone in. It was pure theater that could mislead you into thinking access was controlled when it wasn't. | Removed entirely. Approving a member now just flips `status: 'approved'` — they sign in with the real email + password they set at signup on `join.html`. One identity system, not two. |
| `production.html` had **no login at all** | Anyone with the URL could write fake harvest/production entries straight to Firestore, with a free-text "Worker Operator" name field anyone could fake | Added a real Firebase Auth gate — only approved, non-disabled Farm Worker / Partner Farmer accounts (the same account they signed up with on `join.html`) can log entries. Every entry now records a verified `loggedByUid` + `loggedByName` instead of a typed name. Firestore rules updated to allow this specific write. |
| Misleading join.html messaging | Success screen said "the farm shop is already open for you," contradicting the approval gate | Rewritten to correctly say the Kapkabai Farm team will review and contact them, and they can log in once approved |
| Hardcoded placeholder name | "Mzee John Chemweno" appeared as a static default in the admin header and in join.html copy | Replaced with neutral text / generic "the Kapkabai Farm team" |

### How employee/customer login works now (single system)
1. Anyone signs up on `join.html` with their own email + password and picks a role (Customer / Farm Worker / Partner Farmer / Business Partner).
2. That creates one real Firebase Auth account, tied to one Firestore profile in `members/{uid}`.
3. Nothing happens until an admin approves them in `admin.html` (Members tab for customers, Employees tab for workers/partners).
4. Once approved, they log into `shop.html` (customers) or `production.html` (workers) with the exact same email + password they signed up with. No separate usernames, no generated passwords, nothing for you to hand out manually.
5. Disable/re-enable and edit are available any time from the Members/Employees tables in `admin.html`.

**Re-publish `firestore.rules`** after this update — it now includes the rule that lets approved employees write their own production logs.

## 6. What's left / worth testing

- **Test on an actual phone** before handing URLs to farm managers and workers — mobile-responsive CSS is in place but I can't test on a physical device from here.
- **Confirm your admin login works now**: sign in on `admin.html` with the account you created in Firebase Console → Authentication, using the `admins/{uid}` doc you created. If it still fails, the error message will now be specific (wrong password vs. no account vs. connection issue) — send me that exact message if it happens.
- **Test the employee flow end-to-end once**: sign up on `join.html` as a "Farm Worker", approve that account from the Employees tab in `admin.html`, then log into `production.html` with that same email/password to confirm a production entry saves and shows up with the worker's real name attached.

## 7. Round 3: workflow changes, real areas/blocks, PDF everywhere, photo uploads

**Sign-up is now customer-only.** `join.html` no longer asks "I am joining as...". Every public sign-up becomes a Customer. To create a Farm Worker / Partner Farmer / Business Partner account, go to `admin.html` → **Employees** tab → **Create Worker Account**. This creates a real Firebase Auth login for them (email + password you set or auto-generate) without ever logging you out of your own admin session — it uses a throwaway second Firebase connection under the hood just for that one action. They then sign in at `production.html` with those exact credentials.

**Farm Areas & Blocks are now real and yours to manage.** Previously, enterprises and areas had hardcoded defaults that could silently reappear. Fixed:
- Enterprises (P&L panel) now sync live from Firestore with no auto-seeded demo data — create one, it stays; delete it (hover a card → the trash icon), it's gone for good.
- New **Farm Areas & Blocks** manager in the Production panel — add areas like "Dairy Shed 1", delete ones you don't need. This list is what `production.html`'s "Target Sector Block" dropdown pulls from, live — no more hardcoded "Main Field A / West Orchard / Greenhouse 1 / Dairy Shed 2."

**PDF downloads added:**
- Members tab, Employees tab, Orders tab, Production Logs tab, Inventory tab — each now has its own **Download PDF** button, on top of the existing full P&L report PDF.

**Product photos — drag & drop, not just links.** The "Publish Storefront Produce" form now has a drag-and-drop / click-to-upload photo zone that uploads straight to Firebase Storage (with live preview). A "paste an image link instead" fallback is still there if you ever want to use an external image URL. **You must publish `storage.rules`** (included) for this to work — see below.

**Poultry category added** to the product form (it existed in the shop's filter chips but you had no way to actually list a poultry product before).

**Password security on join.html:** signup now requires 8+ characters with an uppercase letter, a number, and a symbol, with a live strength meter. Confirm-password must match.

**Forgot password:** `password-reset.html` is a new dedicated page — request a link by email, then land back on the same page (via the emailed link) to set a new password. Linked from join.html's "Forgot password?".

**New category landing pages:** `dairy.html`, `poultry.html`, `horticulture.html` — each a proper landing page for that enterprise, linking into `shop.html?cat=...` which pre-filters the storefront to that category automatically. `index.html`'s enterprise cards and footer now link to these instead of the generic shop page.

**Mobile checkout bug fixed:** on phones, the bottom "cart" bar and the cart drawer's "Proceed to Checkout" button used to overlap. The cart bar now hides while the drawer is open, and the floating call/WhatsApp buttons no longer sit underneath it.

### One more Firebase Console step: publish Storage rules
1. Firebase Console → **Storage** → **Rules** tab.
2. Replace everything with the contents of `storage.rules` (included in this delivery).
3. Click **Publish**.

If you skip this, drag-and-drop photo uploads will fail with a permissions error (the "paste a link instead" option will still work either way).

### Also re-publish `firestore.rules`
It's been updated again this round — it now includes `farm_blocks` access rules and lets admins create employee member-docs directly (needed for the new Create Worker Account flow).

## 8. Round 4: Real cost tracking, automatic pricing, live P&L, stock automation, invoices & alerts

This round directly closes five specific gaps that were flagged as missing against the original proposal's deliverables.

### 1. Accurate, structured production cost tracking (per enterprise)
- New **"Log Cost"** action on the P&L Analysis screen — pick an enterprise, log a real expense (Seeds, Fertiliser, Fuel, Water, Other) with an amount, date and notes. Every entry is stored in a new `cost_entries` collection tied to that specific enterprise.
- **Labour costs** are now computed automatically from the existing "Log Labour Entry" form — hours × the correct rate for that skill level — and tied to whichever enterprise the labour supported. You no longer type a labour lump sum by hand.
- The old "Define New Enterprise" form no longer asks for four made-up cost totals; costs build up naturally from real entries instead.

### 2. Automatic unit-cost calculation and cost-informed pricing recommendations
- The P&L screen now shows, per enterprise: **Recorded Yield** (pulled from real production logs), **Unit Cost / Break-Even** (total logged cost ÷ total logged yield), and a **Suggested Minimum Price** (unit cost + an adjustable margin, default 20%).
- If any storefront product linked to that enterprise is priced *below* the computed break-even cost, a clear **"Selling Below Cost"** warning appears right there — and also in the alerts system (see below).
- The old Break-Even Pricing calculator now auto-fills from this same real data instead of requiring the yield to be re-typed from scratch each time (you can still override it).

### 3. Real Profit & Loss per enterprise (costs + yields + sales, combined)
- Enterprise revenue is now **Storefront Order Revenue** (calculated automatically from real, paid orders whose products are linked to that enterprise) **plus** any **Manual/Offline Sales Revenue** you enter for cash or farm-gate sales that don't go through the online shop.
- Total cost is the live sum of `cost_entries` + labour cost, as above.
- Every profit/loss figure, chart, CSV export and PDF export throughout the dashboard now reads from this same real calculation — no more disconnected numbers.

### 4. Inventory / stock monitoring tied to real harvests and real sales
- Products now have a **Stock Quantity** and **Low-Stock Threshold** when you publish them, and can be linked to an enterprise.
- **Harvests increase stock automatically**: when logging a production yield (from admin.html *or* from a worker's phone in production.html), you can optionally pick "Replenish Product Stock" — the linked product's stock count increases by the logged quantity, live.
- **Sales decrease stock automatically**: checkout now runs an atomic Firestore transaction that decrements stock the moment a buyer pays, and blocks a buyer from ordering more than what's actually in stock (checked both before payment and enforced at the database level).
- Low-stock products now show an **"ONLY X LEFT"** badge on the storefront, and a **"SOLD OUT"** state that disables the Add button entirely.

### 5. Invoices automatically generated for buyers
- Every paid order now gets a real **invoice number** (e.g. `INV-202608-4F9A2C`) generated automatically at the moment of purchase — no admin action required.
- The buyer's own success screen now **automatically downloads a formatted PDF invoice** the instant payment completes, with a "Download Invoice" button always available afterwards too.
- The admin-side invoice (Orders & Invoice Hub → Invoice button) now uses that exact same invoice number, so both copies always match.

### Alerts & notifications, unified
- A new **notification bell** in the admin header (with a live badge count) aggregates everything that needs attention from anywhere in the dashboard: low farm-supply stock, low product stock, prices set below break-even cost, pending member/employee approvals, and orders awaiting dispatch.
- The dashboard's "Active Alerts" card now shows the same live list (previously it only ever showed one lump inventory warning, or "All systems normal" with nothing else feeding it).
- A rare edge case — a buyer paying successfully for something that sold out in the same instant — is handled honestly: the order is still recorded (since payment was already taken) but flagged **"OVERSOLD"** in the orders table and in the alerts, so it's never silently lost or double-sold.

### What you need to do
- **Re-publish `firestore.rules`** — updated again this round (new `cost_entries` collection, field-restricted stock-decrement permission for buyers, and employee read-access to `enterprises`).
- **Existing enterprises**: if you already had enterprises with the old lump-sum cost fields, those old totals are still used automatically as a fallback *only* until you start logging real `cost_entries` against that enterprise — from that point on, the real entries take over completely.
- Try the full loop once: log a cost entry → log a harvest linked to a product → check the product's stock went up → place a test order → check stock went down and an invoice downloaded automatically → check the P&L screen shows a consistent, real profit/loss number.

## 9. SEO, Analytics & Vercel Deployment

This round added everything a public-facing site needs to be found, shared, and measured — targeted at deploying on **kapkabai.vercel.app**.

### What was added, and where

**Every public page** (`index.html`, `shop.html`, `join.html`, `dairy.html`, `poultry.html`, `horticulture.html`) now has:
- A real, unique `<meta name="description">` (the actual snippet Google shows in search results)
- `<link rel="canonical">` pointing at its real `kapkabai.vercel.app` URL
- Full Open Graph + Twitter Card tags, so links shared on WhatsApp, Facebook, X, and iMessage show a proper branded preview card instead of a blank link
- A JSON-LD `WebPage` structured-data block (the homepage additionally carries a `LocalBusiness` block, so Google can understand "this is a farm business in Uasin Gishu County, Kenya")
- Google Analytics 4 (GA4) tracking snippet
- Vercel Web Analytics snippet
- Proper favicon files (replacing the old inline placeholder icon) and a web app manifest, so the site can be "installed" to a phone home screen with a real icon

**`admin.html`, `production.html`, `password-reset.html`** deliberately got the opposite treatment: `<meta name="robots" content="noindex, nofollow, noarchive">`, no Open Graph tags, no analytics, no structured data. These are internal tools — you don't want Google indexing your admin dashboard or a worker-only page, and there's no reason to track analytics on them. This is enforced twice: once via the meta tag, and again at the server level via `vercel.json`'s `X-Robots-Tag` header, so it holds even if a page is ever linked to from somewhere unexpected.

**New site-wide files** (all at the project root, `/`):
- `robots.txt` — tells search engines what to crawl and points them to the sitemap
- `sitemap.xml` — lists all 6 public pages for search engines to discover
- `site.webmanifest` — the PWA manifest referenced by every page's `<link rel="manifest">`
- `vercel.json` — security headers (`X-Content-Type-Options`, `Referrer-Policy`, a `Permissions-Policy` that only allows geolocation for the site itself, since checkout uses it for delivery address detection), long-lived cache headers for `/assets`, `/css`, `/js`, and the server-level noindex headers mentioned above
- `assets/` — the new favicon set (`favicon.svg`, 16/32/48px PNGs, `apple-touch-icon.png`, two Android Chrome icon sizes) and `og-image.png`, a branded 1200×630 social share image

### What you need to do before this is "live" SEO — three things

1. **Get a real GA4 Measurement ID.** Go to [analytics.google.com](https://analytics.google.com), create a property for Kapkabai Farm, and it'll give you an ID like `G-ABC123XYZ0`. Then find-and-replace every `G-XXXXXXXXXX` across the 6 public HTML files with that real ID (two occurrences per file — one in the `gtag/js?id=` script src, one in the `gtag('config', ...)` line).
2. **Enable Vercel Web Analytics.** In your Vercel project dashboard → Analytics tab → enable it. The script tag is already in every page; it just needs to be switched on for your project. No GA4-style ID needed — it's zero-config once enabled.
3. **After deploying**, submit `https://kapkabai.vercel.app/sitemap.xml` to [Google Search Console](https://search.google.com/search-console) (add the property, verify ownership, then Sitemaps → add the URL). This is what actually gets your pages into Google's index — none of the above happens automatically just by the tags existing.

### One honest note on accuracy
The `LocalBusiness` structured data on the homepage intentionally does **not** include a phone number, street address, or social media links (`sameAs`), because none of those were confirmed as real, current details. Search engines penalize businesses for structured data that doesn't match reality — it's better to have less data that's all correct than more data with placeholders that could get flagged as spam. If you want these added, give me the real details and I'll drop them in.

### A small existing-code note, unrelated to this round
`shop.html` and `admin.html` set `user-scalable=no` in their viewport meta tag, which disables pinch-to-zoom. That's sometimes done deliberately for app-like mobile interfaces, but it's also flagged by Lighthouse/accessibility audits as a barrier for low-vision users. Not something I changed without being asked, but worth knowing it's there if your accessibility score comes up short in testing.
