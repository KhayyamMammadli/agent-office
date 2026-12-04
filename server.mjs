import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./public", import.meta.url));
const port = Number(process.env.PORT || 3000);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = 20_000) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw new Error("PAYLOAD_TOO_LARGE");
  }
  return JSON.parse(raw || "{}");
}

async function runClaude({ task, agentName, role, project }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw Object.assign(new Error("Claude API açarı serverdə yoxdur"), { status: 503, code: "NOT_CONFIGURED" });
  const model = process.env.ANTHROPIC_MODEL || "claude-haiku-4-5";
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.2,
      system: `Sən Agent Office sistemində ${project} layihəsi üçün işləyən ${agentName} adlı ${role} agentisən. Tapşırığı Azərbaycan dilində icra et. Nəticəni qısa, praktik və direktor üçün yoxlanıla bilən formada yaz. Etmədiyin real əməliyyatı edilmiş kimi göstərmə; xarici sayta giriş tələb olunursa bunu ayrıca qeyd et.`,
      messages: [{ role: "user", content: task }]
    }),
    signal: AbortSignal.timeout(60_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiType = data?.error?.type || "anthropic_error";
    const apiMessage = String(data?.error?.message || "");
    console.error("anthropic-api", response.status, apiType, apiMessage.slice(0, 300));
    const friendly = response.status === 401 ? "Claude API açarı etibarsızdır" : /credit|balance|billing/i.test(apiMessage) ? "Claude hesabında pulsuz kredit və ya balans yoxdur" : /model/i.test(apiMessage) ? "Claude modeli bu hesab üçün əlçatan deyil" : response.status === 429 ? "Claude limiti və ya balansı kifayət etmir" : "Claude tapşırığı icra edə bilmədi";
    throw Object.assign(new Error(friendly), { status: response.status, code: apiType });
  }
  return {
    output: (data.content || []).filter(x => x.type === "text").map(x => x.text).join("\n").trim(),
    provider: "Claude",
    model: data.model || model,
    usage: data.usage || null
  };
}

function agentInstructions({ agentName, role, project }) {
  return `Sən Agent Office sistemində ${project} layihəsi üçün işləyən ${agentName} adlı ${role} agentisən. Tapşırığı Azərbaycan dilində icra et. Nəticəni qısa, praktik və direktor üçün yoxlanıla bilən formada yaz. Etmədiyin real əməliyyatı edilmiş kimi göstərmə; xarici sayta giriş tələb olunursa bunu ayrıca qeyd et.`;
}

async function runOpenAI({ task, agentName, role, project }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw Object.assign(new Error("OpenAI API açarı serverdə yoxdur"), { status: 503, code: "NOT_CONFIGURED" });
  const model = process.env.OPENAI_MODEL || "gpt-5-mini";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      instructions: agentInstructions({ agentName, role, project }),
      input: task,
      max_output_tokens: 1200,
      store: false
    }),
    signal: AbortSignal.timeout(60_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiType = data?.error?.type || data?.error?.code || "openai_error";
    const apiMessage = String(data?.error?.message || "");
    console.error("openai-api", response.status, apiType, apiMessage.slice(0, 300));
    const friendly = response.status === 401 ? "OpenAI API açarı etibarsızdır" : /quota|credit|balance|billing/i.test(apiMessage) ? "OpenAI hesabında API krediti və ya balans yoxdur" : /model/i.test(apiMessage) ? "OpenAI modeli bu hesab üçün əlçatan deyil" : response.status === 429 ? "OpenAI istifadə limiti aşılıb" : "OpenAI tapşırığı icra edə bilmədi";
    throw Object.assign(new Error(friendly), { status: response.status, code: apiType });
  }
  const output = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
  if (!output) throw Object.assign(new Error("OpenAI boş cavab qaytardı"), { status: 502, code: "EMPTY_RESPONSE" });
  return { output, provider: "OpenAI", model: data.model || model, usage: data.usage || null };
}

async function runAgent(input, requestedProvider) {
  const provider = String(requestedProvider || "auto").toLowerCase();
  if (!["auto", "openai", "claude", "anthropic"].includes(provider)) {
    throw Object.assign(new Error("AI provayderi tanınmadı"), { status: 400, code: "INVALID_PROVIDER" });
  }
  if (provider === "openai") return runOpenAI(input);
  if (provider === "claude" || provider === "anthropic") return runClaude(input);
  const failures = [];
  for (const candidate of [runOpenAI, runClaude]) {
    try { return await candidate(input); } catch (error) { failures.push(error); }
  }
  throw Object.assign(new Error(`Heç bir AI provayderi işləmədi: ${failures.map(error => error.message).join("; ")}`), { status: 502, code: "ALL_PROVIDERS_FAILED" });
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/health") {
    return json(res, 200, {
      ok: true,
      service: "agent-office",
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY),
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
      anthropicConfigured: Boolean(process.env.ANTHROPIC_API_KEY)
    });
  }

  if (url.pathname === "/api/agent/run" && req.method === "POST") {
    try {
      const body = await readJson(req);
      const task = String(body.task || "").trim().slice(0, 4000);
      if (!task) return json(res, 400, { ok: false, error: "Tapşırıq boşdur", code: "EMPTY_TASK" });
      const result = await runAgent({
        task,
        agentName: String(body.agentName || "Agent").slice(0, 80),
        role: String(body.role || "AI köməkçisi").slice(0, 160),
        project: String(body.project || "Agent Office").slice(0, 80)
      }, body.provider);
      return json(res, 200, { ok: true, ...result });
    } catch (error) {
      console.error("agent-run", error.code || error.name, error.message);
      const status = error.message === "PAYLOAD_TOO_LARGE" ? 413 : error.name === "TimeoutError" ? 504 : error.status || 500;
      return json(res, status, { ok: false, error: status === 504 ? "AI cavabı gecikdi" : error.message || "Server xətası", code: error.code || "SERVER_ERROR" });
    }
  }

  let pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  pathname = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  let target = join(root, pathname);

  try {
    if ((await stat(target)).isDirectory()) target = join(target, "index.html");
    const body = await readFile(target);
    res.writeHead(200, {
      "content-type": mime[extname(target)] || "application/octet-stream",
      "cache-control": extname(target) === ".html" ? "no-cache" : "public, max-age=3600"
    });
    res.end(body);
  } catch {
    try {
      const body = await readFile(join(root, "index.html"));
      res.writeHead(200, { "content-type": mime[".html"], "cache-control": "no-cache" });
      res.end(body);
    } catch {
      json(res, 404, { error: "Not found" });
    }
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Agent Office listening on :${port}`);
});
