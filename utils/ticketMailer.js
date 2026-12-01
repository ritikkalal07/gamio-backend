const nodemailer = require("nodemailer");
const PDFDocument = require("pdfkit");

function createTicketPdf(booking) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 40 });
    const chunks = [];
    document.on("data", (chunk) => chunks.push(chunk));
    document.on("error", reject);
    document.on("end", () => resolve(Buffer.concat(chunks)));

    document.fontSize(24).text("Gamio Booking Ticket", { align: "center" });
    document.moveDown();
    document.fontSize(13);
    document.text(`Booking reference: ${booking._id}`);
    document.text(`Name: ${booking.username}`);
    document.text(`Email: ${booking.email}`);
    document.text(`Venue: ${booking.venueId?.name || "Gamio venue"}`);
    document.text(`Date: ${booking.date}`);
    document.text(`Time: ${booking.time}`);
    document.text(`Players: ${booking.people || 1}`);
    document.text(`Amount paid: INR ${booking.price}`);
    document.moveDown();
    document.text("Your payment is confirmed. Please present this ticket at the venue.");
    document.end();
  });
}

async function sendBookingTicket(booking) {
  const { EMAIL_HOST, EMAIL_USER, EMAIL_PASS } = process.env;
  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) {
    throw new Error("SMTP settings are not configured.");
  }

  const transporter = nodemailer.createTransport({
    host: EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT || 587),
    secure: process.env.EMAIL_SECURE === "true",
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
  });

  try {
    return await transporter.sendMail({
      from: process.env.EMAIL_FROM || EMAIL_USER,
      to: booking.email,
      subject: `Gamio booking confirmed — ${booking.venueId?.name || "your venue"}`,
      text: `Your booking is confirmed for ${booking.date} at ${booking.time}. Your ticket is attached.`,
      attachments: [{
        filename: `gamio-ticket-${booking._id}.pdf`,
        content: await createTicketPdf(booking),
      }],
    });
  } finally {
    transporter.close();
  }
}

module.exports = { sendBookingTicket };
