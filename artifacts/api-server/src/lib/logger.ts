import pino from "pino";

const isProduction = process.env.NODE_ENV !== "development";

export const logger = pino({
  level: isProduction ? "info" : process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
