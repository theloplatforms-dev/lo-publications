// src/app/admin/leads/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { createClient, SUPABASE_NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/client";

type LeadStatus = "active" | "client" | "unsubscribed";

type Lead = {
  id: string;
  email: string;
  name: string | null;
  source: "contact" | "manuscript" | "newsletter";
  interest: string | null;
  last_message: string | null;
  status: LeadStatus;
  follow_up_step: number;
  next_follow_up_at: string | null;
  last_contacted_at: string | null;
  notes: string | null;
  created_at: string;
};

const FILTERS = ["all", "active", "client", "unsubscribed"] as const;

const STATUS_STYLE: Record<LeadStatus, string> = {
  active: "bg-amber-50 text-amber-800 border-amber-200",
  client: "bg-green-50 text-green-800 border-green-200",
  unsubscribed: "bg-gray-100 text-gray-600 border-gray-200",
};

const STATUS_LABEL: Record<LeadStatus, string> = {
  active: "Following up",
  client: "Client",
  unsubscribed: "Unsubscribed",
};

const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }) : "—";

const tomorrowIso = () => new Date(Date.now() + 86_400_000).toISOString();

export default function AdminLeads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("active");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      if (!supabase) {
        setError(SUPABASE_NOT_CONFIGURED_MESSAGE);
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from("leads").select("*").order("created_at", { ascending: false });
      if (error) setError(error.message);
      else setLeads(data as Lead[]);
      setLoading(false);
    })();
  }, []);

  const counts = useMemo(() => {
    const c = { all: leads.length, active: 0, client: 0, unsubscribed: 0 };
    leads.forEach((l) => c[l.status]++);
    return c;
  }, [leads]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter(
      (l) =>
        (filter === "all" || l.status === filter) &&
        (!q || l.email.includes(q) || l.name?.toLowerCase().includes(q) || l.interest?.toLowerCase().includes(q))
    );
  }, [leads, filter, query]);

  const setStatus = async (lead: Lead, status: LeadStatus) => {
    const supabase = createClient();
    if (!supabase) return;
    setBusyId(lead.id);
    const patch = {
      status,
      updated_at: new Date().toISOString(),
      // Reactivating resumes follow-ups from tomorrow; anything else stops them.
      next_follow_up_at: status === "active" ? tomorrowIso() : null,
    };
    const { error } = await supabase.from("leads").update(patch).eq("id", lead.id);
    if (error) alert("Update failed: " + error.message);
    else setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, ...patch } : l)));
    setBusyId(null);
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Leads &amp; Follow-ups</h1>
        <p className="text-gray-600 mt-2 max-w-2xl">
          Everyone who contacted you, submitted a manuscript or subscribed. Active leads get automatic follow-up
          emails (day 2, 7, 14, 30, then monthly). Mark someone as a <strong>client</strong> once they work with you
          and the emails stop.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between mb-6">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
                filter === f ? "bg-red-900 text-white border-red-900" : "bg-white text-gray-700 border-gray-200 hover:border-red-300"
              }`}
            >
              {f === "all" ? "All" : STATUS_LABEL[f]} ({counts[f]})
            </button>
          ))}
        </div>
        <label className="relative">
          <span className="sr-only">Search leads</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, book"
            className="pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm w-full sm:w-72 focus:outline-none focus:border-red-400"
          />
        </label>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="animate-spin text-red-900" size={32} />
        </div>
      ) : error ? (
        <div className="p-4 rounded-lg bg-red-50 text-red-800 border border-red-100">
          {error.includes("leads") ? `${error}. Run supabase/leads.sql in the Supabase SQL editor first.` : error}
        </div>
      ) : visible.length === 0 ? (
        <p className="text-gray-500 py-12 text-center">No leads here yet.</p>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-4 py-3 font-medium">Person</th>
                <th className="px-4 py-3 font-medium">Came from</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Follow-ups sent</th>
                <th className="px-4 py-3 font-medium">Next email</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visible.map((l) => (
                <tr key={l.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{l.name || "—"}</div>
                    <a href={`mailto:${l.email}`} className="text-red-800 hover:underline">
                      {l.email}
                    </a>
                    {l.last_message && (
                      <p className="text-gray-500 mt-1 line-clamp-2 max-w-sm" title={l.last_message}>
                        {l.last_message}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    <div className="capitalize">{l.source}</div>
                    {l.interest && <div className="text-gray-500">{l.interest}</div>}
                    <div className="text-gray-400 text-xs mt-1">{fmt(l.created_at)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block px-2.5 py-1 rounded-full border text-xs font-medium ${STATUS_STYLE[l.status]}`}>
                      {STATUS_LABEL[l.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    {l.follow_up_step}
                    {l.last_contacted_at && <div className="text-gray-400 text-xs">last {fmt(l.last_contacted_at)}</div>}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{l.status === "active" ? fmt(l.next_follow_up_at) : "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2 whitespace-nowrap">
                      {busyId === l.id ? (
                        <Loader2 className="animate-spin text-gray-400" size={18} />
                      ) : (
                        <>
                          {l.status !== "client" && (
                            <button
                              onClick={() => setStatus(l, "client")}
                              className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-medium hover:bg-green-800"
                            >
                              Mark as client
                            </button>
                          )}
                          {l.status === "active" ? (
                            <button
                              onClick={() => setStatus(l, "unsubscribed")}
                              className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-medium hover:bg-gray-50"
                            >
                              Stop emails
                            </button>
                          ) : (
                            <button
                              onClick={() => setStatus(l, "active")}
                              className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-medium hover:bg-gray-50"
                            >
                              Resume follow-ups
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
