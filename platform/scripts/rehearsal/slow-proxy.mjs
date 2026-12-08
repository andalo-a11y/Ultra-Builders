// A pass-through to the rehearsal database API that waits <ms> before each request, so a speed measurement
// (perf.cjs) feels the distance between the website's server and Supabase the way the live site does (each
// database call from Netlify to Supabase is a network round trip; on this machine it is ~1 ms).
//   node scripts/rehearsal/slow-proxy.mjs <listen port> <target base url> <ms>
// Build the site with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:<listen port> to measure through it. Local only.
import http from "node:http";

const [port, target, ms] = [Number(process.argv[2]), new URL(process.argv[3]), Number(process.argv[4] || 40)];
http.createServer((req, res) => {
  if (process.env.SLOW_LOG) console.log(new Date().toISOString().slice(11, 23), req.method, req.url.slice(0, 120));
  setTimeout(() => {
    const up = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: { ...req.headers, host: target.host } }, (r) => {
      res.writeHead(r.statusCode || 502, r.headers); r.pipe(res);
    });
    up.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(up);
  }, ms);
}).listen(port, "127.0.0.1", () => console.log(`slow proxy :${port} → ${target.origin} (+${ms} ms per request)`));
