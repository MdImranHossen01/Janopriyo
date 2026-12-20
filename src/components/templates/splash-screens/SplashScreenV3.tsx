"use client";

import Image from "next/image";
import type { SplashScreenProps } from "./SplashScreenRegistry";

export default function SplashScreenV3({
  logoUrl,
  brandName,
}: SplashScreenProps) {
  const activeBrandName = brandName || process.env.NEXT_PUBLIC_STORE_NAME || "Store";

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-background text-foreground select-none"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading {activeBrandName}, please wait...</span>

      {/* Underlying Brand Reveal (Shown as the expanding line sweeps open) */}
      <div className="splash-v3-brand relative z-10 flex flex-col items-center justify-center text-center px-6">
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 mb-4">
          <Image
            src={logoUrl || "/logo.webp"}
            alt={activeBrandName}
            fill
            sizes="112px"
            className="object-contain"
            priority
          />
        </div>
        <h1 className="text-2xl sm:text-4xl font-black tracking-wider uppercase text-foreground font-logo">
          {activeBrandName}
        </h1>
      </div>

      {/* Primary Color Fullscreen Overlay */}
      <div className="splash-v3-wrapper fixed inset-0 z-20 bg-primary pointer-events-none">
        {/* Centered Progress Line -> Full Width -> Full Height Curtain */}
        <div className="splash-v3-loader bg-background" />
      </div>

      <style jsx>{`
        .splash-v3-wrapper {
          animation: splashV3WrapperFade 0.55s 2.25s ease forwards;
        }

        .splash-v3-loader {
          position: absolute;
          top: 50%;
          left: 50%;
          height: 5px;
          width: 0px;
          border-radius: 6px;
          transform: translate(-50%, -50%);
          animation:
            splashV3Fill 1.2s 0.1s cubic-bezier(0.22, 1, 0.36, 1) forwards,
            splashV3ExpandX 0.4s 1.3s cubic-bezier(0.65, 0, 0.35, 1) forwards,
            splashV3ExpandY 0.5s 1.72s cubic-bezier(0.77, 0, 0.175, 1) forwards;
        }

        .splash-v3-brand {
          opacity: 0;
          transform: scale(0.94);
          animation: splashV3BrandReveal 0.6s 1.95s ease-out forwards;
        }

        @keyframes splashV3Fill {
          0% {
            width: 0px;
          }
          100% {
            width: min(400px, 78vw);
          }
        }

        @keyframes splashV3ExpandX {
          0% {
            width: min(400px, 78vw);
            border-radius: 6px;
          }
          100% {
            width: 100vw;
            border-radius: 0px;
          }
        }

        @keyframes splashV3ExpandY {
          0% {
            height: 5px;
          }
          100% {
            height: 100vh;
          }
        }

        @keyframes splashV3WrapperFade {
          0% {
            opacity: 1;
          }
          100% {
            opacity: 0;
            visibility: hidden;
          }
        }

        @keyframes splashV3BrandReveal {
          0% {
            opacity: 0;
            transform: scale(0.94);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }
      `}</style>
    </div>
  );
}
