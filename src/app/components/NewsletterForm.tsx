"use client";

import { useState } from "react";

type Status = "idle" | "sending" | "done" | "error";

/** Newsletter sign-up: emails the team, welcomes the subscriber, starts follow-ups. */
export default function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "newsletter", email, website: honeypot }),
      });
      const result = await res.json();
      if (!result.success) throw new Error(result.message);
      setStatus("done");
      setEmail("");
    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
    }
  };

  if (status === "done") {
    return <p className="text-sm text-gray-300">You&apos;re subscribed. Check your inbox for a welcome email.</p>;
  }

  return (
    <form onSubmit={onSubmit}>
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
      />
      <label htmlFor="newsletter-email" className="sr-only">
        Email address
      </label>
      <input
        id="newsletter-email"
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Your email"
        className="w-full bg-white/10 border border-white/20 rounded-2xl px-5 py-3.5 mb-3 focus:outline-none focus:border-red-500"
      />
      <button
        type="submit"
        disabled={status === "sending"}
        className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-60 py-3.5 rounded-2xl font-medium transition"
      >
        {status === "sending" ? "Subscribing…" : "Subscribe"}
      </button>
      {status === "error" && <p className="mt-3 text-sm text-red-300">{message}</p>}
    </form>
  );
}
