"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Button from "@/components/ui/button";
import { useAppData } from "@/components/providers/AppDataProvider";
import { clearPostLoginPath } from "@/lib/postLoginPath";

type Request = { clientName: string; redirectHost: string };

/** Where someone approves an AI assistant's access to their account. */
function Consent() {
  const { supabase, profile } = useAppData();
  const authorizationId = useSearchParams().get("authorization_id");
  const [request, setRequest] = useState<Request | null>(null);
  const [error, setError] = useState("");
  const [isWorking, setIsWorking] = useState(false);

  useEffect(() => {
    clearPostLoginPath();
    if (!authorizationId) {
      setError("This link is missing its connection request. Start again from your AI assistant.");
      return;
    }
    void supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error: loadError }) => {
      if (loadError || !data) {
        setError(loadError?.message ?? "This connection request has expired. Start again from your AI assistant.");
      } else if ("redirect_url" in data) {
        // Already approved before.
        window.location.assign(data.redirect_url);
      } else {
        setRequest({ clientName: data.client.name, redirectHost: new URL(data.redirect_uri).host });
      }
    });
  }, [authorizationId, supabase]);

  const decide = async (approve: boolean) => {
    if (!authorizationId) return;
    setIsWorking(true);
    const { data, error: decideError } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId)
      : await supabase.auth.oauth.denyAuthorization(authorizationId);
    if (decideError || !data) {
      setError(decideError?.message ?? "Something went wrong. Try again from your AI assistant.");
      setIsWorking(false);
      return;
    }
    window.location.assign(data.redirect_url);
  };

  return (
    <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
      <h1 className="text-xl font-semibold text-slate-900">Connect an AI assistant</h1>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
      ) : !request ? (
        <p role="status" className="mt-4 text-sm text-slate-500">Checking the request…</p>
      ) : (
        <>
          <p className="mt-4 text-sm text-slate-700">
            <strong>{request.clientName}</strong> (returns to {request.redirectHost}) wants to act as{" "}
            <strong>{profile?.name ?? profile?.email}</strong>.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            It will be able to read and change what your account can, including posting updates under your name. Only
            allow it if you started this yourself.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="outline" disabled={isWorking} onClick={() => void decide(false)}>
              Deny
            </Button>
            <Button type="button" disabled={isWorking} onClick={() => void decide(true)}>
              Allow
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export default function ConsentPage() {
  return (
    <Suspense fallback={null}>
      <Consent />
    </Suspense>
  );
}
