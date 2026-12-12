"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { OAuthGrant } from "@supabase/supabase-js";
import { useAppData } from "@/components/providers/AppDataProvider";

// Shown when running on a developer's machine, where assistants can't reach the app.
const LIVE_SITE = "https://ttm-psi-tawny.vercel.app";

type State = { status: "loading" } | { status: "failed" } | { status: "ready"; grants: OAuthGrant[] };

/** AI assistants that may act as this person through /api/mcp. */
export default function McpSection() {
  const { supabase } = useAppData();
  const [state, setState] = useState<State>({ status: "loading" });
  const [copied, setCopied] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase.auth.oauth.listGrants();
      setState(error ? { status: "failed" } : { status: "ready", grants: data ?? [] });
    } catch {
      setState({ status: "failed" });
    }
  }, [supabase]);

  useEffect(() => {
    void load();
    // Approval happens in another tab or app, so check again on the way back.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const disconnect = async (clientId: string) => {
    setRemoving(clientId);
    await supabase.auth.oauth.revokeGrant({ clientId });
    await load();
    setRemoving(null);
  };

  const origin = window.location.origin;
  const local = /\/\/(localhost|127\.0\.0\.1)/.test(origin);
  const url = `${local ? LIVE_SITE : origin}/api/mcp`;
  const command = `npx -y mcp-remote ${url}`;

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(text);
    window.setTimeout(() => setCopied(null), 1500);
  };

  const field = (label: string, value: string) => (
    <div>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1 pl-3 pr-1">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-xs text-slate-800">{value}</code>
        <button
          type="button"
          onClick={() => void copy(value)}
          aria-label={`Copy ${label.toLowerCase()}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900"
        >
          {copied === value ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
    </div>
  );

  const connected = state.status === "ready" && state.grants.length > 0;

  return (
    <section aria-labelledby="mcp-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="mcp-title" className="text-sm font-semibold text-slate-900">AI assistants (MCP)</h3>
        <span
          role="status"
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${connected ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
        >
          {state.status === "loading" ? "Checking…" : state.status === "failed" ? "Unknown" : connected ? "Connected" : "Not connected"}
        </span>
      </div>

      {state.status === "failed" && (
        <p className="text-sm text-red-600">
          Couldn&apos;t check the connection.{" "}
          <button type="button" onClick={() => void load()} className="font-semibold underline">Try again</button>
        </p>
      )}

      {state.status === "ready" && state.grants.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {state.grants.map((grant) => (
            <li key={grant.client.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-900">{grant.client.name || "AI assistant"}</span>
                <span className="block text-xs text-slate-500">Since {new Date(grant.granted_at).toLocaleDateString()}</span>
              </span>
              <button
                type="button"
                disabled={removing === grant.client.id}
                onClick={() => void disconnect(grant.client.id)}
                className="shrink-0 text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-slate-600">
        In your AI agent, add an MCP server or custom connector with this address, then sign in.
      </p>
      {field("Connector address", url)}
      {field("AI agent command", command)}
    </section>
  );
}
