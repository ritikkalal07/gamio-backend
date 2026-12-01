const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema(
  {
    username: { type: String, required: true },
    email: { type: String, required: true },

    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Game",
      required: true,
    },

    date: { type: String, required: true },
    time: { type: String, required: true },
    people: { type: Number, default: 1, min: 1 },
    price: { type: Number, required: true },

    paymentStatus: {
      type: String,
      enum: ["Pending", "Paid", "Failed", "Refunded"],
      default: "Pending",
    },

    transactionId: { type: String, default: null },
    paypalOrderId: { type: String, default: null },
    amountPaid: { type: Number, default: null },
    paymentDate: { type: Date, default: null },
    ticketEmailSent: { type: Boolean, default: false },

    status: {
      type: String,
      enum: ["Pending", "Confirmed", "Cancelled"],
      default: "Confirmed",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Booking", bookingSchema);


// const mongoose = require("mongoose");

// const bookingSchema = new mongoose.Schema(
//   {
//     username: { type: String, required: true }, 
//     email: { type: String, required: true },
//     venue: { type: mongoose.Schema.Types.ObjectId, ref: "Game", required: true },
//     date: { type: Date, required: true },
//     time: { type: String, required: true },
//     location: { type: String, required: true },
//     people: { type: Number, default: 1 },
//     price: { type: Number, required: true },
//     status: {
//       type: String,
//       enum: ["Confirmed", "Cancelled"],
//       default: "Confirmed",
//     },
//   },
//   { timestamps: true }
// );

// module.exports = mongoose.model("Booking", bookingSchema);
