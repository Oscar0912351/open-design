import { createHash, randomBytes } from "node:crypto";
import cookies from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Usage } from "./usage.js";

export const registeredOrigin = "https://design.ossidev.dk";
const central = "https://ossidev.dk/api/auth";
const nonce = () => randomBytes(32).toString("base64url");
const avatarUrl = z
  .url({ protocol: /^https$/ })
  .nullable()
  .catch(null);
const profile = z.object({
  user: z.object({
    userId: z.string().min(1),
    username: z.string().min(1),
    avatarUrl,
    isAdmin: z.literal(true),
    needsTerms: z.literal(false),
    needsUsername: z.literal(false),
  }),
  linkedProviders: z
    .array(z.object({ provider: z.string(), avatarUrl }))
    .catch([]),
});
type User = { id: string; name: string; avatarUrl?: string | null };
type Provider = "github" | "google" | "discord";
// Revealing a key requires a Central sign-in this recent.
const revealWindow = 300000;
type Flow = {
  state: string;
  verifier: string;
  expires: number;
  provider: Provider;
  pending?: string;
};
type Options = { origin: string; usage: Usage; preview?: boolean };

async function centralRequest(path: string, init: RequestInit) {
  const response = await fetch(`${central}/${path}`, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Central rejected request");
  return response;
}

const deviceCookie = /^ossi_device_(?:id|trust)=/;

async function centralLogin(
  req: FastifyRequest,
  reply: FastifyReply,
  path: "oauth/exchange" | "2fa/challenge",
  body: object,
) {
  // Keep duplicate device cookies for Central to resolve, but never proxy sessions.
  const cookie = req.headers.cookie
    ?.split(";")
    .map((pair) => pair.trim())
    .filter((pair) => deviceCookie.test(pair))
    .join("; ");
  const response = await centralRequest(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  // Central sets the browser ID even on a pending challenge. Preserve its scope.
  for (const header of response.headers.getSetCookie()) {
    if (deviceCookie.test(header)) reply.header("Set-Cookie", header);
  }
  return await response.json();
}

export async function consoleRoutes(
  app: FastifyInstance,
  { origin, usage, preview = false }: Options,
) {
  const local = origin !== registeredOrigin;
  if (local && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
    throw new Error("Unregistered origin");
  if (preview && (!local || process.env.NODE_ENV === "production"))
    throw new Error("Preview is local only");
  await app.register(cookies);
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  const sessions = new Map<
    string,
    User & {
      expires: number;
      verified: number;
      provider?: Provider | undefined;
    }
  >();
  const flows = new Map<string, Flow>();
  const cleanup = setInterval(() => {
    for (const list of [sessions, flows])
      for (const [id, value] of list)
        if (value.expires <= Date.now()) list.delete(id);
  }, 60000).unref();
  app.addHook("onClose", () => {
    clearInterval(cleanup);
    return Promise.resolve();
  });
  const options = {
    path: "/",
    secure: !local,
    httpOnly: true,
    sameSite: "lax" as const,
  };
  const sid = local ? "od_local" : "__Host-od";
  const fid = local ? "od_flow" : "__Host-od-flow";
  const session = (req: FastifyRequest) => {
    const user = sessions.get(req.cookies[sid] ?? "");
    return user && user.expires > Date.now() ? user : undefined;
  };
  function signIn(
    req: FastifyRequest,
    reply: FastifyReply,
    user: User,
    provider?: Provider,
  ) {
    sessions.delete(req.cookies[sid] ?? "");
    const id = nonce();
    const now = Date.now();
    sessions.set(id, {
      ...user,
      provider,
      verified: now,
      expires: now + 900000,
    });
    reply.setCookie(sid, id, { ...options, maxAge: 900 });
    reply.clearCookie(fid, options);
  }
  async function complete(
    req: FastifyRequest,
    reply: FastifyReply,
    data: unknown,
    provider: Provider,
  ) {
    const { accessToken } = z
      .object({ accessToken: z.string().min(1) })
      .parse(data);
    const response = await centralRequest("me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const { user, linkedProviders } = profile.parse(await response.json());
    const linked = linkedProviders.find((entry) => entry.provider === provider);
    signIn(
      req,
      reply,
      {
        id: user.userId,
        name: user.username,
        avatarUrl: user.avatarUrl ?? linked?.avatarUrl ?? null,
      },
      provider,
    );
  }
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("Referrer-Policy", "no-referrer");
    if (
      req.headers.host !== new URL(origin).host ||
      (req.method !== "GET" &&
        req.method !== "HEAD" &&
        req.headers.origin !== origin)
    ) {
      return reply.code(403).send({ error: "Invalid origin" });
    }
  });
  app.get("/api/session", (req) => {
    const user = session(req);
    return {
      name: user?.name ?? null,
      avatarUrl: user?.avatarUrl ?? null,
      mode: preview ? "preview" : local ? "unavailable" : "central",
    };
  });
  if (preview)
    app.post("/api/preview", (req, reply) => {
      signIn(req, reply, { id: "preview", name: "Local preview" });
      return { ok: true };
    });
  if (!local) {
    app.get("/api/login/:provider", (req, reply) => {
      const { provider } = z
        .object({ provider: z.enum(["github", "google", "discord"]) })
        .parse(req.params);
      const id = nonce(),
        state = nonce(),
        verifier = nonce();
      flows.set(id, {
        state,
        verifier,
        provider,
        expires: Date.now() + 300000,
      });
      reply.setCookie(fid, id, { ...options, maxAge: 300 });
      const query = new URLSearchParams({
        app: "open-design",
        client: "web",
        state,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      });
      return reply.redirect(`${central}/oauth/${provider}?${query.toString()}`);
    });
    app.get("/oauth-callback", async (req, reply) => {
      const id = req.cookies[fid] ?? "";
      const flow = flows.get(id);
      flows.delete(id);
      const query = z
        .object({ state: z.string(), code: z.string().min(1) })
        .safeParse(req.query);
      if (
        !flow ||
        flow.pending ||
        flow.expires <= Date.now() ||
        !query.success ||
        query.data.state !== flow.state
      )
        return reply.redirect("/#login-error");
      try {
        const result = await centralLogin(req, reply, "oauth/exchange", {
          code: query.data.code,
          client_id: "ossi-opendesign",
          code_verifier: flow.verifier,
        });
        const challenge = z
          .object({
            requires2FA: z.literal(true),
            pending2FAToken: z.string().min(1),
          })
          .safeParse(result);
        if (challenge.success) {
          flows.set(id, { ...flow, pending: challenge.data.pending2FAToken });
          return await reply.redirect("/#verify");
        }
        await complete(req, reply, result, flow.provider);
        return await reply.redirect("/#console");
      } catch {
        req.log.warn("Central login or role check failed");
        return reply.redirect("/#login-error");
      }
    });
    app.post(
      "/api/verify",
      { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
      async (req, reply) => {
        const id = req.cookies[fid] ?? "";
        const flow = flows.get(id);
        const body = z
          .object({
            code: z.string().regex(/^\d{6}$/),
            trustDevice: z.boolean().default(false),
          })
          .safeParse(req.body);
        if (flow?.pending && flow.expires > Date.now() && body.success) {
          try {
            const data = await centralLogin(req, reply, "2fa/challenge", {
              app: "open-design",
              pending2FAToken: flow.pending,
              totpCode: body.data.code,
              trustDevice: body.data.trustDevice,
            });
            flows.delete(id);
            await complete(req, reply, data, flow.provider);
            return { ok: true };
          } catch {
            req.log.warn("Central verification failed");
          }
        }
        return reply.code(403).send({ error: "Verification failed" });
      },
    );
  }
  app.post("/api/logout", (req, reply) => {
    sessions.delete(req.cookies[sid] ?? "");
    flows.delete(req.cookies[fid] ?? "");
    reply.clearCookie(sid, options).clearCookie(fid, options);
    return { ok: true };
  });
  app.get("/api/console", (req, reply) => {
    const user = session(req);
    if (!user) return reply.code(401).send();
    const query = z
      .object({
        before: z.coerce.number().int().positive().optional(),
        key: z.uuid().optional(),
      })
      .safeParse(req.query);
    if (!query.success) return reply.code(400).send();
    return usage.summary(
      user.id,
      query.data.before ?? Number.MAX_SAFE_INTEGER,
      query.data.key ?? "",
    );
  });
  app.post("/api/keys", (req, reply) => {
    const user = session(req);
    if (!user) return reply.code(401).send();
    const body = z
      .object({ name: z.string().trim().min(1).max(60) })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send();
    return usage.create(user.id, body.data.name);
  });
  app.patch<{ Params: { id: string } }>("/api/keys/:id", (req, reply) => {
    const user = session(req);
    if (!user) return reply.code(401).send();
    const body = z
      .object({ name: z.string().trim().min(1).max(60) })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send();
    if (!usage.rename(user.id, req.params.id, body.data.name))
      return reply.code(404).send();
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>(
    "/api/keys/:id/reveal",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    (req, reply) => {
      const user = session(req);
      if (!user) return reply.code(401).send();
      // A browser Central trusts passes sign-in silently; others get Central's 2FA.
      if (Date.now() - user.verified > revealWindow)
        return reply.code(403).send({
          error: "verification_required",
          provider: user.provider ?? null,
        });
      const secret = usage.reveal(user.id, req.params.id);
      if (secret === undefined) return reply.code(404).send();
      if (secret === null) {
        req.log.warn({ key: req.params.id }, "Key cannot be revealed");
        return reply.code(409).send({ error: "not_revealable" });
      }
      req.log.info({ key: req.params.id }, "Key revealed");
      return { secret };
    },
  );
  app.delete<{ Params: { id: string } }>("/api/keys/:id", (req, reply) => {
    const user = session(req);
    if (!user) return reply.code(401).send();
    if (!usage.revoke(user.id, req.params.id)) return reply.code(404).send();
    return { ok: true };
  });
}
