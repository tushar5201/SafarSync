"use client";

import React, { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Image, Video, Map, Star, Clock, Loader2, ChevronLeft,
  ChevronRight, ExternalLink, MapPin, Info,
} from "lucide-react";

/**
 * ExploreActivityModal - For itinerary activities/places
 * DESIGN: Flipkart/Amazon-style product detail layout in modal
 * - Left: Large image carousel with thumbnails below
 * - Right: Title, location, time, key points, actions
 *
 * IMAGE PIPELINE (tried in order until one returns results):
 * 1. Unsplash API (best quality, needs NEXT_PUBLIC_UNSPLASH_ACCESS_KEY)
 * 2. Pexels API (great travel coverage, needs NEXT_PUBLIC_PEXELS_API_KEY)
 * 3. Openverse API (free, no key - CC images from Flickr, Wikimedia, museums)
 * 4. Wikimedia Commons search API (free, no key)
 * 5. Wikipedia pageimages (final fallback - notable places only)
 *
 * DATA SOURCES:
 * - Videos: YouTube embed search + direct YouTube search link
 * - Key Points: Wikipedia extract (free API)
 */
export default function ExploreActivityModal({
  isOpen,
  onClose,
  activity,
  destination,
  dayNumber,
}) {
  const [activeTab, setActiveTab] = useState("photos");
  const [images, setImages] = useState([]);
  const [imageIndex, setImageIndex] = useState(0);
  const [keyPoints, setKeyPoints] = useState([]);
  const [videoUrl, setVideoUrl] = useState(null);
  const [loading, setLoading] = useState({ images: true, keyPoints: true, video: true });
  const modalRef = useRef(null);

  const TABS = [
    { id: "photos", label: "Photos", icon: Image, count: images.length },
    { id: "video", label: "Videos", icon: Video, count: videoUrl ? 1 : 0 },
    { id: "highlights", label: "Highlights", icon: Star, count: keyPoints.length },
    { id: "location", label: "Location", icon: Map, count: 1 },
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
      // Wikimedia Commons search API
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

      // Get image URLs for found files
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

  // ---- Fetch data on open ----
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading({ images: true, keyPoints: true, video: true });
    setImages([]);
    setKeyPoints([]);
    setVideoUrl(null);
    setImageIndex(0);

    const searchTerm = `${activity.title} ${destination}`.trim();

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
            setImages(result);
            setLoading((prev) => ({ ...prev, images: false }));
          }
          return;
        }
      }

      if (!cancelled) {
        setImages([]);
        setLoading((prev) => ({ ...prev, images: false }));
      }
    };

    // 2. Key Points from Wikipedia extract
    const fetchKeyPoints = async () => {
      try {
        const searchResp = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            searchTerm
          )}&format=json&srlimit=1&origin=*`
        );
        const searchData = await searchResp.json();
        const pageTitle = searchData.query?.search?.[0]?.title;

        if (pageTitle) {
          const extractResp = await fetch(
            `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&titles=${encodeURIComponent(
              pageTitle
            )}&format=json&origin=*`
          );
          const extractData = await extractResp.json();
          const pages = extractData.query?.pages || {};
          const pageId = Object.keys(pages)[0];
          const extract = pages[pageId]?.extract || "";

          const sentences = extract
            .split(/(?<=[.!?])\s+/)
            .filter((s) => s.length > 30)
            .slice(0, 6)
            .map((s) => s.trim());

          if (!cancelled && sentences.length > 0) {
            setKeyPoints(sentences);
          } else if (!cancelled) {
            setKeyPoints(generateFallbackKeyPoints(activity, destination));
          }
        } else {
          if (!cancelled) setKeyPoints(generateFallbackKeyPoints(activity, destination));
        }
      } catch (e) {
        console.warn("Wikipedia fetch failed:", e);
        if (!cancelled) setKeyPoints(generateFallbackKeyPoints(activity, destination));
      } finally {
        if (!cancelled) setLoading((prev) => ({ ...prev, keyPoints: false }));
      }
    };

    // 3. YouTube video
    const fetchVideo = async () => {
      try {
        const query = encodeURIComponent(
          `${activity.title} ${destination} travel guide`
        );
        const embedUrl = `https://www.youtube.com/embed/videoseries?listType=search&list=${query}&rel=0&modestbranding=1`;
        if (!cancelled) setVideoUrl(embedUrl);
      } catch (e) {
        console.warn("Video URL generation failed:", e);
      } finally {
        if (!cancelled) setLoading((prev) => ({ ...prev, video: false }));
      }
    };

    fetchImages();
    fetchKeyPoints();
    fetchVideo();

    return () => { cancelled = true; };
  }, [isOpen, activity, destination]);

  const generateFallbackKeyPoints = (act, dest) => [
    `Popular ${act.time?.toLowerCase() || "daytime"} activity in ${dest}.`,
    `Known for: ${act.description || "local experience and culture"}.`,
    `Location: ${act.location || dest}.`,
    `Estimated cost: ${act.estimated_cost ? `₹${act.estimated_cost.toLocaleString("en-IN")}` : "Free or varies"}.`,
    `Best visited during ${act.time || "daytime"} for optimal experience.`,
    `Check local timings and seasonal availability before visiting.`,
  ];

  // ---- Keyboard navigation ----
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && activeTab === "photos")
        setImageIndex((i) => (i - 1 + images.length) % images.length);
      if (e.key === "ArrowRight" && activeTab === "photos")
        setImageIndex((i) => (i + 1) % images.length);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, activeTab, images.length, onClose]);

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

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${activity.title} ${activity.location || destination}`
  )}`;

  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${activity.title} ${destination} travel guide`
  )}`;

  const googleImagesUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
    `${activity.title} ${destination}`
  )}`;

  const bingImagesUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(
    `${activity.title} ${destination}`
  )}`;

  const wikipediaUrl = `https://en.wikipedia.org/search?search=${encodeURIComponent(
    `${activity.title} ${destination}`
  )}`;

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
        aria-labelledby="modal-title"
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
          <div className="flex items-start justify-between p-5 border-b border-[#e8e2d8] bg-[#faf9f6] sticky top-0 z-20">
            <div className="flex-1 pr-4">
              <div className="flex items-center gap-2 text-xs text-[#7a6f65] mb-1">
                <span className="px-2 py-0.5 bg-[#d4603a]/10 text-[#d4603a] rounded-full font-medium">
                  Day {dayNumber}
                </span>
                <span className="px-2 py-0.5 bg-[#16a34a]/10 text-[#16a34a] rounded-full font-medium">
                  {activity.time}
                </span>
              </div>
              <h2 id="modal-title" className="text-xl font-bold text-[#1a1714] leading-tight">
                {activity.title}
              </h2>
              <p className="text-sm text-[#7a6f65] mt-0.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {activity.location || destination}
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
          <div className="flex border-b border-[#e8e2d8] bg-white sticky top-14 z-20 overflow-x-auto px-2 pb-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const count = tab.count;
              const disabled = count === 0 && loading[tab.id] === false;
              return (
                <button
                  key={tab.id}
                  onClick={() => !disabled && setActiveTab(tab.id)}
                  disabled={disabled}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-all whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? "border-[#d4603a] text-[#d4603a]"
                      : disabled
                      ? "border-transparent text-[#b8b0a6] cursor-not-allowed"
                      : "border-transparent text-[#7a6f65] hover:text-[#1a1714] hover:border-[#e8e2d8]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {count > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#f8f6f2] text-[#7a6f65]">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* CONTENT - FLIPKART STYLE: Image Left, Details Right */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-5xl mx-auto">
              <AnimatePresence mode="wait">
                {activeTab === "photos" && (
                  <motion.div
                    key="photos"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-5"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Main Image (Left - 8 cols) */}
                      <div className="lg:col-span-8 space-y-4">
                        {loading.images ? (
                          <div className="aspect-video bg-[#f8f6f2] rounded-xl flex items-center justify-center">
                            <Loader2 className="w-8 h-8 animate-spin text-[#d4603a]" />
                          </div>
                        ) : images.length === 0 ? (
                          <div className="aspect-video bg-[#f8f6f2] rounded-xl flex flex-col items-center justify-center text-center p-8">
                            <Image className="w-16 h-16 text-[#b8b0a6] mb-4" />
                            <h3 className="text-sm font-semibold text-[#1a1714] mb-2">No photos found</h3>
                            <p className="text-xs text-[#7a6f65] mb-6 max-w-xs mx-auto leading-relaxed">
                              No free images available for "{activity.title}" in {destination}.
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
                                src={images[imageIndex]}
                                alt={`${activity.title} - photo ${imageIndex + 1} of ${images.length}`}
                                className="w-full h-full object-cover transition-opacity duration-300"
                                loading={imageIndex === 0 ? "eager" : "lazy"}
                                onError={(e) => {
                                  setImageIndex((i) => (i + 1) % images.length);
                                }}
                              />
                              {images.length > 1 && (
                                <>
                                  <button
                                    onClick={() =>
                                      setImageIndex((i) => (i - 1 + images.length) % images.length)
                                    }
                                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center z-10"
                                    aria-label="Previous image"
                                  >
                                    <ChevronLeft className="w-5 h-5" />
                                  </button>
                                  <button
                                    onClick={() =>
                                      setImageIndex((i) => (i + 1) % images.length)
                                    }
                                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 backdrop-blur text-[#1a1714] shadow-lg hover:bg-white transition-all flex items-center justify-center z-10"
                                    aria-label="Next image"
                                  >
                                    <ChevronRight className="w-5 h-5" />
                                  </button>
                                </>
                              )}
                              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/70 text-white text-xs px-3 py-1.5 rounded-full">
                                {imageIndex + 1} / {images.length}
                              </div>
                            </div>

                            {images.length > 1 && (
                              <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                                {images.map((img, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => setImageIndex(idx)}
                                    className={`shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 transition-all ${
                                      idx === imageIndex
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
                        {/* Price/Cost */}
                        {activity.estimated_cost !== undefined && activity.estimated_cost !== null && (
                          <div className="p-4 rounded-xl bg-[#fdf1ec] border border-[#f59e0b]/20">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-semibold text-[#b45309] uppercase tracking-wider">
                                Estimated Cost
                              </span>
                              <span className="text-lg font-bold text-[#d4603a]">
                                ₹{activity.estimated_cost.toLocaleString("en-IN")}
                              </span>
                            </div>
                            <p className="text-xs text-[#7a6f65]">per person (approx.)</p>
                          </div>
                        )}

                        {/* Time */}
                        <div className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8]">
                          <div className="flex items-center gap-2 mb-1">
                            <Clock className="w-4 h-4 text-[#7a6f65]" />
                            <span className="text-sm font-semibold text-[#1a1714]">Time</span>
                          </div>
                          <p className="text-sm text-[#7a6f65]">{activity.time}</p>
                        </div>

                        {/* Key Points Summary */}
                        <div className="p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8]">
                          <div className="flex items-center gap-2 mb-3">
                            <Star className="w-4 h-4 text-[#d4603a]" />
                            <span className="text-sm font-semibold text-[#1a1714]">What to Know</span>
                          </div>
                          {loading.keyPoints ? (
                            <div className="space-y-2">
                              {[1, 2, 3].map((i) => (
                                <div key={i} className="h-5 bg-[#e8e2d8] rounded" />
                              ))}
                            </div>
                          ) : keyPoints.length === 0 ? (
                            <p className="text-sm text-[#7a6f65]">No highlights available</p>
                          ) : (
                            <ul className="space-y-2 text-sm text-[#7a6f65] leading-relaxed">
                              {keyPoints.map((point, idx) => (
                                <li key={idx} className="flex gap-2">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#d4603a] mt-1 shrink-0" />
                                  <span className="leading-relaxed">{point}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <a
                            href={wikipediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 inline-flex items-center gap-1 text-xs text-[#d4603a] hover:underline"
                          >
                            Read on Wikipedia
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>

                        {/* Actions */}
                        <div className="space-y-2">
                          <a
                            href={googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#d4603a] text-white font-semibold text-sm hover:bg-[#bf5432] transition-all shadow-sm shadow-[#d4603a]/20"
                          >
                            <MapPin className="w-4 h-4" />
                            Open in Google Maps
                          </a>
                          <a
                            href={youtubeSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#e8e2d8] text-[#7a6f65] font-semibold text-sm hover:border-[#d4603a]/40 hover:text-[#d4603a] hover:bg-[#f8f6f2] transition-all"
                          >
                            <Video className="w-4 h-4" />
                            Search YouTube Videos
                          </a>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* VIDEO TAB */}
                {activeTab === "video" && (
                  <motion.div
                    key="video"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-4"
                  >
                    {loading.video ? (
                      <div className="aspect-video bg-[#f8f6f2] rounded-xl flex items-center justify-center">
                        <Loader2 className="w-8 h-8 animate-spin text-[#d4603a]" />
                      </div>
                    ) : videoUrl ? (
                      <div className="aspect-video rounded-xl overflow-hidden bg-black">
                        <iframe
                          src={videoUrl}
                          title={`${activity.title} travel videos`}
                          className="w-full h-full"
                          frameBorder="0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    ) : (
                      <div className="aspect-video bg-[#f8f6f2] rounded-xl flex flex-col items-center justify-center text-center p-6">
                        <Video className="w-12 h-12 text-[#b8b0a6] mb-3" />
                        <p className="text-sm text-[#7a6f65]">No videos found</p>
                        <a
                          href={youtubeSearchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-sm text-[#d4603a] hover:underline"
                        >
                          Search on YouTube
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* HIGHLIGHTS TAB */}
                {activeTab === "highlights" && (
                  <motion.div
                    key="highlights"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="space-y-4"
                  >
                    {loading.keyPoints ? (
                      <div className="space-y-4">
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                          <div key={i} className="h-12 bg-[#f8f6f2] rounded-xl animate-pulse" />
                        ))}
                      </div>
                    ) : keyPoints.length === 0 ? (
                      <div className="text-center py-8 text-[#7a6f65]">
                        <Info className="w-10 h-10 mx-auto text-[#b8b0a6] mb-3" />
                        <p className="text-sm">No highlights available</p>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-3">
                          {keyPoints.map((point, idx) => (
                            <motion.div
                              key={idx}
                              initial={{ opacity: 0, x: -20 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: idx * 0.05 }}
                              className="flex gap-3 p-4 rounded-xl bg-[#faf9f6] border border-[#e8e2d8] hover:border-[#d4603a]/30 transition-all"
                            >
                              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[#d4603a]/10 text-[#d4603a] flex items-center justify-center">
                                <span className="text-sm font-bold">{idx + 1}</span>
                              </div>
                              <p className="text-sm text-[#1a1714] leading-relaxed pt-0.5 flex-1">
                                {point}
                              </p>
                            </motion.div>
                          ))}
                        </div>
                        <a
                          href={wikipediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm text-[#d4603a] hover:underline mt-2"
                        >
                          Read full Wikipedia article
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </>
                    )}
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
                          `${activity.title} ${activity.location || destination}`
                        )}`}
                        title={`Location of ${activity.title}`}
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