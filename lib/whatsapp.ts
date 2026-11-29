import crypto from "crypto";

/**
 * WhatsApp Cloud API (Meta). Needs, in Vercel → Settings → Environment Variables:
 *  WHATSAPP_TOKEN            permanent access token (Meta Business → System users)
 *  WHATSAPP_PHONE_NUMBER_ID  from Meta Developers → WhatsApp → API Setup
 *  WHATSAPP_VERIFY_TOKEN     any long random text; paste the same text in the webhook settings
 *  WHATSAPP_APP_SECRET       Meta Developers → App settings → Basic → App secret
 */
const GRAPH = "https://graph.facebook.com/v21.0";

export function whatsappReady() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** Nigerian numbers to international digits: 0903… → 234903… */
export function toWaId(phone: string) {
  let d = phone.replace(/[^0-9]/g, "");
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return d;
}

async function send(payload: Record<string, unknown>) {
  const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `WhatsApp error ${res.status}`);
  return (json?.messages?.[0]?.id as string) || null;
}

/** Free-form text: only allowed within 24 hours of the client's last message. */
export function sendText(to: string, body: string) {
  return send({ to, type: "text", text: { body: body.slice(0, 4000), preview_url: false } });
}

/** Pre-approved template: required for messages more than 24 hours after the client's last message. */
export function sendTemplate(to: string, name: string, params: string[], language = "en") {
  return send({
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      components: params.length ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] : [],
    },
  });
}

export function markRead(messageId: string) {
  return send({ status: "read", message_id: messageId }).catch(() => null);
}

/** Checks that a webhook call really came from Meta. */
export function validSignature(rawBody: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true; // not set yet: allowed while testing, set it before going live
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = header.slice(7);
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export const within24h = (iso?: string | null) => Boolean(iso) && Date.now() - new Date(iso as string).getTime() < 23.5 * 3600 * 1000;

/** Days after the AI's last message, with no reply from the client, before each follow-up. */
export const FOLLOW_UP_DAYS = [2, 5, 10];
