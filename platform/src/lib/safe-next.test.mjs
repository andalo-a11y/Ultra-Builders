// node src/lib/safe-next.test.mjs — where sign-in may send someone (?next=): only paths on this site (open-redirect fix, 2026-12-10)
import { landingPath, safeNextPath } from "./safe-next.mjs";

let fail = 0, n = 0;
const ok = (c, why) => { n++; if (!c) { fail++; console.log("FAIL", why); } };
const ORIGIN = "https://app.example.test";
const blocked = (v) => {
  ok(safeNextPath(v) === "/", `allowed: ${JSON.stringify(v)} -> ${JSON.stringify(safeNextPath(v))}`);
  ok(safeNextPath(v, "/hub", ORIGIN) === "/hub", `allowed with origin: ${JSON.stringify(v)}`);
};
const allowed = (v) => {
  ok(safeNextPath(v) === v, `refused: ${JSON.stringify(v)} -> ${JSON.stringify(safeNextPath(v))}`);
  ok(safeNextPath(v, "/hub", ORIGIN) === v, `refused with origin: ${JSON.stringify(v)}`);
};

// outside sites, every way we know of
blocked("/\\evil.com");
blocked("/\\/evil.com");
blocked("\\\\evil.com");
blocked("//evil.com");
blocked("///evil.com");
blocked("/%5Cevil.com");
blocked("/%5cevil.com");
blocked("/%2f%2fevil.com");
blocked("/%2F%2Fevil.com");
blocked("/%2fevil.com");          // decodes to //evil.com
blocked("/%252f%252fevil.com");   // double-encoded
blocked("/%255Cevil.com");
blocked("/\t/evil.com");
blocked("/\n/evil.com");
blocked("/\r\n/evil.com");
blocked("/%09/evil.com");
blocked("/%0a/evil.com");
blocked("/%00");
blocked("/ /evil.com");
blocked("/\u2028/evil.com");
blocked("https://evil.com");
blocked("http://evil.com/hub");
blocked("javascript:alert(1)");
blocked("JavaScript:alert(document.cookie)");
blocked("data:text/html,<script>alert(1)</script>");
blocked("evil.com");
blocked("hub");
blocked("");
blocked(null);
blocked(undefined);
blocked(42);
blocked(["/hub"]);
blocked("/" + "a".repeat(3000));
blocked("/%E0%A4%A");             // broken encoding

// ordinary pages
allowed("/");
allowed("/hub");
allowed("/hub#punch");
allowed("/projects/abc?x=1");
allowed("/projects/abc?x=1&y=two#notes");
allowed("/invite/0123456789abcdef");
allowed("/hub?q=caf%C3%A9");
allowed("/files/a%20b");
allowed("/time");


// where a sign-in lands (owner 2026-12-15): the front door decides for the usual pages; real links are kept
for (const [from, to] of [["/", "/"], ["/home", "/"], ["/my-work", "/"], ["/hub", "/"], ["/hub?project=103", "/"], ["/hub#punch", "/"],
  ["/invite/0123456789abcdef", "/invite/0123456789abcdef"], ["/plans/abc?from=hub", "/plans/abc?from=hub"], ["/hub/bills", "/hub/bills"], ["/time", "/time"]]) {
  n++; const got = landingPath(from); if (got !== to) { fail++; console.log(`FAIL landingPath(${from}) = ${got}, want ${to}`); }
}

console.log(`${n - fail}/${n} safe-next checks passed`);
if (fail) process.exit(1);
