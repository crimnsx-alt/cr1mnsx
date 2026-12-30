import { createServer } from "node:http";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { initial, validState } from "../src/domain.ts";

const derive = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const lifetime = 7 * 86400_000;

export function community(dbPath, origin) {
  const catalog = new Set(
    JSON.parse(
      gunzipSync(
        readFileSync(new URL("../public/catalog.gz", import.meta.url)),
      ),
    ).map((row) => row[0]),
  );
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON");
  db.exec(
    'CREATE TABLE IF NOT EXISTS profiles (login TEXT PRIMARY KEY, hash TEXT NOT NULL, nickname TEXT NOT NULL, avatar TEXT, ranked INTEGER NOT NULL DEFAULT 0, count INTEGER NOT NULL DEFAULT 0, collection TEXT NOT NULL DEFAULT \'{"items":[],"custom":[]}\');' +
      "CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, login TEXT NOT NULL REFERENCES profiles(login), expires INTEGER NOT NULL);",
  );
  const attempts = new Map();
  const server = createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (req.headers.origin && req.headers.origin !== origin)
      return reply(403, {});
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,DELETE,OPTIONS",
    );
    if (req.method === "OPTIONS") return reply(204);
    const route = req.method + " " + req.url;
    try {
      if (route === "GET /v1/ranking") {
        return reply(
          200,
          db
            .prepare(
              "SELECT nickname,avatar,count FROM profiles WHERE ranked=1 AND count>0 ORDER BY count DESC, nickname COLLATE NOCASE, login LIMIT 30",
            )
            .all(),
        );
      }
      const readBody = async (limit) => {
        if (req.headers["content-type"]?.split(";")[0] !== "application/json")
          throw Object.assign(Error(), { status: 415 });
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) {
            reply(413, {});
            return;
          }
          chunks.push(chunk);
        }
        try {
          return JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          throw Object.assign(Error(), { status: 400 });
        }
      };
      if (route === "POST /v1/register" || route === "POST /v1/login") {
        const time = Date.now();
        for (const [ip, entry] of attempts)
          if (entry.until <= time) attempts.delete(ip);
        const ip = req.socket.remoteAddress;
        const entry = attempts.get(ip) || { count: 0, until: time + 60_000 };
        if (entry.count >= 12 || attempts.size >= 10000) return reply(429, {});
        entry.count++;
        attempts.set(ip, entry);
        const body = await readBody(4096);
        if (res.writableEnded) return;
        const { login, password } = body || {};
        if (
          typeof login !== "string" ||
          !/^[a-z0-9_]{3,24}$/.test(login) ||
          typeof password !== "string" ||
          password.length < 10 ||
          password.length > 128
        )
          return reply(422, {});
        const account = db
          .prepare("SELECT hash FROM profiles WHERE login=?")
          .get(login);
        if (route.endsWith("/register")) {
          if (account) return reply(409, {});
          const salt = randomBytes(16).toString("hex");
          const hash = Buffer.from(await derive(password, salt, 64)).toString(
            "hex",
          );
          if (
            !db
              .prepare(
                "INSERT OR IGNORE INTO profiles(login,hash,nickname) VALUES(?,?,?)",
              )
              .run(login, salt + ":" + hash, login).changes
          )
            return reply(409, {});
        } else {
          const [salt, hash] = account?.hash.split(":") || [
            "missing-account",
            "0".repeat(128),
          ];
          if (
            !timingSafeEqual(
              await derive(password, salt, 64),
              Buffer.from(hash, "hex"),
            ) ||
            !account
          )
            return reply(401, {});
        }
        const token = randomBytes(32).toString("hex");
        db.prepare("DELETE FROM sessions WHERE expires<=?").run(time);
        db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
          digest(token),
          login,
          time + lifetime,
        );
        return reply(200, { token });
      }
      const auth = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/);
      const key = auth && digest(auth[1]);
      const session =
        key &&
        db
          .prepare("SELECT login FROM sessions WHERE key=? AND expires>?")
          .get(key, Date.now());
      if (!session) return reply(401, {});
      const { login } = session;
      if (route === "DELETE /v1/session") {
        db.prepare("DELETE FROM sessions WHERE key=?").run(key);
        return reply(204);
      }
      if (route === "GET /v1/profile") {
        const row = db
          .prepare(
            "SELECT login,nickname,avatar,ranked,count,collection FROM profiles WHERE login=?",
          )
          .get(login);
        return reply(200, { ...row, collection: JSON.parse(row.collection) });
      }
      if (route === "PUT /v1/profile") {
        const body = await readBody(16 * 1024 * 1024);
        if (res.writableEnded) return;
        const { nickname, avatar, ranked, collection } = body || {};
        if (
          typeof nickname !== "string" ||
          !nickname.trim() ||
          nickname.length > 32 ||
          typeof ranked !== "boolean" ||
          (avatar !== null &&
            (typeof avatar !== "string" ||
              avatar.length > 60000 ||
              !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(
                avatar,
              ))) ||
          (collection !== undefined &&
            (!Array.isArray(collection?.items) ||
              collection.items.length > 3000 ||
              !Array.isArray(collection.custom) ||
              collection.custom.length > 3000 ||
              !validState({
                ...initial(),
                items: collection.items,
                custom: collection.custom,
              })))
        )
          return reply(422, {});
        if (collection === undefined) {
          db.prepare(
            "UPDATE profiles SET nickname=?,avatar=?,ranked=? WHERE login=?",
          ).run(nickname.trim(), avatar, Number(ranked), login);
        } else {
          const known = new Set(collection.custom.map((car) => car.id));
          if (
            collection.items.some(
              (item) => !catalog.has(item.car) && !known.has(item.car),
            )
          )
            return reply(422, {});
          const count = new Set(
            collection.items
              .filter(
                (item) => !item.soldAt && !item.sold && catalog.has(item.car),
              )
              .map((item) => item.car),
          ).size;
          db.prepare(
            "UPDATE profiles SET nickname=?,avatar=?,ranked=?,count=?,collection=? WHERE login=?",
          ).run(
            nickname.trim(),
            avatar,
            Number(ranked),
            count,
            JSON.stringify(collection),
            login,
          );
        }
        return reply(204);
      }
      return reply(404, {});
    } catch (error) {
      if (!res.headersSent) reply(error.status || 500, {});
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (process.argv[1]?.endsWith("community.mjs")) {
  const {
    COMMUNITY_DB,
    ALLOWED_ORIGIN,
    PORT = "3001",
    HOST = "127.0.0.1",
  } = process.env;
  if (!COMMUNITY_DB || !ALLOWED_ORIGIN)
    throw Error("Set COMMUNITY_DB and ALLOWED_ORIGIN");
  community(COMMUNITY_DB, new URL(ALLOWED_ORIGIN).origin).listen(
    Number(PORT),
    HOST,
  );
}
