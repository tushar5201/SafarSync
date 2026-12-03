"use client";

import React, { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Image, MapPin, Star, DollarSign, Wifi, Car, Utensils,
  Dumbbell, Waves, Sparkles, ParkingCircle, Shield, Heart,
  ChevronLeft, ChevronRight, ExternalLink, Loader2,
  Bed, Bath, Ruler, Users, Calendar, Clock, CheckCircle,
  FileText, Tag, Map, Building2, BarChart2,
} from "lucide-react";

/**
 * ExploreHotelModal - For hotel deep-dive exploration
 * DESIGN: Flipkart/Amazon-style product detail page in modal
 * - Left: Large image carousel with thumbnails
 * - Right: Hotel name, rating, price, amenities, rooms, location, reviews
 *
 * IMAGE PIPELINE (tried in order until one returns results):
 * 1. Unsplash API (best quality, needs NEXT_PUBLIC_UNSPLASH_ACCESS_KEY)
 * 2. Pexels API (great travel coverage, needs NEXT_PUBLIC_PEXELS_API_KEY)
 * 3. Openverse API (free, no key - CC images from Flickr, Wikimedia, museums)
 * 4. Wikimedia Commons search API (free, no key)
 * 5. Wikipedia pageimages (final fallback - notable places only)
 *
 * FUTURE-READY: Room size comparison, multi-website price comparison,
 * availability calendar, loyalty points, virtual tours
 */
export default function ExploreHotelModal({
  isOpen,
  onClose,
  hotel,
  destination,
}) {
  const [activeTab, setActiveTab] = useState("overview");
  const [photos, setPhotos] = useState([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState({ photos: true });
  const [expandedSections, setExpandedSections] = useState({
    amenities: true,
    policies: true,
    rooms: true,
  });
  const modalRef = useRef(null);

  const TABS = [
    { id: "overview", label: "Overview", icon: Building2 },
    { id: "photos", label: "Photos", icon: Image, count: photos.length },
    { id: "rooms", label: "Rooms & Rates", icon: Bed, badge: "compare" },
    { id: "amenities", label: "Amenities", icon: Wifi },
    { id: "location", label: "Location", icon: MapPin },
    { id: "reviews", label: "Reviews", icon: Star, badge: hotel?.rating ? `${hotel.rating}/5` : null },
    { id: "policies", label: "Policies", icon: FileText },
  ];

  // ---- Image fetch helpers ----
  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

  const fetchSerpApiImages = async (searchTerm) => {
    try {
      const resp = await fetch(`${API_BASE}/trips/images?q=${encodeURIComponent(searchTerm)}`, {
        credentials: "include",
      });
      if (!resp.ok) return [];
      const data = await resp.json();
      return data.images
        ?.filter((img) => img.url)
        .map((img) => img.url)
        .slice(0, 4) || [];
    } catch (e) {
      console.warn("SerpAPI image fetch failed:", e);
      return [];
    }
  };

  const fetchUnsplashImages = async (searchTerm) => {
    const key = process.env.NEXT_PUBLIC_UNSPLASH_ACCESS_KEY;
    if (!key) return [];
    try {
      const resp = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
          searchTerm
        )}&per_page=10&orientation=landscape&client_id=${key}`
      );
      if (!resp.ok) return [];
      const data = await resp.json();
      return data.results
        ?.filter((r) => r.urls?.regular)
        .map((r) => r.urls.regular)
        .slice(0, 4) || [];
    } catch (e) {
      console.warn("Unsplash fetch failed:", e);
      return [];
    }
  };

  const fetchPexelsImages = async (searchTerm) => {
    const key = process.env.NEXT_PUBLIC_PEXELS_API_KEY;
    if (!key) return [];
    try {
      const resp = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(
          searchTerm
        )}&per_page=10&orientation=landscape`,
        { headers: { Authorization: key } }
      );
      if (!resp.ok) return [];
      const data = await resp.json();
      return data.photos
        ?.filter((r) => r.src?.large)
        .map((r) => r.src.large)
        .slice(0, 4) || [];
    } catch (e) {
      console.warn("Pexels fetch failed:", e);
      return [];
    }
  };

  const fetchOpenverseImages = async (searchTerm) => {
    try {
      const resp = await fetch(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
          searchTerm
        )}&page_size=10&license_type=all`
      );
      const data = await resp.json();
      return data.results
        ?.filter((r) => r.url)
        .map((r) => r.url)
        .slice(0, 4) || [];
    } catch (e) {
      console.warn("Openverse fetch failed:", e);
      return [];
    }
  };

  const fetchWikimediaImages = async (searchTerm) => {
    try {
      const searchResp = await fetch(
        `https://commons.wikimedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          searchTerm
        )}&format=json&origin=*&srlimit=10`
      );
      const searchData = await searchResp.json();
      const pages = searchData.query?.search || [];

      const titles = pages
        .map((p) => p.title)
        .filter((t) => t.startsWith("File:"));

      if (titles.length === 0) return [];

      const fileTitles = titles.join("|");
      const infoResp = await fetch(
        `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
          fileTitles
        )}&prop=imageinfo&iiprop=url&iiurlwidth=1024&format=json&origin=*`
      );
      const infoData = await infoResp.json();
      const imagePages = infoData.query?.pages || {};

      return Object.values(imagePages)
        .map((page) => page.imageinfo?.[0]?.url)
        .filter(Boolean)
        .slice(0, 4);
    } catch (e) {
      console.warn("Wikimedia fetch failed:", e);
      return [];
    }
  };

  const fetchWikipediaImages = async (searchTerm) => {
    try {
      const wikiResp = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          searchTerm
        )}&format=json&srlimit=1&origin=*`
      );
      const wikiData = await wikiResp.json();
      const pageTitle = wikiData.query?.search?.[0]?.title;

      if (!pageTitle) return [];

      const imageResp = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&pithumbsize=1024&titles=${encodeURIComponent(
          pageTitle
        )}&format=json&origin=*`
      );
      const imageData = await imageResp.json();
      const pages = imageData.query?.pages || {};
      const pageId = Object.keys(pages)[0];
      const thumb = pages[pageId]?.thumbnail;

      return thumb?.source ? [thumb.source] : [];
    } catch (e) {
      console.warn("Wikipedia fetch failed:", e);
      return [];
    }
  };

  // ---- Fetch photos on open ----
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading({ photos: true });
    setPhotos([]);
    setPhotoIndex(0);

    const searchTerm = `${hotel.name} ${destination} hotel`.trim();

    const fetchImages = async () => {
      // Try sources in order until one returns results
      const sources = [
        () => fetchSerpApiImages(searchTerm),
        () => fetchUnsplashImages(searchTerm),
        () => fetchPexelsImages(searchTerm),
        () => fetchOpenverseImages(searchTerm),
        () => fetchWikimediaImages(searchTerm),
        () => fetchWikipediaImages(searchTerm),
      ];

      for (const fetchSource of sources) {
        const result = await fetchSource();
        if (result.length > 0) {
          if (!cancelled) {
            setPhotos(result);
            setLoading({ photos: false });
          }
          return;
        }
      }

      if (!cancelled) {
        setPhotos([]);
        setLoading({ photos: false });
      }
    };

    fetchImages();
    return () => { cancelled = true; };
  }, [isOpen, hotel, destination]);

  // ---- Keyboard navigation ----
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && activeTab === "photos")
        setPhotoIndex((i) => (i - 1 + photos.length) % photos.length);
      if (e.key === "ArrowRight" && activeTab === "photos")
        setPhotoIndex((i) => (i + 1) % photos.length);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, activeTab, photos.length, onClose]);

  // ---- Trap focus ----
  useEffect(() => {
    if (isOpen) {
      modalRef.current?.focus();
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  if (!isOpen) return null;

  // ============================================================
  // HELPER DATA
  // ============================================================

  const formatPrice = (price) => {
    if (!price) return "—";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(price);
  };

  // Room types - MOCK DATA (replace with real API later)
  // FUTURE: This will come from hotel aggregator APIs with real-time rates
  const roomTypes = [
    {
      id: "standard",
      name: "Standard Room",
      description: "Cozy room with essential amenities, perfect for solo travelers or couples.",
      size: "220 sq ft / 20 sq m",
      maxOccupancy: 2,
      bedType: "1 Queen Bed",
      basePrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 0.8) : 3500,
      originalPrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 1.1) : 4800,
      amenities: ["WiFi", "AC", "TV", "Private Bath", "Work Desk"],
      cancellationPolicy: "Free cancellation until 24h before check-in",
      mealPlan: "Room Only",
      refundable: true,
    },
    {
      id: "deluxe",
      name: "Deluxe Room",
      description: "Spacious room with upgraded furnishings and better views.",
      size: "320 sq ft / 30 sq m",
      maxOccupancy: 3,
      bedType: "1 King Bed or 2 Twins",
      basePrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 1.0) : 4500,
      originalPrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 1.3) : 6000,
      amenities: ["WiFi", "AC", "Smart TV", "Private Bath", "Work Desk", "Minibar", "Balcony"],
      cancellationPolicy: "Free cancellation until 48h before check-in",
      mealPlan: "Breakfast Included",
      refundable: true,
      popular: true,
    },
    {
      id: "suite",
      name: "Executive Suite",
      description: "Separate living area, premium amenities, and priority services.",
      size: "500 sq ft / 46 sq m",
      maxOccupancy: 4,
      bedType: "1 King Bed + Sofa Bed",
      basePrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 1.8) : 8500,
      originalPrice: hotel?.price_per_night ? Math.round(hotel.price_per_night * 2.2) : 11000,
      amenities: ["WiFi", "AC", "Smart TV", "Luxury Bath", "Work Desk", "Minibar", "Balcony", "Living Area", "Bathtub", "Priority Check-in"],
      cancellationPolicy: "Free cancellation until 72h before check-in",
      mealPlan: "Breakfast + Dinner",
      refundable: true,
      premium: true,
    },
  ];

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${hotel.name} ${hotel.address || destination}`
  )}`;

  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${hotel.name} ${destination} hotel room tour`
  )}`;

  const googleImagesUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
    `${hotel.name} ${destination} hotel`
  )}`;

  const bingImagesUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(
    `${hotel.name} ${destination} hotel`
  )}`;

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotel-modal-title"
      >
        <motion.div
          ref={modalRef}
          tabIndex={-1}
          className="relative w-full max-w-6xl max-h-[95vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* STICKY HEADER */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 p-5 border-b border-[#e8e2d8] bg-[#faf9f6] sticky top-0 z-20">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
                {hotel.rating && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-yellow-50 text-yellow-700 rounded-full font-semibold">
                    <Star className="w-3 h-3 fill-current" />
                    {hotel.rating}
                    {hotel.review_count && (
                      <span className="text-[#7a6f65] font-normal ml-1">({hotel.review_count.toLocaleString("en-IN")} reviews)</span>
                    )}
                  </span>
                )}
                {hotel.price_per_night && (
                  <span className="px-2.5 py-1 bg-[#d4603a]/10 text-[#d4603a] rounded-full font-semibold text-sm">
                    {formatPrice(hotel.price_per_night)}/night
                  </span>
                )}
              </div>
              <h2 id="hotel-modal-title" className="text-xl font-bold text-[#1a1714] leading-tight pr-10">
                {hotel.name}
              </h2>
              <p className="text-sm text-[#7a6f65] mt-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {hotel.address || destination}
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-[#e8e2d8] text-[#7a6f65] hover:text-[#1a1714] hover:bg-[#f8f6f2] transition-all shrink-0"
              aria-label="Close"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* TAB BAR */}
          <div className="flex border-b border-[#e8e2d8] bg-white sticky top-16 z-20 overflow-x-auto px-2 pb-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const hasBadge = tab.badge !== null;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? "border-[#d4603a] text-[#d4603a]"
                      : "border-transparent text-[#7a6f65] hover:text-[#1a1714] hover:border-[#e8e2d8]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {hasBadge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#f8f6f2] text-[#7a6f65]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* CONTENT */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-5xl mx-auto">
              <AnimatePresence mode="wait">
                {/* OVERVIEW TAB */}
                {activeTab === "overview" && (
                  <motion.div
                    key="overview"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    {/* Flipkart-style: Image Left, Details Right */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Main Image (Left - 8 cols) */}
                      <div className="lg:col-span-8 space-y-4">
                        {loading.photos ? (
                          <div className="aspect-video bg-[#f8f6f2] rounded-xl flex items-center justify-center">
                            <Loader2 className="w-8 h-8 animate-spin text-[#d4603a]" />
                          </div>
                        ) : photos.length === 0 ? (
                          <div className="aspect-video bg-[#f8f6f2] rounded-xl flex flex-col items-center justify-center text-center p-8">
                            <Building2 className="w-16 h-16 text-[#b8b0a6] mb-4" />
                            <h3 className="text-sm font-semibold text-[#1a1714] mb-2">No photos found</h3>
                            <p className="text-xs text-[#7a6f65] mb-6 max-w-xs mx-auto leading-relaxed">
                              No free images available for "{hotel.name}" in {destination}.
                            </p>
                            <div className="flex flex-col sm:flex-row gap-3 justify-center">
                              <a
                                href={googleImagesUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#f8f6f2] border border-[#e8e2d8] text-[#7a6f65] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] hover:bg-[#fdf1ec] transition-all"
                              >
                                <Image className="w-4 h-4" />
                                Google Images
                              </a>
                              <a
                                href={bingImagesUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#f8f6f2] border border-[#e8e2d8] text-[#7a6f65] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] hover:bg-[#fdf1ec] transition-all"
                              >
                                Bing Images
                              </a>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="relative aspect-video rounded-xl overflow-hidden bg-[#f8f6f2]">
                              <img
                                src={photos[photoIndex]}
                                alt={`${hotel.name} - photo ${photoIndex + 1} of ${photos.length}`}
                                className="w-full h-full object-cover transition-opacity duration-300"
                                loading={photoIndex === 0 ? "eager" : "lazy"}
                                onError={(e) => {
                                  setPhotoIndex((i) => (i + 1) % photos.length);
                                }}
                              />
                              {photos.length > 1 && (
                                <>
                                  <button
                                    onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center z-10"
                                    aria-label="Previous photo"
                                  >
                                    <ChevronLeft className="w-5 h-5" />
                                  </button>
                                  <button
                                    onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center z-10"
                                    aria-label="Next photo"
                                  >
                                    <ChevronRight className="w-5 h-5" />
                                  </button>
                                </>
                              )}
                              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/70 text-white text-xs px-3 py-1.5 rounded-full">
                                {photoIndex + 1} / {photos.length}
                              </div>
                            </div>

                            {photos.length > 1 && (
                              <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                                {photos.map((img, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => setPhotoIndex(idx)}
                                    className={`shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 transition-all ${
                                      idx === photoIndex
                                        ? "border-[#d4603a] ring-2 ring-[#d4603a]/20 shadow-md"
                                        : "border-transparent hover:border-[#e8e2d8]"
                                    }`}
                                    aria-label={`View photo ${idx + 1}`}
                                  >
                                    <img
                                      src={img}
                                      alt=""
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                      onError={(e) => {
                                        e.currentTarget.src = `https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/PNG_transparency_demonstration_1.png/200px-PNG_transparency_demonstration_1.png`;
                                      }}
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Details Panel (Right - 4 cols) */}
                      <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
                        {/* Price */}
                        <div className="p-4 rounded-xl bg-[#fdf1ec] border border-[#f59e0b]/20">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-semibold text-[#b45309] uppercase tracking-wider">
                              Starting From
                            </span>
                            <span className="text-lg font-bold text-[#d4603a]">
                              {formatPrice(hotel?.price_per_night || 0)}
                            </span>
                          </div>
                          <p className="text-xs text-[#7a6f65]">per room / night</p>
                          {hotel?.is_estimate && (
                            <p className="text-xs text-[#7a6f65] mt-1">Estimated price</p>
                          )}
                        </div>

                        {/* Rating */}
                        {hotel?.rating && (
                          <div className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8]">
                            <div className="flex items-center gap-2 mb-2">
                              <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                              <span className="text-lg font-bold text-[#1a1714]">{hotel.rating}/5</span>
                              <span className="text-xs text-[#7a6f65]">
                                {hotel.review_count?.toLocaleString("en-IN") || "1,200+"} reviews
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Description */}
                        <div className="space-y-2">
                          <h4 className="text-sm font-semibold text-[#1a1714]">About this property</h4>
                          <p className="text-sm text-[#7a6f65] leading-relaxed">
                            {hotel.description || `Welcome to ${hotel.name}, a ${hotel.rating ? `${hotel.rating}-star` : "well-rated"} hotel in ${destination}. ${hotel.distance_from_center ? `Located just ${hotel.distance_from_center} from the city center.` : ""}`}
                          </p>
                        </div>

                        {/* Property Highlights */}
                        <div className="space-y-2">
                          <h4 className="text-sm font-semibold text-[#1a1714]">Property Highlights</h4>
                          <div className="flex flex-wrap gap-2">
                            {[
                              { label: "Free WiFi", icon: Wifi, color: "bg-blue-50 text-blue-700" },
                              { label: "Free Parking", icon: ParkingCircle, color: "bg-green-50 text-green-700" },
                              { label: "Pool", icon: Waves, color: "bg-cyan-50 text-cyan-700", show: hotel.rating >= 3.5 },
                              { label: "Spa", icon: Sparkles, color: "bg-purple-50 text-purple-700", show: hotel.rating >= 4 },
                              { label: "Gym", icon: Dumbbell, color: "bg-orange-50 text-orange-700", show: hotel.rating >= 3.5 },
                              { label: "Restaurant", icon: Utensils, color: "bg-red-50 text-red-700" },
                              { label: "24h Reception", icon: Clock, color: "bg-gray-50 text-gray-700" },
                              { label: "Airport Shuttle", icon: Car, color: "bg-pink-50 text-pink-700", show: hotel.rating >= 4 },
                            ].map((item, idx) =>
                              item.show !== false && (
                                <span key={idx} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${item.color}`}>
                                  <item.icon className="w-3.5 h-3.5" />
                                  {item.label}
                                </span>
                              )
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="space-y-2 pt-4 border-t border-[#e8e2d8]">
                          <a
                            href={googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#d4603a] text-white font-semibold text-sm hover:bg-[#bf5432] transition-all shadow-sm shadow-[#d4603a]/20"
                          >
                            <MapPin className="w-4 h-4" />
                            Open in Google Maps
                          </a>
                          {hotel.booking_url && (
                            <a
                              href={hotel.booking_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#e8e2d8] text-[#7a6f65] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] hover:bg-[#f8f6f2] transition-all"
                            >
                              <ExternalLink className="w-4 h-4" />
                              Book on Partner Site
                            </a>
                          )}
                          <a
                            href={youtubeSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#e8e2d8] text-[#7a6f65] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] hover:bg-[#f8f6f2] transition-all"
                          >
                            <Video className="w-4 h-4" />
                            Hotel Videos on YouTube
                          </a>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* PHOTOS TAB */}
                {activeTab === "photos" && (
                  <motion.div
                    key="photos"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-4"
                  >
                    {loading.photos ? (
                      <div className="aspect-video bg-[#f8f6f2] rounded-xl flex items-center justify-center">
                        <Loader2 className="w-8 h-8 animate-spin text-[#d4603a]" />
                      </div>
                    ) : photos.length === 0 ? (
                      <div className="aspect-video bg-[#f8f6f2] rounded-xl flex flex-col items-center justify-center text-center p-6">
                        <Image className="w-12 h-12 text-[#b8b0a6] mb-3" />
                        <p className="text-sm text-[#7a6f65]">No photos available</p>
                      </div>
                    ) : (
                      <>
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#f8f6f2]">
                          <img
                            src={photos[photoIndex]}
                            alt={`${hotel.name} - photo ${photoIndex + 1} of ${photos.length}`}
                            className="w-full h-full object-cover transition-opacity duration-300"
                            loading={photoIndex === 0 ? "eager" : "lazy"}
                          />
                          {photos.length > 1 && (
                            <>
                              <button
                                onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)}
                                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center"
                                aria-label="Previous photo"
                              >
                                <ChevronLeft className="w-5 h-5" />
                              </button>
                              <button
                                onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center"
                                aria-label="Next photo"
                              >
                                <ChevronRight className="w-5 h-5" />
                              </button>
                            </>
                          )}
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/70 text-white text-xs px-3 py-1.5 rounded-full">
                            {photoIndex + 1} / {photos.length}
                          </div>
                        </div>

                        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                          {photos.map((img, idx) => (
                            <button
                              key={idx}
                              onClick={() => setPhotoIndex(idx)}
                              className={`shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 transition-all ${
                                idx === photoIndex
                                  ? "border-[#d4603a] ring-2 ring-[#d4603a]/20 shadow-md"
                                  : "border-transparent hover:border-[#e8e2d8]"
                              }`}
                              aria-label={`View photo ${idx + 1}`}
                            >
                              <img src={img} alt="" className="w-full h-full object-cover" loading="lazy" />
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </motion.div>
                )}

                {/* ROOMS & RATES TAB */}
                {activeTab === "rooms" && (
                  <motion.div
                    key="rooms"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    {/* Price Comparison Header */}
                    <div className="bg-[#faf9f6] border border-[#e8e2d8] rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-semibold text-[#1a1714] flex items-center gap-2">
                          <Tag className="w-4.5 h-4.5 text-[#d4603a]" />
                          Price Comparison (Deluxe Room - Sample)
                        </h3>
                        <span className="text-xs text-[#7a6f65] bg-white px-2 py-0.5 rounded">
                          Real-time rates coming soon
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-xs text-[#7a6f65] uppercase tracking-wider border-b border-[#e8e2d8]">
                              <th className="pb-2 font-medium">Source</th>
                              <th className="pb-2 font-medium text-right">Price/Night</th>
                              <th className="pb-2 font-medium text-right">Original</th>
                              <th className="pb-2 font-medium text-right">Savings</th>
                              <th className="pb-2 font-medium">Perks</th>
                              <th className="pb-2 font-medium text-right">Rating</th>
                              <th className="pb-2 font-medium"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              { source: "Direct Website", price: roomTypes[1].basePrice, original: roomTypes[1].originalPrice, rating: 4.8, perks: ["Best rate guarantee", "Free breakfast"], link: hotel.booking_url || "#" },
                              { source: "Booking.com", price: roomTypes[1].basePrice + 200, original: roomTypes[1].originalPrice + 300, rating: 4.5, perks: ["Free cancellation", "Genius discount"], link: "#" },
                              { source: "MakeMyTrip", price: roomTypes[1].basePrice + 350, original: roomTypes[1].originalPrice + 500, rating: 4.3, perks: ["MMT Black benefits", "Easy EMI"], link: "#" },
                              { source: "Goibibo", price: roomTypes[1].basePrice + 150, original: roomTypes[1].originalPrice + 250, rating: 4.2, perks: ["GoCash rewards", "Instant discount"], link: "#" },
                            ].map((source, idx) => (
                              <tr key={idx} className={`border-b border-[#f0ebe5] ${idx === 0 ? "bg-[#fdf8f6]" : ""}`}>
                                <td className="py-3 font-medium text-[#1a1714]">{source.source}</td>
                                <td className="py-3 text-right font-bold text-[#d4603a]">{formatPrice(source.price)}</td>
                                <td className="py-3 text-right text-[#b8b0a6] line-through">{formatPrice(source.originalPrice)}</td>
                                <td className="py-3 text-right text-[#16a34a] font-medium">-{formatPrice(source.originalPrice - source.price)}</td>
                                <td className="py-3">
                                  <div className="flex flex-wrap gap-1">
                                    {source.perks.map((perk, pi) => (
                                      <span key={pi} className="text-[10px] px-1.5 py-0.5 bg-[#f0ebe5] text-[#7a6f65] rounded">{perk}</span>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-3 text-right flex items-center justify-end gap-1">
                                  <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                                  <span className="font-medium">{source.rating}</span>
                                </td>
                                <td className="py-3 text-right">
                                  <a
                                    href={source.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-[#d4603a] hover:underline flex items-center justify-end gap-1"
                                  >
                                    View Deal
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Room Types Cards */}
                    <div className="space-y-4">
                      <h3 className="font-semibold text-[#1a1714] flex items-center gap-2">
                        <Bed className="w-5 h-5 text-[#d4603a]" />
                        Available Room Types
                      </h3>
                      {roomTypes.map((room, rIdx) => (
                        <motion.div
                          key={room.id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: rIdx * 0.1 }}
                          className={`relative rounded-xl border overflow-hidden transition-all ${
                            room.popular ? "border-[#d4603a] ring-1 ring-[#d4603a]/20" : "border-[#e8e2d8] hover:border-[#d4603a]/40"
                          }`}
                        >
                          {room.popular && (
                            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#d4603a] to-[#bf5432]" />
                          )}
                          {room.premium && (
                            <div className="absolute top-3 right-3 px-2 py-0.5 bg-yellow-500 text-white text-xs font-bold rounded-full">
                              PREMIUM
                            </div>
                          )}
                          {room.popular && (
                            <div className="absolute top-3 right-3 px-2 py-0.5 bg-[#d4603a] text-white text-xs font-bold rounded-full">
                              MOST POPULAR
                            </div>
                          )}

                          <div className="p-5 sm:p-6 sm:flex sm:gap-6">
                            <div className="relative w-full sm:w-64 h-40 sm:h-auto sm:min-h-[180px] rounded-lg overflow-hidden bg-[#f8f6f2] shrink-0">
                              <div className="w-full h-full flex items-center justify-center text-[#b8b0a6]">
                                <Bed className="w-10 h-10" />
                              </div>
                            </div>
                            <div className="flex-1 min-w-0 mt-4 sm:mt-0">
                              <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                                <div>
                                  <h4 className="font-bold text-lg text-[#1a1714]">{room.name}</h4>
                                  <p className="text-sm text-[#7a6f65] mt-0.5">{room.description}</p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-2xl font-bold text-[#d4603a]">{formatPrice(room.basePrice)}</p>
                                  <p className="text-sm text-[#b8b0a6] line-through">{formatPrice(room.originalPrice)}</p>
                                  <p className="text-xs text-[#16a34a] font-medium mt-0.5">Save {formatPrice(room.originalPrice - room.basePrice)}</p>
                                  <p className="text-xs text-[#7a6f65] mt-1">per night</p>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 text-sm">
                                <div className="flex items-center gap-2 p-3 bg-[#faf9f6] rounded-lg">
                                  <Ruler className="w-4 h-4 text-[#7a6f65]" />
                                  <div>
                                    <p className="text-xs text-[#b8b0a6]">Size</p>
                                    <p className="font-medium text-[#1a1714]">{room.size}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 p-3 bg-[#faf9f6] rounded-lg">
                                  <Users className="w-4 h-4 text-[#7a6f65]" />
                                  <div>
                                    <p className="text-xs text-[#b8b0a6]">Max Guests</p>
                                    <p className="font-medium text-[#1a1714]">{room.maxOccupancy}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 p-3 bg-[#faf9f6] rounded-lg">
                                  <Bed className="w-4 h-4 text-[#7a6f65]" />
                                  <div>
                                    <p className="text-xs text-[#b8b0a6]">Bed Type</p>
                                    <p className="font-medium text-[#1a1714] truncate">{room.bedType}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 p-3 bg-[#faf9f6] rounded-lg">
                                  <Utensils className="w-4 h-4 text-[#7a6f65]" />
                                  <div>
                                    <p className="text-xs text-[#b8b0a6]">Meals</p>
                                    <p className="font-medium text-[#1a1714] truncate">{room.mealPlan}</p>
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2 mb-4">
                                {room.amenities.map((amenity, aIdx) => (
                                  <span key={aIdx} className="px-2.5 py-1 bg-[#f8f6f2] border border-[#e8e2d8] rounded-full text-xs text-[#7a6f65]">
                                    {amenity}
                                  </span>
                                ))}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#e8e2d8]">
                                <div className="flex items-center gap-2 text-sm text-[#7a6f65]">
                                  <FileText className="w-4 h-4" />
                                  <span>{room.cancellationPolicy}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {room.refundable && (
                                    <span className="flex items-center gap-1 text-xs text-[#16a34a] bg-[#16a34a]/10 px-2 py-1 rounded-full">
                                      <CheckCircle className="w-3 h-3" />
                                      Fully Refundable
                                    </span>
                                  )}
                                  <button className="px-4 py-2 bg-[#d4603a] text-white rounded-xl font-medium text-sm hover:bg-[#bf5432] transition-all flex items-center gap-2">
                                    Select
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>

                    <div className="p-4 bg-[#fef3e2] border border-[#fde8d0] rounded-xl">
                      <div className="flex items-start gap-3">
                        <Info className="w-5 h-5 text-[#d4603a] mt-0.5 shrink-0" />
                        <div className="text-sm text-[#7a6f65]">
                          <p className="font-medium text-[#d4603a] mb-1">Coming Soon: Enhanced Room Comparison</p>
                          <ul className="list-disc list-inside space-y-1 text-xs">
                            <li>Real-time availability calendar with date picker</li>
                            <li>Side-by-side room comparison (size, view, floor, amenities)</li>
                            <li>Multi-OTA price tracking with price drop alerts</li>
                            <li>Virtual 360° room tours</li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* AMENITIES TAB */}
                {activeTab === "amenities" && (
                  <motion.div
                    key="amenities"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {[
                        { category: "Room Features", icon: Bed, items: ["Air Conditioning", "Free WiFi", "Flat-screen TV", "Minibar", "Coffee/Tea Maker", "Work Desk", "Balcony/Patio", "Bathtub", "Soundproofing", "Blackout Curtains"] },
                        { category: "Hotel Facilities", icon: Building2, items: ["Swimming Pool", "Fitness Center", "Spa & Wellness", "Restaurant", "Bar/Lounge", "Room Service", "Laundry Service", "Business Center", "Conference Rooms", "Concierge"] },
                        { category: "Services", icon: Shield, items: ["24h Front Desk", "Airport Shuttle", "Free Parking", "Valet Parking", "Wake-up Service", "Currency Exchange", "Tour Desk", "Luggage Storage", "Daily Housekeeping", "Express Check-in/out"] },
                      ].map((cat, cIdx) => (
                        <div key={cat.category} className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8]">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-8 h-8 rounded-xl bg-[#d4603a]/10 text-[#d4603a] flex items-center justify-center">
                              <cat.icon className="w-4 h-4" />
                            </div>
                            <h4 className="font-semibold text-[#1a1714]">{cat.category}</h4>
                          </div>
                          <div className="space-y-1">
                            {cat.items.map((item, iIdx) => (
                              <div key={iIdx} className="flex items-center justify-between p-2 rounded bg-white">
                                <span className="text-sm text-[#7a6f65]">{item}</span>
                                <CheckCircle className="w-3.5 h-3.5 text-[#16a34a]" />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* LOCATION TAB */}
                {activeTab === "location" && (
                  <motion.div
                    key="location"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-4"
                  >
                    <div className="aspect-video rounded-xl overflow-hidden border border-[#e8e2d8]">
                      <iframe
                        src={`https://www.google.com/maps/embed/v1/place?key=AIzaSyBFw0Qbyq9zTFTd-tUY6dZWTgaQzuU17R8&q=${encodeURIComponent(
                          `${hotel.name} ${hotel.address || destination}`
                        )}`}
                        title={`Location of ${hotel.name}`}
                        className="w-full h-full"
                        frameBorder="0"
                        allowFullScreen
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    </div>
                    <div className="flex gap-3">
                      <a
                        href={googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#d4603a] text-white font-semibold text-sm hover:bg-[#bf5432] transition-all"
                      >
                        <MapPin className="w-4 h-4" />
                        Open in Google Maps
                      </a>
                      <button
                        onClick={() => navigator.clipboard.writeText(googleMapsUrl)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white border border-[#e8e2d8] text-[#1a1714] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] transition-all"
                      >
                        <ExternalLink className="w-4 h-4" />
                        Copy Link
                      </button>
                    </div>
                    <div className="pt-4 border-t border-[#e8e2d8]">
                      <h3 className="font-semibold text-[#1a1714] mb-3 flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-[#d4603a]" />
                        Nearby Attractions
                      </h3>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                          { name: "City Center", dist: "0.5 km", walk: "6 min", icon: Building2 },
                          { name: "Railway Station", dist: "2.1 km", walk: "8 min drive", icon: MapPin },
                          { name: "Airport", dist: "18 km", walk: "35 min drive", icon: MapPin },
                          { name: "Popular Market", dist: "1.2 km", walk: "15 min", icon: Utensils },
                        ].map((place, idx) => (
                          <div key={idx} className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8] text-center">
                            <div className="w-10 h-10 rounded-xl bg-[#d4603a]/10 text-[#d4603a] flex items-center justify-center mx-auto mb-2">
                              <place.icon className="w-5 h-5" />
                            </div>
                            <p className="font-medium text-sm text-[#1a1714]">{place.name}</p>
                            <p className="text-xs text-[#7a6f65]">{place.dist} • {place.walk}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* REVIEWS TAB */}
                {activeTab === "reviews" && (
                  <motion.div
                    key="reviews"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    <div className="bg-[#faf9f6] border border-[#e8e2d8] rounded-xl p-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        <div className="flex items-center gap-5 text-center sm:text-left">
                          <div className="p-4 bg-white rounded-xl border border-[#e8e2d8]">
                            <p className="text-4xl font-bold text-[#1a1714]">{hotel.rating || 4.2}</p>
                            <p className="text-sm text-[#7a6f65]">out of 5</p>
                          </div>
                          <div>
                            <div className="flex items-center gap-2 mb-2">
                              <Star className="w-6 h-6 fill-yellow-400 text-yellow-400" />
                              <span className="text-lg font-bold text-[#1a1714]">Excellent</span>
                            </div>
                            <p className="text-sm text-[#7a6f65]">
                              Based on {hotel.review_count?.toLocaleString("en-IN") || "1,200+"} reviews
                            </p>
                          </div>
                        </div>
                        <div className="flex-1 max-w-md">
                          {[
                            { name: "Cleanliness", score: 4.4 },
                            { name: "Service", score: 4.3 },
                            { name: "Location", score: 4.5 },
                            { name: "Value for Money", score: 4.1 },
                          ].map((cat, idx) => (
                            <div key={idx} className="mb-2">
                              <div className="flex justify-between text-xs mb-1">
                                <span className="text-[#7a6f65]">{cat.name}</span>
                                <span className="font-medium text-[#1a1714]">{cat.score}/5</span>
                              </div>
                              <div className="h-2 bg-[#f0ebe5] rounded-full overflow-hidden">
                                <div className="h-full bg-[#d4603a] rounded-full transition-all duration-500" style={{ width: `${(cat.score / 5) * 100}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* POLICIES TAB */}
                {activeTab === "policies" && (
                  <motion.div
                    key="policies"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    <dl className="space-y-3">
                      {[
                        { title: "Check-in / Check-out", items: [{ label: "Check-in time", value: "2:00 PM - 12:00 AM" }, { label: "Check-out time", value: "11:00 AM" }] },
                        { title: "Cancellation & Prepayment", items: [{ label: "Cancellation policy", value: "Varies by room type" }, { label: "Prepayment", value: "No prepayment required" }] },
                        { title: "Children & Extra Beds", items: [{ label: "Children allowed", value: "All ages welcome" }, { label: "Extra beds", value: "₹1,500/night" }] },
                        { title: "Pets", items: [{ label: "Pets allowed", value: "Not allowed" }] },
                        { title: "Payment Methods", items: [{ label: "Accepted cards", value: "Visa, Mastercard, Amex, RuPay, UPI" }] },
                      ].map((section, sIdx) => (
                        <div key={section.title} className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8]">
                          <h4 className="font-semibold text-[#1a1714] mb-2">{section.title}</h4>
                          <div className="space-y-1">
                            {section.items.map((item, iIdx) => (
                              <div key={iIdx} className="flex justify-between p-2 rounded bg-white">
                                <span className="text-sm text-[#7a6f65]">{item.label}</span>
                                <span className="text-sm text-[#1a1714]">{item.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </dl>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}