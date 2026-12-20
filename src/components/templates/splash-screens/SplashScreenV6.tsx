"use client";

import Image from "next/image";
import type { SplashScreenProps } from "./SplashScreenRegistry";

export default function SplashScreenV6({
  logoUrl,
  brandName,
}: SplashScreenProps) {
  const activeBrandName = brandName || process.env.NEXT_PUBLIC_STORE_NAME || "Store";

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-foreground text-background select-none font-sans"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Loading {activeBrandName}, please wait...</span>

      <div className="flex flex-col items-center justify-center text-center px-6">
        {logoUrl && (
          <div className="relative w-16 h-16 sm:w-20 sm:h-20 mb-8 rounded-full bg-background/10 p-2 border border-background/15 overflow-hidden">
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

        {/* 4 Bouncing Dots */}
        <div className="flex items-center justify-center mb-6" aria-hidden="true">
          <span className="splash-v6-dot splash-v6-dot-1 bg-primary" />
          <span className="splash-v6-dot splash-v6-dot-2 bg-primary/85" />
          <span className="splash-v6-dot splash-v6-dot-3 bg-primary/70" />
          <span className="splash-v6-dot splash-v6-dot-4 bg-primary/55" />
        </div>

        {/* Bold Brand + Light Startup Log */}
        <h4 className="text-lg sm:text-xl font-light tracking-wide text-background/90">
          <span className="font-bold text-background font-logo mr-2">
            {activeBrandName}
          </span>
          <span>is starting...</span>
        </h4>
      </div>

      <style jsx>{`
        .splash-v6-dot {
          display: inline-block;
          width: 22px;
          height: 22px;
          border-radius: 100%;
          margin: 0 10px;
          animation: splashV6Bounce 1.6s infinite ease-in-out;
        }

        .splash-v6-dot-2 {
          animation-delay: 0.3s;
        }

        .splash-v6-dot-3 {
          animation-delay: 0.6s;
        }

        .splash-v6-dot-4 {
          animation-delay: 0.9s;
        }

        @keyframes splashV6Bounce {
          0%,
          20%,
          55%,
          80%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          40%,
          45% {
            transform: translate3d(0, -30px, 0);
          }
          70% {
            transform: translate3d(0, -15px, 0);
          }
          90% {
            transform: translate3d(0, -4px, 0);
          }
        }
      `}</style>
    </div>
  );
}
