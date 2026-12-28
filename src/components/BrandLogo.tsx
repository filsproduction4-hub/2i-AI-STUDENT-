interface BrandLogoProps {
  customLogoUrl?: string | null;
  size?: number;
  className?: string;
  watermark?: boolean;
}

/**
 * Brand logo component for 2i AI Student.
 * Displays the user's imported real logo when configured in Paramètres,
 * otherwise renders a crisp geometric vector monogram ready for any DPI.
 */
export function BrandLogo({
  customLogoUrl,
  size = 34,
  className = '',
  watermark = false,
}: BrandLogoProps) {
  if (customLogoUrl) {
    return (
      <img
        src={customLogoUrl}
        alt={watermark ? '' : 'Logo 2i AI Student'}
        aria-hidden={watermark || undefined}
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className={`object-contain select-none ${
          watermark ? 'pointer-events-none opacity-[0.045] grayscale brightness-200' : 'rounded-lg'
        } ${className}`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={watermark ? undefined : 'img'}
      aria-label={watermark ? undefined : 'Logo 2i AI Student'}
      aria-hidden={watermark || undefined}
      className={`shrink-0 select-none ${watermark ? 'pointer-events-none' : ''} ${className}`}
    >
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="16"
        fill={watermark ? 'none' : '#0B2348'}
        stroke="#FFD700"
        strokeOpacity={watermark ? '0.9' : '0.45'}
        strokeWidth="2"
      />
      {/* Stylized '2' */}
      <path
        d="M17.5 25.5C17.5 20.8 21.1 17.5 26 17.5C30.8 17.5 34.2 20.4 34.2 24.8C34.2 28.4 31.8 31.1 27.6 34.4L18 42.2V45.5H34.5"
        stroke="#FFD700"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Stylized 'i' */}
      <circle cx="44" cy="19.5" r="3.2" fill="#FFFFFF" />
      <path
        d="M44 27.5V45.5"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Subtle gold horizon accent */}
      <path
        d="M18 51H46"
        stroke="#FFD700"
        strokeOpacity={watermark ? '0.7' : '0.45'}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
