import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendText, markRead, validSignature, whatsappReady, FOLLOW_UP_DAYS } from "@/lib/whatsapp";
import { leadAgentReply } from "@/lib/leadAgent";
import type { ChatMessage } from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 30;

const DAY = 24 * 3600 * 1000;

// Meta calls this once to confirm the webhook URL.
export function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(p.get("hub.challenge") || "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Bad signature", { status: 401 });
  }
  const body = JSON.parse(raw || "{}");
  const value = body?.entry?.[0]?.changes?.[0]?.value;
  const msg = value?.messages?.[0];
  if (!msg || !whatsappReady()) return NextResponse.json({ ok: true }); // delivery receipts etc.

  const db = supabaseAdmin();
  const waId: string = msg.from;
  const profileName: string | undefined = value?.contacts?.[0]?.profile?.name;
  const text: string =
    msg.type === "text" ? msg.text?.body :
    msg.type === "button" ? msg.button?.text :
    msg.type === "interactive" ? (msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title) :
    `[Sent a ${msg.type}]`;
  const now = new Date().toISOString();

  // Find or create the lead for this WhatsApp number.
  let { data: lead } = await db.from("leads").select("*").eq("wa_id", waId).maybeSingle();
  if (!lead) {
    const { data: created, error } = await db
      .from("leads")
      .insert({ name: profileName || `WhatsApp +${waId}`, phone: `+${waId}`, wa_id: waId, source: "WhatsApp", status: "New", message: text })
      .select("*")
      .single();
    if (error) return NextResponse.json({ ok: false, error: error.message });
    lead = created;
  }

  // Save the client's message (ignore Meta's duplicate deliveries).
  const { error: dup } = await db.from("lead_messages").insert({ lead_id: lead.id, direction: "in", sender: "client", body: text, wa_message_id: msg.id });
  if (dup) return NextResponse.json({ ok: true });
  await db.from("leads").update({ last_inbound_at: now, next_followup_at: null, followups_sent: 0 }).eq("id", lead.id);
  markRead(msg.id);

  // The studio has taken over this chat, or it is closed: don't let the AI answer.
  if (lead.ai_paused || ["Won", "Lost"].includes(lead.status)) return NextResponse.json({ ok: true });

  const { data: past } = await db.from("lead_messages").select("direction, body").eq("lead_id", lead.id).order("created_at").limit(40);
  const history: ChatMessage[] = (past || []).map((m: any) => ({ role: m.direction === "in" ? "user" : "assistant", content: m.body }));
  const result = await leadAgentReply(history);

  let outId: string | null = null;
  try {
    outId = await sendText(waId, result.reply);
  } catch (e: any) {
    await db.from("leads").update({ needs_human: true, notes: `AI reply failed: ${e.message}` }).eq("id", lead.id);
    return NextResponse.json({ ok: false });
  }

  await db.from("lead_messages").insert({ lead_id: lead.id, direction: "out", sender: "ai", body: result.reply, wa_message_id: outId });
  const isPlaceholder = /^WhatsApp \+/.test(lead.name);
  await db
    .from("leads")
    .update({
      last_outbound_at: new Date().toISOString(),
      next_followup_at: result.booked ? null : new Date(Date.now() + FOLLOW_UP_DAYS[0] * DAY).toISOString(),
      needs_human: lead.needs_human || Boolean(result.needs_human),
      status: result.booked ? "Booked" : lead.status === "New" ? "Contacted" : lead.status,
      ...(result.name && isPlaceholder ? { name: result.name } : {}),
      ...(result.location && !lead.location ? { location: result.location } : {}),
      ...(result.space ? { space: result.space } : {}),
      ...(result.budget ? { budget: result.budget } : {}),
    })
    .eq("id", lead.id);

  return NextResponse.json({ ok: true });
}
