// Local-only PostgREST stand-in for exercising the actual SQL without hosted credentials.
import http from "node:http";
import { spawn } from "node:child_process";
import { database } from "./db.mjs";
const { db, call } = await database();
const port = Number(process.env.PORT || 3000);
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "http://localhost:" + port);
  res.setHeader(
    "Access-Control-Allow-Headers",
    "apikey, authorization, content-type, x-client-info, accept-profile, content-profile, prefer",
  );
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  if (req.method !== "POST" || req.url !== "/rest/v1/rpc/kiste") {
    res.writeHead(404);
    return res.end();
  }
  res.setHeader("Content-Type", "application/json");
  try {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { action, payload } = JSON.parse(body);
    res.end(JSON.stringify(await call(action, payload)));
  } catch (e) {
    res.writeHead(400);
    res.end(JSON.stringify({ message: e.message, code: "P0001" }));
  }
});
await new Promise((resolve, reject) =>
  server.once("error", reject).listen(0, "127.0.0.1", resolve),
);
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "--hostname",
    "localhost",
    "--port",
    String(port),
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + server.address().port,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-preview",
      NEXT_PUBLIC_WORTSCHATZ_DEMO: "1",
    },
  },
);
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, () => child.kill(sig));
child.on("exit", async (code) => {
  server.close();
  await db.close();
  process.exit(code ?? 0);
});
