import { initializeAdmin } from "./lib/adminAuth";
import { startDiscordQueue } from "./lib/discordQueue";
import app from "./app";
import { ensureSchema } from "@workspace/db";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// If the migration fails, queries on submissions would fail too, so refuse to start and make the cause obvious in the logs.
try {
  await ensureSchema();
  await initializeAdmin();
} catch (err) {
  logger.error("Database or account initialization failed");
  process.exit(1);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  startDiscordQueue();
  logger.info({ port }, "Server listening");
});
