interface BrandLogoProps {
  customLogoUrl?: string | null;
  size?: number;
  className?: string;
  watermark?: boolean;
}

const DEFAULT_LOGO_SRC = '/assets/aistudio/Screenshot_20261228-093116_97889d18.jpg';

/**
 * Brand logo component for 2i AI Student.
 * Displays the user's imported logo when configured in Paramètres,
 * otherwise displays the official 2i AI Student circular emblem everywhere.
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
        className={`shrink-0 object-contain select-none ${
          watermark ? 'pointer-events-none opacity-[0.08]' : 'rounded-full'
        } ${className}`}
      />
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      aria-hidden={watermark || undefined}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#021533] select-none ${
        watermark ? 'pointer-events-none' : ''
      } ${className}`}
    >
      <img
        src={DEFAULT_LOGO_SRC}
        alt={watermark ? '' : 'Logo 2i AI Student'}
        draggable={false}
        className="h-full w-full scale-[1.34] object-cover object-[48%_51%]"
      />
    </span>
  );
}
