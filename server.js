require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const { protect, adminOnly } = require("./middleware/authMiddleware.js");

const authRoutes = require("./routes/authRoutes.js");
const bookRoutes = require("./routes/BookRoutes.js");
const gameRoutes = require("./routes/gameRoutes.js");
const slotRoutes = require("./routes/slots.js");
const contactRoutes = require("./routes/contact.js");
const paymentRoutes = require("./routes/paymentRoutes");
const { validateSignupPayload } = require("./utils/authValidation");

const User = require("./models/User.js");

const app = express();

// ----------------------------
// CORS (deployed frontend + localhost)
// ----------------------------
const allowedOrigins = [
  "http://localhost:3000",
  "https://gamio-app.vercel.app",
  ...(process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
];

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    databaseConnected: mongoose.connection.readyState === 1,
  });
});

app.post("/api/register", (req, res, next) => {
  const validation = validateSignupPayload(req.body);
  if (validation.error) {
    return res.status(400).json({ success: false, message: validation.error });
  }
  return next();
});

// ----------------------------
// MONGO DB CONNECTION
// ----------------------------
let connectionPromise = null;

async function connectToMongoDB() {
  if (mongoose.connection.readyState === 1) return;
  if (connectionPromise) return connectionPromise;

  connectionPromise = mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
  })
    .then(() => console.log("MongoDB Connected"))
    .catch((error) => {
      console.error("MongoDB Error:", error.message);
      throw error;
    })
    .finally(() => {
      connectionPromise = null;
    });

  return connectionPromise;
}

app.use(async (req, res, next) => {
  try {
    await connectToMongoDB();
    next();
  } catch (error) {
    res.status(503).json({
      success: false,
      message: "Database unavailable. Please try again shortly.",
    });
  }
});

// ----------------------------
// ROUTES
// ----------------------------
app.use("/api/games", gameRoutes);
app.use("/api/slots", slotRoutes);
app.use("/api/bookings", bookRoutes);
app.use("/api", authRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/payments", paymentRoutes);

// ----------------------------
// USER MANAGEMENT
// ----------------------------
app.get("/api/users", protect, adminOnly, async (req, res) => {
  try {
    res.json(await User.find().select("-password -otp -otpExpires"));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.put("/api/users/:id", protect, adminOnly, async (req, res) => {
  try {
    const updates = {};
    for (const field of ["name", "email", "isVerified"]) {
      if (Object.hasOwn(req.body, field)) updates[field] = req.body[field];
    }
    const user = await User.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).select("-password -otp -otpExpires");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

app.delete("/api/users/:id", protect, adminOnly, async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: "User deleted" });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// ----------------------------
// 404
// ----------------------------
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// ----------------------------
// START SERVER
// ----------------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

module.exports = app;
