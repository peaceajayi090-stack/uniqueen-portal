import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase";
import { LEAD_STATUSES } from "@/lib/brand";
import { date } from "@/lib/format";
import { sendText, within24h, whatsappReady } from "@/lib/whatsapp";
import AdminNav from "../AdminNav";

async function updateLead(formData: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const status = String(formData.get("status"));
  await supabase
    .from("leads")
    .update({
      status,
      notes: String(formData.get("notes") || "") || null,
      ai_paused: formData.get("ai_paused") === "on",
      needs_human: formData.get("needs_human") === "on",
      ...(["Won", "Lost", "Booked"].includes(status) ? { next_followup_at: null } : {}),
    })
    .eq("id", String(formData.get("id")));
  revalidatePath("/admin/leads");
}

/** The studio replies on WhatsApp from here; the AI pauses on that chat so you stay in control. */
async function replyOnWhatsApp(formData: FormData) {
  "use server";
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id"));
  const text = String(formData.get("text") || "").trim();
  if (!text) return;
  const { data: lead } = await supabase.from("leads").select("wa_id, last_inbound_at").eq("id", id).single();
  if (!lead?.wa_id || !within24h(lead.last_inbound_at)) return;
  const waId = await sendText(lead.wa_id, text).catch(() => null);
  if (!waId) return;
  await supabase.from("lead_messages").insert({ lead_id: id, direction: "out", sender: "studio", body: text, wa_message_id: waId });
  await supabase.from("leads").update({ ai_paused: true, needs_human: false, last_outbound_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/leads");
}

const pill = (s: string) => (s === "New" ? "gold" : s === "Won" || s === "Booked" ? "green" : s === "Lost" ? "red" : "");
const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ show?: string; open?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data: leads } = await supabase.from("leads").select("*").order("created_at", { ascending: false });
  const show = sp.show || "Open";
  const all = leads || [];
  const list = all.filter((l: any) =>
    show === "All" ? true : show === "Open" ? !["Won", "Lost"].includes(l.status) : show === "Needs you" ? l.needs_human : l.status === show
  );
  const count = (s: string) => all.filter((l: any) => l.status === s).length;
  const openId = sp.open;
  const { data: thread } = openId
    ? await supabase.from("lead_messages").select("*").eq("lead_id", openId).order("created_at")
    : { data: null };

  return (
    <main className="container page">
      <AdminNav active="leads" />
      <h1>Leads</h1>
      <p className="muted">
        Booking requests from your Packages page (<strong>/packages</strong>) and WhatsApp chats answered by your AI concierge
        {whatsappReady() ? "." : " (WhatsApp agent not switched on yet; see README)."}
      </p>
      <div className="grid three" style={{ margin: "16px 0" }}>
        <div className="stat"><div className="label">New</div><div className="value">{count("New")}</div></div>
        <div className="stat"><div className="label">Needs you</div><div className="value">{all.filter((l: any) => l.needs_human).length}</div></div>
        <div className="stat"><div className="label">Booked</div><div className="value">{count("Booked")}</div></div>
      </div>
      <form className="row" method="get" style={{ marginBottom: 14 }}>
        <select name="show" defaultValue={show} style={{ width: "auto" }}>
          {["Open", "Needs you", "All", ...LEAD_STATUSES].map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn small" type="submit">Show</button>
      </form>
      {!list.length && <div className="card"><p className="muted">No leads here yet.</p></div>}
      {list.map((l: any) => (
        <div className="card" key={l.id}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <h3 style={{ marginBottom: 2 }}>{l.name}</h3>
              <div className="small muted">
                {l.source || "Website"} · {date(l.created_at)} · {l.location || "No location"} · {l.space || l.package || "Space not given"}
                {l.budget && <> · Budget {l.budget}</>}
              </div>
            </div>
            <div className="row">
              {l.needs_human && <span className="pill red">Needs you</span>}
              {l.ai_paused && <span className="pill">AI paused</span>}
              <span className={`pill ${pill(l.status)}`}>{l.status}</span>
            </div>
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            {l.phone && <><a href={`https://wa.me/${l.phone.replace(/[^0-9]/g, "").replace(/^0/, "234")}`}>WhatsApp {l.phone}</a> · </>}
            {l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}
            {l.preferred_date && <> · Preferred date {date(l.preferred_date)}</>}
            {l.next_followup_at && <> · Next follow-up {time(l.next_followup_at)} (#{l.followups_sent + 1})</>}
          </p>
          {l.message && <p style={{ whiteSpace: "pre-wrap" }}>{l.message}</p>}

          {l.wa_id && (openId === l.id ? (
            <div className="card" style={{ background: "var(--cream, #faf6ee)" }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>WhatsApp conversation</strong>
                <a className="small" href={`/admin/leads?show=${encodeURIComponent(show)}`}>Close</a>
              </div>
              {(thread || []).map((m: any) => (
                <p key={m.id} className="small" style={{ textAlign: m.direction === "in" ? "left" : "right", whiteSpace: "pre-wrap" }}>
                  <span className="muted">{m.direction === "in" ? "Client" : m.sender === "studio" ? "You" : m.sender === "follow-up" ? "Follow-up" : "AI"} · {time(m.created_at)}</span>
                  <br />{m.body}
                </p>
              ))}
              {within24h(l.last_inbound_at) ? (
                <form action={replyOnWhatsApp} className="row">
                  <input type="hidden" name="id" value={l.id} />
                  <input name="text" placeholder="Reply as the studio (the AI pauses on this chat)" />
                  <button className="btn small" type="submit">Send</button>
                </form>
              ) : (
                <p className="small muted">More than 24 hours since their last message: WhatsApp only allows template follow-ups now. Reply from the WhatsApp app or wait for them to write.</p>
              )}
            </div>
          ) : (
            <p className="small"><a href={`/admin/leads?show=${encodeURIComponent(show)}&open=${l.id}`}>View WhatsApp conversation</a></p>
          ))}

          <form action={updateLead} className="grid two">
            <input type="hidden" name="id" value={l.id} />
            <div className="field" style={{ margin: 0 }}>
              <select name="status" defaultValue={l.status}>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
            <div className="field" style={{ margin: 0 }}><input name="notes" defaultValue={l.notes || ""} placeholder="Notes (e.g. called, sending proposal)" /></div>
            {l.wa_id && (
              <div className="row small">
                <label><input type="checkbox" name="ai_paused" defaultChecked={l.ai_paused} /> Pause AI on this chat</label>
                <label><input type="checkbox" name="needs_human" defaultChecked={l.needs_human} /> Needs me</label>
              </div>
            )}
            <button className="btn small secondary" type="submit">Save</button>
          </form>
        </div>
      ))}
    </main>
  );
}
