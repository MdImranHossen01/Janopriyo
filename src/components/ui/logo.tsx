"use client";

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { useSettings } from '@/components/SettingsProvider';

interface LogoProps {
  className?: string;
  imageClassName?: string;
  textClassName?: string;
  showText?: boolean;
  onClick?: () => void;
  sizes?: string;
  src?: string;
  href?: string;
  forceRounded?: boolean;
  children?: React.ReactNode;
}

export function Logo({ className, imageClassName, textClassName, showText = true, onClick, sizes, src, href = "/", forceRounded = false, children }: LogoProps) {
  const { brandName, logoUrl, uiTemplates } = useSettings();

  const finalBrandName = brandName || process.env.NEXT_PUBLIC_STORE_NAME || "Store";
  const finalLogoUrl = src || logoUrl || "/logo.webp";
  const isRounded = forceRounded || uiTemplates?.logoShape === 'rounded';

  return (
    <Link href={href} className={cn("flex items-center gap-2 group", className)} onClick={onClick}>
      <div
        className={cn(
          "relative flex items-center justify-center overflow-hidden transition-transform group-hover:scale-110 shrink-0",
          isRounded ? "size-7 md:size-11" : "size-5 md:size-8",
          imageClassName,
          isRounded && "rounded-full bg-background/95 ring-1 ring-border/30"
        )}
      >
        <Image
          src={finalLogoUrl}
          alt={`${finalBrandName} Logo`}
          fill
          sizes={sizes || (isRounded ? "(max-width: 768px) 36px, 44px" : "(max-width: 768px) 24px, 32px")}
          className={isRounded ? "object-cover rounded-full" : "object-contain"}
          quality={80}
          priority
        />
      </div>
      {showText && (
        <span className={cn(
          "text-base md:text-2xl uppercase text-foreground transition-colors group-hover:text-primary font-black tracking-tighter font-logo",
          textClassName
        )}>
          {children || finalBrandName}
        </span>
      )}
    </Link>
  );
}

