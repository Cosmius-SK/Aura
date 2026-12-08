"use client";

type HologramProps = { status: "idle" | "connecting" | "listening" | "speaking" | "error" };

export default function Hologram({ status }: HologramProps) {
  return (
    <span className={`aura-fluid aura-fluid--${status}`} aria-hidden="true">
      <span className="fluid-aura" />
      <span className="fluid-ripple fluid-ripple--one" />
      <span className="fluid-ripple fluid-ripple--two" />
      <span className="fluid-ripple fluid-ripple--three" />
      <span className="fluid-current fluid-current--one" />
      <span className="fluid-current fluid-current--two" />
      <span className="fluid-current fluid-current--three" />
      <svg className="fluid-surface" viewBox="0 0 600 600" focusable="false">
        <defs>
          <radialGradient id="aura-water-core">
            <stop offset="0" stopColor="#efffff" stopOpacity=".98" />
            <stop offset=".16" stopColor="#83f7ff" stopOpacity=".88" />
            <stop offset=".42" stopColor="#21bfff" stopOpacity=".36" />
            <stop offset="1" stopColor="#087dff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="aura-water-edge" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#d9ffff" />
            <stop offset=".48" stopColor="#36dfff" />
            <stop offset="1" stopColor="#777dff" />
          </linearGradient>
          <filter id="aura-water-glow"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        <circle cx="300" cy="300" r="170" fill="url(#aura-water-core)" />
        <g className="fluid-rings" fill="none" stroke="url(#aura-water-edge)">
          <ellipse cx="300" cy="300" rx="205" ry="91" strokeWidth="2.5" />
          <ellipse cx="300" cy="300" rx="158" ry="69" strokeWidth="1.8" opacity=".8" />
          <ellipse cx="300" cy="300" rx="112" ry="48" strokeWidth="1.4" opacity=".7" />
        </g>
        <g className="fluid-splash" fill="none" stroke="url(#aura-water-edge)" strokeLinecap="round">
          <path d="M111 284 Q73 236 115 190 Q148 153 157 110" strokeWidth="5" />
          <path d="M489 317 Q532 270 492 220 Q465 185 451 133" strokeWidth="4" />
          <path d="M244 105 Q272 54 301 85 Q324 109 340 65" strokeWidth="4" />
          <path d="M224 493 Q265 540 300 505 Q331 478 372 520" strokeWidth="4" />
          <path d="M145 385 Q105 415 128 451 M455 390 Q494 425 468 463" strokeWidth="3" />
        </g>
        <g className="fluid-droplets" fill="#bdfcff">
          <circle cx="154" cy="104" r="5" /><circle cx="450" cy="130" r="4" />
          <circle cx="300" cy="61" r="3.5" /><circle cx="377" cy="515" r="5" />
          <circle cx="119" cy="455" r="3" /><circle cx="490" cy="470" r="3.5" />
          <circle cx="82" cy="280" r="3" /><circle cx="520" cy="320" r="4" />
        </g>
        <g className="fluid-sparks" fill="none" stroke="#e1ffff" strokeLinecap="round" strokeWidth="2">
          <path d="M300 175v-18m-9 9h18 M420 280v-12m-6 6h12 M180 350v-12m-6 6h12 M350 420v-16m-8 8h16" />
        </g>
        <circle cx="300" cy="300" r="105" fill="none" stroke="#c7ffff" strokeOpacity=".42" strokeWidth="1.5" filter="url(#aura-water-glow)" />
      </svg>
      <span className="fluid-label">AURA</span>
    </span>
  );
}
