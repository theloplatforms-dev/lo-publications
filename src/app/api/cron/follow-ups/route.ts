// Runs once a day (see vercel.json). Emails every active lead whose next
// follow-up is due, then schedules the one after. Stops automatically for
// leads marked "client" or "unsubscribed".
import { NextResponse } from "next/server";
import { ADMIN_EMAIL, EMAIL_FROM, getResend, unsubscribeUrl } from "@/lib/email/config";
import { daysUntilNextFollowUp, followUp, type LeadSource } from "@/lib/email/templates";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH_LIMIT = 40; // per run; anything left over is picked up tomorrow
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(request: Request) {
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const resend = getResend();
  if (!supabase || !resend) {
    return NextResponse.json({ error: "Supabase or Resend not configured" }, { status: 500 });
  }

  const { data: due, error } = await supabase
    .from("leads")
    .select("id, email, name, source, interest, follow_up_step, unsubscribe_token")
    .eq("status", "active")
    .not("next_follow_up_at", "is", null)
    .lte("next_follow_up_at", new Date().toISOString())
    .order("next_follow_up_at", { ascending: true })
    .limit(BATCH_LIMIT);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let sent = 0;
  const failures: string[] = [];

  for (const lead of due ?? []) {
    const step = lead.follow_up_step + 1;
    const email = followUp({ ...lead, source: lead.source as LeadSource }, step);
    const unsub = unsubscribeUrl(lead.unsubscribe_token);

    const { error: sendError } = await resend.emails.send({
      from: EMAIL_FROM,
      to: lead.email,
      replyTo: ADMIN_EMAIL,
      subject: email.subject,
      html: email.html,
      text: `${email.text}\n\nUnsubscribe: ${unsub}`,
      headers: {
        "List-Unsubscribe": `<${unsub}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });

    if (sendError) {
      failures.push(`${lead.email}: ${sendError.message}`);
    } else {
      const now = new Date();
      await supabase
        .from("leads")
        .update({
          follow_up_step: step,
          last_contacted_at: now.toISOString(),
          next_follow_up_at: new Date(now.getTime() + daysUntilNextFollowUp(step) * 86_400_000).toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", lead.id);
      sent++;
    }

    await sleep(600); // stay under Resend's per-second rate limit
  }

  if (failures.length) console.error("Follow-up failures:", failures);
  return NextResponse.json({ due: due?.length ?? 0, sent, failed: failures.length });
}
