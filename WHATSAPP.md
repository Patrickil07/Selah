# Selah on WhatsApp

Selah sends each subscriber the full Bible reading for the day from their plan, inside WhatsApp, at the time they choose. It also answers any reference a person types, like `John 3:16`, and keeps their plan, progress and streak in a database.

It runs on Meta's WhatsApp Cloud API and Supabase (a Postgres database plus Edge Functions). Nothing here is part of the app build.

## How a day works

1. At the subscriber's time, the `daily-send` function sends the `selah_daily_reading` template: a Selah picture card, a greeting, and the first verses of the reading.
2. They tap **Continue reading** and every remaining verse arrives, one chapter per message (split evenly at a verse when a chapter is longer than WhatsApp's 4,096 characters).
3. If they wrote or tapped anything in the last 24 hours, WhatsApp lets Selah skip the template, so the whole reading arrives as chat messages with no tap.
4. A tap on Continue reading, "I've read it", or a read receipt counts the day for the streak.

Plans and daily portions are the same as the app's reading plans, so day 12 on WhatsApp is day 12 in Selah.

## What people can send

| They send | Selah does |
| --- | --- |
| Hi, Join, Start | Sign-up: choose a plan, then a time. Their WhatsApp number is their account. |
| John 3:16, Ps 23, 1 Cor 13:4-7 | Sends the passage (up to three chapters). "Jhon 3 16" gets "Did you mean John 3:16?" |
| Continue / Today | The rest of today's reading, or today's reading again |
| Menu | Today's reading, find a verse, progress, change time, change plan, pause, stop |
| Time 6:30 / Zone Africa/Lagos | Changes the send time or time zone (first guessed from the country code) |
| Pause / Start | Pauses or resumes the plan |
| Stop | Stops all daily messages at once. Progress is kept. |

## Files

| Path | What it is |
| --- | --- |
| `supabase/migrations/` | Tables: `subscribers`, `kjv_verses`, `message_log` |
| `supabase/functions/whatsapp-webhook` | Receives messages and read receipts from Meta |
| `supabase/functions/daily-send` | Sends readings that are due (called every 5 minutes) |
| `supabase/functions/card` | Draws the 1200x628 picture cards in Gloock and Source Serif |
| `supabase/functions/_shared` | The conversation (`bot.ts`), plans, reference parser, message formatting, WhatsApp client |
| `supabase/functions/tests` | Tests: `cd supabase/functions && deno test --allow-read --allow-env tests/` |
| `scripts/whatsapp-data.mjs` | Builds chapter sizes and the KJV seed from `web/bible.json` |
| `.github/workflows/whatsapp.yml` | Runs the tests on every change; deploys when run by hand |

## Setting it up

### 1. Create the Selah app on Meta (separate from BEI)

1. Go to [developers.facebook.com/apps](https://developers.facebook.com/apps) and click **Create app**.
2. Name it **Selah**. For the use case, choose **Connect with customers through WhatsApp**.
3. Choose your existing business portfolio (the one BEI uses), then click **Create app**.
4. In the left menu, open **WhatsApp**, then **API Setup**. Meta gives the app a free test number.
5. Under **To**, add your own WhatsApp number and confirm the code Meta sends. The test number can message up to 5 numbers you add here.
6. Copy the **Phone number ID** shown under the test number.
7. Open **App settings**, then **Basic**, click **Show** next to **App secret**, and copy it.
8. For a token that doesn't expire: go to [business.facebook.com/settings](https://business.facebook.com/settings), open **Users**, then **System users**, add one (Admin), click **Add assets**, give it the Selah app with full control, then **Generate new token** for the Selah app with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions. Copy the token.

### 2. Create the message template

In [WhatsApp Manager](https://business.facebook.com/wa/manage/message-templates/), click **Create template**:

- Category: **Marketing**. Name: `selah_daily_reading`. Language: **English**.
- Header: **Image** (upload any card from the design as the example).
- Body:

  ```
  Good morning, {{1}}. Here is today's reading: *{{2}}*.

  {{3}}

  Selah.
  ```

  Examples: `Ruth`, `Genesis 1-3`, `*1* In the beginning God created the heaven and the earth. *2* And the earth was without form, and void...`
- Footer: `Selah · King James Version`
- Buttons: **Quick reply** `Continue reading`, then **Quick reply** `Stop messages`.

Meta usually approves within a few minutes to a day.

### 3. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a project named **selah** (the free plan is enough to start).
2. Copy the **project ref** (the part of the project URL before `.supabase.co`).
3. In **Project settings**, then **Database**, copy the connection string (URI) with your database password filled in.
4. In your Supabase account settings, under **Access tokens**, create a token.

### 4. Add the secrets to GitHub and deploy

In the repository, open **Settings**, then **Secrets and variables**, then **Actions**, and add:

| Secret | Value |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Supabase access token (step 3.4) |
| `SUPABASE_PROJECT_REF` | Project ref (step 3.2) |
| `SUPABASE_DB_URL` | Database connection string (step 3.3) |
| `WHATSAPP_TOKEN` | System user token (step 1.8) |
| `WHATSAPP_PHONE_NUMBER_ID` | Phone number ID (step 1.6) |
| `WHATSAPP_APP_SECRET` | App secret (step 1.7) |
| `WHATSAPP_VERIFY_TOKEN` | Any long random word you make up |
| `CARD_SECRET` | Any long random word you make up |
| `CRON_SECRET` | Any long random word you make up |

Then open **Actions**, choose **WhatsApp service**, click **Run workflow**, tick **Deploy to Supabase**, and run it.

### 5. Connect Meta to Selah

1. In the Meta app, open **WhatsApp**, then **Configuration**. Next to **Webhook**, click **Edit**.
2. Callback URL: `https://YOUR-PROJECT-REF.supabase.co/functions/v1/whatsapp-webhook`. Verify token: the `WHATSAPP_VERIFY_TOKEN` you made up. Click **Verify and save**.
3. Under **Webhook fields**, subscribe to **messages**.
4. Send "Hi" from your phone to the test number. Selah answers with the plans.

### Going live

Real subscribers need a phone number you own (a virtual number is fine) added to the Selah app in WhatsApp Manager, a display name of "Selah", and business verification of the Meta portfolio. Then swap `WHATSAPP_PHONE_NUMBER_ID` for the new number's ID and run the deploy again.

## Costs

Meta charges per delivered template (the morning message). Replies inside the 24-hour window, like Continue reading, are service messages: the first 1,000 a month per number are free. Supabase's free plan covers the database and functions for a start.
