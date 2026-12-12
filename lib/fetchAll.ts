// Supabase returns at most 1000 rows per request and cuts the rest off without
// an error. These helpers fetch everything.
const PAGE_SIZE = 1000;
// Long `.in()` lists go into the request address, which has a size limit.
const ID_CHUNK = 150;

type Result = { data: unknown[] | null; error: { message: string } | null };

/** `build` must return a fresh query with a stable order (end with `.order("id")`). */
export async function fetchAllRows<T = any>(
  build: () => { range: (from: number, to: number) => PromiseLike<Result> },
  max = Number.POSITIVE_INFINITY,
): Promise<{ data: T[] | null; error: Result["error"] }> {
  const rows: T[] = [];
  while (rows.length < max) {
    const size = Math.min(PAGE_SIZE, max - rows.length);
    const { data, error } = await build().range(rows.length, rows.length + size - 1);
    if (error) return { data: null, error };
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < size) break;
  }
  return { data: rows, error: null };
}

export async function fetchByIds<T = any>(
  ids: string[],
  build: (chunk: string[]) => PromiseLike<Result>,
): Promise<{ data: T[] | null; error: Result["error"] }> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
  const results = await Promise.all(chunks.map(build));
  const failed = results.find((result) => result.error);
  if (failed) return { data: null, error: failed.error };
  return { data: results.flatMap((result) => (result.data ?? []) as T[]), error: null };
}
