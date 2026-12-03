import "dotenv/config";

import mongoose from "mongoose";

import app from "./app.js";
import connectDB from "./config/db.js";

// ============================================================
// STARTUP VALIDATION
// ============================================================

const missingEnvVars = [];

if (!process.env.MONGO_DB_URI && !process.env.MONGO_URI) {
  missingEnvVars.push("MONGO_DB_URI");
}

if (!process.env.JWT_SECRET) {
  missingEnvVars.push("JWT_SECRET");
}

if (missingEnvVars.length > 0) {
  console.error(
    `❌ Missing required environment variables: ${missingEnvVars.join(", ")}`
  );
  console.error("   Copy backend/.env.example to backend/.env and fill it in.");
  process.exit(1);
}

if (!process.env.AI_SERVICE_TOKEN) {
  console.warn(
    "⚠️  AI_SERVICE_TOKEN is not set. The backend will call the AI service without a token."
  );
}

const PORT = Number.parseInt(process.env.PORT, 10) || 5000;

// ============================================================
// SERVER
// ============================================================

async function start() {
  await connectDB();

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Backend Server running on http://localhost:${PORT}`);
  });

  server.on("error", (error) => {
    console.error("❌ HTTP server error:", error.message);
    process.exit(1);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);

    server.close(async () => {
      try {
        await mongoose.connection.close();
        console.log("✅ MongoDB connection closed.");
        process.exit(0);
      } catch (error) {
        console.error("❌ Error while closing MongoDB:", error.message);
        process.exit(1);
      }
    });

    // Force-exit if connections hang for more than 10 seconds.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  process.on("unhandledRejection", (reason) => {
    console.error("❌ Unhandled promise rejection:", reason);
  });

  process.on("uncaughtException", (error) => {
    console.error("❌ Uncaught exception:", error);
    shutdown("uncaughtException");
  });
}

start().catch((error) => {
  console.error("❌ Failed to start server:", error.message);
  process.exit(1);
});
