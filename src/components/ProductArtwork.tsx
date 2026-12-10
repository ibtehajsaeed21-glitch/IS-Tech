import React, { useState } from 'react';

interface ProductArtworkProps {
  artworkKey: string;
  imageUrl?: string;
  alt: string;
  accentColor?: string;
  angle?: 'studio' | 'detail' | 'angle';
  className?: string;
}

/**
 * Renders an uploaded/external image cleanly with fallback, or a crisp studio hardware SVG
 * illustration tailored to each IS Tech product category.
 */
export const ProductArtwork: React.FC<ProductArtworkProps> = ({
  artworkKey,
  imageUrl,
  alt,
  accentColor = '#2563EB',
  angle = 'studio',
  className = '',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const isSvgAsset = Boolean(imageUrl && imageUrl.toLowerCase().endsWith('.svg'));

  const transformStyle =
    angle === 'detail'
      ? 'scale(1.18) translate(4px, -2px)'
      : angle === 'angle'
        ? 'scale(0.95) rotate(-6deg)'
        : 'scale(1)';

  if (imageUrl && failedUrl !== imageUrl) {
    const hasBgOverride = /\bbg-/.test(className);
    return (
      <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${hasBgOverride ? '' : 'bg-[#F4F5F7]'} ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          style={{ transform: transformStyle }}
          className={`w-full h-full transition-transform duration-300 ${
            isSvgAsset ? 'object-contain' : 'object-cover'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full bg-gradient-to-br from-[#F6F7F9] via-[#F1F3F6] to-[#E6E9EF] flex items-center justify-center overflow-hidden select-none ${className}`}
      role="img"
      aria-label={alt}
    >
      {/* Subtle studio floor ellipse */}
      <svg
        viewBox="0 0 320 240"
        className="w-full h-full max-w-[90%] max-h-[90%] transition-transform duration-300"
        style={{ transform: transformStyle }}
      >
        <defs>
          <radialGradient id={`shadow-${artworkKey}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0F172A" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`body-${artworkKey}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#27272A" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id={`metal-${artworkKey}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
        </defs>

        <ellipse cx="160" cy="198" rx="95" ry="14" fill={`url(#shadow-${artworkKey})`} />

        {renderDeviceSvg(artworkKey, accentColor)}
      </svg>
    </div>
  );
};

function renderDeviceSvg(key: string, accent: string) {
  switch (key) {
    case 'mouse-ergo':
    case 'mouse-gaming':
      return (
        <g>
          <path
            d="M116 112 C116 62, 204 62, 204 112 L208 154 C208 182, 188 194, 160 194 C132 194, 112 182, 112 154 Z"
            fill="url(#body-mouse-ergo)"
            stroke="#334155"
            strokeWidth="2"
          />
          <path d="M118 112 L202 112" stroke="#3F3F46" strokeWidth="1.5" />
          <line x1="160" y1="70" x2="160" y2="112" stroke="#3F3F46" strokeWidth="1.5" />
          <rect x="155" y="82" width="10" height="22" rx="5" fill="#94A3B8" />
          {key === 'mouse-gaming' ? (
            <path d="M126 160 C138 178, 182 178, 194 160" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
          ) : (
            <rect x="115" y="130" width="8" height="24" rx="4" fill="#64748B" />
          )}
          <circle cx="160" cy="144" r="4" fill={accent} opacity="0.85" />
        </g>
      );

    case 'keyboard-mech':
    case 'keyboard-combo':
      return (
        <g>
          <rect x="44" y="82" width="232" height="104" rx="10" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <rect x="52" y="90" width="216" height="88" rx="6" fill="#27272A" />
          {[0, 1, 2, 3].map((row) =>
            Array.from({ length: 11 }).map((_, col) => {
              const isAccent = (row === 0 && col === 0) || (row === 3 && col === 10);
              const w = row === 3 && col === 4 ? 54 : 15;
              const x = 58 + col * 18.5;
              if (row === 3 && col > 4 && col < 7) return null;
              return (
                <rect
                  key={`${row}-${col}`}
                  x={x}
                  y={97 + row * 19}
                  width={w}
                  height="14"
                  rx="3"
                  fill={isAccent ? accent : '#E4E4E7'}
                  opacity={isAccent ? 1 : 0.92}
                />
              );
            })
          )}
          <circle cx="256" cy="103" r="7" fill="#94A3B8" stroke="#0F172A" strokeWidth="1.5" />
        </g>
      );

    case 'headphones-anc':
    case 'headphones-gaming':
      return (
        <g>
          <path d="M98 130 C98 58, 222 58, 222 130" fill="none" stroke="#1E293B" strokeWidth="14" strokeLinecap="round" />
          <path d="M106 125 C106 68, 214 68, 214 125" fill="none" stroke="#475569" strokeWidth="4" strokeLinecap="round" />
          <rect x="82" y="114" width="32" height="58" rx="14" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <rect x="206" y="114" width="32" height="58" rx="14" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <ellipse cx="98" cy="143" rx="10" ry="20" fill="#27272A" stroke={accent} strokeWidth="1.5" />
          <ellipse cx="222" cy="143" rx="10" ry="20" fill="#27272A" stroke={accent} strokeWidth="1.5" />
          {key === 'headphones-gaming' && (
            <path d="M98 168 Q124 190 156 184" fill="none" stroke="#64748B" strokeWidth="4" strokeLinecap="round" />
          )}
        </g>
      );

    case 'earbuds-pro':
    case 'earbuds-tws':
      return (
        <g>
          <rect x="108" y="88" width="104" height="92" rx="28" fill={key === 'earbuds-pro' ? '#FFFFFF' : '#18181B'} stroke="#CBD5E1" strokeWidth="2" />
          <line x1="108" y1="122" x2="212" y2="122" stroke={key === 'earbuds-pro' ? '#E2E8F0' : '#334155'} strokeWidth="2" />
          <rect x="144" y="118" width="32" height="8" rx="4" fill="#94A3B8" />
          <circle cx="160" cy="144" r="3.5" fill={accent} />
          {/* Two buds peeking */}
          <circle cx="136" cy="96" r="14" fill={key === 'earbuds-pro' ? '#F8FAFC' : '#27272A'} stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="184" cy="96" r="14" fill={key === 'earbuds-pro' ? '#F8FAFC' : '#27272A'} stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="136" cy="96" r="5" fill={accent} opacity="0.5" />
          <circle cx="184" cy="96" r="5" fill={accent} opacity="0.5" />
        </g>
      );

    case 'powerbank-pro':
    case 'powerbank-mag':
      return (
        <g>
          <rect x="110" y="54" width="100" height="136" rx="14" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <rect x="122" y="68" width="76" height="44" rx="8" fill="#0F172A" stroke="#334155" strokeWidth="1" />
          <text x="160" y="95" textAnchor="middle" fill={accent} fontSize="18" fontFamily="monospace" fontWeight="bold">
            {key === 'powerbank-pro' ? '65W' : '100%'}
          </text>
          {key === 'powerbank-mag' ? (
            <circle cx="160" cy="148" r="24" fill="none" stroke="#94A3B8" strokeWidth="4" strokeDasharray="110 20" />
          ) : (
            <g>
              <rect x="130" y="130" width="18" height="8" rx="3" fill="#64748B" />
              <rect x="154" y="130" width="18" height="8" rx="3" fill="#64748B" />
              <rect x="178" y="130" width="12" height="8" rx="2" fill={accent} />
            </g>
          )}
        </g>
      );

    case 'charger-gan':
    case 'charger-car':
    case 'cable-usbc':
      return (
        <g>
          {key === 'cable-usbc' ? (
            <g>
              <path d="M84 150 C84 74, 236 74, 236 150 C236 180, 120 180, 120 130" fill="none" stroke="#1E293B" strokeWidth="10" strokeLinecap="round" />
              <rect x="74" y="146" width="20" height="28" rx="4" fill="#475569" />
              <rect x="78" y="174" width="12" height="10" rx="2" fill="#CBD5E1" />
              <rect x="110" y="106" width="20" height="26" rx="4" fill={accent} />
            </g>
          ) : (
            <g>
              <rect x="118" y="70" width="84" height="104" rx="14" fill="#27272A" stroke="#475569" strokeWidth="2" />
              <rect x="138" y="52" width="12" height="18" rx="2" fill="#CBD5E1" />
              <rect x="170" y="52" width="12" height="18" rx="2" fill="#CBD5E1" />
              <rect x="138" y="110" width="22" height="8" rx="4" fill={accent} />
              <rect x="138" y="128" width="22" height="8" rx="4" fill="#94A3B8" />
              <rect x="138" y="146" width="44" height="10" rx="3" fill="#64748B" />
            </g>
          )}
        </g>
      );

    case 'case-magsafe':
    case 'case-armor':
    case 'screen-glass':
      return (
        <g>
          <rect
            x="116"
            y="48"
            width="88"
            height="148"
            rx="16"
            fill={key === 'case-magsafe' ? '#E2E8F0' : '#18181B'}
            stroke="#475569"
            strokeWidth="2.5"
          />
          <rect x="126" y="58" width="28" height="28" rx="7" fill="#0F172A" stroke="#475569" strokeWidth="1.5" />
          <circle cx="134" cy="66" r="4" fill="#334155" />
          <circle cx="146" cy="66" r="4" fill="#334155" />
          <circle cx="134" cy="78" r="4" fill="#334155" />
          {key === 'case-magsafe' && (
            <g>
              <circle cx="160" cy="124" r="22" fill="none" stroke="#1E293B" strokeWidth="4" />
              <line x1="160" y1="150" x2="160" y2="162" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
            </g>
          )}
          {key === 'screen-glass' && (
            <line x1="126" y1="168" x2="194" y2="86" stroke="#FFFFFF" strokeWidth="3" strokeOpacity="0.6" />
          )}
        </g>
      );

    case 'laptop-skin':
      return (
        <g>
          <rect x="64" y="64" width="192" height="122" rx="10" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <path d="M64 110 L256 76 L256 186 L64 186 Z" fill="#27272A" opacity="0.6" />
          <rect x="148" y="114" width="24" height="24" rx="6" fill="none" stroke={accent} strokeWidth="2" />
        </g>
      );

    case 'gimbal-dji':
    case 'tripod-vlog':
      return (
        <g>
          <line x1="160" y1="110" x2="120" y2="190" stroke="#334155" strokeWidth="8" strokeLinecap="round" />
          <line x1="160" y1="110" x2="200" y2="190" stroke="#334155" strokeWidth="8" strokeLinecap="round" />
          <line x1="160" y1="110" x2="160" y2="192" stroke="#1E293B" strokeWidth="9" strokeLinecap="round" />
          <rect x="136" y="64" width="48" height="32" rx="6" fill="#0F172A" stroke={accent} strokeWidth="2" />
          <circle cx="160" cy="108" r="10" fill="#64748B" />
        </g>
      );

    case 'gopro-hero':
    case 'gopro-battery':
      return (
        <g>
          <rect x="94" y="72" width="132" height="98" rx="14" fill="#18181B" stroke="#334155" strokeWidth="2.5" />
          <circle cx="136" cy="116" r="24" fill="#09090B" stroke="#64748B" strokeWidth="3" />
          <circle cx="136" cy="116" r="14" fill="#1E293B" stroke={accent} strokeWidth="2" />
          <rect x="174" y="96" width="36" height="36" rx="4" fill="#0F172A" stroke="#475569" strokeWidth="1.5" />
          <rect x="180" y="58" width="24" height="14" rx="4" fill={accent} />
        </g>
      );

    case 'hero-desk':
      return (
        <g>
          {/* Studio desk composition for hero */}
          <rect x="40" y="62" width="150" height="98" rx="10" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <rect x="48" y="70" width="134" height="82" rx="5" fill="#0F172A" />
          <path d="M62 128 L96 102 L126 122 L166 86" fill="none" stroke={accent} strokeWidth="3" strokeLinecap="round" />
          <rect x="208" y="92" width="70" height="72" rx="14" fill="#27272A" stroke="#475569" strokeWidth="2" />
          <circle cx="243" cy="126" r="14" fill={accent} opacity="0.9" />
          <ellipse cx="115" cy="176" rx="34" ry="12" fill="#334155" />
        </g>
      );

    default:
      return (
        <g>
          <rect x="96" y="74" width="128" height="96" rx="14" fill="#18181B" stroke="#334155" strokeWidth="2" />
          <circle cx="160" cy="122" r="24" fill="#0F172A" stroke={accent} strokeWidth="2.5" />
          <circle cx="160" cy="122" r="8" fill={accent} />
        </g>
      );
  }
}
