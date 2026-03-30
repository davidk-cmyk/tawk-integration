# tawk-jira-webhook

A minimal Vercel serverless function that receives [tawk.to](https://www.tawk.to) webhook events and automatically creates Jira issues in a Jira Software project.

## How it works

1. tawk.to sends a `ticket:create` webhook to your Vercel endpoint.
2. The function parses the ticket and requester details.
3. A Jira issue is created via the Jira REST API v3.

---

## Install

```bash
npm install
```

---

## Environment variables

Copy `.env.example` to `.env.local` (for local dev) or configure these in the Vercel dashboard:

| Variable | Required | Description |
|---|---|---|
| `JIRA_EMAIL` | Yes | Your Atlassian account email |
| `JIRA_API_TOKEN` | Yes | Jira API token from https://id.atlassian.com/manage-profile/security/api-tokens |
| `JIRA_DOMAIN` | No | Defaults to `taplatform.atlassian.net` |
| `JIRA_PROJECT_KEY` | No | Defaults to `QR` |
| `JIRA_ISSUE_TYPE` | No | Defaults to `Request` |
| `TAWK_SECRET` | No | tawk.to webhook secret for HMAC verification (skip if not set) |

---

## Deploy to Vercel

### Option A — Vercel CLI

```bash
npx vercel deploy --prod
```

### Option B — Vercel dashboard

1. Push this repo to GitHub.
2. Import the repo at https://vercel.com/new.
3. Add the environment variables listed above under **Settings → Environment Variables**.
4. Deploy.

---

## Webhook URL

After deploying, your webhook endpoint is:

```
https://<your-project>.vercel.app/api/tawk
```

---

## Configure tawk.to webhook

1. Log in to tawk.to.
2. Go to **Administration → Integrations → Webhooks**.
3. Click **Add Webhook**.
4. Set the URL to:
   ```
   https://<your-project>.vercel.app/api/tawk
   ```
5. Under **Events**, enable **Ticket Create**.
6. (Optional) Set a secret — copy the same value into the `TAWK_SECRET` environment variable in Vercel.
7. Save.

---

## Test with a real tawk ticket

1. Open the tawk.to chat widget on your site.
2. Submit a support ticket.
3. Check your Jira project (`QR`) — a new issue should appear within seconds with:
   - Summary: `Tawk: <ticket subject>`
   - Description containing the message, requester name, email, and tawk ticket ID.

---

## Inspect Vercel logs

### CLI

```bash
npx vercel logs <your-project>
```

### Dashboard

1. Go to your project in the Vercel dashboard.
2. Click **Deployments** → select the latest deployment.
3. Click **Functions** → `api/tawk.js`.
4. View real-time logs.

You will see log lines prefixed with `[tawk]` for each webhook request.

---

## Notes

- This service targets the **Jira REST API v3** (`/rest/api/3/issue`) — not Jira Service Management.
- Issue descriptions use **Atlassian Document Format (ADF)**.
- Authentication uses HTTP Basic Auth (`JIRA_EMAIL:JIRA_API_TOKEN`).
- Signature verification (HMAC SHA1) is supported when `TAWK_SECRET` is set. For strict byte-accurate verification, disable Vercel body parsing (see comment in `api/tawk.js`).
