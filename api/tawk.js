// /api/tawk.js
// Vercel serverless function — receives tawk.to webhook events and creates Jira issues.

// NOTE: Vercel automatically parses JSON request bodies.
// If you need strict HMAC signature verification against the raw body bytes,
// you will need to disable body parsing by exporting a config object and reading
// req body as a stream. That is left as a TODO comment below.

// TODO (strict sig verification): export const config = { api: { bodyParser: false } };
// When bodyParser is disabled, read the raw body from the stream, compute HMAC,
// verify against x-tawk-signature, then JSON.parse manually.

import crypto from "crypto";

export default async function handler(req, res) {
  // 1. Only accept POST
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  // 2. Log identifying headers
  const eventId = req.headers["x-hook-event-id"] ?? "(none)";
  const tawkSig = req.headers["x-tawk-signature"] ?? "(none)";
  console.log(`[tawk] x-hook-event-id: ${eventId}`);
  console.log(`[tawk] x-tawk-signature: ${tawkSig}`);

  // 3. Optional HMAC SHA1 signature verification
  const tawkSecret = process.env.TAWK_SECRET;
  if (tawkSecret) {
    // NOTE: this verification is best-effort when bodyParser is enabled,
    // because Vercel has already consumed and re-serialised the raw bytes.
    // For production use, disable bodyParser (see TODO above) and verify
    // against the raw request body.
    const rawBody = JSON.stringify(req.body);
    const expectedSig = crypto
      .createHmac("sha1", tawkSecret)
      .update(rawBody)
      .digest("hex");
    if (tawkSig !== expectedSig) {
      console.warn(`[tawk] Signature mismatch — expected ${expectedSig}, got ${tawkSig}`);
      return res.status(401).json({ error: "Invalid signature" });
    }
    console.log("[tawk] Signature verified.");
  } else {
    console.log("[tawk] TAWK_SECRET not set — skipping signature verification.");
  }

  // 4. Parse body (already parsed by Vercel)
  const body = req.body ?? {};
  const event = body.event;
  console.log(`[tawk] event type: ${event}`);

  // 5. Skip non ticket:create events
  if (event !== "ticket:create") {
    console.log(`[tawk] Skipping event: ${event}`);
    return res.status(200).json({ ok: true, skipped: true });
  }

  // 6. Extract ticket and requester fields defensively
  const ticket = body.ticket ?? {};
  const requester = body.requester ?? {};

  const subject = ticket.subject ?? "(no subject)";
  const message = ticket.message ?? "(no message)";
  const humanId = ticket.humanId ?? "(unknown)";
  const requesterName = requester.name ?? "(unknown)";
  const requesterEmail = requester.email ?? "(unknown)";

  console.log(`[tawk] Creating Jira issue for ticket #${humanId}: ${subject}`);

  // 7. Build Jira issue payload using Atlassian Document Format for description
  const jiraDomain = process.env.JIRA_DOMAIN ?? "taplatform.atlassian.net";
  const projectKey = process.env.JIRA_PROJECT_KEY ?? "QR";
  const issueType = process.env.JIRA_ISSUE_TYPE ?? "Request";

  const jiraEmail = process.env.JIRA_EMAIL;
  const jiraToken = process.env.JIRA_API_TOKEN;

  if (!jiraEmail || !jiraToken) {
    console.error("[tawk] Missing JIRA_EMAIL or JIRA_API_TOKEN environment variables.");
    return res.status(500).json({ error: "Jira credentials not configured" });
  }

  const authHeader = `Basic ${Buffer.from(`${jiraEmail}:${jiraToken}`).toString("base64")}`;

  const issuePayload = {
    fields: {
      project: { key: projectKey },
      issuetype: { name: issueType },
      summary: `Tawk: ${subject}`,
      description: {
        type: "doc",
        version: 1,
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Message:", marks: [{ type: "strong" }] },
            ],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: message }],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Requester:", marks: [{ type: "strong" }] },
            ],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: `Name: ${requesterName}` },
              { type: "hardBreak" },
              { type: "text", text: `Email: ${requesterEmail}` },
            ],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Tawk Ticket ID:", marks: [{ type: "strong" }] },
            ],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: `#${humanId}` }],
          },
        ],
      },
    },
  };

  // 8. Call Jira API
  let jiraResponse;
  try {
    const response = await fetch(`https://${jiraDomain}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(issuePayload),
    });

    const responseText = await response.text();
    console.log(`[tawk] Jira API status: ${response.status}`);
    console.log(`[tawk] Jira API response: ${responseText}`);

    if (!response.ok) {
      return res.status(500).json({
        error: "Jira API error",
        status: response.status,
        details: responseText,
      });
    }

    jiraResponse = JSON.parse(responseText);
  } catch (err) {
    console.error(`[tawk] Error calling Jira API: ${err.message}`);
    return res.status(500).json({ error: "Failed to call Jira API", message: err.message });
  }

  // 9. Return success
  return res.status(200).json({
    ok: true,
    jiraIssue: jiraResponse.key ?? jiraResponse.id,
  });
}
