import mongoose from "mongoose";

const tripSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    threadId: {
      type: String,
      required: true,
    },

    promptHistory: [
      {
        type: String,
      },
    ],

    status: {
      type: String,
      enum: ["clarification_needed", "completed", "error"],
      default: "clarification_needed",
    },

    clarification: {
      missing_fields: [
        {
          type: String,
        },
      ],
      question: {
        type: String,
      },
      questions: [
        {
          type: String,
        },
      ],
      structured_questions: [
        {
          field: { type: String },
          label: { type: String },
          options: [
            {
              id: { type: String },
              label: { type: String },
            },
          ],
          multi_select: { type: Boolean, default: false },
          allow_custom: { type: Boolean, default: false },
        },
      ],
    },

    finalPlan: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    lastError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// One conversation per user per thread.
tripSchema.index({ userId: 1, threadId: 1 }, { unique: true });

const Trip = mongoose.model("Trip", tripSchema);

export default Trip;
