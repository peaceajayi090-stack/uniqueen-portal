# Uniqueen Interiors — Client Portal

One website for your studio and every client. Each client logs in and sees **only their own project**; you log in and see everything.

## The sections in each project

| Section | Client can | You (admin) can |
| --- | --- | --- |
| Overview | See their stage, the amount paid, the balance, the latest update and a to-do list | Edit the stage, status, dates, and the client's name and phone |
| Welcome guide | Read your process, timeline, deliverables and payment schedule; print it | Same |
| Questionnaire | Fill it in, save a draft, submit it and edit it later | Read their answers or fill the questionnaire in for them |
| Updates | Read every update from the studio | Post and delete updates |
| Invoices & payments | View and print invoices; **pay online with Flutterwave** or by bank transfer | Create invoices, record bank transfers, mark invoices paid or cancelled |
| Orders | Track every furniture and décor order, its status and delivery date | Add orders and update payments, status and dates |
| Costing (BOQ) | See the Bill of Quantities, section by section | Add or remove BOQ lines |

The **studio dashboard** (`/admin`) lists every client and project, shows what each client owes, and has the form for adding a new client.

---

## Set it up (about 30 minutes, free to start)

### 1. Supabase (the database and logins)
1. Create a free project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor → New query**, paste everything in `supabase/schema.sql` and click **Run**.
3. Go to **Authentication → Users → Add user → Create new user**. Enter *your* email, tick **Auto Confirm User** and click Create.
4. Back in **SQL Editor**, run this with your email to make yourself the admin:
   ```sql
   update public.profiles set role = 'admin' where email = 'your@email.com';
   ```
5. Go to **Project Settings → API** and copy the **Project URL**, the **anon public** key and the **service_role** key.

### 2. Flutterwave (payments)
1. Create an account at [flutterwave.com](https://flutterwave.com) and complete the business verification so you can accept live payments.
2. Go to **Settings → API Keys** and copy your **Secret key**. Start with the **Test** key.
3. Go to **Settings → Webhooks**. Set the URL to `https://YOUR-SITE/api/flutterwave/webhook` (you get this address in step 3), make up a long random **Secret hash**, and save.

### 3. Put it online (Vercel, free)
1. Upload this folder to a new **GitHub** repository. `.env.local` is ignored, so your keys stay private.
2. At [vercel.com](https://vercel.com), choose **Add New → Project** and import the repository.
3. Under **Environment Variables**, add every line from `.env.example` with your real values. Set `NEXT_PUBLIC_SITE_URL` to your Vercel address, e.g. `https://uniqueen-interiors.vercel.app`.
4. Click **Deploy**.
5. Back in Supabase, go to **Authentication → URL Configuration**:
   - **Site URL**: your website address
   - **Redirect URLs**: add `https://YOUR-SITE/auth/callback`

### 4. Your own domain (later)
Buy `uniqueeninteriors.com` from any registrar (e.g. Namecheap or Whogohost), then add it in **Vercel → Project → Settings → Domains** and follow the DNS steps there. Afterwards, update `NEXT_PUBLIC_SITE_URL`, the Supabase URL settings and the Flutterwave webhook URL to use the new domain.

---

## AI assistant (free)
1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey), sign in with Google and tap **Create API key** (free, no card).
2. In **Vercel → Settings → Environment Variables**, add `GEMINI_API_KEY` with that key, then **Redeploy**.
Alternatives: `GROQ_API_KEY` (free, console.groq.com) or `ANTHROPIC_API_KEY` (paid).
Note: on Google's free tier, Google may use the prompts to improve its products, so avoid typing sensitive client details (bank numbers, home security details) into the assistant.

## WhatsApp AI agent (the always-on concierge)
Answers every WhatsApp enquiry in Uniqueen's voice, 24/7. It collects the client's name, space, location, timeline and budget, books discovery calls, and follows up leads who go quiet on days 2, 5 and 10. Everything appears under **Admin → Leads**, and the **Today** page is your morning brief.

**How it behaves**
- Uses your free `GEMINI_API_KEY` (same as the AI assistant).
- Never quotes final prices; complaints and "I want a person" are flagged **Needs you**.
- When you reply from **Leads**, the AI pauses on that chat. Tick **Pause AI on this chat** to take over at any time.

**Set it up (about 1 hour)**
1. **Database:** in Supabase → SQL Editor, run the "Version 4" block at the bottom of `supabase/schema.sql`.
2. **Phone number:** the WhatsApp Cloud API needs a number. Either use a new SIM just for the concierge, or connect your existing WhatsApp Business app number using Meta's "coexistence" option during setup, if it is offered to you, so you keep using the app on your phone.
3. **Meta app:** at [developers.facebook.com](https://developers.facebook.com) → My Apps → Create app → Business → add **WhatsApp**. Add and verify your number under **API Setup**, and copy the **Phone number ID**.
4. **Permanent token:** Meta Business Settings → Users → System users → Add (Admin) → Generate token for your app with `whatsapp_business_messaging` and `whatsapp_business_management`. That is `WHATSAPP_TOKEN`.
5. **App secret:** App settings → Basic → App secret → `WHATSAPP_APP_SECRET`.
6. **Vercel:** add the WhatsApp lines from `.env.example` plus `CRON_SECRET`, then redeploy.
7. **Webhook:** in Meta → WhatsApp → Configuration, set Callback URL to `https://YOUR-SITE/api/whatsapp/webhook`, Verify token to your `WHATSAPP_VERIFY_TOKEN`, click **Verify and save**, then subscribe to the **messages** field.
8. **Follow-up templates:** WhatsApp only lets you message someone more than 24 hours after their last message with pre-approved templates. In WhatsApp Manager → Message templates, create these three (category **Marketing**, language **English**), each with `{{1}}` = first name:
   - `uniqueen_followup_1`: Hello {{1}}, it's Uniqueen Interiors. I wanted to make sure you received our last message about your space. Would you like to arrange a short discovery call this week?
   - `uniqueen_followup_2`: Hello {{1}}, we recently completed a home we think you'd love. Whenever you're ready to begin your project, we'd be delighted to help. Shall we book a consultation?
   - `uniqueen_followup_3`: Hello {{1}}, just a final note from Uniqueen Interiors. If the timing isn't right, no problem at all. We're here whenever you're ready to create a home you love.
   Meta charges a small fee per template message (see Meta's WhatsApp pricing for Nigeria). Replies within 24 hours of the client's message are free.
9. Send "Hello" to the number from another phone. The lead appears in **Admin → Leads** within seconds.

The follow-ups run every day at 10:00 Lagos time (`vercel.json`).

## Daily use
1. Open your site and click **Client login**. Enter your email and click the link that arrives. You land on the **dashboard**.
2. **Add a new client project** with the client's name, email, phone and project name.
3. Send the client your website link on WhatsApp. They log in with the same email.
4. As the project moves, change the **stage**, post **updates**, add **orders** and **BOQ** lines, and create **invoices**. The client sees every change the next time they open the portal.

## Testing payments
While `FLW_SECRET_KEY` is a **test** key, use Flutterwave's test cards (listed in their docs under *Testing helpers*); no real money moves. When everything works, switch to the **live** key in Vercel and redeploy.

## Good to know
- Supabase's built-in email sender allows only a few login emails per hour. Before you have many clients, connect your own email service in **Supabase → Authentication → Emails → SMTP Settings** (for example Resend or Brevo, which have free tiers).
- Never share the `SUPABASE_SERVICE_ROLE_KEY` or `FLW_SECRET_KEY`.
- To run the site on your own computer: `npm install`, copy `.env.example` to `.env.local` and fill it in, then run `npm run dev` and open http://localhost:3000.
