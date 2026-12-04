const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const slotsRouter = require("../routes/slots");

test("slot lookup rejects invalid venue IDs and dates without querying MongoDB", async (t) => {
  const app = express();
  app.use("/", slotsRouter);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const invalidVenue = await fetch(`http://127.0.0.1:${port}/not-an-id?date=2026-12-04`);
  assert.equal(invalidVenue.status, 400);
  assert.deepEqual(await invalidVenue.json(), {
    success: false,
    message: "Venue id is invalid.",
  });

  const invalidDate = await fetch(
    `http://127.0.0.1:${port}/507f1f77bcf86cd799439011?date=2026-02-31`
  );
  assert.equal(invalidDate.status, 400);
  assert.deepEqual(await invalidDate.json(), {
    success: false,
    message: "Booking date is invalid.",
  });
});
