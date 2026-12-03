"use client";

import React, { useCallback, useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2, Plane, Calendar, ArrowLeft, Trash2, MapPin,
  Star, CheckCircle2, ExternalLink, ShieldAlert, Sparkles,
  IndianRupee, Train, Search, ChevronRight,
} from "lucide-react";
import { getTripById, deleteTrip } from "@/services/trip.service";
import Skeleton from "@/components/ui/Skeleton";
import ConfirmModal from "@/components/ui/ConfirmModal";
import PageWrapper from "@/components/layout/PageWrapper";
import ExploreActivityModal from "@/components/trip/ExploreActivityModal";
import ExploreHotelModal from "@/components/trip/ExploreHotelModal";

// ── Helpers ──────────────────────────────────────────────────

function getDestination(prompt) {
  if (!prompt) return "Your Trip";
  const match = prompt.match(
    /\b(?:to|in|visit)\s+([A-Za-z][a-zA-Z\s]{1,24}?)(?:\s+for|\s+from|\s+with|\s+under|\.|,|$)/i
  );
  if (match) return match[1].trim();
  return prompt.split(" ").slice(0, 4).join(" ");
}

function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const match = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return match ? Number.parseFloat(match[0]) : 0;
}

function formatINR(value) {
  const num = toNumber(value);
  return num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function formatHotelPrice(price) {
  const num = toNumber(price);
  return num > 0 ? `₹${formatINR(num)} / night` : "Price unavailable";
}

function formatFlightPrice(price) {
  const num = toNumber(price);
  return num > 0 ? `₹${formatINR(num)}` : "Price unavailable";
}

function formatActivityCost(cost) {
  const num = toNumber(cost);
  if (num <= 0) return "Free";
  return `₹${formatINR(num)}`;
}

/**
 * Estimate the full trip cost using the data the AI actually returned.
 * Hotel prices are per room per night; flight/train prices are per traveller.
 * Uses the CHEAPER of flight or train for transport cost.
 */
function calculateTripCosts({ hotels, flights, trains, itineraryDays, travelers, durationDays, nightsOverride }) {
  const hotelPrices = hotels
    .map((hotel) => toNumber(hotel.price_per_night))
    .filter((price) => price > 0);

  const flightPrices = flights
    .map((flight) => toNumber(flight.price))
    .filter((price) => price > 0);

  const trainPrices = trains
    .map((train) => toNumber(train.price))
    .filter((price) => price > 0);

  // Choose cheaper transport
  const minTransport = (flightPrices.length ? Math.min(...flightPrices) : Infinity);
  const minTrain = (trainPrices.length ? Math.min(...trainPrices) : Infinity);
  const minTrans = Math.min(minTransport, minTrain);
  const maxTransport = (flightPrices.length ? Math.max(...flightPrices) : 0);
  const maxTrain = (trainPrices.length ? Math.max(...trainPrices) : 0);
  const maxTrans = Math.max(maxTransport, maxTrain);

  if (hotelPrices.length === 0 && minTrans === Infinity) {
    return null;
  }

  const nights =
    Number(nightsOverride) > 0
      ? Number(nightsOverride)
      : Math.max(1, (durationDays || itineraryDays.length || 1) - 1);
  const rooms = Math.max(1, Math.ceil((travelers || 1) / 2));

  const minH = hotelPrices.length ? Math.min(...hotelPrices) : 0;
  const maxH = hotelPrices.length ? Math.max(...hotelPrices) : 0;
  const minT = minTrans !== Infinity ? minTrans : 0;
  const maxT = maxTrans !== 0 ? maxTrans : 0;

  const minTotal = minH * nights * rooms + minT * travelers;
  const maxTotal = maxH * nights * rooms + maxT * travelers;

  return {
    minH,
    maxH,
    minT,
    maxT,
    nights,
    rooms,
    minTotal,
    maxTotal,
    hasHotels: hotelPrices.length > 0,
    hasTransport: minTrans !== Infinity,
    isPartial: hotelPrices.length === 0 || minTrans === Infinity,
  };
}

const TABS = [
  { id: "itinerary", label: "Itinerary", icon: Calendar },
  { id: "hotels", label: "Hotels", icon: Building2 },
  { id: "flights", label: "Flights", icon: Plane },
  { id: "trains", label: "Trains", icon: Train },
  { id: "summary", label: "Summary", icon: Sparkles },
];

export default function TripDetailPage() {
  const { id: tripId } = useParams();
  const router = useRouter();

  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("itinerary");
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Explore Modals
  const [activityModal, setActivityModal] = useState({ isOpen: false, activity: null, dayNumber: null });
  const [hotelModal, setHotelModal] = useState({ isOpen: false, hotel: null });

  const openActivityModal = useCallback((activity, dayNumber) => {
    setActivityModal({ isOpen: true, activity, dayNumber });
  }, []);

  const closeActivityModal = useCallback(() => {
    setActivityModal({ isOpen: false, activity: null, dayNumber: null });
  }, []);

  const openHotelModal = useCallback((hotel) => {
    setHotelModal({ isOpen: true, hotel });
  }, []);

  const closeHotelModal = useCallback(() => {
    setHotelModal({ isOpen: false, hotel: null });
  }, []);

  const loadTrip = useCallback(async () => {
    try {
      const data = await getTripById(tripId);
      if (data?.trip) setTrip(data.trip);
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      console.error("Failed to load trip:", err);
    } finally {
      setLoading(false);
    }
  }, [tripId, router]);

  useEffect(() => {
    if (!tripId) return;

    const timeoutId = setTimeout(() => {
      loadTrip();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [tripId, loadTrip]);

  const handleDelete = async () => {
    try {
      setDeleting(true);
      await deleteTrip(tripId);
      router.push("/dashboard");
    } catch (err) {
      console.error("Delete failed:", err);
      setDeleting(false);
    }
  };

  // ── Skeleton loading state ──
  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f6f2] font-sans">
        <div className="bg-white border-b border-[#e8e2d8] px-6 py-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <Skeleton className="w-32 h-5" />
            <Skeleton className="w-20 h-5" />
          </div>
        </div>
        <div className="max-w-6xl mx-auto px-6 pt-8 space-y-4">
          <Skeleton className="w-64 h-8" />
          <Skeleton className="w-48 h-5" />
          <Skeleton className="h-28 w-full" />
          <div className="flex gap-2 mt-4">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="w-24 h-9" />)}
          </div>
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      </div>
    );
  }

  // ── Error state ──
  if (!trip?.finalPlan) {
    return (
      <div className="min-h-screen bg-[#f8f6f2] flex flex-col items-center justify-center text-center p-10">
        <ShieldAlert className="w-10 h-10 text-[#d97706] mb-4" />
        <h2 className="text-lg font-semibold text-[#1a1714] mb-2">Trip plan not found</h2>
        <p className="text-sm text-[#7a6f65] mb-6 max-w-sm">
          This itinerary may still be in progress or could not be located.
        </p>
        <button
          onClick={() => router.push("/dashboard")}
          className="bg-[#d4603a] hover:bg-[#bf5432] text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const { finalPlan } = trip;
  const finalOutput = finalPlan?.final_output || finalPlan || {};

  // Support both the current shape (final_output.*) and older saved trips
  // where the specialist outputs were stored directly on finalPlan.
  const hotels = Array.isArray(finalOutput.hotels)
    ? finalOutput.hotels
    : finalPlan?.hotels?.hotels || [];
  const flights = Array.isArray(finalOutput.flights)
    ? finalOutput.flights
    : finalPlan?.flights?.flights || [];
  const trains = Array.isArray(finalOutput.trains)
    ? finalOutput.trains
    : finalPlan?.trains?.trains || [];
  const itineraryDays = Array.isArray(finalOutput.itinerary)
    ? finalOutput.itinerary
    : finalPlan?.itinerary?.itinerary || [];

  const summary =
    typeof finalOutput.summary === "string" ? finalOutput.summary : "";
  const tips = Array.isArray(finalOutput.important_tips)
    ? finalOutput.important_tips
    : Array.isArray(finalOutput.tips)
    ? finalOutput.tips
    : [];

  const destination =
    finalOutput.destination || getDestination(trip.promptHistory?.[0]);

  const travelers = Number(finalOutput.travelers) > 0 ? Number(finalOutput.travelers) : 1;
  const durationDays =
    Number(finalOutput.duration_days) > 0
      ? Number(finalOutput.duration_days)
      : itineraryDays.length;

  const costs = calculateTripCosts({
    hotels,
    flights,
    trains,
    itineraryDays,
    travelers,
    durationDays,
    nightsOverride: finalOutput.nights,
  });

  return (
    <PageWrapper>
      <div className="min-h-screen bg-[#f8f6f2] font-sans pb-16">

        {/* ── Header ── */}
        <header className="sticky top-0 z-20 bg-white border-b border-[#e8e2d8] px-6 py-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <button
              onClick={() => router.push("/dashboard")}
              className="flex items-center gap-2 text-sm text-[#7a6f65] hover:text-[#1a1714] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </button>

            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#d4603a]" />
              <span className="text-sm font-bold text-[#1a1714]">SafarSync</span>
            </div>

            <button
              onClick={() => setShowConfirm(true)}
              className="flex items-center gap-1.5 text-sm text-red-500 hover:text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-xl border border-red-200 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </header>

        {/* ── Overview Hero ── */}
        <div className="bg-white border-b border-[#e8e2d8] px-6 pt-8 pb-0">
          <div className="max-w-6xl mx-auto">

            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16a34a] bg-[#f0fdf4] px-2.5 py-1 rounded-lg mb-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              3-Agent Plan Verified
            </span>
            <h1 className="text-2xl font-bold text-[#1a1714] mb-1">{destination}</h1>
            <p className="text-sm text-[#7a6f65] mb-5 max-w-2xl line-clamp-1">
              {trip.promptHistory?.[0]}
            </p>

            {/* Quick stats row */}
            <div className="flex flex-wrap gap-3 mb-6">
              <div className="flex items-center gap-2 bg-[#fef3c7] border border-[#f59e0b]/20 px-3 py-2 rounded-xl">
                <Building2 className="w-4 h-4 text-[#b45309]" />
                <span className="text-xs font-semibold text-[#b45309]">
                  {hotels.length} Hotel{hotels.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex items-center gap-2 bg-[#e0f2fe] border border-[#38bdf8]/20 px-3 py-2 rounded-xl">
                <Plane className="w-4 h-4 text-[#0369a1]" />
                <span className="text-xs font-semibold text-[#0369a1]">
                  {flights.length} Flight{flights.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex items-center gap-2 bg-[#fef3c7] border border-[#f59e0b]/20 px-3 py-2 rounded-xl">
                <Train className="w-4 h-4 text-[#b45309]" />
                <span className="text-xs font-semibold text-[#b45309]">
                  {trains.length} Train{trains.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex items-center gap-2 bg-[#dcfce7] border border-[#4ade80]/20 px-3 py-2 rounded-xl">
                <Calendar className="w-4 h-4 text-[#15803d]" />
                <span className="text-xs font-semibold text-[#15803d]">
                  {itineraryDays.length} Day{itineraryDays.length !== 1 ? "s" : ""} planned
                </span>
              </div>
              <div className="flex items-center gap-2 bg-[#f0fdf4] border border-[#4ade80]/30 px-3 py-2 rounded-xl">
                <IndianRupee className="w-4 h-4 text-[#16a34a]" />
                <span className="text-xs font-semibold text-[#16a34a]">
                  {costs
                    ? `Approx. Cost: ₹${formatINR(costs.minTotal)} – ₹${formatINR(costs.maxTotal)}${costs.isPartial ? " (partial)" : ""}`
                    : "Approx. Cost: Unavailable"}
                </span>
              </div>
            </div>

            {/* Summary excerpt */}
            {summary && (
              <p className="text-sm text-[#7a6f65] italic leading-relaxed mb-6 max-w-2xl border-l-2 border-[#e8e2d8] pl-3">
                &quot;{summary.slice(0, 150)}
                {summary.length > 150 ? "..." : ""}&quot;
              </p>
            )}

            {/* Tabs */}
            <div className="flex gap-1">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-all ${
                      activeTab === tab.id
                        ? "border-[#d4603a] text-[#d4603a]"
                        : "border-transparent text-[#7a6f65] hover:text-[#1a1714]"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── Tab content ── */}
        <main className="max-w-6xl mx-auto px-6 pt-8">
          <AnimatePresence mode="wait">

            {/* ITINERARY TAB */}
            {activeTab === "itinerary" && (
              <motion.div key="itinerary" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                {itineraryDays.length === 0 ? (
                  <div className="bg-white border border-[#e8e2d8] rounded-2xl p-8 text-center">
                    <p className="text-sm text-[#7a6f65]">No day-by-day plan found.</p>
                  </div>
                ) : (
                  itineraryDays.map((day, idx) => (
                    <div key={idx} className="bg-white border border-[#e8e2d8] rounded-2xl overflow-hidden">
                      <div className="flex items-center gap-3 px-5 py-4 bg-[#fdf1ec] border-b border-[#e8e2d8]">
                        <span className="w-8 h-8 rounded-lg bg-[#d4603a] text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {day.day || idx + 1}
                        </span>
                        <h3 className="text-sm font-semibold text-[#1a1714]">
                          {day.title || `Day ${idx + 1}`}
                        </h3>
                      </div>

                      <div className="p-5 space-y-3">
                        {(day.activities || []).map((act, aIdx) => {
                          const description =
                            act.description || act.notes || act.location || "";

                          return (
                            <div key={aIdx} className="flex gap-3 p-3.5 rounded-xl bg-[#f8f6f2] border border-[#e8e2d8] hover:border-[#d4603a]/40 transition-all cursor-pointer group"
                              onClick={() => openActivityModal(act, idx + 1)}
                            >
                              <div className="text-xs font-semibold text-[#d4603a] shrink-0 pt-0.5 w-12">
                                {act.time || "—"}
                              </div>
                              <div className="flex-1">
                                <p className="text-sm font-semibold text-[#1a1714]">
                                  {act.title || "Activity"}
                                </p>
                                {description && (
                                  <p className="text-xs text-[#7a6f65] mt-0.5 leading-relaxed">
                                    {description}
                                  </p>
                                )}
                                {act.estimated_cost !== undefined &&
                                  act.estimated_cost !== null && (
                                    <span className="inline-block mt-1.5 text-[11px] text-[#16a34a] bg-[#f0fdf4] px-2 py-0.5 rounded font-medium">
                                      Est. cost: {formatActivityCost(act.estimated_cost)}
                                    </span>
                                  )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openActivityModal(act, idx + 1);
                                  }}
                                  className="p-2 rounded-lg bg-white border border-[#e8e2d8] text-[#7a6f65] hover:text-[#d4603a] hover:border-[#d4603a]/40 transition-all"
                                  aria-label={`Explore ${act.title || "this activity"}`}
                                >
                                  <Search className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </motion.div>
            )}

            {/* HOTELS TAB */}
            {activeTab === "hotels" && (
              <motion.div key="hotels" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {hotels.length === 0 ? (
                  <div className="bg-white border border-[#e8e2d8] rounded-2xl p-8 text-center">
                    <p className="text-sm text-[#7a6f65]">No hotels listed.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {hotels.map((hotel, hIdx) => {
                      const rating = toNumber(hotel.rating);
                      const amenities = Array.isArray(hotel.amenities)
                        ? hotel.amenities
                        : [];
                      const location =
                        hotel.location && hotel.location !== "Unknown"
                          ? hotel.location
                          : "";

                      return (
                        <div key={hIdx} className="bg-white border border-[#e8e2d8] rounded-2xl p-5 flex flex-col hover:shadow-md transition-shadow relative group">
                          <div className="flex items-center justify-between mb-3">
                            <span className="flex items-center gap-1 text-xs font-semibold text-[#b45309] bg-[#fef3c7] px-2 py-0.5 rounded-lg">
                              <Star className="w-3 h-3 fill-[#f59e0b]" />
                              {rating > 0 ? rating.toFixed(1) : "Not rated"}
                            </span>
                            <span className="text-xs font-semibold text-[#16a34a] bg-[#f0fdf4] px-2.5 py-0.5 rounded-lg">
                              {formatHotelPrice(hotel.price_per_night)}
                              {hotel.is_estimate ? " (est.)" : ""}
                            </span>
                          </div>
                          <div className="flex items-start justify-between mb-1">
                            <h4 className="text-sm font-bold text-[#1a1714] mb-1 flex-1 pr-2">
                              {hotel.name || `Stay ${hIdx + 1}`}
                            </h4>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openHotelModal(hotel);
                              }}
                              className="p-2 rounded-lg bg-white border border-[#e8e2d8] text-[#7a6f65] hover:text-[#d4603a] hover:border-[#d4603a]/40 transition-all opacity-0 group-hover:opacity-100"
                              aria-label={`Explore ${hotel.name || "this hotel"}`}
                            >
                              <Search className="w-4 h-4" />
                            </button>
                          </div>
                          {location && (
                            <p className="text-xs text-[#7a6f65] leading-relaxed mb-3 flex-1">
                              {location}
                            </p>
                          )}
                          {amenities.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-4">
                              {amenities.slice(0, 4).map((am, amIdx) => (
                                <span key={amIdx} className="text-[11px] bg-[#f8f6f2] border border-[#e8e2d8] px-2 py-0.5 rounded text-[#7a6f65]">
                                  {am}
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex gap-2 mt-auto">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openHotelModal(hotel);
                              }}
                              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-[#d4603a] bg-[#fdf1ec] border border-[#e8e2d8] hover:bg-[#fdf1ec] hover:border-[#d4603a]/40 transition-all"
                            >
                              <Search className="w-3.5 h-3.5" />
                              Explore
                            </button>
                            <a
                              href={
                                hotel.booking_url ||
                                `https://www.google.com/maps/search/${encodeURIComponent(hotel.name || "hotel")}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#d4603a] hover:bg-[#bf5432] transition-all"
                            >
                              Book
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {/* FLIGHTS TAB */}
            {activeTab === "flights" && (
              <motion.div key="flights" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-3">
                {flights.length === 0 ? (
                  <div className="bg-white border border-[#e8e2d8] rounded-2xl p-8 text-center">
                    <p className="text-sm text-[#7a6f65]">No flights found.</p>
                  </div>
                ) : (
                  flights.map((fl, fIdx) => {
                    const totalPrice = toNumber(fl.price_total);

                    return (
                      <div key={fIdx} className="bg-white border border-[#e8e2d8] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-6 hover:shadow-md transition-shadow">
                        <div className="flex items-center gap-4">
                          <div className="w-11 h-11 rounded-xl bg-[#fdf1ec] flex items-center justify-center shrink-0">
                            <Plane className="w-5 h-5 text-[#d4603a]" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#d4603a] uppercase">
                              {fl.airline || "Airline unavailable"}
                            </p>
                            <p className="text-sm font-bold text-[#1a1714]">
                              {fl.flight_number && fl.flight_number !== "N/A"
                                ? `Flight ${fl.flight_number}`
                                : "Flight details unavailable"}
                            </p>
                            <p className="text-xs text-[#7a6f65] mt-0.5">
                              {fl.duration || "—"} ·{" "}
                              {fl.is_estimate
                                ? "Estimated fare — check live prices"
                                : typeof fl.stops === "number"
                                ? fl.stops === 0
                                  ? "Non-stop"
                                  : `${fl.stops} stop${fl.stops > 1 ? "s" : ""}`
                                : fl.stops || "—"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-6">
                          <div className="text-center min-w-[100px]">
                            <p className="text-lg font-bold text-[#1a1714]">
                              {fl.departure_time || "—"}
                            </p>
                            <p className="text-xs font-semibold text-[#d4603a] mt-0.5 bg-[#fdf1ec] px-2 py-0.5 rounded-md inline-block">
                              {fl.departure_airport || "—"}
                            </p>
                            <p className="text-[11px] text-[#7a6f65] mt-0.5">Departure</p>
                          </div>
                          <div className="text-[#c8bfb5] text-lg font-bold">✈</div>
                          <div className="text-center min-w-[100px]">
                            <p className="text-lg font-bold text-[#1a1714]">
                              {fl.arrival_time || "—"}
                            </p>
                            <p className="text-xs font-semibold text-[#d4603a] mt-0.5 bg-[#fdf1ec] px-2 py-0.5 rounded-md inline-block">
                              {fl.arrival_airport || "—"}
                            </p>
                            <p className="text-[11px] text-[#7a6f65] mt-0.5">Arrival</p>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-xl font-bold text-[#16a34a]">
                            {formatFlightPrice(fl.price)}{fl.is_estimate ? " (est.)" : ""}
                          </p>
                          <p className="text-xs text-[#7a6f65]">per traveller</p>
                          {totalPrice > 0 && travelers > 1 && (
                            <p className="text-[11px] text-[#7a6f65] mt-0.5">
                              ₹{formatINR(totalPrice)} total for {travelers}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </motion.div>
            )}

            {/* TRAINS TAB */}
            {activeTab === "trains" && (
              <motion.div key="trains" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-3">
                {trains.length === 0 ? (
                  <div className="bg-white border border-[#e8e2d8] rounded-2xl p-8 text-center">
                    <p className="text-sm text-[#7a6f65]">No trains found.</p>
                  </div>
                ) : (
                  trains.map((tr, tIdx) => {
                    const totalPrice = toNumber(tr.price_total);
                    const hasRealData = tr.train_number && tr.train_number !== "EST";
                    const intermediateStations = tr.intermediate_stations || [];

                    return (
                      <div key={tIdx} className="bg-white border border-[#e8e2d8] rounded-2xl p-5 hover:shadow-md transition-shadow">
                        {/* Main train info row */}
                        <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
                          <div className="flex items-center gap-4 flex-1 min-w-0">
                            <div className="w-11 h-11 rounded-xl bg-[#fdf1ec] flex items-center justify-center shrink-0">
                              <Train className="w-5 h-5 text-[#d4603a]" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-xs font-semibold text-[#d4603a] uppercase">
                                  {tr.name || "Train"}
                                </p>
                                {hasRealData && tr.train_type && (
                                  <span className="text-[10px] font-semibold text-white px-2 py-0.5 rounded bg-[#d4603a]">
                                    {tr.train_type}
                                  </span>
                                )}
                              </div>
                              <p className="text-sm font-bold text-[#1a1714] truncate">
                                {tr.train_number && tr.train_number !== "N/A"
                                  ? `Train ${tr.train_number}`
                                  : "Train details unavailable"}
                              </p>
                              <p className="text-xs text-[#7a6f65] mt-0.5 flex items-center gap-2 flex-wrap">
                                <span>{tr.duration || "—"}</span>
                                <span>·</span>
                                <span>{tr.travel_class || "—"}</span>
                                <span>·</span>
                                <span>{tr.is_estimate ? "Estimated fare" : "Live fare"}</span>
                              </p>
                            </div>
                          </div>

                          <div className="text-right flex-shrink-0">
                            <p className="text-xl font-bold text-[#16a34a]">
                              {formatFlightPrice(tr.price)}{tr.is_estimate ? " (est.)" : ""}
                            </p>
                            <p className="text-xs text-[#7a6f65]">per traveller</p>
                            {totalPrice > 0 && travelers > 1 && (
                              <p className="text-[11px] text-[#7a6f65] mt-0.5">
                                ₹{formatINR(totalPrice)} total for {travelers}
                              </p>
                            )}
                            <a
                              href={tr.booking_url || `https://www.irctc.co.in`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block mt-2 text-xs font-semibold text-white bg-[#d4603a] hover:bg-[#bf5432] px-3 py-1.5 rounded-lg transition-all"
                            >
                              Book on IRCTC
                            </a>
                          </div>
                        </div>

                        {/* Route & timing row */}
                        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#e8e2d8]">
                          <div className="flex items-center gap-4 flex-1 min-w-0">
                            <div className="text-center min-w-[100px]">
                              <p className="text-lg font-bold text-[#1a1714]">
                                {tr.departure_time || "—"}
                              </p>
                              <p className="text-xs font-semibold text-[#d4603a] mt-0.5 bg-[#fdf1ec] px-2 py-0.5 rounded-md inline-block">
                                {tr.departure_station || "—"}
                              </p>
                              <p className="text-[11px] text-[#7a6f65] mt-0.5">Departure</p>
                            </div>
                            <div className="text-[#c8bfb5] text-lg font-bold">🚂</div>
                            <div className="text-center min-w-[100px]">
                              <p className="text-lg font-bold text-[#1a1714]">
                                {tr.arrival_time || "—"}
                              </p>
                              <p className="text-xs font-semibold text-[#d4603a] mt-0.5 bg-[#fdf1ec] px-2 py-0.5 rounded-md inline-block">
                                {tr.arrival_station || "—"}
                              </p>
                              <p className="text-[11px] text-[#7a6f65] mt-0.5">Arrival</p>
                            </div>
                          </div>
                        </div>

                        {/* Intermediate stations / Route description */}
                        {(hasRealData && intermediateStations.length > 0) && (
                          <div className="mt-3 pt-3 border-t border-[#e8e2d8]">
                            <p className="text-[11px] font-semibold text-[#7a6f65] uppercase tracking-wider mb-2">
                              Route: {tr.departure_station || tr.origin_code} → {tr.arrival_station || tr.dest_code}
                            </p>
                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                              <span className="font-medium text-[#1a1714] bg-[#fdf1ec] px-2 py-0.5 rounded border border-[#e8e2d8]">
                                {tr.departure_station || tr.origin_code}
                              </span>
                              {intermediateStations.slice(0, 8).map((station, sIdx) => (
                                <span key={sIdx} className="flex items-center gap-1.5 text-[#7a6f65]">
                                  <span className="text-[#c8bfb5]">→</span>
                                  <span className="bg-[#f8f6f2] px-2 py-0.5 rounded border border-[#e8e2d8]">
                                    {station}
                                  </span>
                                </span>
                              ))}
                              {intermediateStations.length > 8 && (
                                <span className="flex items-center gap-1.5 text-[#7a6f65]">
                                  <span className="text-[#c8bfb5]">→</span>
                                  <span className="bg-[#fef3c7] px-2 py-0.5 rounded border border-[#f59e0b]/30 text-[#b45309]">
                                    +{intermediateStations.length - 8} more
                                  </span>
                                </span>
                              )}
                              <span className="flex items-center gap-1.5 text-[#7a6f65]">
                                <span className="text-[#c8bfb5]">→</span>
                                <span className="font-medium text-[#1a1714] bg-[#fdf1ec] px-2 py-0.5 rounded border border-[#e8e2d8]">
                                  {tr.arrival_station || tr.dest_code}
                                </span>
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Route description for fallback estimates */}
                        {!hasRealData && tr.route_description && (
                          <div className="mt-3 pt-3 border-t border-[#e8e2d8]">
                            <p className="text-[11px] text-[#7a6f65] italic">
                              Typical route: {tr.route_description}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </motion.div>
            )}

            {/* SUMMARY TAB */}
            {activeTab === "summary" && (
              <motion.div key="summary" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                {/* Estimated Trip Cost Card */}
                <div className="bg-gradient-to-br from-[#fdf1ec] via-white to-[#f0fdf4] border border-[#e8e2d8] rounded-2xl p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-5 border-b border-[#e8e2d8]/60 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-[#d4603a] text-white flex items-center justify-center shrink-0 shadow-md shadow-[#d4603a]/20">
                        <IndianRupee className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-[#1a1714]">Estimated Trip Cost</h3>
                        <p className="text-xs text-[#7a6f65]">
                          {costs
                            ? costs.isPartial
                              ? `Partial estimate — ${
                                  costs.hasHotels ? "transport" : "hotels"
                                } unavailable`
                              : `Hotel + transport (cheaper of flight/train) for ${travelers} traveller${
                                  travelers > 1 ? "s" : ""
                                }`
                            : "Live pricing was not available for this plan"}
                        </p>
                      </div>
                    </div>
                    {costs && (
                      <div className="bg-[#16a34a] text-white px-4 py-2.5 rounded-xl text-right shadow-sm">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/90">Approx. Range</p>
                        <p className="text-xl font-extrabold tracking-tight">
                          ₹{formatINR(costs.minTotal)} – ₹{formatINR(costs.maxTotal)}
                        </p>
                      </div>
                    )}
                  </div>

                  {costs ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div className="bg-white border border-[#e8e2d8] rounded-xl p-3.5 shadow-2xs">
                        <span className="text-[11px] font-semibold text-[#b45309] uppercase tracking-wider block mb-1">Hotel Range</span>
                        <p className="text-sm font-bold text-[#1a1714]">
                          {costs.hasHotels
                            ? `₹${formatINR(costs.minH)} – ₹${formatINR(costs.maxH)}`
                            : "Unavailable"}
                        </p>
                        <p className="text-[11px] text-[#7a6f65]">per room / night</p>
                      </div>
                      <div className="bg-white border border-[#e8e2d8] rounded-xl p-3.5 shadow-2xs">
                        <span className="text-[11px] font-semibold text-[#0369a1] uppercase tracking-wider block mb-1">Transport Fare (cheaper)</span>
                        <p className="text-sm font-bold text-[#1a1714]">
                          {costs.hasTransport
                            ? `₹${formatINR(costs.minT)} – ₹${formatINR(costs.maxT)}`
                            : "Unavailable"}
                        </p>
                        <p className="text-[11px] text-[#7a6f65]">per traveller</p>
                      </div>
                      <div className="bg-[#f0fdf4] border border-[#4ade80]/40 rounded-xl p-3.5 shadow-2xs">
                        <span className="text-[11px] font-semibold text-[#15803d] uppercase tracking-wider block mb-1">
                          {costs.isPartial
                            ? "Estimated Total (partial)"
                            : `Full Stay (${costs.nights} Night${costs.nights > 1 ? "s" : ""} + Transport)`}
                        </span>
                        <p className="text-sm font-bold text-[#16a34a]">
                          ₹{formatINR(costs.minTotal)} – ₹{formatINR(costs.maxTotal)}
                        </p>
                        <p className="text-[11px] text-[#7a6f65]">
                          {costs.rooms} room{costs.rooms > 1 ? "s" : ""} · {travelers} traveller{travelers > 1 ? "s" : ""}
                          {costs.isPartial ? " · excludes unavailable pricing" : ""}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-[#7a6f65]">
                      No live hotel or transport prices were returned, so a cost estimate
                      cannot be calculated.
                    </p>
                  )}
                </div>

                <div className="bg-white border border-[#e8e2d8] rounded-2xl p-6">
                  <h3 className="text-sm font-bold text-[#1a1714] flex items-center gap-2 mb-3">
                    <Sparkles className="w-4 h-4 text-[#d4603a]" />
                    AI Trip Overview
                  </h3>
                  <p className="text-sm text-[#7a6f65] leading-relaxed whitespace-pre-line">
                    {summary || "No AI summary was generated for this plan."}
                  </p>
                </div>

                {tips.length > 0 && (
                  <div className="bg-white border border-[#e8e2d8] rounded-2xl p-6">
                    <h3 className="text-sm font-bold text-[#1a1714] flex items-center gap-2 mb-4">
                      <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
                      Travel Tips
                    </h3>
                    <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {tips.map((tip, tIdx) => (
                        <li key={tIdx} className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f8f6f2] border border-[#e8e2d8] text-xs text-[#7a6f65] leading-relaxed">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a] mt-1.5 shrink-0" />
                          {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            )}

          </AnimatePresence>
        </main>

        {/* ── Explore Activity Modal ── */}
        <ExploreActivityModal
          isOpen={activityModal.isOpen}
          onClose={closeActivityModal}
          activity={activityModal.activity}
          destination={destination}
          dayNumber={activityModal.dayNumber}
        />

        {/* ── Explore Hotel Modal ── */}
        <ExploreHotelModal
          isOpen={hotelModal.isOpen}
          onClose={closeHotelModal}
          hotel={hotelModal.hotel}
          destination={destination}
        />

        {/* ── Confirm delete modal ── */}
        <ConfirmModal
          isOpen={showConfirm}
          title="Delete this trip plan?"
          message="This will permanently delete your trip plan. This cannot be undone."
          confirmLabel="Delete"
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setShowConfirm(false)}
        />
      </div>
    </PageWrapper>
  );
}
