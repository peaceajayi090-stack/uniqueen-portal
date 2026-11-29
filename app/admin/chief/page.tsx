import Link from "next/link";
import { requireAdmin } from "@/lib/supabase";
import { naira, date, invoiceTotals } from "@/lib/format";
import { whatsappReady } from "@/lib/whatsapp";
import AdminNav from "../AdminNav";

// "Chief of Staff": one morning page that pulls together what each AI system and the portal know.
export default async function ChiefOfStaff() {
  const { supabase, profile } = await requireAdmin();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: leads }, { data: invoices }, { data: approvals }, { data: projects }] = await Promise.all([
    supabase.from("leads").select("id, name, status, source, needs_human, next_followup_at, created_at, space, location"),
    supabase.from("invoices").select("id, number, status, due_date, vat_rate, project_id, invoice_items(qty, rate), payments(amount, status), projects(name)"),
    supabase.from("updates").select("id, title, project_id, created_at, projects(name)").eq("needs_approval", true).is("approved_at", null),
    supabase.from("projects").select("id, name, stage, status, target_date").eq("status", "Active"),
  ]);

  const L = leads || [];
  const newToday = L.filter((l: any) => l.created_at >= since);
  const needYou = L.filter((l: any) => l.needs_human && !["Won", "Lost"].includes(l.status));
  const followUps = L.filter((l: any) => l.next_followup_at && l.next_followup_at.slice(0, 10) <= today);
  const booked = L.filter((l: any) => l.status === "Booked");
  const overdue = (invoices || [])
    .filter((i: any) => !["Paid", "Cancelled"].includes(i.status) && i.due_date && i.due_date < today)
    .map((i: any) => ({ ...i, t: invoiceTotals(i.invoice_items || [], i.vat_rate, i.payments || []) }))
    .filter((i: any) => i.t.balance > 0);
  const soon = (projects || []).filter((p: any) => p.target_date && p.target_date >= today && p.target_date <= new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10));

  const greet = new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" });
  const hello = Number(greet) < 12 ? "Good morning" : Number(greet) < 17 ? "Good afternoon" : "Good evening";

  const Team = ({ name, role, status, href }: { name: string; role: string; status: string; href: string }) => (
    <Link href={href} className="stat" style={{ textDecoration: "none" }}>
      <div className="label">{role}</div>
      <div className="value" style={{ fontSize: 18 }}>{name}</div>
      <div className="small muted">{status}</div>
    </Link>
  );

  return (
    <main className="container page">
      <AdminNav active="chief" />
      <h1>{hello}{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}</h1>
      <p className="muted">Your Chief of Staff's brief for today: what your AI team handled and what needs you.</p>

      <h2>Your AI team</h2>
      <div className="grid three" style={{ margin: "12px 0 24px" }}>
        <Team name="Concierge" role="Sales · WhatsApp" status={whatsappReady() ? `${newToday.length} new lead(s) in 24h · ${followUps.length} follow-up(s) due` : "Not switched on yet"} href="/admin/leads" />
        <Team name="Assistant" role="Second brain · design & BOQ" status="Ask about pricing, concepts, replies" href="/admin/assistant" />
        <Team name="Content" role="Marketing · IG & TikTok" status="30-day calendar in Claude Sheets" href="/admin/assistant" />
      </div>

      <h2>Needs you</h2>
      <div className="card">
        {!needYou.length && !approvals?.length && !overdue.length && <p className="muted">Nothing urgent. Enjoy the calm ✨</p>}
        {needYou.map((l: any) => (
          <p key={l.id}>🔴 <Link href={`/admin/leads?show=Needs%20you&open=${l.id}`}>{l.name}</Link> asked for the studio ({l.source})</p>
        ))}
        {(approvals || []).map((u: any) => (
          <p key={u.id}>🟡 Waiting for client approval: <Link href={`/project/${u.project_id}`}>{u.title}</Link> · {u.projects?.name}</p>
        ))}
        {overdue.map((i: any) => (
          <p key={i.id}>💳 Invoice {i.number} overdue since {date(i.due_date)}: {naira(i.t.balance)} · <Link href={`/project/${i.project_id}`}>{i.projects?.name}</Link></p>
        ))}
      </div>

      <h2>Today at a glance</h2>
      <div className="grid three" style={{ margin: "12px 0" }}>
        <div className="stat"><div className="label">Booked consultations</div><div className="value">{booked.length}</div></div>
        <div className="stat"><div className="label">Active projects</div><div className="value">{(projects || []).length}</div></div>
        <div className="stat"><div className="label">Owed to you</div><div className="value">{naira(overdue.reduce((s: number, i: any) => s + i.t.balance, 0))}</div></div>
      </div>
      {!!soon.length && (
        <div className="card">
          <strong>Reveals in the next 14 days</strong>
          {soon.map((p: any) => <p key={p.id}>{p.name} · {date(p.target_date)} · {p.stage}. Book the photo/video shoot for content.</p>)}
        </div>
      )}
    </main>
  );
}
