import User from "../models/user.model.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Error type for expected authentication failures. Anything else is treated
 * as an internal error so database details are never leaked to clients.
 */
export class AuthError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}

export const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

export const signupService = async ({ name, email, password }) => {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanEmail = normalizeEmail(email);

  if (cleanName.length < 2) {
    throw new AuthError("Name must be at least 2 characters long");
  }

  if (!EMAIL_PATTERN.test(cleanEmail)) {
    throw new AuthError("Please provide a valid email address");
  }

  if (typeof password !== "string" || password.length < 6) {
    throw new AuthError("Password must be at least 6 characters long");
  }

  const existingUser = await User.findOne({ email: cleanEmail });

  if (existingUser) {
    throw new AuthError("An account with this email already exists", 409);
  }

  try {
    return await User.create({
      name: cleanName,
      email: cleanEmail,
      password,
    });
  } catch (error) {
    // Handles the race where two signups arrive at the same time.
    if (error?.code === 11000) {
      throw new AuthError("An account with this email already exists", 409);
    }
    throw error;
  }
};

export const loginService = async ({ email, password }) => {
  const cleanEmail = normalizeEmail(email);

  if (!cleanEmail || typeof password !== "string" || !password) {
    throw new AuthError("Invalid email or password", 401);
  }

  // Include password because it is select: false
  const user = await User.findOne({ email: cleanEmail }).select("+password");

  if (!user) {
    throw new AuthError("Invalid email or password", 401);
  }

  const isMatch = await user.comparePassword(password);

  if (!isMatch) {
    throw new AuthError("Invalid email or password", 401);
  }

  return user;
};
