const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizedEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return EMAIL_PATTERN.test(email);
}

function validateSignupPayload(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = normalizedEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";

  if (!name || !email || !password) {
    return { error: "Name, email, and password are required." };
  }
  if (!isValidEmail(email)) {
    return { error: "Enter a valid email address." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return { error: "Password must be 72 bytes or fewer." };
  }

  return { name, email, password };
}

module.exports = { isValidEmail, normalizedEmail, validateSignupPayload };
