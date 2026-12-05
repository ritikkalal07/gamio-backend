# Gamio Backend

Gamio Backend provides the REST API for the Gamio sports venue booking platform. It supports account verification, venue and slot management, bookings, PayPal payments, and ticket email delivery.

- **Production API:** https://gamio-backend-js6q.onrender.com
- **Health check:** https://gamio-backend-js6q.onrender.com/health
- **Frontend:** https://gamio-app.vercel.app
- **Frontend repository:** https://github.com/ritikkalal07/gamio-app

## Features

- Account registration, OTP verification, login, and password recovery
- JWT-protected routes and admin authorization
- Venue catalogue and CSV/Excel imports
- Slot creation, availability, and booking management
- Server-side PayPal order creation, capture, and refunds
- PDF ticket generation and email delivery
- Health endpoint for service and database status

## Technology

- Node.js 18 and Express 5
- MongoDB with Mongoose
- CommonJS modules
- JWT authentication and bcrypt password hashing
- PayPal Orders and Payments APIs
- SMTP email and PDFKit ticket generation
- Node.js built-in test runner

## Project structure

```text
config/        Database configuration
controllers/   Authentication and game request handlers
middleware/    Authentication and admin authorization
models/        Mongoose schemas
routes/        API route modules
utils/         Validation, imports, payments, email, and tickets
validations/   Request validation schemas
test/          Automated tests
server.js      Express app, middleware, routes, and health endpoint
```

The backend uses a lightweight layered structure. Routes define HTTP endpoints; reusable handlers are separated into controllers where applicable. Some booking, slot, and payment logic remains in route modules.

## Run locally

Requirements: Node.js 18 and access to a MongoDB database.

1. Copy `.env.example` to `.env`.
2. Configure the environment variables below. Use PayPal Sandbox credentials for development.
3. Install dependencies and start the API:

   ```bash
   npm ci
   npm start
   ```

4. Check `http://localhost:5000/health`.

Run the backend tests:

```bash
npm test
```

## Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port; defaults to `5000` |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Unique secret used to sign and verify JWTs |
| `FRONTEND_URL` | Allowed frontend origin; multiple origins can be comma-separated |
| `EMAIL_HOST` | SMTP server hostname |
| `EMAIL_PORT` | SMTP port; defaults to `587` |
| `EMAIL_USER` | SMTP username |
| `EMAIL_PASS` | SMTP password |
| `EMAIL_FROM` | Optional sender address |
| `EMAIL_SECURE` | Set to `true` when using SMTP TLS, typically on port `465` |
| `OTP_EXPIRE_MINUTES` | OTP validity period; defaults to `5` |
| `PAYPAL_CLIENT_ID` | PayPal application client ID |
| `PAYPAL_SECRET` | PayPal application secret |
| `PAYPAL_API_BASE_URL` | PayPal API URL; defaults to Sandbox |
| `PAYPAL_INR_TO_USD_RATE` | INR-to-USD conversion rate; defaults to `84` |

Never commit `.env` files or production credentials. If a secret was ever committed, rotate it; deleting the file from the latest version does not remove it from Git history.

## API overview

All API routes use the `/api` prefix. Protected routes require:

```http
Authorization: Bearer <JWT>
```

| Area | Endpoint | Access |
| --- | --- | --- |
| Health | `GET /health` | Public |
| Accounts | `POST /api/register`, `/api/verify-otp`, `/api/login` | Public |
| Account recovery | `POST /api/resend-signup-otp`, `/api/resend-otp`, `/api/forgot-password`, `/api/verify-forgot-otp`, `/api/reset-password` | Public |
| Venues | `GET /api/games`, `GET /api/games/:id` | Public |
| Venue management | `POST /api/games`, `PUT /api/games/:id`, `DELETE /api/games/:id`, `POST /api/games/bulk-upload` | Admin |
| Slot availability | `GET /api/slots/:venueId?date=YYYY-MM-DD` | Public |
| Slot management | `POST /api/slots/admin`, `GET /api/slots/admin`, `GET /api/slots/admin/:venueId`, `DELETE /api/slots/admin/:id` | Admin |
| Bookings | `POST /api/bookings/book`, `GET /api/bookings`, `DELETE /api/bookings/:id` | Signed-in user |
| Booking administration | `GET /api/bookings/all`, `PUT /api/bookings/:id/cancel`, `DELETE /api/bookings/admin/:id` | Admin |
| Payments | `POST /api/payments/create-order`, `POST /api/payments/capture-order` | Signed-in user |
| Refunds | `POST /api/payments/refund` | Admin |
| Contact | `POST /api/contact` | Public |
| Contact administration | `GET /api/contact` | Admin |
| User administration | `GET /api/users`, `PUT /api/users/:id`, `DELETE /api/users/:id` | Admin |

The venue catalogue is stored in the `Game` model. Bookings and slots refer to a venue using `venueId`.

## Deploy on Render

The repository includes a Render Blueprint in [`render.yaml`](./render.yaml).

1. Connect the backend repository to Render and deploy the Blueprint.
2. Set database, JWT, email, and PayPal values in the Render environment settings.
3. Set `FRONTEND_URL` to the deployed frontend origin.
4. Keep PayPal on Sandbox while testing. For live payments, use matching live credentials and set `PAYPAL_API_BASE_URL=https://api-m.paypal.com`.
5. Verify health, authentication, venue availability, booking, payment, and ticket email before enabling live payments.

The Blueprint installs with `npm ci`, starts with `npm start`, and uses `/health` as its health check. Configure the frontend with the deployed API origin as `REACT_APP_API_URL` and its matching PayPal client ID as `REACT_APP_PAYPAL_CLIENT_ID`.

## Administration

Public registration does not grant admin access. To grant administrator access, register and verify the account, then set its `user_type` to `admin` using a trusted MongoDB administration tool. Sign out and back in so the account receives a token containing the updated role.
