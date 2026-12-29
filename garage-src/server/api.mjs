import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { validState } from "../src/domain.ts";
export async function start(db, key, origin) {
  await db.query(
    "CREATE TABLE IF NOT EXISTS hw_owner (id int primary key check(id=1), revision int not null, data jsonb, updated_at timestamptz default now())",
  );
  await db.query(
    "INSERT INTO hw_owner(id,revision) VALUES(1,0) ON CONFLICT DO NOTHING",
  );
  const expected = Buffer.from("Bearer " + key);
  return http.createServer(async (req, res) => {
    const reply = (status, data = {}) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (req.url !== "/v1/garage") return reply(404);
    if (req.headers.origin && req.headers.origin !== origin) return reply(403);
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,PUT,OPTIONS");
    if (req.method === "OPTIONS") return reply(204);
    const token = Buffer.from(req.headers.authorization || "");
    if (token.length !== expected.length || !timingSafeEqual(expected, token))
      return reply(401);
    try {
      if (req.method === "GET") {
        const { rows } = await db.query(
          "SELECT revision,data AS state FROM hw_owner WHERE id=1",
        );
        return reply(200, rows[0]);
      }
      if (req.method !== "PUT") return reply(405);
      if (!req.headers["content-type"]?.startsWith("application/json"))
        return reply(415);
      let size = 0;
      const chunks = [];
      for await (const part of req) {
        size += part.length;
        if (size > 16 * 1024 * 1024) return reply(413);
        chunks.push(part);
      }
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString());
        if (!Number.isSafeInteger(data.revision) || !validState(data.state))
          return reply(422);
      } catch {
        return reply(400);
      }
      const updated = await db.query(
        "UPDATE hw_owner SET data=$1::jsonb,revision=revision+1,updated_at=now() WHERE id=1 AND revision=$2 RETURNING revision",
        [JSON.stringify(data.state), data.revision],
      );
      if (!updated.rows.length) return reply(409);
      return reply(200, updated.rows[0]);
    } catch {
      return reply(500);
    }
  });
}
