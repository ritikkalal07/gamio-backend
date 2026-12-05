# Gamio Backend

**Repository owner: Ritik Kalal**

Gamio Backend is a REST API for sports venue discovery, time-slot booking, account
verification, and PayPal checkout. It is built with Node.js, Express, and MongoDB
using Mongoose. The frontend is maintained separately.

- **Production API:** [gamio-backend-js6q.onrender.com](https://gamio-backend-js6q.onrender.com)
- **Health check:** [gamio-backend-js6q.onrender.com/health](https://gamio-backend-js6q.onrender.com/health)
- **Frontend repository:** [ritikkalal07/gamio-app](https://github.com/ritikkalal07/gamio-app)

## Technology and module structure

- **Runtime:** Node.js 18
- **API:** Express 5
- **Database:** MongoDB with Mongoose models
- **Authentication:** JWT bearer tokens, password hashing, and email OTP verification
- **Payments:** PayPal Orders API
- **Tests:** Node's built-in test runner

The codebase uses CommonJS (`require` and `module.exports`). Its structure is a
lightweight layered design: route modules define HTTP endpoints, controllers hold
reusable request handlers where separated, models define MongoDB documents,
middleware handles authentication and authorization, and utilities handle shared
validation, imports, email, payments, and ticket generation. Some booking, slot,
and payment handlers currently live in their route modules.

```text
config/        Database configuration
controllers/   Authentication and game request handlers
middleware/    JWT authentication and admin authorization
models/        Mongoose schemas
routes/        API route modules
utils/         Validation, payment, email, ticket, and import helpers
validations/   Request validation schemas
test/          Node.js tests
server.js      Express app, middleware, route mounting, and health endpoint
```

## Run locally

1. Install Node.js 18 and MongoDB, or use a MongoDB connection string.
2. Copy `.env.example` to `.env`.
3. Set the required values listed under [Environment variables](#environment-variables).
   Use PayPal Sandbox credentials for local testing.
4. Install the exact dependencies from the lockfile and start the API:

   ```sh
   npm ci
   npm start
   ```

5. Check `http://localhost:5000/health`.

The server listens on `PORT`, defaulting to `5000`. Tests run with:

```sh
npm test
```

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret used to sign and verify login tokens; use a long, unique random value |
| `FRONTEND_URL` | Yes for deployment | Allowed frontend origin(s); separate multiple origins with commas |
| `EMAIL_HOST` | For email features | SMTP server hostname |
| `EMAIL_PORT` | For email features | SMTP port; defaults to `587` |
| `EMAIL_USER` | For email features | SMTP username |
| `EMAIL_PASS` | For email features | SMTP password |
| `EMAIL_FROM` | No | Sender address; defaults to the SMTP account |
| `EMAIL_SECURE` | No | Set to `true` for SMTP TLS on port `465`; otherwise defaults to `false` |
| `OTP_EXPIRE_MINUTES` | No | OTP validity period in minutes; defaults to `5` |
| `PAYPAL_CLIENT_ID` | For payments | PayPal application client ID |
| `PAYPAL_SECRET` | For payments | PayPal application secret |
| `PAYPAL_API_BASE_URL` | No | PayPal API base URL; defaults to Sandbox (`https://api-m.sandbox.paypal.com`) |
| `PAYPAL_INR_TO_USD_RATE` | No | INR-to-USD conversion rate used for PayPal amounts; defaults to `84` |
| `PORT` | No | HTTP port; defaults to `5000` |

Never commit `.env` files or put production credentials in `.env.example`. The
repository ignores `.env` and `node_modules/`; Render installs dependencies with
`npm ci`. If a real credential was ever committed, removing the file from the
current version does not remove it from Git history—rotate that credential.

## API overview

All endpoints are mounted under `/api`, except `/health`. Protected endpoints require
`Authorization: Bearer <JWT>`. Admin endpoints additionally require an account with
the `admin` role.

| Area | Endpoint(s) | Access |
| --- | --- | --- |
| Health | `GET /health` | Public |
| Account | `POST /register`, `/verify-otp`, `/login`, `/resend-signup-otp`, `/resend-otp`, `/forgot-password`, `/verify-forgot-otp`, `/reset-password` | Public |
| Games / venues | `GET /games`, `GET /games/:id` | Public |
| Games / venues | `POST /games`, `PUT /games/:id`, `DELETE /games/:id`, `POST /games/bulk-upload` | Admin |
| Slots | `GET /slots/:venueId?date=YYYY-MM-DD` | Public |
| Slots | `POST /slots/admin`, `GET /slots/admin`, `GET /slots/admin/:venueId`, `DELETE /slots/admin/:id` | Admin |
| Bookings | `POST /bookings/book`, `GET /bookings`, `DELETE /bookings/:id` | Signed-in user |
| Bookings | `GET /bookings/all`, `PUT /bookings/:id/cancel`, `DELETE /bookings/admin/:id` | Admin |
| Payments | `POST /payments/create-order`, `POST /payments/capture-order` | Signed-in user |
| Payments | `POST /payments/refund` | Admin |
| Contact | `POST /contact` | Public |
| Contact | `GET /contact` | Admin |
| User administration | `GET /users`, `PUT /users/:id`, `DELETE /users/:id` | Admin |

The venue catalogue is stored in the `Game` model and referenced by bookings and
slots as `venueId`. The bulk-upload endpoint accepts CSV and Excel files.

## Deployment on Render

The repository includes a Render Blueprint in [`render.yaml`](./render.yaml).

1. Import this repository into Render and deploy the Blueprint.
2. Set the unsynced environment variables in the Render dashboard. Configure
   `FRONTEND_URL`, MongoDB, JWT, SMTP, and PayPal values there—not in the repository.
3. Keep the PayPal API URL on Sandbox while testing. For live payments, configure
   matching live PayPal credentials and set `PAYPAL_API_BASE_URL` to
   `https://api-m.paypal.com`.
4. Keep automatic deployment enabled for the branch you intend to deploy.
5. Verify `/health`, account verification and login, booking, Sandbox payment, and
   ticket email before enabling live payments.

The Blueprint uses `npm ci`, starts the service with `npm start`, and checks
`/health`. Configure the separately hosted frontend with the deployed API origin as
`REACT_APP_API_URL` and its matching PayPal client ID as
`REACT_APP_PAYPAL_CLIENT_ID`.

To grant administrator access, register and verify the account, then update only
its `user_type` field to `admin` using a trusted MongoDB administration tool. Sign
out and back in to receive a token with the updated role. Public registration does
not grant administrator access.
