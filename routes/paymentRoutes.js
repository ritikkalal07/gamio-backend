const express = require("express");
const router = express.Router();
const Booking = require("../models/BookModel");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { paypalRequest, toPayPalAmount } = require("../utils/paypal");
const { sendBookingTicket } = require("../utils/ticketMailer");

async function sendTicketIfNeeded(booking) {
  if (booking.ticketEmailSent) return true;
  try {
    const ticketBooking = await Booking.findById(booking._id).populate("venueId");
    if (!ticketBooking) throw new Error("Booking not found while preparing ticket email.");
    await sendBookingTicket(ticketBooking);
    booking.ticketEmailSent = true;
    await booking.save();
    return true;
  } catch (error) {
    console.error("Payment confirmed but ticket email failed:", error);
    return false;
  }
}

async function getOwnedBooking(bookingId, email) {
  const booking = await Booking.findById(bookingId);
  if (!booking) return { error: { status: 404, message: "Booking not found." } };
  if (booking.email !== email) return { error: { status: 403, message: "Not authorized." } };
  return { booking };
}

router.post("/create-order", protect, async (req, res) => {
  try {
    const { booking, error } = await getOwnedBooking(req.body.bookingId, req.user.email);
    if (error) return res.status(error.status).json({ success: false, message: error.message });
    if (booking.status !== "Pending") {
      return res.status(409).json({ success: false, message: "This booking is not awaiting payment." });
    }

    const order = await paypalRequest("/v2/checkout/orders", {
      method: "POST",
      body: {
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: String(booking._id),
          description: `Gamio booking ${booking._id}`,
          amount: { currency_code: "USD", value: toPayPalAmount(booking.price) },
        }],
      },
    });
    if (!order.id) throw new Error("PayPal did not return an order ID.");

    booking.paypalOrderId = order.id;
    await booking.save();
    return res.status(201).json({ success: true, id: order.id });
  } catch (error) {
    console.error("PayPal order creation error:", error);
    return res.status(502).json({ success: false, message: "Could not start PayPal checkout." });
  }
});

router.post("/capture-order", protect, async (req, res) => {
  try {
    const { booking, error } = await getOwnedBooking(req.body.bookingId, req.user.email);
    if (error) return res.status(error.status).json({ success: false, message: error.message });
    const { orderId } = req.body;
    if (!orderId || booking.paypalOrderId !== orderId) {
      return res.status(400).json({ success: false, message: "PayPal order does not match this booking." });
    }
    if (booking.status === "Cancelled") {
      return res.status(409).json({ success: false, message: "Cancelled bookings cannot be paid." });
    }
    if (booking.paymentStatus === "Paid") {
      const emailSent = await sendTicketIfNeeded(booking);
      return res.json({
        success: true,
        booking,
        emailSent,
        message: emailSent
          ? "Payment is already confirmed."
          : "Payment is confirmed, but the ticket email could not be sent. Contact support.",
      });
    }

    const order = await paypalRequest(
      `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
      { method: "POST", body: {} }
    );
    const purchaseUnit = order.purchase_units?.find(
      (unit) => unit.reference_id === String(booking._id)
    );
    const capture = purchaseUnit?.payments?.captures?.[0];
    const expectedAmount = toPayPalAmount(booking.price);
    if (
      order.status !== "COMPLETED"
      || !capture
      || capture.status !== "COMPLETED"
      || capture.amount?.currency_code !== "USD"
      || Number(capture.amount.value).toFixed(2) !== expectedAmount
    ) {
      return res.status(402).json({ success: false, message: "PayPal payment could not be verified." });
    }

    booking.paymentStatus = "Paid";
    booking.status = "Confirmed";
    booking.transactionId = capture.id;
    booking.amountPaid = booking.price;
    booking.paymentDate = new Date();
    await booking.save();

    const emailSent = await sendTicketIfNeeded(booking);

    return res.json({
      success: true,
      booking,
      emailSent,
      message: emailSent
        ? "Payment confirmed and ticket emailed."
        : "Payment confirmed, but the ticket email could not be sent. Contact support.",
    });
  } catch (error) {
    console.error("PayPal capture error:", error);
    return res.status(502).json({ success: false, message: "Could not confirm PayPal payment." });
  }
});

router.post("/refund", protect, adminOnly, async (req, res) => {
  try {
    const booking = await Booking.findById(req.body.bookingId);
    if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
    if (booking.paymentStatus !== "Paid" || !booking.transactionId) {
      return res.status(409).json({ success: false, message: "Only paid bookings can be refunded." });
    }

    const refund = await paypalRequest(
      `/v2/payments/captures/${encodeURIComponent(booking.transactionId)}/refund`,
      { method: "POST", body: {} }
    );
    if (refund.status !== "COMPLETED") {
      return res.status(502).json({ success: false, message: "PayPal did not confirm the refund." });
    }

    booking.paymentStatus = "Refunded";
    booking.paymentDate = new Date();
    await booking.save();
    return res.json({ success: true, booking, refund });
  } catch (error) {
    console.error("PayPal refund error:", error);
    return res.status(502).json({ success: false, message: "PayPal refund failed." });
  }
});

module.exports = router;
