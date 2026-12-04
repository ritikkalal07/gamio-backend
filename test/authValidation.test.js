const test = require("node:test");
const assert = require("node:assert/strict");
const { validateSignupPayload } = require("../utils/authValidation");

test("validates registration before the database middleware", () => {
  assert.deepEqual(validateSignupPayload({}), {
    error: "Name, email, and password are required.",
  });
  assert.deepEqual(validateSignupPayload({
    name: "Player",
    email: "not-an-email",
    password: "valid-password",
  }), {
    error: "Enter a valid email address.",
  });
  assert.deepEqual(validateSignupPayload({
    name: "Player",
    email: "player@example.com",
    password: "short",
  }), {
    error: "Password must be at least 8 characters.",
  });
  assert.deepEqual(validateSignupPayload({
    name: " Player ",
    email: " PLAYER@example.com ",
    password: "valid-password",
  }), {
    name: "Player",
    email: "player@example.com",
    password: "valid-password",
  });
});
