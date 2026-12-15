"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";

/** Calls a performance route with the signed-in person's token. */
export function usePerformanceApi() {
  const { supabase } = useAppData();
  return async function call<T>(path: string, body?: unknown): Promise<T> {
    const { data } = await supabase.auth.getSession();
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error ?? `Request failed (${response.status}).`), { status: response.status });
    return result as T;
  };
}

const answers = new Map<string, boolean>();

/** Whether to show the performance section. The server checks again on every request. */
export function useIsSuperAdmin() {
  const { profile } = useAppData();
  const call = usePerformanceApi();
  const [allowed, setAllowed] = useState<boolean | null>(profile?.id ? answers.get(profile.id) ?? null : null);

  useEffect(() => {
    const id = profile?.id;
    if (!id) return;
    if (answers.has(id)) return setAllowed(answers.get(id)!);
    // Shows the section at once on a reload; the server still checks every request.
    setAllowed(sessionStorage.getItem("superAdmin") === id ? true : null);
    const settle = (value: boolean) => {
      answers.set(id, value);
      if (value) sessionStorage.setItem("superAdmin", id);
      else sessionStorage.removeItem("superAdmin");
      setAllowed(value);
    };
    let timer: ReturnType<typeof setTimeout>;
    const ask = (tries: number) =>
      void call("/api/performance/access").then(
        () => settle(true),
        (error) => {
          if (error.status === 403 || error.status === 401) settle(false);
          else if (tries > 0) timer = setTimeout(() => ask(tries - 1), 4000);
        },
      );
    ask(3);
    return () => clearTimeout(timer);
    // `call` is new on every render; the person is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  return allowed;
}

/** Admins and the super admin see everyone's work; everyone else sees their own. */
export function useSeesEverything() {
  const { profile } = useAppData();
  const superAdmin = useIsSuperAdmin();
  return ["admin", "super_admin"].includes(String(profile?.system_role ?? "").toLowerCase()) || superAdmin === true;
}
