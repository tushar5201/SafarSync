"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Bot, User, ArrowLeft, MapPin, RefreshCw, Sparkles, Loader2, CheckCircle, ChevronRight } from "lucide-react";
import { getTripById, planTrip } from "@/services/trip.service";
import AgentProgressCard from "@/components/trip/AgentProgressCard";

const THREAD_STORAGE_KEY = "safarsync_active_thread";
const TRIP_STORAGE_KEY = "safarsync_active_trip";

// Starter prompt suggestions — shown before the user types anything
const STARTER_PROMPTS = [
  "3-day trip to Goa for 2 people under ₹25,000",
  "Weekend in Manali — Budget ₹15,000",
  "4 days Kerala backwaters, family of 4, ₹50,000",
  "5-day Rajasthan tour from Delhi under ₹40,000",
];

// Quick fill answers when agent asks for missing info
const QUICK_ANSWERS = {
  departure: "Departing from Mumbai",
  duration_days: "For 3 days",
  budget: "Budget is ₹30,000",
  travelers: "For 2 people",
  travel_style: "Comfort & leisure style",
};

const WELCOME_MESSAGE = {
  role: "assistant",
  content:
    "Hi! I'm SafarSync 👋 Tell me where you want to go, for how many days, and your budget — I'll have three AI agents build your complete trip plan.",
};

function createThreadId() {
  return `trip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function NewTripContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTripId = searchParams.get("tripId");
  const requestedThreadId = searchParams.get("threadId");

  const bottomRef = useRef(null);

  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState("idle"); // 'idle' | 'checking' | 'planning' | 'complete'
  const [restoring, setRestoring] = useState(true);
  const [threadId, setThreadId] = useState("");
  const [clarificationFields, setClarificationFields] = useState([]);
  const [structuredQuestions, setStructuredQuestions] = useState([]);
  const [selectedAnswers, setSelectedAnswers] = useState({}); // field -> string | string[]
  const [customAnswers, setCustomAnswers] = useState({}); // field -> string (for "Other" text input)
  const [hasStarted, setHasStarted] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [conversationHistory, setConversationHistory] = useState([]);
  // New state for one-by-one question flow
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [allQuestionsAnswered, setAllQuestionsAnswered] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, restoring]);

  // ── Restore an in-progress conversation (dashboard "Continue" / refresh) ──
  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const resumeTripId =
        requestedTripId ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem(TRIP_STORAGE_KEY)
          : null);

      if (resumeTripId) {
        try {
          const data = await getTripById(resumeTripId);
          const trip = data?.trip;

          if (!trip) {
            throw new Error("Trip not found");
          }

          if (cancelled) return;

          setThreadId(trip.threadId);
          setHasStarted(true);
          const restoredQuestions = trip.clarification?.structured_questions || [];
          setClarificationFields(trip.clarification?.missing_fields || []);
          setStructuredQuestions(restoredQuestions);

          // Find the first unanswered question index for the one-by-one flow
          const findFirstUnansweredIndex = (questions) => {
            for (let i = 0; i < questions.length; i++) {
              const field = questions[i].field;
              // In a restored conversation, we'd need to track what was answered
              // For now, start from the beginning if there are questions
            }
            return 0;
          };

          const restoredMessages = (trip.promptHistory || []).map((content) => ({
            role: "user",
            content,
          }));

          if (
            trip.status === "clarification_needed" &&
            trip.clarification?.question
          ) {
            restoredMessages.push({
              role: "assistant",
              content: trip.clarification.question,
              structured_questions: restoredQuestions,
            });
          } else if (trip.status === "error" && trip.lastError) {
            restoredMessages.push({
              role: "assistant",
              content: `⚠️ ${trip.lastError}`,
            });
          }

          if (restoredMessages.length > 0) {
            setMessages([WELCOME_MESSAGE, ...restoredMessages]);
          }

          // Initialize question flow state for restored conversations
          if (restoredQuestions.length > 0) {
            setCurrentQuestionIndex(0);
            setAllQuestionsAnswered(false);
            setShowSummary(false);
          }

          window.sessionStorage.setItem(TRIP_STORAGE_KEY, trip._id);
          window.sessionStorage.setItem(THREAD_STORAGE_KEY, trip.threadId);
        } catch (error) {
          if (cancelled) return;

          if (error.response?.status === 401) {
            router.replace("/login");
            return;
          }

          window.sessionStorage.removeItem(TRIP_STORAGE_KEY);
          setMessages([
            WELCOME_MESSAGE,
            {
              role: "assistant",
              content:
                "I couldn't restore that conversation, so we're starting fresh. Where would you like to travel?",
            },
          ]);
        } finally {
          if (!cancelled) setRestoring(false);
        }

        return;
      }

      const storedThread =
        requestedThreadId ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem(THREAD_STORAGE_KEY)
          : null);

      const nextThreadId = storedThread || createThreadId();

      if (cancelled) return;

      setThreadId(nextThreadId);
      window.sessionStorage.setItem(THREAD_STORAGE_KEY, nextThreadId);
      setRestoring(false);
    };

    restore();

    return () => {
      cancelled = true;
    };
  }, [requestedTripId, requestedThreadId, router]);

  useEffect(() => {
    if (threadId && typeof window !== "undefined") {
      window.sessionStorage.setItem(THREAD_STORAGE_KEY, threadId);
    }
  }, [threadId]);

  const handleOptionChange = (field, value, multiSelect) => {
    setSelectedAnswers((prev) => {
      const current = prev[field];
      if (multiSelect) {
        const arr = current || [];
        if (arr.includes(value)) {
          return { ...prev, [field]: arr.filter((v) => v !== value) };
        }
        return { ...prev, [field]: [...arr, value] };
      }
      return { ...prev, [field]: value };
    });

    // If "Other" is selected, clear custom answer; user can type their own value below
    if (value === "Other") {
      setCustomAnswers((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleCustomChange = (field, e) => {
    setCustomAnswers((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmitAnswers = async () => {
    const answers = { ...selectedAnswers };
    const fields = Object.keys(answers);

    if (fields.length === 0) return;

    // Use custom answer when "Other" is selected
    fields.forEach((field) => {
      if (answers[field] === "Other" && customAnswers[field] && customAnswers[field].trim()) {
        answers[field] = customAnswers[field].trim();
      }
    });

    // Build a text answer from selections
    const answerParts = fields.map((field) => {
      const val = answers[field];
      const text = Array.isArray(val) ? val.join(", ") : val;
      return `${field}: ${text}`;
    });

    const answerText = answerParts.join(". ");
    setSelectedAnswers({});
    setCustomAnswers({});
    // Reset question flow
    setCurrentQuestionIndex(0);
    setAllQuestionsAnswered(false);
    setShowSummary(false);

    const activeThreadId = threadId || createThreadId();
    if (!threadId) setThreadId(activeThreadId);

    setHasStarted(true);
    setClarificationFields([]);

    // Add user's answer as a message
    const userAnswerMsg = { role: "user", content: answerText };
    setMessages((prev) => [...prev, userAnswerMsg]);

    const updatedHistory = [
      ...conversationHistory,
      userAnswerMsg,
    ];
    setConversationHistory(updatedHistory);

    setLoading(true);
    setLoadingStage("checking");

    try {
      const data = await planTrip({
        prompt: answerText,
        threadId: activeThreadId,
        history: updatedHistory,
      });

      // Brief checking phase - then move to planning
      setTimeout(() => setLoadingStage("planning"), 800);

      if (data.status === "clarification_needed") {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              data.clarification?.question ||
              "I need a few more details to build your plan.",
            structured_questions: data.clarification?.structured_questions || [],
          },
        ]);
        setClarificationFields(data.clarification?.missing_fields || []);
        const newQuestions = data.clarification?.structured_questions || [];
        setStructuredQuestions(newQuestions);
        // Reset question flow for new questions
        setCurrentQuestionIndex(0);
        setAllQuestionsAnswered(false);
        setShowSummary(false);

        if (data.tripId && typeof window !== "undefined") {
          window.sessionStorage.setItem(TRIP_STORAGE_KEY, data.tripId);
        }

        setConversationHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              data.clarification?.question ||
              "I need a few more details to build your plan.",
          },
        ]);
      } else if (data.status === "completed" && data.trip) {
        // Clarification answers submitted - show planning animation
        setLoadingStage("planning");

        setTimeout(() => {
          setLoadingStage("complete");
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: "🎉 Your complete trip plan is ready! Taking you there now...",
            },
          ]);

          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
            window.sessionStorage.removeItem(TRIP_STORAGE_KEY);
          }

          setTimeout(() => router.push(`/trip/${data.trip._id}`), 1200);
        }, 8000); // Show planning animation for ~8 seconds
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: "⚠️ Got an unexpected response. Please try again.",
          },
        ]);
      }
    } catch (error) {
      if (error.response?.status === 401) {
        router.replace("/login");
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `❌ ${
            error.userMessage ||
            "Couldn't reach the AI engine. Make sure both servers are running."
          }`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e, customText = null) => {
    if (e) e.preventDefault();

    const text = (customText ?? prompt).trim();
    if (!text || loading || restoring) return;

    const activeThreadId = threadId || createThreadId();
    if (!threadId) setThreadId(activeThreadId);

    setHasStarted(true);
    setPrompt("");
    setSelectedAnswers({});

    // Build updated conversation history including this user message
    const updatedHistory = [
      ...conversationHistory,
      { role: "user", content: text },
    ];
    setConversationHistory(updatedHistory);

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setClarificationFields([]);
    // Don't start loading for initial prompt - wait to see if clarification needed
    setLoading(false);

    try {
      const data = await planTrip({
        prompt: text,
        threadId: activeThreadId,
        history: updatedHistory,
      });

      // If clarification needed, show questions (no loading animation yet)
      if (data.status === "clarification_needed") {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              data.clarification?.question ||
              "I need a few more details to build your plan.",
            structured_questions: data.clarification?.structured_questions || [],
          },
        ]);
        setClarificationFields(data.clarification?.missing_fields || []);
        const newQuestions = data.clarification?.structured_questions || [];
        setStructuredQuestions(newQuestions);
        // Reset question flow for new questions
        setCurrentQuestionIndex(0);
        setAllQuestionsAnswered(false);
        setShowSummary(false);

        // Remember the server-side trip so a refresh resumes this thread.
        if (data.tripId && typeof window !== "undefined") {
          window.sessionStorage.setItem(TRIP_STORAGE_KEY, data.tripId);
        }

        // Store assistant message in history too
        setConversationHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              data.clarification?.question ||
              "I need a few more details to build your plan.",
          },
        ]);
      } else if (data.status === "completed" && data.trip) {
        // Initial request completed without clarification - show planning animation
        setLoading(true);
        setLoadingStage("planning");

        setTimeout(() => {
          setLoadingStage("complete");
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: "🎉 Your complete trip plan is ready! Taking you there now...",
            },
          ]);

          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
            window.sessionStorage.removeItem(TRIP_STORAGE_KEY);
          }

          setTimeout(() => router.push(`/trip/${data.trip._id}`), 1200);
        }, 8000); // Show planning animation for ~8 seconds
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: "⚠️ Got an unexpected response. Please try again.",
          },
        ]);
      }
    } catch (error) {
      if (error.response?.status === 401) {
        router.replace("/login");
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `❌ ${
            error.userMessage ||
            "Couldn't reach the AI engine. Make sure both servers are running."
          }`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleStarterClick = (promptText) => {
    setPrompt("");
    handleSend(null, promptText);
  };

  const handleQuickAnswer = (field) => {
    const answer = QUICK_ANSWERS[field] || `My ${field} is standard`;
    setPrompt((prev) => (prev ? `${prev}, ${answer}` : answer));
  };

  const resetThread = () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
      window.sessionStorage.removeItem(TRIP_STORAGE_KEY);
    }

    setMessages([
      { role: "assistant", content: "Fresh start! Where do you want to travel?" },
    ]);
    setThreadId(createThreadId());
    setClarificationFields([]);
    setStructuredQuestions([]);
    setSelectedAnswers({});
    setCustomAnswers({});
    setPrompt("");
    setHasStarted(false);
    setCurrentQuestionIndex(0);
    setAllQuestionsAnswered(false);
    setShowSummary(false);
    setLoadingStage("idle");

    if (requestedTripId) {
      router.replace("/trip/new");
    }
  };

  // Render option (radio for single select, checkbox for multi-select)
  const renderOption = (sq, option, isSelected, onChange) => (
    <label
      key={`${sq.field}-${option.id}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChange(sq.field, option.id, sq.multi_select);
      }}
      className={`flex items-center gap-2 cursor-pointer px-4 py-2.5 rounded-lg border transition-all ${
        isSelected
          ? "bg-[#d4603a] border-[#d4603a] text-white"
          : "bg-white border-[#e8e2d8] text-[#1a1714] hover:border-[#d4603a]/40 hover:bg-[#f8f6f2]"
      }`}
    >
      <input
        type={sq.multi_select ? "checkbox" : "radio"}
        name={`sq-${sq.field}`}
        checked={isSelected}
        onChange={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onChange(sq.field, option.id, sq.multi_select);
        }}
        className="hidden"
        readOnly
      />
      <span className="text-sm font-medium">{option.label}</span>
    </label>
  );

  // Get the current question to display
  const currentQuestion = structuredQuestions[currentQuestionIndex];

  // Check if current question has been answered
  const isCurrentQuestionAnswered = () => {
    if (!currentQuestion) return false;
    const selected = selectedAnswers[currentQuestion.field];
    if (!selected) return false;
    if (selected === "Other") {
      return customAnswers[currentQuestion.field] && customAnswers[currentQuestion.field].trim() !== "";
    }
    // For multi-select, check if at least one option is selected
    if (currentQuestion.multi_select && Array.isArray(selected)) {
      return selected.length > 0;
    }
    return true;
  };

  // Handle moving to next question
  const handleNextQuestion = () => {
    if (currentQuestionIndex < structuredQuestions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
    } else {
      setAllQuestionsAnswered(true);
      setShowSummary(true);
    }
  };

  // Render a single question with options
  const renderCurrentQuestion = () => {
    if (!currentQuestion) return null;

    const selected = selectedAnswers[currentQuestion.field];
    const customValue = customAnswers[currentQuestion.field] || "";
    const isOtherSelected = selected === "Other";
    const isSelected = (optId) =>
      Array.isArray(selected) ? selected.includes(optId) : selected === optId;
    const answered = isCurrentQuestionAnswered();

    return (
      <motion.div
        key={currentQuestion.field}
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -20 }}
        className="ml-10 bg-white border border-[#e8e2d8] rounded-2xl p-5 max-w-lg shadow-sm"
      >
        {/* Progress indicator */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-[#7a6f65] mb-2">
            <span>Question {currentQuestionIndex + 1} of {structuredQuestions.length}</span>
            <span>{Math.round(((currentQuestionIndex + 1) / structuredQuestions.length) * 100)}%</span>
          </div>
          <div className="w-full h-2 bg-[#e8e2d8] rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-[#d4603a] rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${((currentQuestionIndex + 1) / structuredQuestions.length) * 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>

        <div className="flex items-start gap-2 mb-3">
          <span className="text-xs font-bold text-[#d4603a] mt-1">
            {currentQuestion.multi_select ? "☑" : "○"}
          </span>
          <span className="text-base font-medium text-[#1a1714]">{currentQuestion.label}</span>
        </div>

        <div className="space-y-2">
          {currentQuestion.options.map((opt) => renderOption(currentQuestion, opt, isSelected(opt.id), handleOptionChange))}

          {/* Custom text input for "Other" option */}
          {currentQuestion.allow_custom && isOtherSelected && (
            <div className="mt-3">
              <input
                type="text"
                placeholder="Enter your own value (e.g., Dehradun)..."
                value={customValue}
                onChange={(e) => handleCustomChange(currentQuestion.field, e)}
                className="w-full px-4 py-3 rounded-lg border-2 border-[#e8e2d8] bg-[#fbf9f3] text-sm text-[#1a1714] focus:outline-none focus:border-[#d4603a] focus:bg-white transition-all"
              />
              <p className="text-[10px] text-[#b8b0a6] mt-1">Or select another option above</p>
            </div>
          )}
        </div>

        {/* Continue button - only show when answered */}
        {answered && (
          <div className="mt-4 pt-4 border-t border-[#e8e2d8]">
            <button
              onClick={handleNextQuestion}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-[#d4603a] hover:bg-[#bf5432] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm px-4 py-3 rounded-xl transition-all active:scale-95"
            >
              {currentQuestionIndex < structuredQuestions.length - 1 ? (
                <>
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  <span>Show Summary</span>
                </>
              )}
            </button>
          </div>
        )}
      </motion.div>
    );
  };

  // Render summary of all answers
  const renderSummary = () => {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="ml-10 bg-white border border-[#e8e2d8] rounded-2xl p-5 max-w-lg shadow-sm"
      >
        <div className="flex items-center gap-2 mb-4">
          <CheckCircle className="w-5 h-5 text-[#d4603a]" />
          <span className="text-base font-semibold text-[#1a1714]">Your Answers</span>
        </div>
        <div className="space-y-3 max-h-60 overflow-y-auto">
          {structuredQuestions.map((sq) => {
            const val = selectedAnswers[sq.field];
            let displayText = "";
            if (Array.isArray(val)) {
              displayText = val.join(", ");
            } else if (val === "Other") {
              displayText = customAnswers[sq.field] || "—";
            } else {
              displayText = val || "—";
            }
            return (
              <div key={sq.field} className="flex flex-col gap-1 py-2 border-b border-[#e8e2d8] last:border-0">
                <span className="text-xs font-medium text-[#7a6f65]">{sq.label}</span>
                <span className="text-sm text-[#1a1714]">{displayText}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-4 pt-4 border-t border-[#e8e2d8]">
          <button
            onClick={handleSubmitAnswers}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-[#d4603a] hover:bg-[#bf5432] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm px-4 py-3 rounded-xl transition-all active:scale-95"
          >
            <Send className="w-4 h-4" />
            <span>Continue with these answers</span>
          </button>
        </div>
        <button
          onClick={() => {
            setShowSummary(false);
            setAllQuestionsAnswered(false);
            setCurrentQuestionIndex(structuredQuestions.length - 1);
          }}
          className="w-full mt-3 flex items-center justify-center gap-2 text-sm text-[#7a6f65] hover:text-[#d4603a] transition-colors"
        >
          <span>Edit answers</span>
        </button>
      </motion.div>
    );
  };

  return (
    <div className="h-screen bg-[#f8f6f2] flex flex-col font-sans">

      {/* ── Header ── */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#e8e2d8] px-5 py-3.5 shrink-0">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/dashboard")}
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-[#f8f6f2] border border-[#e8e2d8] text-[#7a6f65] hover:text-[#1a1714] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#d4603a]" />
                <span className="text-sm font-bold text-[#1a1714]">SafarSync — Trip Planner</span>
              </div>
              <p className="text-[11px] text-[#7a6f65]">
                Thread: <span className="font-mono">{threadId || "..."}</span>
              </p>
            </div>
          </div>

          <button
            onClick={resetThread}
            className="flex items-center gap-1.5 text-xs text-[#7a6f65] hover:text-[#1a1714] px-3 py-1.5 rounded-lg border border-[#e8e2d8] hover:bg-[#f8f6f2] transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            New thread
          </button>
        </div>
      </header>

      {/* ── Messages area ── */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">

          {restoring ? (
            <div className="flex items-center justify-center py-16 text-sm text-[#7a6f65]">
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
              Restoring your conversation...
            </div>
          ) : (
            <>
              {/* Chat messages */}
              <AnimatePresence>
                {messages.map((msg, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex items-end gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
                  >
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      msg.role === "user"
                        ? "bg-[#d4603a] text-white"
                        : "bg-white border border-[#e8e2d8] text-[#d4603a]"
                    }`}>
                      {msg.role === "user" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                    </div>

                    <div className={`max-w-[78%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-[#d4603a] text-white rounded-br-sm"
                        : "bg-white border border-[#e8e2d8] text-[#1a1714] rounded-bl-sm shadow-sm"
                    }`}>
                      {msg.content}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {/* Agent progress animation */}
              {loading && <AgentProgressCard loading={loading} stage={loadingStage} />}

              {/* Clarification options — one question at a time */}
              {structuredQuestions.length > 0 && !loading && (
                <>
                  {!showSummary && !allQuestionsAnswered ? (
                    <AnimatePresence mode="wait">
                      {renderCurrentQuestion()}
                    </AnimatePresence>
                  ) : showSummary && (
                    <AnimatePresence mode="wait">
                      {renderSummary()}
                    </AnimatePresence>
                  )}
                </>
              )}

              {/* Quick-fill pills (when agent needs more info) */}
              {clarificationFields.length > 0 && !loading && structuredQuestions.length === 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="ml-10 bg-white border border-[#e8e2d8] rounded-2xl p-4 max-w-lg shadow-sm"
                >
                  <p className="text-xs font-semibold text-[#7a6f65] uppercase tracking-wide mb-2.5">
                    Quick suggestions — click to add
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {clarificationFields.map((field) => (
                      <button
                        key={field}
                        onClick={() => handleQuickAnswer(field)}
                        className="px-3 py-1.5 rounded-lg bg-[#f8f6f2] border border-[#e8e2d8] hover:border-[#d4603a]/40 text-xs text-[#1a1714] hover:text-[#d4603a] transition-all"
                      >
                        + {field.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* ── Starter prompt suggestions ── */}
              {!hasStarted && !loading && structuredQuestions.length === 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="ml-10 max-w-lg"
                >
                  <p className="text-xs font-semibold text-[#7a6f65] uppercase tracking-wide mb-2.5 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#d4603a]" />
                    Try one of these to get started
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {STARTER_PROMPTS.map((p, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleStarterClick(p)}
                        className="text-left p-3 rounded-xl bg-white border border-[#e8e2d8] hover:border-[#d4603a]/40 text-xs text-[#1a1714] hover:text-[#d4603a] transition-all shadow-sm"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      {/* ── Input bar ── */}
      <footer className="bg-white border-t border-[#e8e2d8] p-4 shrink-0">
        <form onSubmit={handleSend} className="max-w-3xl mx-auto">
          <div className="flex gap-2.5">
            <input
              type="text"
              placeholder="e.g. 3-day trip to Goa for 2 under ₹25,000..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={loading || restoring}
              className="flex-1 bg-[#f8f6f2] border border-[#e8e2d8] rounded-xl px-4 py-3 text-sm text-[#1a1714] placeholder-[#b8b0a6] focus:outline-none focus:border-[#d4603a]/60 focus:ring-2 focus:ring-[#d4603a]/10 transition-all"
            />
            <button
              type="submit"
              disabled={loading || restoring || !prompt.trim()}
              className="flex items-center gap-2 bg-[#d4603a] hover:bg-[#bf5432] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm px-5 py-3 rounded-xl transition-all active:scale-95"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <p className="text-[11px] text-[#b8b0a6] mt-2 pl-1">
            Tip: Include destination · days · budget · no. of people for best results
          </p>
        </form>
      </footer>
    </div>
  );
}

export default function NewTripPage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen bg-[#f8f6f2] flex items-center justify-center text-sm text-[#7a6f65]">
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          Loading planner...
        </div>
      }
    >
      <NewTripContent />
    </Suspense>
  );
}