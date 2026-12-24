import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DEFAULT_PORT, parseStartPort, listenWithFallback } from "../server.mjs";

function listenEphemeral(server) {
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", onError);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test("默认起始端口为 5000，PORT 只接受合法整数", () => {
  assert.equal(DEFAULT_PORT, 5000);
  assert.equal(parseStartPort(undefined), 5000);
  assert.equal(parseStartPort(""), 5000);
  assert.equal(parseStartPort("6000"), 6000);
  for (const invalid of ["0", "65536", "abc", "5000.5", "-1"]) {
    assert.throws(() => parseStartPort(invalid), RangeError);
  }
});

test("起始端口被占用时会自动向后尝试并返回实际端口", async () => {
  let blocker = http.createServer((_req, res) => res.end("occupied"));
  let occupiedPort = await listenEphemeral(blocker);
  while (occupiedPort === 65535) {
    await close(blocker);
    blocker = http.createServer((_req, res) => res.end("occupied"));
    occupiedPort = await listenEphemeral(blocker);
  }

  const probe = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
  });
  const busy = [];

  try {
    const chosenPort = await listenWithFallback(probe, {
      host: "127.0.0.1",
      startPort: occupiedPort,
      maxPort: Math.min(65535, occupiedPort + 20),
      onBusy: (port, nextPort) => busy.push([port, nextPort]),
    });

    assert.ok(chosenPort > occupiedPort);
    assert.equal(busy[0][0], occupiedPort);
    assert.equal(busy[0][1], occupiedPort + 1);

    const body = await new Promise((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${chosenPort}/`, (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        })
        .on("error", reject);
    });
    assert.equal(body, "ok");
  } finally {
    await close(probe);
    await close(blocker);
  }
});

test("达到最大端口仍被占用时抛出 NO_AVAILABLE_PORT", async () => {
  const blocker = http.createServer((_req, res) => res.end("occupied"));
  let occupiedPort = await listenEphemeral(blocker);
  while (occupiedPort === 65535) {
    await close(blocker);
    blocker = http.createServer((_req, res) => res.end("occupied"));
    occupiedPort = await listenEphemeral(blocker);
  }
  const probe = http.createServer();

  try {
    await assert.rejects(
      () =>
        listenWithFallback(probe, {
          host: "127.0.0.1",
          startPort: occupiedPort,
          maxPort: occupiedPort,
        }),
      (error) => error?.code === "NO_AVAILABLE_PORT",
    );
  } finally {
    await close(blocker);
  }
});
