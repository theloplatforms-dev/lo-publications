// Unsubscribe link in every follow-up email. GET = person clicks the link;
// POST = one-click unsubscribe from Gmail/Outlook (List-Unsubscribe-Post).
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/email/config";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function unsubscribe(token: string | null) {
  if (!token || !UUID.test(token)) return false;
  const supabase = createAdminClient();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from("leads")
    .update({ status: "unsubscribed", next_follow_up_at: null, updated_at: new Date().toISOString() })
    .eq("unsubscribe_token", token)
    .select("id");
  return !error && (data?.length ?? 0) > 0;
}

function page(title: string, message: string) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title} · LO Publications</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f6f6;font-family:Georgia,serif;color:#1a1a1a;padding:16px">
<div style="max-width:460px;background:#fff;border-radius:12px;padding:32px;text-align:center;line-height:1.6">
<h1 style="font-size:24px;margin:0 0 12px">${title}</h1><p style="margin:0 0 20px;color:#444">${message}</p>
<a href="${SITE_URL}" style="color:#7f1d1d">Back to LO Publications</a></div></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

export async function GET(request: Request) {
  const ok = await unsubscribe(new URL(request.url).searchParams.get("token"));
  return ok
    ? page("You've been unsubscribed", "You won't receive any more follow-up emails from us. If you ever want to talk about your book, just reach out.")
    : page("Link not recognised", "This unsubscribe link is invalid or has already been used. Reply to any of our emails and we'll remove you by hand.");
}

export async function POST(request: Request) {
  const ok = await unsubscribe(new URL(request.url).searchParams.get("token"));
  return new Response(null, { status: ok ? 200 : 400 });
}
