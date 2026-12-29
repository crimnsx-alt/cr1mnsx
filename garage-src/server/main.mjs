import pg from "pg";
import { start } from "./api.mjs";
const { DATABASE_URL, OWNER_KEY, ALLOWED_ORIGIN, PORT = "3000" } = process.env;
if (!DATABASE_URL || !ALLOWED_ORIGIN || !OWNER_KEY || OWNER_KEY.length < 32)
  throw Error(
    "Set DATABASE_URL, ALLOWED_ORIGIN and OWNER_KEY (32+ characters)",
  );
const db = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });
const server = await start(db, OWNER_KEY, new URL(ALLOWED_ORIGIN).origin);
server.listen(Number(PORT), "127.0.0.1");
process.on("SIGTERM", () => server.close(() => db.end()));
