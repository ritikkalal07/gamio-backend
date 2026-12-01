# Gamio backend

Express and MongoDB API for the Gamio frontend. Use Node.js 18.

## Local development

1. Copy `.env.example` to `.env`.
2. Configure `MONGO_URI`, a long random `JWT_SECRET`, SMTP credentials, and PayPal
   Sandbox credentials. `FRONTEND_URL` should be the local frontend origin.
3. Run `npm ci` and then `npm start`.
4. Check `http://localhost:5000/health`.

Do not commit `.env` or use live payment credentials for local testing.

## Render deployment

1. Connect this repository to Render and deploy its `render.yaml` blueprint.
2. Configure the blueprint's unsynced variables in the Render dashboard:
   `FRONTEND_URL`, `MONGO_URI`, `JWT_SECRET`, SMTP credentials, and PayPal server
   credentials.
3. For production PayPal payments, use matching live credentials and set
   `PAYPAL_API_BASE_URL=https://api-m.paypal.com`. The default API endpoint is Sandbox.
4. Keep Render's automatic deploy enabled for the intended branch. Validate `/health`,
   authentication, a Sandbox booking/payment, and ticket email before enabling live
   payments.
5. To grant admin access, register and verify the account first, then set only its
   `user_type` field to `admin` through a trusted MongoDB administration tool. Sign out
   and back in so the account receives a new admin JWT. Public signup cannot grant
   admin privileges.

The frontend must use the Render service origin as `REACT_APP_API_URL` and a matching
PayPal client ID as `REACT_APP_PAYPAL_CLIENT_ID`.
