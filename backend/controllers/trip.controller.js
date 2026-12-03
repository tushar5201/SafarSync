import { randomUUID } from "node:crypto";

import axios from "axios";
import mongoose from "mongoose";

import Trip from "../models/trip.model.js";

const SERP_BASE = "https://serpapi.com/search.json";

const MAX_PROMPT_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 20;
const THREAD_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

const aiClient = axios.create();

const getAiServiceUrl = () =>
  (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(/\/+$/, "");

const getAiServiceTimeout = () => {
  const parsed = Number.parseInt(process.env.AI_SERVICE_TIMEOUT_MS, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 180_000;
};

const buildAiHeaders = () => {
  const headers = { "Content-Type": "application/json" };
  if (process.env.AI_SERVICE_TOKEN) {
    headers["X-Service-Token"] = process.env.AI_SERVICE_TOKEN;
  }
  return headers;
};

const createThreadId = (userId) =>
  `${userId}_trip_${Date.now()}_${randomUUID().slice(0, 8)}`;

const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

// ============================================================
// PLAN TRIP REQUEST
// ============================================================
export const planTrip = async (req, res) => {
  let trip = null;

  try {
    const { prompt, threadId: providedThreadId, history: frontendHistory } = req.body || {};

    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({
        success: false,
        message: "Prompt is required",
      });
    }

    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length > MAX_PROMPT_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Prompt must be ${MAX_PROMPT_LENGTH} characters or fewer`,
      });
    }

    if (
      providedThreadId !== undefined &&
      providedThreadId !== null &&
      (typeof providedThreadId !== "string" ||
        !THREAD_ID_PATTERN.test(providedThreadId))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid threadId",
      });
    }

    const userId = req.user._id;
    const threadId = providedThreadId || createThreadId(userId);

    trip = await Trip.findOne({ userId, threadId });

    if (!trip) {
      trip = new Trip({
        userId,
        threadId,
        promptHistory: [cleanPrompt],
        status: "clarification_needed",
      });
    } else if (trip.promptHistory[trip.promptHistory.length - 1] !== cleanPrompt) {
      // Avoid duplicating a prompt when the client retries the same request.
      trip.promptHistory.push(cleanPrompt);
    }

    // Persist the user's turn before calling the AI service so a crash or
    // timeout never loses the conversation.
    await trip.save();

    // Build conversation history from frontend (includes assistant messages)
    // so follow-up answers like "Mumbai" have context about which field they're for.
    let history = [];
    if (Array.isArray(frontendHistory) && frontendHistory.length > 0) {
      history = frontendHistory
        .slice(-MAX_HISTORY_MESSAGES)
        .map((h) => ({
          role: h.role || "user",
          content: h.content || "",
        }));
    } else {
      history = trip.promptHistory
        .slice(0, -1)
        .slice(-MAX_HISTORY_MESSAGES)
        .map((content) => ({ role: "user", content }));

      // Include the last assistant question so follow-ups like "yes, increase it"
      // are understandable to the planner.
      if (
        history.length > 0 &&
        trip.status === "clarification_needed" &&
        trip.clarification?.question
      ) {
        history.push({
          role: "assistant",
          content: trip.clarification.question,
        });
      }
    }

    console.log(
      `📡 Forwarding turn ${trip.promptHistory.length} to AI Service [threadId: ${threadId}]`
    );

    const aiResponse = await aiClient.post(
      `${getAiServiceUrl()}/planner/plan-trip`,
      {
        prompt: cleanPrompt,
        history,
        thread_id: `${userId}:${threadId}`,
      },
      {
        timeout: getAiServiceTimeout(),
        headers: buildAiHeaders(),
      }
    );

    const aiData = aiResponse.data || {};

    if (aiData.status === "clarification_needed") {
      trip.status = "clarification_needed";
      trip.clarification = {
        missing_fields: aiData.clarification?.missing_fields || [],
        question:
          aiData.clarification?.question ||
          "Please provide a few more details for your trip.",
        questions: aiData.clarification?.questions || [],
        structured_questions: aiData.clarification?.structured_questions || [],
      };
      // Keep any previously completed plan; a clarification turn should not
      // destroy data the user may still want to revisit.
      trip.lastError = null;
      await trip.save();

      return res.status(200).json({
        success: true,
        status: "clarification_needed",
        threadId,
        tripId: trip._id,
        clarification: trip.clarification,
      });
    }

    if (aiData.status === "completed") {
      if (!aiData.final_plan || typeof aiData.final_plan !== "object") {
        throw new Error("AI service returned an empty final plan");
      }

      trip.status = "completed";
      trip.clarification = {
        missing_fields: [],
        question: null,
      };
      trip.finalPlan = aiData.final_plan;
      trip.lastError = null;
      await trip.save();

      return res.status(200).json({
        success: true,
        status: "completed",
        threadId,
        trip,
      });
    }

    trip.status = "error";
    trip.lastError = "AI service returned an unknown status";
    await trip.save();

    return res.status(502).json({
      success: false,
      message: "The AI service returned an unexpected response. Please try again.",
    });
  } catch (error) {
    const aiError = error?.response?.data;
    const status = error?.response?.status;

    console.error(
      "❌ Error in planTrip controller:",
      aiError?.detail || aiError?.message || error.message
    );

    if (trip) {
      try {
        trip.status = "error";
        trip.lastError =
          typeof aiError?.detail === "string"
            ? aiError.detail
            : error.message || "Trip planning failed";
        await trip.save();
      } catch (saveError) {
        console.error("❌ Failed to persist trip error:", saveError.message);
      }
    }

    if (status === 401 || status === 403) {
      return res.status(502).json({
        success: false,
        message: "The AI service rejected the request. Check AI_SERVICE_TOKEN.",
      });
    }

    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return res.status(504).json({
        success: false,
        message: "The AI service took too long to respond. Please try again.",
      });
    }

    if (error.code === "ECONNREFUSED" || error.code === "ENOTFOUND") {
      return res.status(503).json({
        success: false,
        message: "The AI service is unavailable. Please try again shortly.",
      });
    }

    const message =
      typeof aiError?.detail === "string"
        ? aiError.detail
        : "Failed to process travel planning request. Please try again.";

    return res.status(502).json({
      success: false,
      message,
    });
  }
};

// ============================================================
// GET USER TRIPS
// ============================================================
export const getUserTrips = async (req, res) => {
  try {
    const trips = await Trip.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: trips.length,
      trips,
    });
  } catch (error) {
    console.error("❌ Error in getUserTrips controller:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch user trips.",
    });
  }
};

// ============================================================
// GET TRIP BY ID
// ============================================================
export const getTripById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: "Trip not found",
      });
    }

    const trip = await Trip.findById(id).lean();

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: "Trip not found",
      });
    }

    if (trip.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to access this trip",
      });
    }

    return res.status(200).json({
      success: true,
      trip,
    });
  } catch (error) {
    console.error("❌ Error in getTripById controller:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch trip details.",
    });
  }
};

// ============================================================
// DELETE TRIP
// ============================================================
export const deleteTrip = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({
        success: false,
        message: "Trip not found",
      });
    }

    const trip = await Trip.findById(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: "Trip not found",
      });
    }

    if (trip.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to delete this trip",
      });
    }

    await Trip.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Trip deleted successfully",
    });
  } catch (error) {
    console.error("❌ Error in deleteTrip controller:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to delete trip.",
    });
  }
};

// ============================================================
// SEARCH IMAGES (SerpAPI Google Images proxy)
// ============================================================
export const searchImages = async (req, res) => {
  try {
    const { q } = req.query;

    if (!q || typeof q !== "string" || !q.trim()) {
      return res.status(400).json({
        success: false,
        message: "Query parameter 'q' is required",
      });
    }

    const apiKey = process.env.SERPAPI_KEY;
    if (!apiKey) {
      console.error("❌ SERPAPI_KEY not configured in backend");
      return res.status(500).json({
        success: false,
        message: "Image search is not configured.",
      });
    }

    const response = await axios.get(SERP_BASE, {
      params: {
        engine: "google_images",
        q: q.trim(),
        api_key: apiKey,
        num: 10,
        safe: "off",
      },
      timeout: 30000,
    });

    const data = response.data || {};
    const images = (data.images_results || [])
      .slice(0, 8)
      .map((img) => ({
        url: img.original || img.thumbnail,
        thumbnail: img.thumbnail,
        source: img.source || "Google Images",
        title: img.title || "",
      }));

    return res.status(200).json({
      success: true,
      query: q.trim(),
      count: images.length,
      images,
    });
  } catch (error) {
    const status = error?.response?.status;
    const providerError = error?.response?.data?.error;

    if (status === 401 || status === 403) {
      console.error("❌ SerpAPI auth error:", providerError);
      return res.status(502).json({
        success: false,
        message: "Image search API key is invalid.",
      });
    }

    if (status === 429) {
      console.error("❌ SerpAPI quota exceeded:", providerError);
      return res.status(502).json({
        success: false,
        message: "Image search quota exhausted. Try again later.",
      });
    }

    console.error("❌ Error in searchImages controller:", error.message);
    return res.status(502).json({
      success: false,
      message: "Failed to fetch images.",
    });
  }
};
