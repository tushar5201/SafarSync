import "dotenv/config";

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import authRoutes from "./routes/auth.routes.js";
import tripRoutes from "./routes/trip.routes.js";

const app = express();

app.disable("x-powered-by");

// ============================================================
// CORS
// ============================================================

const defaultAllowedOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const configuredOrigins = [
  process.env.FRONTEND_URL,
  process.env.CLIENT_URL,
  process.env.CORS_ORIGIN,
]
  .filter(Boolean)
  .flatMap((origin) => origin.split(","))
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...defaultAllowedOrigins,
  ...configuredOrigins,
]);

// Render/Vercel sit behind a single proxy in production. Do not trust
// forwarded headers in local development, where there is no proxy.
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);

// ============================================================
// SECURITY & PARSING
// ============================================================

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked request from origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// ============================================================
// RATE LIMITING
// ============================================================

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
  },
});

const planLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many trip requests. Please wait a minute and try again.",
  },
});

// ============================================================
// ROUTES
// ============================================================

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/trips/plan", planLimiter);
app.use("/api/trips", tripRoutes);

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "SafarSync Backend is running 🚀",
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

// ============================================================
// 404 + ERROR HANDLING
// ============================================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Express recognises an error handler by its four arguments.
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Request body must be valid JSON.",
    });
  }

  if (typeof error?.message === "string" && error.message.startsWith("CORS blocked")) {
    return res.status(403).json({
      success: false,
      message: "This origin is not allowed to access the API.",
    });
  }

  console.error("❌ Unhandled error:", error?.message || error);

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
});

export default app;
