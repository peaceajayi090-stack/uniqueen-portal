import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendTemplate, whatsappReady, FOLLOW_UP_DAYS } from "@/lib/whatsapp";

export const runtime = "nodejs";

const DAY = 24 * 3600 * 1000;
// Approved message templates in Meta (see README → WhatsApp AI agent). Each takes the client's first name as {{1}}.
const TEMPLATES = [
  process.env.WA_TEMPLATE_FOLLOWUP_1 || "uniqueen_followup_1",
  process.env.WA_TEMPLATE_FOLLOWUP_2 || "uniqueen_followup_2",
  process.env.WA_TEMPLATE_FOLLOWUP_3 || "uniqueen_followup_3",
];

// Vercel runs this every morning (vercel.json). It follows up leads who went quiet.
export async function GET(request: NextRequest) {
  if (process.env.CRON_SECRET && request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  if (!whatsappReady()) return NextResponse.json({ sent: 0, note: "WhatsApp not configured" });

  const db = supabaseAdmin();
  const { data: due } = await db
    .from("leads")
    .select("*")
    .eq("source", "WhatsApp")
    .eq("ai_paused", false)
    .in("status", ["New", "Contacted"])
    .not("next_followup_at", "is", null)
    .lte("next_followup_at", new Date().toISOString())
    .limit(50);

  let sent = 0;
  const failed: string[] = [];
  for (const lead of due || []) {
    const step = lead.followups_sent as number;
    if (step >= TEMPLATES.length) {
      await db.from("leads").update({ next_followup_at: null }).eq("id", lead.id);
      continue;
    }
    const first = /^WhatsApp \+/.test(lead.name) ? "there" : String(lead.name).split(" ")[0];
    try {
      const id = await sendTemplate(lead.wa_id, TEMPLATES[step], [first]);
      const next = FOLLOW_UP_DAYS[step + 1];
      await db.from("lead_messages").insert({ lead_id: lead.id, direction: "out", sender: "follow-up", body: `[Follow-up ${step + 1}: ${TEMPLATES[step]}]`, wa_message_id: id });
      await db
        .from("leads")
        .update({
          followups_sent: step + 1,
          last_outbound_at: new Date().toISOString(),
          next_followup_at: next ? new Date(Date.now() + (next - FOLLOW_UP_DAYS[step]) * DAY).toISOString() : null,
        })
        .eq("id", lead.id);
      sent++;
    } catch (e: any) {
      failed.push(`${lead.name}: ${e.message}`);
    }
  }
  return NextResponse.json({ sent, failed });
}
