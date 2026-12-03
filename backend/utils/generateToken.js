import jwt from "jsonwebtoken";

const parseBoolean = (value, fallback) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(
    String(value).trim().toLowerCase()
  );
};

export const getAuthCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const secure = parseBoolean(process.env.COOKIE_SECURE, isProduction);

  const requestedSameSite = String(
    process.env.COOKIE_SAME_SITE || ""
  ).toLowerCase();
  const sameSite = ["lax", "strict", "none"].includes(requestedSameSite)
    ? requestedSameSite
    : secure
    ? "none"
    : "lax";

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
  };
};

const generateToken = (res, userId) => {
  const token = jwt.sign(
    { id: userId.toString() },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );

  res.cookie("token", token, {
    ...getAuthCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
};

export default generateToken;
