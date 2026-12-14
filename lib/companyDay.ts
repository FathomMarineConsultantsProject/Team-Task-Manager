/** Calendar date (YYYY-MM-DD) of a moment, in company (India) time. */
export const dayOf = (value: string | number) => new Date(new Date(value).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
