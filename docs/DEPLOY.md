# Deploying the API (owner steps)

Nothing here has been deployed. No step has been checked against a live Telegram, Neon,
Supabase, R2 or Render account; the settings pages may have different names by now. What was
checked: the build and start commands in `render.yaml`, locally with `NODE_ENV=production` and a
local Postgres.

Never put any of these values in the repo, in chat or in the web app.

## 1. Telegram

1. In Telegram, open `@BotFather`, send `/newbot` and follow the questions. Keep the token: it is
   `TELEGRAM_BOT_TOKEN`.
2. Create a new channel and make it **private**.
3. Channel settings, Administrators, Add administrator: add your bot, allowed to post messages.
4. Post any message in the channel.
5. On your own computer, open `https://api.telegram.org/bot<token>/getUpdates`. Find
   `channel_post.chat.id` (it usually starts with `-100`). That is `TELEGRAM_CHAT_ID`. If the list
   is empty, post another message and reload. The address holds your token, so clear it from the
   browser history.

The channel is the only copy of the files. Do not delete it or its messages.

## 2. Postgres with pgvector

Neon: create a project and copy the connection string (it ends with `sslmode=require`). That is
`DATABASE_URL`.

Supabase instead: create a project and copy the **Session pooler** connection string (the direct
one may need IPv6). Unverified: its certificate may be rejected by `pg`; if the migration fails
with a certificate error, add `?uselibpqcompat=true&sslmode=require`, which encrypts but no
longer checks the certificate. Neon avoids this.

No SQL to run by hand: the service runs the migrations when it starts, including
`CREATE EXTENSION vector`.

## 3. Cloudflare R2

1. R2, Create bucket. Keep it private. Its name is `R2_BUCKET`.
2. R2, Manage API tokens, Create token: permission "Object Read & Write", limited to that bucket.
   Copy the Access Key ID (`R2_ACCESS_KEY_ID`) and Secret Access Key (`R2_SECRET_ACCESS_KEY`).
3. `R2_ACCOUNT_ID` is the account ID on the R2 overview page (also the first part of the S3 API
   address).
4. Bucket, Settings, CORS policy. Replace the origin with your web address, without a trailing
   slash:

```json
[
  {
    "AllowedOrigins": ["https://your-web-app.vercel.app"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

## 4. Render

1. New, Blueprint, choose this repository. Render reads `render.yaml`.
2. Enter the environment variables it asks for: the ones above, plus
   - `APP_PASSCODE`: the shared family passcode, at least 8 characters. Choose a long one.
   - `SESSION_SECRET`: at least 32 random characters. Make one on your own computer:
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
   - `WEB_ORIGIN`: the web app's address, such as `https://your-web-app.vercel.app`, with no
     path. Only this exact address can sign in and upload, so preview addresses will not work.
3. Deploy, then open `https://<service>.onrender.com/health`. It should show `{"ok":true}`.
   If the service does not start, the log names the missing or invalid variables.

The web app (CARD-005) will need the API's address as `NEXT_PUBLIC_API_BASE_URL`.

## Things to know

- Free Render services sleep when idle, so the first request afterwards is slow.
- Changing `APP_PASSCODE` signs everyone out. Changing `SESSION_SECRET` also voids all upload and
  download links.
- Signing out removes the cookie from that browser only.
- If a device is lost, change **both** `APP_PASSCODE` and `SESSION_SECRET`. A new passcode alone
  signs everyone out, but upload and download links already issued keep working until they expire
  (up to 2 hours).
