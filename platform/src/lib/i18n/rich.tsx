import { Fragment } from "react";

// A word-list text with <b>bold</b> parts, as React elements (never as HTML, so a name or email filled into it stays
// plain text).
export function Rich({ text }: { text: string }) {
  const parts = text.split(/<b>(.*?)<\/b>/g);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}
