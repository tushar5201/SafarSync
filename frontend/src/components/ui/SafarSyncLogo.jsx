"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

/**
 * SafarSync Logo - Minimal animated logo for loading states
 * Features:
 * - Compass needle that rotates/points
 * - Pulse ring animation
 * - Path drawing animation on mount
 * - Multiple size variants
 * - Dark/light mode support
 */
export default function SafarSyncLogo({
  size = "md",
  variant = "loading", // 'loading' | 'static' | 'success'
  className = "",
  showText = false,
}) {
  const [isMounted, setIsMounted] = useState(false);
  const [isAnimating, setIsAnimating] = useState(true);
  const svgRef = useRef(null);

  // Size configurations
  const sizeConfig = {
    sm: { width: 32, height: 32, strokeWidth: 2.5, textSize: "text-xs" },
    md: { width: 48, height: 48, strokeWidth: 2, textSize: "text-sm" },
    lg: { width: 64, height: 64, strokeWidth: 1.5, textSize: "text-base" },
    xl: { width: 96, height: 96, strokeWidth: 1, textSize: "text-lg" },
  };

  const { width, height, strokeWidth, textSize } = sizeConfig[size];

  // Start animations on mount
  useEffect(() => {
    setIsMounted(true);
    if (variant !== "static") {
      setIsAnimating(true);
    }
  }, [variant]);

  // Stop animation when success
  useEffect(() => {
    if (variant === "success") {
      setIsAnimating(false);
    }
  }, [variant]);

  // Logo paths
  const compassCircle = {
    cx: width / 2,
    cy: height / 2,
    r: (width * 0.85) / 2 - strokeWidth,
  };

  const cardinalPoints = [
    { angle: -90, label: "N", y: compassCircle.cy - compassCircle.r - 4 },
    { angle: 90, label: "S", y: compassCircle.cy + compassCircle.r + 12 },
    { angle: 180, label: "E", x: compassCircle.cx + compassCircle.r + 8 },
    { angle: 0, label: "W", x: compassCircle.cx - compassCircle.r - 12 },
  ];

  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <div className="relative" style={{ width, height }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          className="transform transition-transform duration-300"
          style={{
            animation: variant === "loading" && isAnimating ? "gentleFloat 3s ease-in-out infinite" : "none",
          }}
        >
          <defs>
            {/* Gradient for the needle */}
            <linearGradient id="needleGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d4603a" />
              <stop offset="100%" stopColor="#bf5432" />
            </linearGradient>
            {/* Gradient for the circle */}
            <linearGradient id="circleGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d4603a" stopOpacity="0.2" />
              <stop offset="50%" stopColor="#f8f6f2" stopOpacity="0" />
              <stop offset="100%" stopColor="#d4603a" stopOpacity="0.2" />
            </linearGradient>
            {/* Filter for glow */}
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer pulse ring - only in loading variant */}
          {variant === "loading" && isAnimating && isMounted && (
            <motion.circle
              cx={compassCircle.cx}
              cy={compassCircle.cy}
              r={compassCircle.r + 4}
              fill="none"
              stroke="#d4603a"
              strokeWidth={1}
              strokeOpacity={0}
              initial={{ r: compassCircle.r, strokeOpacity: 0.4 }}
              animate={{ r: compassCircle.r + 12, strokeOpacity: 0 }}
              transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
              style={{ filter: "url(#glow)" }}
            />
          )}

          {/* Second pulse ring - delayed */}
          {variant === "loading" && isAnimating && isMounted && (
            <motion.circle
              cx={compassCircle.cx}
              cy={compassCircle.cy}
              r={compassCircle.r + 4}
              fill="none"
              stroke="#d4603a"
              strokeWidth={1}
              strokeOpacity={0}
              initial={{ r: compassCircle.r, strokeOpacity: 0.3 }}
              animate={{ r: compassCircle.r + 16, strokeOpacity: 0 }}
              transition={{ duration: 2.5, repeat: Infinity, ease: "easeOut", delay: 0.8 }}
            />
          )}

          {/* Main compass circle with drawing animation */}
          <motion.circle
            cx={compassCircle.cx}
            cy={compassCircle.cy}
            r={compassCircle.r}
            fill="none"
            stroke="url(#circleGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={isMounted ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: 1.2, ease: "easeOut" }}
          />

          {/* Cardinal direction markers */}
          {isMounted && cardinalPoints.map((point, i) => (
            <motion.text
              key={point.label}
              x={point.x || compassCircle.cx}
              y={point.y || compassCircle.cy}
              textAnchor="middle"
              dominantBaseline={point.y ? "middle" : "central"}
              fontSize={size === "sm" ? 6 : size === "md" ? 8 : 10}
              fontWeight="600"
              fill="#d4603a"
              opacity={0.6}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 0.6, scale: 1 }}
              transition={{ delay: 1.2 + i * 0.1, duration: 0.3 }}
            >
              {point.label}
            </motion.text>
          ))}

          {/* Compass needle */}
          <motion.g
            initial={{ rotate: -90 }}
            animate={{
              rotate: variant === "loading" && isAnimating
                ? 360
                : variant === "success"
                ? 0
                : -90,
            }}
            transition={{
              duration: variant === "loading" ? 3 : 0.8,
              repeat: variant === "loading" ? Infinity : 0,
              ease: variant === "loading" ? "linear" : "easeOut",
            }}
            style={{ transformOrigin: `${compassCircle.cx}px ${compassCircle.cy}px` }}
          >
            {/* Needle base */}
            <circle
              cx={compassCircle.cx}
              cy={compassCircle.cy}
              r={strokeWidth * 2.5}
              fill="url(#needleGradient)"
            />

            {/* North needle (longer) */}
            <motion.path
              d={`M ${compassCircle.cx} ${compassCircle.cy} L ${compassCircle.cx} ${compassCircle.cy - compassCircle.r * 0.85}`}
              stroke="url(#needleGradient)"
              strokeWidth={strokeWidth * 1.5}
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 1, duration: 0.5 }}
            >
              {/* Arrowhead */}
              <motion.polygon
                points={`${compassCircle.cx - strokeWidth * 1.5},${compassCircle.cy - compassCircle.r * 0.85 + strokeWidth * 2} ${compassCircle.cx},${compassCircle.cy - compassCircle.r * 0.85 - strokeWidth} ${compassCircle.cx + strokeWidth * 1.5},${compassCircle.cy - compassCircle.r * 0.85 + strokeWidth * 2}`}
                fill="url(#needleGradient)"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.3, duration: 0.2 }}
              />
            </motion.path>

            {/* South needle (shorter) */}
            <motion.path
              d={`M ${compassCircle.cx} ${compassCircle.cy} L ${compassCircle.cx} ${compassCircle.cy + compassCircle.r * 0.5}`}
              stroke="#d4603a"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeOpacity={0.5}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 1.1, duration: 0.4 }}
            />
          </motion.g>

          {/* Center dot */}
          <motion.circle
            cx={compassCircle.cx}
            cy={compassCircle.cy}
            r={strokeWidth * 1.2}
            fill="#d4603a"
            initial={{ scale: 0 }}
            animate={isMounted ? { scale: 1 } : { scale: 0 }}
            transition={{ delay: 1.4, duration: 0.3, type: "spring", stiffness: 300 }}
          />

          {/* Success checkmark */}
          {variant === "success" && isMounted && (
            <motion.g
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.8, duration: 0.4, type: "spring", stiffness: 300 }}
            >
              <circle
                cx={compassCircle.cx}
                cy={compassCircle.cy}
                r={compassCircle.r}
                fill="none"
                stroke="#16a34a"
                strokeWidth={strokeWidth}
              />
              <path
                d={`M ${compassCircle.cx - compassCircle.r * 0.3} ${compassCircle.cy} L ${compassCircle.cx - compassCircle.r * 0.1} ${compassCircle.cy + compassCircle.r * 0.2} L ${compassCircle.cx + compassCircle.r * 0.35} ${compassCircle.cy - compassCircle.r * 0.25}`}
                fill="none"
                stroke="#16a34a"
                strokeWidth={strokeWidth * 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </motion.g>
          )}
        </svg>

        {/* Loading dots below logo */}
        {variant === "loading" && isAnimating && (
          <div className="absolute bottom-[-24px] left-1/2 -translate-x-1/2 flex gap-1">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-[#d4603a]"
                initial={{ scale: 0, opacity: 0.3 }}
                animate={{ scale: [0, 1, 0], opacity: [0.3, 1, 0.3] }}
                transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: "easeInOut" }}
              />
            ))}
          </div>
        )}
      </div>

      {showText && (
        <motion.span
          className={`font-medium ${textSize} text-[#1a1714}`}
          initial={{ opacity: 0, y: 10 }}
          animate={isMounted ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
          transition={{ delay: 1.6, duration: 0.4 }}
        >
          SafarSync
        </motion.span>
      )}

      <style jsx global>{`
        @keyframes gentleFloat {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-4px) rotate(1deg); }
        }
      `}</style>
    </div>
  );
}