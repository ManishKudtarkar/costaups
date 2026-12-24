# Decoupled Two-App Architecture & Vercel Deployment Guide

This workspace contains a production-ready, decoupled two-app Next.js system connected to a single Supabase backend (PostgreSQL, Storage, and Auth).

## Folder Structure

```text
costaups/
├── supabase/
│   └── schema.sql                       # Tables, triggers, RLS policies & product-images bucket
├── main-site/                           # App 1: Public read-only storefront (Vercel Project 1)
│   ├── .env.example
│   ├── next.config.ts
│   ├── package.json
│   ├── postcss.config.mjs
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── app/
│       │   ├── api/revalidate/route.ts  # Secret-protected on-demand revalidation webhook
│       │   ├── products/
│       │   │   ├── page.tsx             # Filterable product catalog grid
│       │   │   └── [slug]/page.tsx      # SEO product detail page
│       │   ├── globals.css
│       │   ├── layout.tsx               # Public Navbar & Footer from site_data
│       │   ├── not-found.tsx
│       │   └── page.tsx                 # Dynamic homepage from site_data + featured products
│       ├── components/
│       │   ├── CatalogBrowser.tsx
│       │   ├── Footer.tsx
│       │   ├── Navbar.tsx
│       │   └── ProductCard.tsx
│       └── lib/
│           ├── queries.ts               # Read-only queries (is_published = true)
│           ├── supabase.ts              # Public anon client (zero auth imports)
│           └── types.ts
└── admin-dashboard/                     # App 2: Protected Admin Console (Vercel Project 2)
    ├── .env.example
    ├── next.config.ts
    ├── package.json
    ├── postcss.config.mjs
    ├── tailwind.config.ts
    ├── tsconfig.json
    └── src/
        ├── middleware.ts                # Redirects unauthenticated visitors to /login
        ├── app/
        │   ├── api/revalidate-trigger/route.ts  # Server proxy keeping REVALIDATE_SECRET private
        │   ├── login/page.tsx           # Email + password login (Supabase Auth)
        │   ├── (dashboard)/
        │   │   ├── layout.tsx           # Server-verified auth guard + AdminShell
        │   │   ├── page.tsx             # KPI overview (total/published/draft) & quick actions
        │   │   ├── products/
        │   │   │   ├── page.tsx         # Product management table
        │   │   │   ├── new/page.tsx     # Create product
        │   │   │   └── [id]/page.tsx    # Edit product
        │   │   └── site-settings/page.tsx # Edit site_data (hero, banner, contact)
        │   ├── globals.css
        │   └── layout.tsx
        ├── components/
        │   ├── AdminShell.tsx
        │   ├── ImageUploader.tsx        # Drag-and-drop upload to Supabase Storage
        │   ├── LoginForm.tsx
        │   ├── ProductForm.tsx
        │   ├── ProductsTable.tsx
        │   ├── SiteSettingsForm.tsx
        │   └── SpecsEditor.tsx          # Dynamic key-value JSONB editor
        └── lib/
            ├── supabase/
            │   ├── client.ts            # Browser client (@supabase/ssr)
            │   ├── middleware.ts        # Session refresh + route protection
            │   └── server.ts            # Server Component / Route Handler client
            ├── types.ts
            └── utils.ts
```

---

## Step 1: Configure Supabase

1. Create a new project in [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
   - Creates `public.products` and `public.site_data` with `updated_at` triggers.
   - Enables **Row Level Security (RLS)** so `anon` can only `SELECT` published products and `site_data`.
   - Creates the public `product-images` Storage bucket (5 MB limit, image MIME types only) with public read and authenticated write/delete policies.
3. **Lock down admin access**:
   - Go to **Authentication → Providers → Email** and **disable** *Allow new users to sign up*.
   - Go to **Authentication → Users → Add user → Create new user** to create your admin account (email + password).
   - In **SQL Editor**, grant the `admin` role in `raw_app_meta_data` (NOT `user_metadata`, which users can edit):
     ```sql
     update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
     where email = 'admin@yourdomain.com';
     ```
4. Copy your project credentials from **Project Settings → API Keys**:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `Publishable key` (`sb_publishable_...`) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. Generate one shared random secret for instant cache revalidation:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

---

## Step 2: Run Locally

Install and run each app in its own terminal:

```bash
# Terminal 1 — Public Main Website (http://localhost:3000)
cd main-site
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, REVALIDATE_SECRET
npm install
npm run dev

# Terminal 2 — Standalone Admin Dashboard (http://localhost:3001)
cd admin-dashboard
cp .env.example .env.local
# Fill in the same Supabase keys + REVALIDATE_SECRET + NEXT_PUBLIC_MAIN_SITE_URL=http://localhost:3000
npm install
npm run dev
```

---

## Step 3: Deploy on Vercel (Two Separate Projects)

Deploy both apps from the **same Git repository** as two separate Vercel projects.

### Vercel Project 1: Public Main Website (`main-site`)
1. Go to Vercel → **Add New → Project** and import this repository.
2. Under **Root Directory**, click **Edit** and select **`main-site`**.
3. Framework Preset: **Next.js** (auto-detected).
4. Add **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key (`sb_publishable_...`)
   - `REVALIDATE_SECRET` = the 64-char random hex secret
   - `NEXT_PUBLIC_SITE_URL` = `https://mybrand.vercel.app` (your Project 1 URL or custom domain)
5. Click **Deploy** and note the deployed URL (e.g. `https://mybrand.vercel.app`).

### Vercel Project 2: Standalone Admin Dashboard (`admin-dashboard`)
1. Go to Vercel → **Add New → Project** and import the **same repository** again.
2. Under **Root Directory**, click **Edit** and select **`admin-dashboard`**.
3. Framework Preset: **Next.js** (auto-detected).
4. Add **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = same Supabase Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = same Supabase publishable key (`sb_publishable_...`)
   - `NEXT_PUBLIC_MAIN_SITE_URL` = `https://mybrand.vercel.app` (Project 1 URL, no trailing slash)
   - `REVALIDATE_SECRET` = the **exact same** 64-char secret (DO NOT prefix with `NEXT_PUBLIC_`)
5. Click **Deploy** (e.g. `https://admin-mybrand.vercel.app`).

### Security Checklist
- `main-site` contains **zero** auth imports, login pages, or `/admin` routes.
- `REVALIDATE_SECRET` is strictly server-only in both apps; `admin-dashboard` calls its own authenticated `/api/revalidate-trigger` proxy, which forwards `x-revalidate-secret` server-to-server.
- `main-site/src/app/api/revalidate/route.ts` validates the secret with `crypto.timingSafeEqual`.
- `admin-dashboard` verifies JWT signature & refreshes sessions with `supabase.auth.getClaims()` in `middleware.ts`, sets `Cache-Control: private, no-store`, and re-checks the live session with `supabase.auth.getUser()` + `app_metadata.role === 'admin'` in `(dashboard)/layout.tsx` and `/api/revalidate-trigger`.
- All admin RLS policies on `products`, `site_data`, and `storage.objects` enforce `((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'` — never `user_metadata` and never `TO authenticated` alone.
- Supabase public sign-ups are disabled so only explicitly created admins can authenticate.
