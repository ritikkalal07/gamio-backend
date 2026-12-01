const PAYPAL_BASE_URL = (
  process.env.PAYPAL_API_BASE_URL || "https://api-m.sandbox.paypal.com"
).replace(/\/$/, "");

async function paypalRequest(path, { method = "GET", body } = {}) {
  const { PAYPAL_CLIENT_ID: clientId, PAYPAL_SECRET: clientSecret } = process.env;
  if (!clientId || !clientSecret) {
    throw new Error("PayPal server credentials are not configured.");
  }

  const tokenResponse = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!tokenResponse.ok) {
    throw new Error(`PayPal authentication failed (${tokenResponse.status}).`);
  }
  const { access_token: accessToken } = await tokenResponse.json();
  if (!accessToken) throw new Error("PayPal did not return an access token.");

  const response = await fetch(`${PAYPAL_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`PayPal request failed (${response.status}): ${data.message || "Unknown error"}`);
  }
  return data;
}

function toPayPalAmount(priceInRupees) {
  const rate = Number(process.env.PAYPAL_INR_TO_USD_RATE || 84);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("PAYPAL_INR_TO_USD_RATE must be a positive number.");
  }
  return (Number(priceInRupees) / rate).toFixed(2);
}

module.exports = { paypalRequest, toPayPalAmount };
