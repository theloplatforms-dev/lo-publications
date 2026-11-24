// All email copy lives here so it can be edited in one place.
import { SITE_URL, unsubscribeUrl } from "./config";

export type LeadSource = "contact" | "manuscript" | "newsletter";

export type LeadForEmail = {
  name: string | null;
  email: string;
  source: LeadSource;
  interest: string | null;
  unsubscribe_token: string;
};

type Email = { subject: string; html: string; text: string };

// ───────────────────────── Follow-up schedule ─────────────────────────
// Days to wait before each follow-up, counted from the previous email.
// Default: day 2, day 7, day 14, day 30 — then every MONTHLY_GAP_DAYS forever,
// until the lead is marked "client" in /admin/leads or unsubscribes.
export const FOLLOW_UP_GAPS_DAYS = [2, 5, 7, 16];
export const MONTHLY_GAP_DAYS = 30;

export function daysUntilNextFollowUp(stepJustSent: number) {
  return FOLLOW_UP_GAPS_DAYS[stepJustSent] ?? MONTHLY_GAP_DAYS;
}

// ───────────────────────── Helpers ─────────────────────────
export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const firstName = (name: string | null) => (name?.trim().split(/\s+/)[0] || "there");

function layout(bodyHtml: string, unsubscribeToken?: string) {
  const footer = unsubscribeToken
    ? `<p style="margin:24px 0 0;font-size:12px;color:#888">You're receiving this because you reached out to LO Publications.
       <a href="${unsubscribeUrl(unsubscribeToken)}" style="color:#888">Unsubscribe</a>.</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f6f6;font-family:Georgia,'Times New Roman',serif;color:#1a1a1a">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="background:#fff;border-radius:12px;padding:32px;line-height:1.6;font-size:16px">
      <p style="margin:0 0 20px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7f1d1d">LO Publications</p>
      ${bodyHtml}
    </div>
    ${footer}
  </div></body></html>`;
}

function button(href: string, label: string) {
  return `<p style="margin:24px 0"><a href="${href}" style="background:#7f1d1d;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;display:inline-block;font-family:Arial,sans-serif;font-size:15px">${label}</a></p>`;
}

function toText(html: string) {
  return html
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g, "$2 ($1)")
    .replace(/<\/p>|<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function build(subject: string, body: string, unsubscribeToken?: string): Email {
  return { subject, html: layout(body, unsubscribeToken), text: toText(body) };
}

// ───────────────────────── 1. Notification to the admin inbox ─────────────────────────
export function adminNotification(input: {
  source: LeadSource;
  name: string | null;
  email: string;
  subjectLine: string;
  fields: Record<string, string | null | undefined>;
}): Email {
  const rows = Object.entries(input.fields)
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:#666;white-space:nowrap">${escapeHtml(k)}</td>
         <td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(String(v))}</td></tr>`
    )
    .join("");
  const label = { contact: "Contact form", manuscript: "Manuscript submission", newsletter: "Newsletter sign-up" }[input.source];
  const body = `<p style="margin:0 0 16px"><strong>New ${label.toLowerCase()}</strong> from ${escapeHtml(input.name || input.email)}.</p>
    <table style="border-collapse:collapse;font-size:15px">${rows}</table>
    <p style="margin:20px 0 0;font-size:14px;color:#666">Reply to this email to answer them directly. They've been added to
    <a href="${SITE_URL}/admin/leads">Leads</a> and will get automatic follow-ups until you mark them as a client.</p>`;
  return build(input.subjectLine, body);
}

// ───────────────────────── 2. Instant thank-you to the person ─────────────────────────
export function autoReply(lead: LeadForEmail): Email {
  const hi = `<p>Hi ${escapeHtml(firstName(lead.name))},</p>`;
  const sign = `<p>Warmly,<br/>The LO Publications Team</p>`;

  if (lead.source === "manuscript") {
    return build(
      "We've received your manuscript",
      `${hi}<p>Thank you for trusting us with ${lead.interest ? `<em>${escapeHtml(lead.interest)}</em>` : "your manuscript"}.
       Our editorial team reads every submission personally, and we'll be in touch with next steps.</p>
       <p>In the meantime, you can see what the journey from manuscript to published book looks like with us.</p>
       ${button(`${SITE_URL}/publishing-journey`, "See the publishing journey")}${sign}`,
      lead.unsubscribe_token
    );
  }

  if (lead.source === "newsletter") {
    return build(
      "Welcome to LO Publications",
      `${hi}<p>You're in. We'll send you practical guides on writing, publishing and book marketing, with no fluff.</p>
       <p>A good place to start is our blog:</p>
       ${button(`${SITE_URL}/blog`, "Read the latest articles")}${sign}`,
      lead.unsubscribe_token
    );
  }

  return build(
    "Thanks for reaching out to LO Publications",
    `${hi}<p>Thank you for getting in touch. We've received your message and someone from our team will reply within one to two business days.</p>
     <p>If your question is about publishing a book, it helps to know what we offer:</p>
     ${button(`${SITE_URL}/services`, "Explore our services")}${sign}`,
    lead.unsubscribe_token
  );
}

// ───────────────────────── 3. Follow-up sequence ─────────────────────────
// `step` is the follow-up number being sent (1, 2, 3 …).
export function followUp(lead: LeadForEmail, step: number): Email {
  const hi = `<p>Hi ${escapeHtml(firstName(lead.name))},</p>`;
  const sign = `<p>Warmly,<br/>The LO Publications Team<br/><span style="color:#666;font-size:14px">Just reply to this email and it comes straight to us.</span></p>`;
  const t = lead.unsubscribe_token;

  switch (step) {
    case 1:
      return build(
        lead.source === "manuscript" ? "A quick note about your manuscript" : "Did you get what you needed?",
        `${hi}<p>${
          lead.source === "manuscript"
            ? "We wanted to check in on your submission. If you have questions about editing, cover design, timelines or cost, we'd be glad to answer them."
            : "We wanted to follow up on your recent message to LO Publications. Is there anything we can help you with, or anything still unanswered?"
        }</p>
         <p>A short call is often the quickest way to get clarity on your book.</p>
         ${button(`${SITE_URL}/contact`, "Book a free consultation")}${sign}`,
        t
      );
    case 2:
      return build(
        "How our authors go from manuscript to bookshelf",
        `${hi}<p>Many of the authors we work with started exactly where you are: a story worth telling and a lot of questions about how to publish it well.</p>
         <p>We handle editing, design, printing and marketing, so you stay focused on your message.</p>
         ${button(`${SITE_URL}/authors`, "Meet our authors")}${sign}`,
        t
      );
    case 3:
      return build(
        "Free tools to move your book forward",
        `${hi}<p>Whether or not you publish with us, we'd like to help. We've put together free resources, including a book marketing plan generator and a barcode generator.</p>
         ${button(`${SITE_URL}/resources`, "Use the free tools")}
         <p>And whenever you're ready to talk about your book, we're one reply away.</p>${sign}`,
        t
      );
    case 4:
      return build(
        "Is now the right time for your book?",
        `${hi}<p>It's been about a month since you reached out. Sometimes life gets busy and the book waits. That's normal.</p>
         <p>If you'd like to pick things back up, reply with where you are (idea, draft or finished manuscript) and we'll suggest a clear next step.</p>
         ${button(`${SITE_URL}/submit`, "Submit your manuscript")}${sign}`,
        t
      );
    default: {
      // Monthly check-ins rotate through these three.
      const monthly = [
        {
          subject: "Your story still matters",
          body: `<p>Just a friendly monthly check-in from LO Publications. If your book is still on your heart, we'd love to help you bring it to life.</p>
                 ${button(`${SITE_URL}/services`, "See how we can help")}`,
        },
        {
          subject: "New on the LO Publications blog",
          body: `<p>We've been publishing new guides on writing, editing and book marketing. Here's this month's reading for authors.</p>
                 ${button(`${SITE_URL}/blog`, "Read the blog")}`,
        },
        {
          subject: "Ready when you are",
          body: `<p>Whether you're starting a first draft or holding a finished manuscript, our team is ready to walk with you, from first word to final print.</p>
                 ${button(`${SITE_URL}/contact`, "Talk to us")}`,
        },
      ][(step - 5) % 3];
      return build(monthly.subject, `${hi}${monthly.body}${sign}`, t);
    }
  }
}
