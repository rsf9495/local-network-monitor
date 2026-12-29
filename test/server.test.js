import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";

test("desktop server serves dashboard and a live network snapshot", async () => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const pageResponse = await fetch(baseUrl);
    assert.equal(pageResponse.status, 200);
    assert.match(await pageResponse.text(), /rsdev\.ir/);

    const snapshotResponse = await fetch(`${baseUrl}/api/snapshot`);
    assert.equal(snapshotResponse.status, 200);
    const snapshot = await snapshotResponse.json();
    assert.ok(Array.isArray(snapshot.interfaces));
    assert.ok(Array.isArray(snapshot.connections));
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
