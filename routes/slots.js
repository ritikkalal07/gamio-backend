const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Slot = require("../models/Slot");
const Game = require("../models/Game");
const { protect, adminOnly } = require("../middleware/authMiddleware");

function parseCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function isValidTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/* 
   ADMIN → CREATE SLOTS  
   POST /api/slots/admin
 */
router.post("/admin", protect, adminOnly, async (req, res) => {
  try {
    const {
      venueId,
      startDate,
      days = 1,
      openTime,
      closeTime,
      slotDurationMinutes = 60,
      price = 300,
    } = req.body;

    if (!venueId || !startDate || !openTime || !closeTime) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields.",
      });
    }

    const start = parseCalendarDate(startDate);
    const duration = Number(slotDurationMinutes);
    const dayCount = Number(days);
    const slotPrice = Number(price);
    if (
      !mongoose.isObjectIdOrHexString(venueId)
      || !start
      || !isValidTime(openTime)
      || !isValidTime(closeTime)
      || !Number.isInteger(duration)
      || duration <= 0
      || !Number.isInteger(dayCount)
      || dayCount < 1
      || dayCount > 30
      || !Number.isFinite(slotPrice)
      || slotPrice < 0
      || closeTime <= openTime
    ) {
      return res.status(400).json({ success: false, message: "Invalid slot schedule." });
    }

    const game = await Game.findById(venueId);
    if (!game) {
      return res.status(404).json({
        success: false,
        message: "Game/Venue not found",
      });
    }

    const gameLocation = game.place;
    const created = [];

    function addMinutes(timeStr, minutes) {
      const [hh, mm] = timeStr.split(":").map(Number);
      const date = new Date(2000, 0, 1, hh, mm);
      date.setMinutes(date.getMinutes() + Number(minutes));
      return date.toTimeString().slice(0, 5);
    }

    for (let d = 0; d < dayCount; d++) {
      const curr = new Date(start);
      curr.setUTCDate(start.getUTCDate() + d);

      const dateObj = new Date(curr.toISOString().split("T")[0]);

      let cursor = openTime;

      while (true) {
        const endTime = addMinutes(cursor, duration);

        if (!endTime || endTime <= cursor) break;
        if (endTime > closeTime) break;

        const exists = await Slot.findOne({
          venueId,
          date: dateObj,
          startTime: cursor,
          location: gameLocation,
        });

        if (!exists) {
          const slotDoc = new Slot({
            venueId,
            date: dateObj,
            startTime: cursor,
            slotDurationMinutes: duration,
            price: slotPrice,
            location: gameLocation,
            isBooked: false,
          });

          await slotDoc.save();
          created.push(slotDoc);
        }

        cursor = endTime;
      }
    }

    res.status(201).json({
      success: true,
      created: created.length,
      slots: created,
    });
  } catch (err) {
    console.error("❌ Slot creation error:", err);
    res.status(500).json({
      success: false,
      message: "Slot generation failed",
      error: err.message,
    });
  }
});

/* 
   ADMIN → GET ALL SLOTS FOR VENUE
 */
router.get("/admin", protect, adminOnly, async (req, res) => {
  try {
    const filter = req.query.venueId ? { venueId: req.query.venueId } : {};
    const slots = await Slot.find(filter)
      .populate("venueId", "name place")
      .sort({ date: 1, startTime: 1 });
    res.json({ success: true, slots });
  } catch (err) {
    console.error("Fetch admin slots error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch slots" });
  }
});

router.get("/admin/:venueId", protect, adminOnly, async (req, res) => {
  try {
    const { venueId } = req.params;

    const slots = await Slot.find(
      venueId ? { venueId } : {}
    ).sort({ date: 1, startTime: 1 });

    res.json({ success: true, slots });
  } catch (err) {
    console.error("❌ Fetch admin slots error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch slots" });
  }
});

/* 
   ADMIN → DELETE SLOT
 */
router.delete("/admin/:id", protect, adminOnly, async (req, res) => {
  try {
    const slot = await Slot.findById(req.params.id);

    if (!slot)
      return res
        .status(404)
        .json({ success: false, message: "Slot not found" });

    if (slot.isBooked)
      return res.status(400).json({
        success: false,
        message: "Cannot delete a booked slot",
      });

    await Slot.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: "Slot deleted successfully" });
  } catch (err) {
    console.error("❌ Delete slot error:", err);
    res.status(500).json({ success: false, message: "Failed to delete slot" });
  }
});

/* 
   FRONTEND → GET SLOTS FOR A VENUE + DATE
   THIS ROUTE WAS MOVED TO BOTTOM (FIX)
 */
router.get("/:venueId", async (req, res) => {
  try {
    const { venueId } = req.params;
    let { date, location } = req.query;

    if (!date) {
      return res.status(400).json({
        success: false,
        message: "Date is required",
      });
    }

    if (!mongoose.isObjectIdOrHexString(venueId)) {
      return res.status(400).json({ success: false, message: "Venue id is invalid." });
    }

    const startOfDay = parseCalendarDate(date);
    if (!startOfDay) {
      return res.status(400).json({ success: false, message: "Booking date is invalid." });
    }

    if (location !== undefined && typeof location !== "string") {
      return res.status(400).json({ success: false, message: "Location is invalid." });
    }
    if (location) location = location.trim();

    const endOfDay = new Date(startOfDay);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const filter = {
      venueId,
      date: { $gte: startOfDay, $lte: endOfDay },
    };

    if (location) filter.location = location;

    const slots = await Slot.find(filter).sort({ startTime: 1 });

    res.json({ success: true, slots });
  } catch (err) {
    console.error("❌ Fetch slots error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

module.exports = router;
