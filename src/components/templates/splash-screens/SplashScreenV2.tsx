"use client";

import Image from "next/image";
import type { SplashScreenProps } from "./SplashScreenRegistry";

export default function SplashScreenV2({
  logoUrl,
  brandName,
}: SplashScreenProps) {
  const activeBrandName = brandName || process.env.NEXT_PUBLIC_STORE_NAME || "Store";

  return (
    <div
      className="splash-v2-root fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-primary text-primary-foreground select-none antialiased"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading {activeBrandName}, please wait...</span>

      {/* Expanding Circular Splash Wave */}
      <span className="splash-v2-overlay" aria-hidden="true" />

      {/* Bouncing Material Orb -> Expanding Header Bar */}
      <span className="splash-v2-orb shadow-2xl" aria-hidden="true" />

      {/* Top Accent Bar Revealed After Materia Morph */}
      <div className="splash-v2-topbar fixed top-0 inset-x-0 h-16 bg-primary/90 border-b border-primary-foreground/15 backdrop-blur-sm z-20 flex items-center justify-center px-4">
        <span className="text-xs font-bold tracking-[0.25em] uppercase text-primary-foreground/90 font-logo">
          {activeBrandName}
        </span>
      </div>

      {/* Main Centered Welcome Content */}
      <div className="splash-v2-content relative z-10 flex flex-col items-center text-center px-6 max-w-xl">
        <div className="relative w-20 h-20 rounded-full bg-card p-2 shadow-2xl border border-border/30 mb-6 overflow-hidden">
          <div className="relative w-full h-full">
            <Image
              src={logoUrl || "/logo.webp"}
              alt={activeBrandName}
              fill
              sizes="80px"
              className="object-contain rounded-full"
              priority
            />
          </div>
        </div>

        <p className="text-sm sm:text-base font-medium tracking-[0.2em] uppercase text-primary-foreground/80 mb-2">
          Welcome to
        </p>

        <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-wider text-primary-foreground drop-shadow-md font-logo">
          {activeBrandName}
        </h1>

        <div className="mt-6 flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-primary-foreground/75">
          <span className="inline-block w-2 h-2 rounded-full bg-primary-foreground animate-pulse" />
          <span>Loading Experience...</span>
        </div>
      </div>

      <style jsx>{`
        .splash-v2-overlay {
          height: 0px;
          padding: 0px;
          border: 130em solid color-mix(in srgb, var(--primary) 72%, var(--accent));
          position: fixed;
          left: 50%;
          top: 100%;
          display: block;
          box-sizing: initial;
          overflow: hidden;
          border-radius: 50%;
          transform: translate(-50%, -50%);
          animation:
            splashV2Puff 0.5s 1.8s cubic-bezier(0.55, 0.055, 0.675, 0.19) forwards,
            splashV2BorderRadius 0.2s 2.3s linear forwards;
          z-index: 1;
        }

        .splash-v2-orb {
          background: color-mix(in srgb, var(--primary) 75%, var(--foreground));
          width: 56px;
          height: 56px;
          position: absolute;
          left: 50%;
          top: 50%;
          overflow: hidden;
          opacity: 0;
          transform: translate(-50%, -50%);
          border-radius: 50%;
          z-index: 15;
          animation:
            splashV2Init 0.5s 0.2s cubic-bezier(0.55, 0.055, 0.675, 0.19) forwards,
            splashV2MoveDown 1s 0.8s cubic-bezier(0.6, -0.28, 0.735, 0.045) forwards,
            splashV2MoveUp 1s 1.8s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards,
            splashV2Materia 0.5s 2.7s cubic-bezier(0.86, 0, 0.07, 1) forwards,
            splashV2Hide 1.5s 3s ease forwards;
        }

        .splash-v2-topbar,
        .splash-v2-content {
          opacity: 0;
          animation: splashV2MoveIn 1.2s 2.4s ease forwards;
        }

        @keyframes splashV2Init {
          0% {
            width: 0px;
            height: 0px;
            opacity: 0;
          }
          100% {
            width: 56px;
            height: 56px;
            margin-top: 0px;
            opacity: 1;
          }
        }

        @keyframes splashV2Puff {
          0% {
            top: 100%;
            height: 0px;
            padding: 0px;
          }
          100% {
            top: 50%;
            height: 100%;
            padding: 0px 100%;
          }
        }

        @keyframes splashV2BorderRadius {
          0% {
            border-radius: 50%;
          }
          100% {
            border-radius: 0px;
          }
        }

        @keyframes splashV2MoveDown {
          0% {
            top: 50%;
          }
          50% {
            top: 40%;
          }
          100% {
            top: 100%;
          }
        }

        @keyframes splashV2MoveUp {
          0% {
            background: color-mix(in srgb, var(--primary) 75%, var(--foreground));
            top: 100%;
          }
          50% {
            top: 40%;
          }
          100% {
            top: 50%;
            background: color-mix(in srgb, var(--primary) 72%, var(--accent));
          }
        }

        @keyframes splashV2Materia {
          0% {
            background: color-mix(in srgb, var(--primary) 72%, var(--accent));
          }
          50% {
            background: color-mix(in srgb, var(--primary) 72%, var(--accent));
            top: 32px;
          }
          100% {
            background: color-mix(in srgb, var(--primary) 75%, var(--foreground));
            width: 100%;
            height: 64px;
            border-radius: 0px;
            top: 32px;
          }
        }

        @keyframes splashV2MoveIn {
          0% {
            opacity: 0;
            transform: translateY(10px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes splashV2Hide {
          0% {
            opacity: 1;
          }
          100% {
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
