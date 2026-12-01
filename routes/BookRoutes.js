const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Booking = require("../models/BookModel");
const Game = require("../models/Game");
const Slot = require("../models/Slot");
const User = require("../models/User");
const { protect, adminOnly } = require("../middleware/authMiddleware");

async function releaseSlot(booking) {
  await Slot.findOneAndUpdate(
    {
      venueId: booking.venueId,
      date: new Date(`${booking.date}T00:00:00.000Z`),
      startTime: booking.time,
    },
    { isBooked: false }
  );
}

router.post("/book", protect, async (req, res) => {
  let reservedSlot;
  try {
    const { venueId, date, time, people = 1 } = req.body;
    if (!venueId || !date || !time || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: "Venue, date and time are required." });
    }

    const bookingDate = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(bookingDate.getTime()) || bookingDate.toISOString().slice(0, 10) !== date) {
      return res.status(400).json({ success: false, message: "Booking date is invalid." });
    }
    if (!mongoose.isValidObjectId(venueId)) {
      return res.status(400).json({ success: false, message: "Venue is invalid." });
    }

    const playerCount = Number(people);
    if (!Number.isInteger(playerCount) || playerCount < 1) {
      return res.status(400).json({ success: false, message: "Player count must be at least one." });
    }

    const [game, user] = await Promise.all([
      Game.findById(venueId).select("players"),
      User.findById(req.user.id).select("name email"),
    ]);
    if (!game) return res.status(404).json({ success: false, message: "Venue not found." });
    if (!user) return res.status(401).json({ success: false, message: "Account not found. Please sign in again." });
    if (playerCount > game.players) {
      return res.status(400).json({ success: false, message: "Player count exceeds the venue capacity." });
    }

    reservedSlot = await Slot.findOneAndUpdate(
      { venueId, date: bookingDate, startTime: time, isBooked: false },
      { isBooked: true },
      { new: true }
    );
    if (!reservedSlot) {
      return res.status(409).json({ success: false, message: "This slot is unavailable. Choose another time." });
    }

    const booking = await Booking.create({
      username: user.name,
      email: user.email,
      venueId,
      date,
      time,
      people: playerCount,
      price: reservedSlot.price,
      status: "Pending",
    });

    return res.status(201).json({
      success: true,
      message: "Slot reserved. Complete payment to confirm your booking.",
      booking,
    });
  } catch (error) {
    if (reservedSlot) {
      try {
        await Slot.findByIdAndUpdate(reservedSlot._id, { isBooked: false });
      } catch (releaseError) {
        console.error("Failed to release slot after booking error:", releaseError);
      }
    }
    console.error("Booking reservation error:", error);
    return res.status(500).json({ success: false, message: "Server error while reserving the slot." });
  }
});

router.get("/", protect, async (req, res) => {
  try {
    const bookings = await Booking.find({ email: req.user.email })
      .populate("venueId")
      .sort({ date: -1 });
    return res.json({ success: true, bookings });
  } catch (error) {
    console.error("Fetch user bookings error:", error);
    return res.status(500).json({ success: false, message: "Error fetching bookings." });
  }
});

router.delete("/:id", protect, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.email !== req.user.email) {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }
    if (booking.paymentStatus === "Paid") {
      return res.status(409).json({
        success: false,
        message: "Paid bookings cannot be cancelled online. Contact support for assistance.",
      });
    }

    booking.status = "Cancelled";
    await booking.save();
    await releaseSlot(booking);
    return res.json({ success: true, message: "Booking cancelled.", booking });
  } catch (error) {
    console.error("Cancel booking error:", error);
    return res.status(500).json({ success: false, message: "Error cancelling booking." });
  }
});

router.put("/:id/cancel", protect, adminOnly, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.paymentStatus === "Paid") {
      return res.status(409).json({ success: false, message: "Refund the payment before cancelling this booking." });
    }

    booking.status = "Cancelled";
    await booking.save();
    await releaseSlot(booking);
    return res.json({ success: true, message: "Booking cancelled.", booking });
  } catch (error) {
    console.error("Admin cancel booking error:", error);
    return res.status(500).json({ success: false, message: "Error cancelling booking." });
  }
});

router.delete("/admin/:id", protect, adminOnly, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (["Paid", "Refunded"].includes(booking.paymentStatus)) {
      return res.status(409).json({ success: false, message: "Paid booking records cannot be deleted." });
    }

    await releaseSlot(booking);
    await booking.deleteOne();
    return res.json({ success: true, message: "Booking deleted." });
  } catch (error) {
    console.error("Admin delete booking error:", error);
    return res.status(500).json({ success: false, message: "Error deleting booking." });
  }
});

router.get("/all", protect, adminOnly, async (req, res) => {
  try {
    const bookings = await Booking.find().populate("venueId").sort({ date: -1 });
    return res.json({ success: true, bookings });
  } catch (error) {
    console.error("Fetch all bookings error:", error);
    return res.status(500).json({ success: false, message: "Error loading bookings." });
  }
});

const pendingBookingCleanup = setInterval(async () => {
  try {
    const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const expired = await Booking.find({ status: "Pending", createdAt: { $lt: cutoff } });
    for (const booking of expired) {
      booking.status = "Cancelled";
      await booking.save();
      await releaseSlot(booking);
    }
  } catch (error) {
    console.error("Expired pending booking cleanup error:", error);
  }
}, 5 * 60 * 1000);
pendingBookingCleanup.unref();

module.exports = router;
