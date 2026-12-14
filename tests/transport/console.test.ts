import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { buildApp } from "../../src/server/app.js";
import { consoleRoutes, registeredOrigin } from "../../src/server/console.js";
import { Usage } from "../../src/server/usage.js";

const repository = await ManifestCatalogRepository.fromFile(
  path.resolve("fixtures/manifest.json"),
);
const headers = {
  host: new URL(registeredOrigin).host,
  origin: registeredOrigin,
};
const setup = (sealKey?: Buffer) => {
  const usage = new Usage(":memory:", sealKey);
  const app = buildApp({ repository, usage });
  void app.register(consoleRoutes, { origin: registeredOrigin, usage });
  app.addHook("onClose", (_app, done) => {
    usage.close();
    done();
  });
  return app;
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("keeps Central's browser identity across verification and later sign-ins", async () => {
  const app = setup();
  const device = "ossi_device_id=browser-one";
  const trust = "ossi_device_trust=trusted-one";
  const attributes = "; Path=/; Domain=.ossidev.dk; Secure; HttpOnly";
  const profile = {
    user: {
      userId: "admin",
      username: "admin",
      avatarUrl: "https://avatars.githubusercontent.com/u/123?v=4",
      isAdmin: true,
      needsTerms: false,
      needsUsername: false,
    },
    linkedProviders: [
      {
        provider: "google",
        avatarUrl: "https://lh3.googleusercontent.com/a/1",
      },
      {
        provider: "github",
        avatarUrl: "https://avatars.githubusercontent.com/u/456",
      },
    ],
  };
  const central = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json(
        { requires2FA: true, pending2FAToken: "local-test" },
        { headers: { "Set-Cookie": `${device}${attributes}; SameSite=Lax` } },
      ),
    )
    .mockResolvedValueOnce(
      Response.json(
        { accessToken: "test-only" },
        {
          headers: [
            [
              "Set-Cookie",
              `${trust}${attributes}; SameSite=Strict; Max-Age=600`,
            ],
            ["Set-Cookie", `ossi_refresh_token=unrelated${attributes}`],
          ],
        },
      ),
    )
    .mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(Response.json({ accessToken: "test-only" }))
    .mockResolvedValueOnce(
      Response.json({
        ...profile,
        user: { ...profile.user, avatarUrl: null },
      }),
    );
  vi.stubGlobal("fetch", central);
  async function exchange(cookies: string) {
    const start = await app.inject({ url: "/api/login/github", headers });
    const state = new URL(String(start.headers.location)).searchParams.get(
      "state",
    );
    const flow = `__Host-od-flow=${start.cookies[0]?.value}`;
    const response = await app.inject({
      url: `/oauth-callback?code=example&state=${state}`,
      headers: { ...headers, cookie: `${flow}; ${cookies}` },
    });
    return { flow, response };
  }
  const sentCookies = (index: number) =>
    new Headers(central.mock.calls[index]?.[1]?.headers).get("cookie");
  const sessionFor = async (cookies: { name: string; value: string }[]) => {
    const cookie = cookies.find((c) => c.name === "__Host-od");
    const result = await app.inject({
      url: "/api/session",
      headers: { ...headers, cookie: `__Host-od=${cookie?.value}` },
    });
    return result.json<{ avatarUrl: string | null }>();
  };
  try {
    const { flow, response } = await exchange("other=ignored");
    expect(response.headers.location).toBe("/#verify");
    expect(sentCookies(0)).toBeNull();
    expect(response.cookies).toContainEqual(
      expect.objectContaining({
        name: "ossi_device_id",
        value: "browser-one",
        domain: ".ossidev.dk",
      }),
    );
    const verified = await app.inject({
      method: "POST",
      url: "/api/verify",
      headers: { ...headers, cookie: `${flow}; ${device}` },
      payload: { code: "123456", trustDevice: true },
    });
    expect(verified.statusCode).toBe(200);
    expect(await sessionFor(verified.cookies)).toEqual({
      name: "admin",
      mode: "central",
      avatarUrl: profile.user.avatarUrl,
    });
    expect(sentCookies(1)).toBe(device);
    expect(
      JSON.parse(central.mock.calls[1]?.[1]?.body as string),
    ).toMatchObject({
      trustDevice: true,
    });
    expect(verified.cookies).toContainEqual(
      expect.objectContaining({
        name: "ossi_device_trust",
        value: "trusted-one",
        domain: ".ossidev.dk",
        secure: true,
        httpOnly: true,
        sameSite: "Strict",
        maxAge: 600,
      }),
    );
    expect(verified.cookies.map((c) => c.name)).not.toContain(
      "ossi_refresh_token",
    );
    expect(sentCookies(2)).toBeNull();
    const again = await exchange(`${device}; other=ignored; ${trust}`);
    expect(sentCookies(3)).toBe(`${device}; ${trust}`);
    expect(again.response.headers.location).toBe("/#console");
    expect((await sessionFor(again.response.cookies)).avatarUrl).toBe(
      profile.linkedProviders[1]?.avatarUrl,
    );
  } finally {
    await app.close();
  }
});

async function login(
  app: ReturnType<typeof setup>,
  userId: string,
  admin = true,
  twoFactor = false,
) {
  const start = await app.inject({ url: "/api/login/github", headers });
  const target = new URL(String(start.headers.location));
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  const state = target.searchParams.get("state");
  const cookie = start.cookies[0];
  if (!cookie || !state) throw new Error("No pending login");
  const browser = { ...headers, cookie: `${cookie.name}=${cookie.value}` };
  const central = vi.fn();
  if (twoFactor)
    central.mockResolvedValueOnce(
      Response.json({ requires2FA: true, pending2FAToken: "local-test" }),
    );
  central
    .mockResolvedValueOnce(Response.json({ accessToken: "test-only" }))
    .mockResolvedValueOnce(
      Response.json({
        user: {
          userId,
          username: userId,
          isAdmin: admin,
          needsTerms: false,
          needsUsername: false,
        },
      }),
    );
  vi.stubGlobal("fetch", central);
  let response = await app.inject({
    url: `/oauth-callback?code=example&state=${state}`,
    headers: browser,
  });
  if (twoFactor) {
    expect(response.headers.location).toBe("/#verify");
    response = await app.inject({
      method: "POST",
      url: "/api/verify",
      headers: browser,
      payload: { code: "123456" },
    });
  }
  if (!admin) expect(response.headers.location).toBe("/#login-error");
  const session = response.cookies.find((c) => c.name === "__Host-od");
  if (!admin) expect(session).toBeUndefined();
  else expect(session).toMatchObject({ httpOnly: true, secure: true });
  return { ...headers, cookie: `__Host-od=${session?.value ?? ""}` };
}

it("gates Central sessions, rejects wrong callback state and does not mount preview", async () => {
  const app = setup();
  try {
    expect(
      (await app.inject({ method: "POST", url: "/api/preview", headers }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          url: "/oauth-callback?code=example&state=mismatch",
          headers,
        })
      ).headers.location,
    ).toBe("/#login-error");
    const denied = await login(app, "denied", false);
    expect(
      (await app.inject({ url: "/api/console", headers: denied })).statusCode,
    ).toBe(401);
    const user = await login(app, "approved", true, true);
    expect(
      (await app.inject({ url: "/api/console", headers: user })).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/keys",
          headers: { ...user, origin: "https://example.org" },
          payload: { name: "invalid" },
        })
      ).statusCode,
    ).toBe(403);
    await app.inject({ method: "POST", url: "/api/logout", headers: user });
    expect(
      (await app.inject({ url: "/api/console", headers: user })).statusCode,
    ).toBe(401);
  } finally {
    await app.close();
  }
});

it("accounts for real MCP traffic per owner and revokes only the selected key", async () => {
  const app = setup();
  try {
    const first = await login(app, "one");
    const other = await login(app, "two");
    vi.unstubAllGlobals();
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    async function create(name: string) {
      const result = await app.inject({
        method: "POST",
        url: "/api/keys",
        headers: first,
        payload: { name },
      });
      return result.json<{ id: string; secret: string }>();
    }
    const a = await create("studio"),
      b = await create("editor");
    async function call(secret: string, inspect = false) {
      const response = await fetch(`${address}/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: inspect
            ? {
                name: "inspect_elements",
                arguments: { ids: ["el-hero-01"], view: "crop", images: false },
              }
            : {
                name: "explore_elements",
                arguments: { query: "private search", images: false },
              },
        }),
      });
      if (response.ok)
        expect(await response.text()).toContain("structuredContent");
      return response.status;
    }
    expect(await call(a.secret)).toBe(200);
    expect(await call(a.secret, true)).toBe(200);
    const list = await app.inject({ url: "/api/console", headers: first });
    expect(list.json()).toMatchObject({
      history: [{ references: ["el-hero-01"] }, { references: [] }],
    });
    expect(
      (
        await app.inject({ url: "/api/console?key=" + b.id, headers: first })
      ).json(),
    ).toMatchObject({ history: [] });
    expect(list.body).toContain("explore_elements");
    expect(list.body).not.toContain(a.secret);
    expect(list.body).not.toContain("private search");
    expect(
      (await app.inject({ url: "/api/console", headers: other })).json(),
    ).toMatchObject({ keys: [], history: [] });
    const url = `/api/keys/${a.id}`;
    expect(
      (await app.inject({ method: "DELETE", url, headers: other })).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: "DELETE", url, headers: first })).statusCode,
    ).toBe(200);
    expect(await call(a.secret)).toBe(401);
    expect(await call(b.secret)).toBe(200);
  } finally {
    await app.close();
  }
});

it("renames and reveals sealed keys only to their owner after a recent sign-in", async () => {
  const app = setup(Buffer.alloc(32, 7));
  try {
    const owner = await login(app, "owner");
    const other = await login(app, "other");
    const created = (
      await app.inject({
        method: "POST",
        url: "/api/keys",
        headers: owner,
        payload: { name: "studio" },
      })
    ).json<{ id: string; secret: string }>();
    const url = `/api/keys/${created.id}`;
    const rename = (headers: Record<string, string>) =>
      app.inject({
        method: "PATCH",
        url,
        headers,
        payload: { name: " desk " },
      });
    expect((await rename(other)).statusCode).toBe(404);
    expect((await rename(owner)).statusCode).toBe(200);
    const list = await app.inject({ url: "/api/console", headers: owner });
    expect(list.json()).toMatchObject({
      keys: [{ name: "desk", revealable: true }],
    });
    expect(list.body).not.toContain(created.secret);
    const reveal = (headers: Record<string, string>) =>
      app.inject({ method: "POST", url: `${url}/reveal`, headers });
    expect((await reveal(other)).statusCode).toBe(404);
    expect((await reveal(owner)).json()).toEqual({ secret: created.secret });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 301000);
    const stale = await reveal(owner);
    expect(stale.statusCode).toBe(403);
    expect(stale.json()).toEqual({
      error: "verification_required",
      provider: "github",
    });
    vi.useRealTimers();
    const again = await login(app, "owner");
    expect((await reveal(again)).json()).toEqual({ secret: created.secret });
    await app.inject({ method: "DELETE", url, headers: again });
    expect((await reveal(again)).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});

it("does not reveal keys stored without a sealing key", async () => {
  const app = setup();
  try {
    const owner = await login(app, "owner");
    const { id } = (
      await app.inject({
        method: "POST",
        url: "/api/keys",
        headers: owner,
        payload: { name: "legacy" },
      })
    ).json<{ id: string }>();
    expect(
      (await app.inject({ url: "/api/console", headers: owner })).json(),
    ).toMatchObject({ keys: [{ revealable: false }] });
    const response = await app.inject({
      method: "POST",
      url: `/api/keys/${id}/reveal`,
      headers: owner,
    });
    expect(response.statusCode).toBe(409);
  } finally {
    await app.close();
  }
});
