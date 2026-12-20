"use client";

import { useMemo } from "react";
import Image from "next/image";
import type { SplashScreenProps } from "./SplashScreenRegistry";

export default function SplashScreenV4({
  logoUrl,
  brandName,
}: SplashScreenProps) {
  const activeBrandName = brandName || process.env.NEXT_PUBLIC_STORE_NAME || "Loading";
  const letters = useMemo(() => activeBrandName.split(""), [activeBrandName]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-foreground text-background select-none"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading {activeBrandName}, please wait...</span>

      {/* Sweeping Top-Up Gradient Curtain */}
      <div
        className="splash-v4-curtain fixed inset-0 z-20 pointer-events-none"
        aria-hidden="true"
      />

      {/* Centered Wave Text Section */}
      <section className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
        {logoUrl && (
          <div className="relative w-16 h-16 sm:w-20 sm:h-20 mb-6 rounded-full bg-background/10 p-2 border border-background/15 overflow-hidden">
            <div className="relative w-full h-full">
              <Image
                src={logoUrl}
                alt={activeBrandName}
                fill
                sizes="80px"
                className="object-contain rounded-full"
                priority
              />
            </div>
          </div>
        )}

        <h2 className="splash-v4-text flex flex-wrap justify-center text-3xl sm:text-5xl font-bold uppercase tracking-[0.18em] leading-tight text-background font-logo">
          {letters.map((char, i) => (
            <span
              key={i}
              className="splash-v4-char inline-block"
              style={{
                animationDelay: `${(0.9 + i * 0.1).toFixed(2)}s`,
                marginRight: char === " " ? "0.45rem" : "0px",
              }}
            >
              {char === " " ? "\u00A0" : char}
            </span>
          ))}
        </h2>

        <p className="mt-4 text-[11px] uppercase tracking-[0.35em] text-background/60 font-medium">
          Loading...
        </p>
      </section>

      <style jsx>{`
        .splash-v4-curtain {
          opacity: 0;
          background: linear-gradient(
            to right,
            var(--primary) 0%,
            color-mix(in srgb, var(--primary) 75%, var(--accent)) 100%
          );
          animation: splashV4PageUp 1s ease 0s forwards;
        }

        .splash-v4-char {
          opacity: 0;
          animation: splashV4LoadingText 2s infinite ease-in-out;
        }

        @keyframes splashV4PageUp {
          0% {
            transform: translateY(0%);
            opacity: 1;
          }
          99% {
            transform: translateY(-100%);
            opacity: 1;
          }
          100% {
            transform: translateY(-100%);
            opacity: 0;
          }
        }

        @keyframes splashV4LoadingText {
          0% {
            transform: translateY(0%);
            opacity: 1;
          }
          20% {
            transform: translateY(-60%);
            opacity: 1;
          }
          40% {
            transform: translateY(-100%);
            opacity: 0;
          }
          60% {
            opacity: 0;
          }
          80% {
            opacity: 0;
          }
          100% {
            transform: translateY(0%);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
}
