'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Layers } from 'lucide-react';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';
import { Button } from '@/components/ui/button';
import { ComboCard } from '@/components/storefront/ComboCard';

interface ComboCarouselSectionProps {
  combos: any[];
}

export function ComboCarouselSection({ combos }: ComboCarouselSectionProps) {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Desktop slides when > 2 combos; Mobile slides when > 1 combo
  const shouldSlide = combos && (isDesktop ? combos.length > 2 : combos.length > 1);

  const autoplayRef = useRef(
    Autoplay({ delay: 3500, stopOnInteraction: false, stopOnMouseEnter: true })
  );

  const [emblaRef] = useEmblaCarousel(
    {
      loop: shouldSlide,
      align: 'start',
      slidesToScroll: 1,
      dragFree: false,
      active: shouldSlide,
    },
    shouldSlide ? [autoplayRef.current] : []
  );

  // Hide entire section if there are no active combos
  if (!combos || combos.length === 0) return null;

  return (
    <section className="py-4 md:py-6 bg-background overflow-hidden">
      <div className="px-[2px] md:px-4">
        {/* Header */}
        <div className="flex flex-row items-center justify-between mb-3 md:mb-5 px-1 md:px-0 gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary shrink-0" />
            <h2 className="text-lg md:text-2xl font-bold tracking-tight text-foreground">
              Combo Offers
            </h2>
          </div>

          <Button
            asChild
            size="sm"
            variant="default"
            className="rounded-full h-7 md:h-8 px-3 md:px-4 text-[11px] md:text-xs font-semibold group shrink-0"
          >
            <Link href="/combo-offer">
              View All
              <ArrowRight className="ml-1.5 h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
            </Link>
          </Button>
        </div>

        {/* Carousel / Grid */}
        {shouldSlide ? (
          <div className="relative -mx-1 md:-mx-2">
            <div
              className="overflow-hidden cursor-grab active:cursor-grabbing touch-pan-y"
              ref={emblaRef}
            >
              <div className="flex will-change-transform">
                {combos.map((combo) => (
                  <div
                    key={combo._id}
                    className="flex-[0_0_100%] md:flex-[0_0_50%] min-w-0 px-1 md:px-2"
                  >
                    <ComboCard combo={combo} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
            {combos.map((combo) => (
              <ComboCard key={combo._id} combo={combo} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
