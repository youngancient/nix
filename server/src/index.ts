import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { routes } from "./routes.js";

const app = Fastify({ logger: true });

// Anything unexpected: log the real error, but never show it to people.
app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
  const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
  if (status >= 500) req.log.error({ err }, "unhandled error");
  reply.code(status).send(
    status === 400
      ? { error: "bad_input", message: "Nix couldn't understand that request. Reload the page and try again." }
      : status === 413
        ? { error: "too_big", message: "That's too much text to send at once. Try a shorter version." }
        : { error: "server_error", message: "Something went wrong on Nix's side. Try again in a minute." },
  );
});

await app.register(routes);

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
  // SPA fallback for client routes.
  app.setNotFoundHandler((req, reply) =>
    req.method === "GET" && !req.url.startsWith("/api") ? reply.sendFile("index.html") : reply.code(404).send({ error: "not_found", message: "Nix couldn't find that." }),
  );
}

await app.listen({ port: config.port, host: "0.0.0.0" });
