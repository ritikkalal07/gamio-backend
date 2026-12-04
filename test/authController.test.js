const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const controllerPath = path.resolve(__dirname, "../controllers/authController.js");
const mockUser = {
  findOne: async () => null,
  create: async (user) => ({ ...user, _id: "user-1" }),
};
const mockOtp = {
  deleteMany: async () => {},
  create: async () => {},
  findOne: async () => null,
};
let sendOtpEmail;

const originalLoad = Module._load;
Module._load = function loadWithAuthMocks(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === "../models/User") return mockUser;
    if (request === "../models/Otp") return mockOtp;
    if (request === "../utils/mailer") return { sendOtpEmail };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require(controllerPath);
Module._load = originalLoad;

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("signup validates missing, malformed, and short-password inputs before database access", async (t) => {
  let lookupCount = 0;
  const originalFindOne = mockUser.findOne;
  mockUser.findOne = async () => {
    lookupCount += 1;
    return null;
  };

  await t.test("missing fields", async () => {
    const res = responseRecorder();
    await controller.signup({ body: {} }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /required/i);
  });

  await t.test("invalid email", async () => {
    const res = responseRecorder();
    await controller.signup({ body: { name: "Player", email: "bad", password: "password1" } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /valid email/i);
  });

  await t.test("short password", async () => {
    const res = responseRecorder();
    await controller.signup({ body: { name: "Player", email: "player@example.com", password: "short" } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /8 characters/i);
  });

  await t.test("password exceeds bcrypt byte limit", async () => {
    const res = responseRecorder();
    await controller.signup({
      body: { name: "Player", email: "player@example.com", password: "é".repeat(37) },
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /72 bytes/i);
  });

  assert.equal(lookupCount, 0);
  mockUser.findOne = originalFindOne;
});

test("login normalizes email casing and only authenticates verified users", async () => {
  const originalFindOne = mockUser.findOne;
  const previousSecret = process.env.JWT_SECRET;
  const hashedPassword = await bcrypt.hash("valid-password", 4);
  let queriedEmail;
  mockUser.findOne = async (query) => {
    queriedEmail = query.email;
    return {
      _id: "user-3",
      email: "player@example.com",
      name: "Player",
      password: hashedPassword,
      isVerified: true,
      user_type: "user",
    };
  };
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    const res = responseRecorder();
    await controller.login({
      body: { email: " PLAYER@EXAMPLE.COM ", password: "valid-password" },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.token);
    assert.deepEqual(queriedEmail, {
      $regex: "^player@example\\.com$",
      $options: "i",
    });
  } finally {
    mockUser.findOne = originalFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("signup OTP verification rejects missing or expired codes", async () => {
  const originalFindOne = mockUser.findOne;
  const originalOtpFindOne = mockOtp.findOne;
  let otpQuery;
  mockUser.findOne = async () => ({ _id: "user-4", email: "player@example.com" });
  mockOtp.findOne = async (query) => {
    otpQuery = query;
    return null;
  };

  try {
    const missingCodeResponse = responseRecorder();
    await controller.verifySignup({
      body: { email: "player@example.com", otp: "" },
    }, missingCodeResponse);
    assert.equal(missingCodeResponse.statusCode, 400);

    const expiredCodeResponse = responseRecorder();
    await controller.verifySignup({
      body: { email: "player@example.com", otp: "1234" },
    }, expiredCodeResponse);
    assert.equal(expiredCodeResponse.statusCode, 400);
    assert.match(expiredCodeResponse.body.message, /expired/i);
    assert.equal(otpQuery.type, "signup");
    assert.ok(otpQuery.expiresAt.$gt instanceof Date);
  } finally {
    mockUser.findOne = originalFindOne;
    mockOtp.findOne = originalOtpFindOne;
  }
});

test("signup returns a recoverable pending-verification response when email delivery fails", async () => {
  const originalCreate = mockUser.create;
  const originalOtpCreate = mockOtp.create;
  const originalSendOtpEmail = sendOtpEmail;
  const originalConsoleError = console.error;
  let createdUser;
  let savedOtp;
  mockUser.findOne = async () => null;
  mockUser.create = async (user) => {
    createdUser = user;
    return { ...user, _id: "user-2" };
  };
  mockOtp.create = async (otp) => {
    savedOtp = otp;
  };
  sendOtpEmail = async () => {
    throw new Error("SMTP unavailable");
  };
  console.error = () => {};
  delete require.cache[controllerPath];
  Module._load = function loadWithAuthMocks(request, parent, isMain) {
    if (parent?.filename === controllerPath) {
      if (request === "../models/User") return mockUser;
      if (request === "../models/Otp") return mockOtp;
      if (request === "../utils/mailer") return { sendOtpEmail };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  const controllerWithFailingMailer = require(controllerPath);
  Module._load = originalLoad;

  try {
    const res = responseRecorder();
    await controllerWithFailingMailer.signup({
      body: { name: "Player", email: " PLAYER@example.com ", password: "password1" },
    }, res);

    assert.equal(res.statusCode, 503);
    assert.equal(res.body.accountPendingVerification, true);
    assert.match(res.body.message, /pending email verification/i);
    assert.equal(createdUser.email, "player@example.com");
    assert.equal(createdUser.isVerified, false);
    assert.ok(savedOtp.otpHash);
    assert.equal(savedOtp.type, "signup");
    assert.notEqual(savedOtp.otpHash, "0000");
  } finally {
    mockUser.create = originalCreate;
    mockOtp.create = originalOtpCreate;
    sendOtpEmail = originalSendOtpEmail;
    console.error = originalConsoleError;
    delete require.cache[controllerPath];
  }
});
