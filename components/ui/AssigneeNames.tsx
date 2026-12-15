"use client";

import { useState, type KeyboardEvent, type SyntheticEvent } from "react";

/** The first two names, with the rest one click away. */
export function AssigneeNames({ names }: { names: string[] }) {
  const [all, setAll] = useState(false);
  if (names.length <= 2) return <>{names.join(", ")}</>;

  // A span, because cards and timeline tiles that hold it are already buttons.
  const toggle = (event: SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setAll(!all);
  };
  return (
    <>
      {(all ? names : names.slice(0, 2)).join(", ")}{" "}
      <span
        role="button"
        tabIndex={0}
        aria-expanded={all}
        onClick={toggle}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event: KeyboardEvent) => (event.key === "Enter" || event.key === " ") && toggle(event)}
        className="cursor-pointer whitespace-nowrap font-semibold underline underline-offset-2"
      >
        {all ? "show less" : `+${names.length - 2} more`}
      </span>
    </>
  );
}
