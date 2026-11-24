// Single intake for every form on the site (contact, manuscript, newsletter).
// 1. Saves / updates the person in the `leads` table and schedules follow-ups.
// 2. Emails the request to ADMIN_EMAIL (reply-to = the person).
// 3. Sends the person an instant thank-you.
import { NextResponse } from "next/server";
import * as z from "zod";
import { ADMIN_EMAIL, EMAIL_FROM, getResend } from "@/lib/email/config";
import { adminNotification, autoReply, daysUntilNextFollowUp, type LeadSource } from "@/lib/email/templates";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const schema = z.object({
  source: z.enum(["contact", "manuscript", "newsletter"]),
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().max(200).optional().default(""),
  messageType: z.string().trim().max(100).optional(),
  message: z.string().trim().max(10000).optional(),
  bookTitle: z.string().trim().max(300).optional(),
  details: z.record(z.string(), z.string().max(10000)).optional(),
  attachment: z
    .object({ filename: z.string().max(200), content: z.string().max(4_500_000) })
    .nullable()
    .optional(),
  website: z.string().optional(), // honeypot — real visitors leave this empty
});

const addDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Please check the form and try again." }, { status: 400 });
  }
  const data = parsed.data;

  // Bots fill hidden fields; pretend success and do nothing.
  if (data.website) return NextResponse.json({ success: true });

  const resend = getResend();
  if (!resend) {
    return NextResponse.json(
      { success: false, message: "Email is not configured yet. Please email us directly." },
      { status: 500 }
    );
  }

  const source = data.source as LeadSource;
  const interest = data.bookTitle || data.messageType || null;

  // ── 1. Save the lead ──
  let unsubscribeToken = "";
  const supabase = createAdminClient();
  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from("leads")
        .select("id, status, name")
        .eq("email", data.email)
        .maybeSingle();

      const common = {
        name: data.name || existing?.name || null,
        source,
        interest,
        last_message: data.message || null,
        updated_at: new Date().toISOString(),
      };

      // A fresh request restarts the follow-up sequence — unless they're already a client.
      const schedule =
        existing?.status === "client"
          ? {}
          : { status: "active", follow_up_step: 0, next_follow_up_at: addDays(daysUntilNextFollowUp(0)) };

      const { data: saved, error } = existing
        ? await supabase.from("leads").update({ ...common, ...schedule }).eq("id", existing.id).select("unsubscribe_token").single()
        : await supabase.from("leads").insert({ email: data.email, ...common, ...schedule }).select("unsubscribe_token").single();

      if (error) throw error;
      unsubscribeToken = saved.unsubscribe_token;
    } catch (err) {
      // Don't lose the enquiry because the database hiccupped — still email it.
      console.error("Failed to save lead:", err);
    }
  }

  // ── 2. Notify the admin inbox ──
  const subjectLine = {
    contact: `[Contact] ${data.messageType || "Enquiry"} — ${data.name || data.email}`,
    manuscript: `[Manuscript] ${data.bookTitle || "New submission"} — ${data.name || data.email}`,
    newsletter: `[Newsletter] New subscriber — ${data.email}`,
  }[source];

  const notification = adminNotification({
    source,
    name: data.name || null,
    email: data.email,
    subjectLine,
    fields: {
      Name: data.name,
      Email: data.email,
      Type: data.messageType,
      "Book title": data.bookTitle,
      Message: data.message,
      ...data.details,
      Attachment: data.attachment?.filename,
    },
  });

  const { error: adminError } = await resend.emails.send({
    from: EMAIL_FROM,
    to: ADMIN_EMAIL,
    replyTo: data.email,
    subject: notification.subject,
    html: notification.html,
    text: notification.text,
    attachments: data.attachment ? [{ filename: data.attachment.filename, content: data.attachment.content }] : undefined,
  });

  if (adminError) {
    console.error("Admin notification failed:", adminError);
    return NextResponse.json(
      { success: false, message: "We couldn't send your message. Please try again or email us directly." },
      { status: 502 }
    );
  }

  // ── 3. Thank the person ──
  const reply = autoReply({ name: data.name || null, email: data.email, source, interest, unsubscribe_token: unsubscribeToken });
  const { error: replyError } = await resend.emails.send({
    from: EMAIL_FROM,
    to: data.email,
    replyTo: ADMIN_EMAIL,
    subject: reply.subject,
    html: reply.html,
    text: reply.text,
  });
  if (replyError) console.error("Auto-reply failed:", replyError);

  return NextResponse.json({ success: true });
}
