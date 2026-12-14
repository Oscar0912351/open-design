import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const rpc = z.object({
  method: z.enum([
    "initialize",
    "notifications/initialized",
    "tools/list",
    "prompts/list",
    "prompts/get",
    "ping",
    "tools/call",
  ]),
  params: z.unknown().optional(),
});
const tool = z.object({
  name: z.enum(["explore_elements", "inspect_elements", "suggest_directions"]),
});

function operation(body: unknown) {
  const parsed = rpc.safeParse(body);
  if (!parsed.success) return "other";
  if (parsed.data.method !== "tools/call") return parsed.data.method;
  return tool.safeParse(parsed.data.params).data?.name ?? "tools/call";
}

export class Usage {
  private db: DatabaseSync;
  // Only successful catalog IDs, never prompts or images. Previews expire on restart.
  private readonly previews = new Map<number, string[]>();
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS agent_keys(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL,
        digest TEXT UNIQUE NOT NULL, suffix TEXT NOT NULL, created INTEGER NOT NULL, revoked INTEGER
      );
      CREATE INDEX IF NOT EXISTS by_owner ON agent_keys(owner);
      CREATE TABLE IF NOT EXISTS requests(
        id INTEGER PRIMARY KEY, key_id TEXT NOT NULL REFERENCES agent_keys(id),
        at INTEGER NOT NULL, operation TEXT NOT NULL, status INTEGER NOT NULL, duration INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS by_key ON requests(key_id,at);
    `);
  }
  close() {
    this.db.close();
  }
  create(owner: string, name: string) {
    const secret = "od_" + randomBytes(32).toString("base64url");
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO agent_keys VALUES (?,?,?,?,?,?,NULL)")
      .run(id, owner, name, digest(secret), secret.slice(-5), Date.now());
    return { id, secret };
  }
  revoke(owner: string, id: string) {
    return (
      this.db
        .prepare(
          "UPDATE agent_keys SET revoked=? WHERE owner=? AND id=? AND revoked IS NULL",
        )
        .run(Date.now(), owner, id).changes === 1
    );
  }
  authorize(header: string | undefined) {
    const value = /^Bearer (od_[\w-]{43})$/i.exec(header ?? "")?.[1];
    if (!value) return;
    const key = this.db
      .prepare("SELECT id FROM agent_keys WHERE digest=? AND revoked IS NULL")
      .get(digest(value));
    return typeof key?.id === "string" ? key.id : undefined;
  }
  record(
    id: string,
    body: unknown,
    status: number,
    duration: number,
    inspected: string[] = [],
  ) {
    const result = this.db
      .prepare(
        "INSERT INTO requests(key_id,at,operation,status,duration) VALUES(?,?,?,?,?)",
      )
      .run(id, Date.now(), operation(body), status, Math.round(duration));
    if (inspected.length && status >= 200 && status < 300) {
      this.previews.set(Number(result.lastInsertRowid), inspected.slice(0, 3));
      const oldest = this.previews.keys().next().value;
      if (this.previews.size > 500 && oldest !== undefined)
        this.previews.delete(oldest);
    }
  }
  summary(owner: string, before: number, key: string) {
    const keys = this.db
      .prepare(
        `SELECT k.id,name,suffix,created,revoked,max(at) AS lastUsed,count(r.id) AS calls
      FROM agent_keys k LEFT JOIN requests r ON r.key_id=k.id WHERE owner=? GROUP BY k.id ORDER BY created DESC`,
      )
      .all(owner);
    const history = this.db
      .prepare(
        `SELECT r.id,name,suffix,at,operation,status,duration FROM requests r JOIN agent_keys k ON k.id=r.key_id
      WHERE owner=? AND r.id<? AND (?='' OR k.id=?) ORDER BY r.id DESC LIMIT 26`,
      )
      .all(owner, before, key, key);
    const daily = this.db
      .prepare(
        `SELECT date(at/1000,'unixepoch') AS day,count(*) AS calls,sum(status>=400) AS errors
      FROM requests r JOIN agent_keys k ON k.id=r.key_id WHERE owner=? AND at>=? GROUP BY day`,
      )
      .all(owner, Date.now() - 7 * 86400000);
    return {
      keys,
      history: history.slice(0, 25).map((row) => ({
        ...row,
        references: this.previews.get(Number(row.id)) ?? [],
      })),
      more: history.length > 25,
      daily,
    };
  }
}
