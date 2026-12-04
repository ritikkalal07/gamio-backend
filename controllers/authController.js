const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Otp = require("../models/Otp");
const generateOtp = require("../utils/generateOtp");
const { sendOtpEmail } = require("../utils/mailer");

const OTP_EXPIRE_MINUTES = Number(process.env.OTP_EXPIRE_MINUTES || 5);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizedEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return EMAIL_PATTERN.test(email);
}

function findUserByEmail(email) {
  const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return User.findOne({ email: { $regex: `^${escapedEmail}$`, $options: "i" } });
}

async function createAndSendOtp(userId, email, type = "login") {
  const otp = generateOtp(4);
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + OTP_EXPIRE_MINUTES * 60 * 1000);

  await Otp.deleteMany({ userId, type });
  await Otp.create({ userId, otpHash, type, expiresAt });
  try {
    await sendOtpEmail(email, otp, type === "signup" ? "Signup" : "Login");
  } catch (cause) {
    const error = new Error("OTP email delivery failed.", { cause });
    error.code = "OTP_DELIVERY_FAILED";
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* 🟢 SIGNUP (Register User) */
/* -------------------------------------------------------------------------- */
exports.signup = async (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email = normalizedEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: "Name, email, and password are required." });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    }
    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ success: false, message: "Password must be 72 bytes or fewer." });
    }

    const existing = await findUserByEmail(email);

    if (existing) {
      if (existing.isVerified) {
        return res.status(400).json({ success: false, message: "Email already registered" });
      }
      await createAndSendOtp(existing._id, existing.email, "signup");
      return res.json({
        success: true,
        message: "Account exists but not verified. New OTP sent.",
      });
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      password: hash,
      isVerified: false,
    });

    await createAndSendOtp(user._id, user.email, "signup");

    return res.json({
      success: true,
      message: "Signup success — OTP sent to email.",
    });
  } catch (err) {
    console.error("Signup error:", err);
    if (err.code === "OTP_DELIVERY_FAILED") {
      return res.status(503).json({
        success: false,
        message: "Your account is pending email verification, but we couldn't send the code. Check your email address and try again.",
        accountPendingVerification: true,
      });
    }
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🟡 RESEND SIGNUP OTP */
/* -------------------------------------------------------------------------- */
exports.resendSignupOtp = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    if (!email)
      return res.status(400).json({ success: false, message: "Email is required" });
    if (!isValidEmail(email))
      return res.status(400).json({ success: false, message: "Enter a valid email address." });

    const user = await findUserByEmail(email);
    if (!user)
      return res.status(400).json({ success: false, message: "User not found" });
    if (user.isVerified)
      return res.status(400).json({ success: false, message: "Email already verified" });

    await createAndSendOtp(user._id, user.email, "signup");
    return res.json({ success: true, message: "New OTP sent." });
  } catch (err) {
    console.error("Resend signup OTP error:", err);
    if (err.code === "OTP_DELIVERY_FAILED") {
      return res.status(503).json({ success: false, message: "We couldn't send the verification code. Please try again shortly." });
    }
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🟢 VERIFY SIGNUP OTP */
/* -------------------------------------------------------------------------- */
exports.verifySignup = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    const otp = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";
    if (!isValidEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: "A valid email and verification code are required." });
    }
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ success: false, message: "Invalid user" });

    const otpDoc = await Otp.findOne({
      userId: user._id,
      type: "signup",
      expiresAt: { $gt: new Date() },
    });
    if (!otpDoc)
      return res.status(400).json({ success: false, message: "OTP not found or expired" });
    if (otpDoc.attempts >= 5)
      return res.status(400).json({ success: false, message: "Too many attempts" });

    const match = await bcrypt.compare(otp, otpDoc.otpHash);
    if (!match) {
      otpDoc.attempts += 1;
      await otpDoc.save();
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    user.isVerified = true;
    await user.save();
    await otpDoc.deleteOne();

    return res.json({ success: true, message: "Email verified. You can now login." });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🟢 LOGIN */
/* -------------------------------------------------------------------------- */
exports.login = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ success: false, message: "A valid email and password are required." });
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }

    if (!user.isVerified) {
      return res.status(400).json({ success: false, message: "Email not verified." });
    }

    const token = jwt.sign(
      { id: user._id, email: user.email, user_type: user.user_type },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.json({
      success: true,
      message: "Login successful",
      token,
      user: { name: user.name, email: user.email, user_type: user.user_type },
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🟢 VERIFY LOGIN OTP (if used) */
/* -------------------------------------------------------------------------- */
exports.verifyLogin = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    const otp = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";
    if (!isValidEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: "A valid email and verification code are required." });
    }
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ success: false, message: "Invalid user" });

    const otpDoc = await Otp.findOne({
      userId: user._id,
      type: "login",
      expiresAt: { $gt: new Date() },
    });
    if (!otpDoc)
      return res.status(400).json({ success: false, message: "OTP not found or expired" });
    if (otpDoc.attempts >= 5)
      return res.status(400).json({ success: false, message: "Too many attempts" });

    const match = await bcrypt.compare(otp, otpDoc.otpHash);
    if (!match) {
      otpDoc.attempts += 1;
      await otpDoc.save();
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    await otpDoc.deleteOne();

    const token = jwt.sign(
      { id: user._id, email: user.email, user_type: user.user_type },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.json({
      success: true,
      message: "Login successful",
      token,
      user: { name: user.name, email: user.email, user_type: user.user_type },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🟢 RESEND GENERIC OTP */
/* -------------------------------------------------------------------------- */
exports.resendOtp = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    const type = req.body?.type;
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ success: false, message: "Invalid user" });

    await createAndSendOtp(user._id, user.email, type === "signup" ? "signup" : "login");
    return res.json({ success: true, message: "OTP resent" });
  } catch (err) {
    console.error("Resend OTP error:", err);
    if (err.code === "OTP_DELIVERY_FAILED") {
      return res.status(503).json({ success: false, message: "We couldn't send the code. Please try again shortly." });
    }
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

/* -------------------------------------------------------------------------- */
/* 🔵 FORGOT PASSWORD FLOW */
/* -------------------------------------------------------------------------- */

// Step 1: Send OTP for password reset
exports.forgotPassword = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    const user = await findUserByEmail(email);
    if (!user)
      return res.status(404).json({ success: false, message: "User not found" });

    const otp = generateOtp(4);
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + OTP_EXPIRE_MINUTES * 60 * 1000);

    await Otp.deleteMany({ userId: user._id, type: "forgot" });
    await Otp.create({ userId: user._id, otpHash, type: "forgot", expiresAt });

    try {
      await sendOtpEmail(user.email, otp, "Forgot");
    } catch (cause) {
      const error = new Error("OTP email delivery failed.", { cause });
      error.code = "OTP_DELIVERY_FAILED";
      throw error;
    }

    res.json({ success: true, message: "OTP sent to email for password reset" });
  } catch (err) {
    console.error("Forgot password error:", err);
    if (err.code === "OTP_DELIVERY_FAILED") {
      return res.status(503).json({ success: false, message: "We couldn't send the password reset code. Please try again shortly." });
    }
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Step 2: Verify Forgot OTP
exports.verifyForgotOtp = async (req, res) => {
  try {
    const email = normalizedEmail(req.body?.email);
    const otp = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";
    if (!isValidEmail(email) || !otp) {
      return res.status(400).json({ success: false, message: "A valid email and verification code are required." });
    }
    const user = await findUserByEmail(email);
    if (!user)
      return res.status(404).json({ success: false, message: "User not found" });

    const otpDoc = await Otp.findOne({
      userId: user._id,
      type: "forgot",
      expiresAt: { $gt: new Date() },
    });
    if (!otpDoc)
      return res.status(400).json({ success: false, message: "OTP expired or invalid" });
    if (otpDoc.attempts >= 5)
      return res.status(400).json({ success: false, message: "Too many attempts" });

    const match = await bcrypt.compare(otp, otpDoc.otpHash);
    if (!match) {
      otpDoc.attempts += 1;
      await otpDoc.save();
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    await otpDoc.deleteOne();
    const token = jwt.sign(
      { id: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "15m" }
    );
    res.json({ success: true, message: "OTP verified", token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Step 3: Reset Password
exports.resetPassword = async (req, res) => {
  try {
    const token = req.body?.token;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!token || !password)
      return res.status(400).json({ success: false, message: "Token and password required" });
    if (password.length < 8)
      return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
    if (Buffer.byteLength(password, "utf8") > 72)
      return res.status(400).json({ success: false, message: "Password must be 72 bytes or fewer." });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user)
      return res.status(404).json({ success: false, message: "User not found" });

    const hash = await bcrypt.hash(password, 10);
    user.password = hash;
    await user.save();

    res.json({ success: true, message: "Password reset successfully" });
  } catch (err) {
    console.error(err);
    if (err.name === "TokenExpiredError" || err.name === "JsonWebTokenError") {
      return res.status(400).json({ success: false, message: "Password reset session expired. Request a new code." });
    }
    res.status(500).json({ success: false, message: "Server error" });
  }
};
