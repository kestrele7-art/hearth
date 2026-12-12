# Cheeto muncher: a small private chat for you and your friends

Servers, text and voice channels, direct messages and friends.
Built with React, TypeScript, Vite, Tailwind, Supabase and WebRTC. 

You need free accounts at **supabase.com**, **github.com** and **cloudflare.com**.
Website buttons sometimes get renamed; if one differs, look for the closest match.

## Step 1: Set up Supabase (database and logins)

1. Sign in at supabase.com, click **New project**, pick a name, a database password (save it) and a region near you.
2. Open **SQL Editor** > **New query**. Open `supabase/schema.sql`, copy ALL of it, paste, and click **Run**. 
3. The result shows **your_site_code**. Save it. Friends need it to register, which keeps strangers out.
4. Go to **Authentication** > **Sign In / Providers** > **Email**, turn **Confirm email** OFF, and save.
   (Supabase's built-in email sender does not deliver to your friends.)
5. Copy two values:
   - **Project URL** (Project Settings > Data API, or the **Connect** button)
   - **Publishable key** (Project Settings > API Keys), starts with `sb_publishable_`

**Never** use the `secret` or `service_role` key anywhere in this project.

## Step 2: Put the code on GitHub

1. Unzip the download.
2. Install **GitHub Desktop** (desktop.github.com) and sign in.
3. **File > New repository**, name it `hearth`, click **Create**, then **Repository > Show in Explorer/Finder**.
4. Copy everything from INSIDE the unzipped `hearth` folder into that folder.
   `package.json` must be at the top level, not inside another folder.
5. In GitHub Desktop type a summary, click **Commit to main**, then **Publish repository** (keep it private).

## Step 3: Publish on Cloudflare Pages

1. In the Cloudflare dashboard open **Workers & Pages** > **Create application**.
2. Choose **Pages** (look for "Looking to deploy Pages? Get started" near the bottom),
   then **Import an existing Git repository**, and select `hearth`.
3. Settings: Build command `npm run build`, Build output directory `dist`.
4. Add environment variables:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your publishable key
5. Click **Save and Deploy**. You get an address like `https://hearth-xyz.pages.dev`.
6. In Supabase: **Authentication > URL Configuration**, set **Site URL** to that address.

If you change a variable later, open **Deployments** and **Retry deployment**.

## Step 4: Your own domain

In your Pages project: **Custom domains** > **Set up a custom domain**.

- **Subdomain** (e.g. `chat.yourname.com`): enter it, then add the CNAME record Cloudflare shows
  (name `chat`, target `your-project.pages.dev`) where your domain's DNS is managed.
  Add the domain in the Pages screen first, then the record.
- **Root domain** (`yourname.com`): the domain must be added to your Cloudflare account,
  with its nameservers changed to Cloudflare's at the company you bought it from.

Then update the Supabase **Site URL** to your domain. It can take from minutes to a day.

## Step 5 (recommended): Make voice work on strict networks (TURN)

Voice connects friends directly. Some networks (mobile data, school, office) block that,
and a TURN relay fixes it. Cloudflare's includes 1,000 GB free per month, then charges per GB.
Cloudflare may ask for billing details before enabling it.

1. Cloudflare dashboard > **Realtime** > **TURN** > create a TURN key.
2. In your Pages project: **Settings > Variables and Secrets**, add as **Secret**:
   - `TURN_KEY_ID` = the Turn Token ID
   - `TURN_KEY_API_TOKEN` = the API token
3. Redeploy. Nothing else to change.

## Step 6: Invite friends

1. Open your site and register, using your site code.
2. Click **+** to create a server. A `#general` text channel and a `Lounge` voice channel appear.
3. Open the server's **Settings** and copy the invite code.
4. Send friends the website address, the **site code** and the **invite code**.

## Running on your own computer (optional)

Install Node.js 22.12 or newer. Copy `.env.example` to `.env`, fill it in, then:

    npm install
    npm run dev

Open the address shown. (TURN only works on the deployed site.)

## Looking after it

- **Free Supabase projects pause after a week without use.** Open the Supabase dashboard and restore it.
- **Change or see the site code** (SQL Editor):

      update private.app_settings set signup_code = 'new-code-here';
      select signup_code from private.app_settings;

- **A friend forgot their password** (SQL Editor, use their email):

      update auth.users set encrypted_password = extensions.crypt('TemporaryPass123', extensions.gen_salt('bf'))
      where email = 'friend@example.com';

  They log in and change it under **Settings**.
- **Remove someone completely:** Supabase > Authentication > Users > delete.
  This deletes their messages and any servers they own. Then change the site code.

## Problems

| Problem | Fix |
|---|---|
| "Supabase is not configured" | Check the two variables, then redeploy. |
| "Could not register" | Wrong site code, or the username is taken. |
| Live updates don't appear | Check that all of `schema.sql` ran without errors. |
| Voice says "connections failed" | Do Step 5. |
| No microphone prompt | Allow it in the browser's site settings. Use the `https` address. |
| Build fails on Cloudflare | Make sure `package.json` and `package-lock.json` are at the top of the repository. |

## Good to know (limits)

- Voice channels hold 6 people. On phones, keep the page open and the screen on.
- Online status can lag by about a minute.
- Messages are private through database rules but **not end-to-end encrypted**:
  whoever controls the Supabase project can read them.
- Voice is encrypted by WebRTC.
- Profile pictures are reachable by anyone who has their exact link.
- An invite code lets any registered user join until the owner makes a new one.

## Folder guide

    supabase/schema.sql   database tables and security rules
    functions/api/turn.ts hands out TURN credentials (Cloudflare)
    src/components/       screens
    src/hooks/            loading data and live updates
    src/voice/            WebRTC voice calls
