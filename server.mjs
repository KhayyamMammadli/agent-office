import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createCipheriv, createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";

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

function redirect(res, location) { res.writeHead(302, { location, "cache-control": "no-store" }); res.end(); }
const baseUrl = process.env.PUBLIC_BASE_URL || "https://agent-office-ir33.onrender.com";
const oauthSecret = process.env.OAUTH_STATE_SECRET || "";
function makeState(provider, project) {
  if (!oauthSecret) throw Object.assign(new Error("OAuth state secret yoxdur"), { status: 503 });
  const payload = Buffer.from(JSON.stringify({ provider, project, nonce: randomBytes(16).toString("hex"), exp: Date.now() + 600_000 })).toString("base64url");
  const signature = createHmac("sha256", oauthSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}
function readState(value, expectedProvider) {
  const [payload, signature] = String(value || "").split(".");
  if (!payload || !signature || !oauthSecret) throw Object.assign(new Error("OAuth state etibarsızdır"), { status: 400 });
  const expected = createHmac("sha256", oauthSecret).update(payload).digest();
  const received = Buffer.from(signature, "base64url");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw Object.assign(new Error("OAuth state etibarsızdır"), { status: 400 });
  const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (state.provider !== expectedProvider || state.exp < Date.now()) throw Object.assign(new Error("OAuth state vaxtı bitib"), { status: 400 });
  return state;
}
function encryptSecret(value) {
  if (!value) return null;
  const secret = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (!secret) throw Object.assign(new Error("İnteqrasiya şifrələmə açarı yoxdur"), { status: 503 });
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}
async function supabaseRequest(path, options = {}) {
  const supabaseUrl = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !key) throw Object.assign(new Error("Supabase server bağlantısı yoxdur"), { status: 503 });
  return fetch(`${supabaseUrl}/rest/v1/${path}`, { ...options, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...(options.headers || {}) } });
}
async function saveIntegration(record) {
  const response = await supabaseRequest("integration_connections?on_conflict=provider,project_key,external_account_id", {
    method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...record, access_token_encrypted: encryptSecret(record.access_token), refresh_token_encrypted: encryptSecret(record.refresh_token), access_token: undefined, refresh_token: undefined, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw Object.assign(new Error("İnteqrasiya Supabase-də saxlanmadı"), { status: 502 });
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

  if (url.pathname === "/api/integrations/status") {
    const project = String(url.searchParams.get("project") || "").slice(0, 80);
    let connected = [];
    if (project && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      const response = await supabaseRequest(`integration_connections?project_key=eq.${encodeURIComponent(project)}&select=provider,external_account_name,connected_at`);
      if (response.ok) connected = await response.json();
    }
    return json(res, 200, { ok: true, storageConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY && process.env.INTEGRATION_ENCRYPTION_KEY), providers: { github: { configured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET), connection: connected.find(x => x.provider === "github") || null }, youtube: { configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), connection: connected.find(x => x.provider === "youtube") || null } } });
  }

  if (url.pathname === "/api/integrations/github/connect") {
    const project = String(url.searchParams.get("project") || "").slice(0, 80);
    if (!project || !process.env.GITHUB_CLIENT_ID) return json(res, 503, { ok: false, error: "GitHub OAuth hələ qurulmayıb" });
    const params = new URLSearchParams({ client_id: process.env.GITHUB_CLIENT_ID, redirect_uri: `${baseUrl}/api/integrations/github/callback`, scope: "read:user repo", state: makeState("github", project) });
    return redirect(res, `https://github.com/login/oauth/authorize?${params}`);
  }

  if (url.pathname === "/api/integrations/github/callback") {
    try {
      const state = readState(url.searchParams.get("state"), "github"), code = url.searchParams.get("code");
      const tokenResponse = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${baseUrl}/api/integrations/github/callback` }) });
      const token = await tokenResponse.json(); if (!token.access_token) throw new Error("GitHub token alınmadı");
      const profileResponse = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${token.access_token}`, accept: "application/vnd.github+json", "user-agent": "Agent-Office" } });
      const profile = await profileResponse.json();
      await saveIntegration({ provider: "github", project_key: state.project, external_account_id: String(profile.id), external_account_name: profile.login, access_token: token.access_token, refresh_token: token.refresh_token || null, scopes: String(token.scope || "").split(",").filter(Boolean), expires_at: token.expires_in ? new Date(Date.now() + token.expires_in * 1000).toISOString() : null, connected_at: new Date().toISOString(), metadata: { avatar_url: profile.avatar_url } });
      return redirect(res, `/?integration=github&status=connected&project=${encodeURIComponent(state.project)}`);
    } catch (error) { console.error("github-oauth", error.message); return redirect(res, "/?integration=github&status=error"); }
  }

  if (url.pathname === "/api/integrations/youtube/connect") {
    const project = String(url.searchParams.get("project") || "").slice(0, 80);
    if (!project || !process.env.GOOGLE_CLIENT_ID) return json(res, 503, { ok: false, error: "YouTube OAuth hələ qurulmayıb" });
    const params = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${baseUrl}/api/integrations/youtube/callback`, response_type: "code", access_type: "offline", prompt: "consent", scope: "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload", state: makeState("youtube", project) });
    return redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  }

  if (url.pathname === "/api/integrations/youtube/callback") {
    try {
      const state = readState(url.searchParams.get("state"), "youtube"), code = url.searchParams.get("code");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, code, grant_type: "authorization_code", redirect_uri: `${baseUrl}/api/integrations/youtube/callback` }) });
      const token = await tokenResponse.json(); if (!token.access_token) throw new Error("Google token alınmadı");
      const channelResponse = await fetch("https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true", { headers: { authorization: `Bearer ${token.access_token}` } });
      const channel = (await channelResponse.json()).items?.[0]; if (!channel) throw new Error("YouTube kanalı tapılmadı");
      await saveIntegration({ provider: "youtube", project_key: state.project, external_account_id: channel.id, external_account_name: channel.snippet?.title || channel.id, access_token: token.access_token, refresh_token: token.refresh_token || null, scopes: String(token.scope || "").split(" ").filter(Boolean), expires_at: token.expires_in ? new Date(Date.now() + token.expires_in * 1000).toISOString() : null, connected_at: new Date().toISOString(), metadata: { thumbnail: channel.snippet?.thumbnails?.default?.url } });
      return redirect(res, `/?integration=youtube&status=connected&project=${encodeURIComponent(state.project)}`);
    } catch (error) { console.error("youtube-oauth", error.message); return redirect(res, "/?integration=youtube&status=error"); }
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
