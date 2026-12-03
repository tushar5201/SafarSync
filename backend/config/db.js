import mongoose from "mongoose";

const connectDB = async () => {
  const mongoUri = process.env.MONGO_DB_URI || process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGO_DB_URI is not configured");
  }

  mongoose.set("strictQuery", true);

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10_000,
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error("❌ MongoDB Connection Failed:", error.message);
    throw error;
  }
};

export default connectDB;
