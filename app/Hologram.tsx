"use client";

type HologramProps = { status: "idle" | "connecting" | "listening" | "speaking" | "error" };

export default function Hologram({ status }: HologramProps) {
  return (
    <div className={`hologram hologram--${status}`} role="img" aria-label={`AURA holographic presence, ${status}`}>
      <div className="hologram-stars" aria-hidden="true" />
      <div className="hologram-orbit hologram-orbit--outer" aria-hidden="true" />
      <div className="hologram-orbit hologram-orbit--inner" aria-hidden="true" />
      <div className="hologram-beam" aria-hidden="true" />
      <svg className="hologram-figure" viewBox="0 0 480 420" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="aura-holo" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#aefcff" stopOpacity=".95" />
            <stop offset=".52" stopColor="#49c7ff" stopOpacity=".72" />
            <stop offset="1" stopColor="#9c8cff" stopOpacity=".65" />
          </linearGradient>
          <radialGradient id="aura-core"><stop stopColor="#a7faff" stopOpacity=".55"/><stop offset="1" stopColor="#35c6ff" stopOpacity="0"/></radialGradient>
          <pattern id="aura-scan" width="4" height="7" patternUnits="userSpaceOnUse"><path d="M0 0H4" stroke="#c3fbff" strokeOpacity=".19" strokeWidth=".8"/></pattern>
          <filter id="aura-blur"><feGaussianBlur stdDeviation="10"/></filter>
        </defs>
        <ellipse cx="240" cy="388" rx="140" ry="17" fill="none" stroke="#6ceaff" strokeWidth="2" opacity=".6"/>
        <ellipse cx="240" cy="388" rx="96" ry="9" fill="#4edaff" opacity=".15"/>
        <path d="M115 363 Q135 290 191 278 L198 255 Q164 226 162 174 Q157 91 240 77 Q323 91 318 174 Q316 226 282 255 L289 278 Q345 290 365 363 Q240 390 115 363Z" fill="url(#aura-core)" filter="url(#aura-blur)"/>
        <path className="hologram-silhouette" d="M115 363 Q135 290 191 278 L198 255 Q164 226 162 174 Q157 91 240 77 Q323 91 318 174 Q316 226 282 255 L289 278 Q345 290 365 363 Q240 390 115 363Z" fill="#3fb8e6" fillOpacity=".12" stroke="url(#aura-holo)" strokeWidth="2.4"/>
        <path d="M115 363 Q135 290 191 278 L198 255 Q164 226 162 174 Q157 91 240 77 Q323 91 318 174 Q316 226 282 255 L289 278 Q345 290 365 363 Q240 390 115 363Z" fill="url(#aura-scan)" opacity=".8"/>
        <path d="M191 278 Q240 318 289 278 M198 255 Q240 278 282 255 M173 180 Q240 205 307 180 M182 131 Q240 113 298 131 M153 343 Q240 358 327 343" fill="none" stroke="#8befff" strokeOpacity=".32" strokeWidth="1.5"/>
        <path d="M198 171 Q217 162 232 173 M248 173 Q263 162 282 171" fill="none" stroke="#c2ffff" strokeWidth="3" strokeLinecap="round"/>
        <path className="hologram-mouth" d="M223 220 Q240 228 257 220" fill="none" stroke="#b5ffff" strokeWidth="2.5" strokeLinecap="round"/>
        <path d="M240 80V57 M240 45V35 M125 185H105 M375 185H355 M161 88L145 73 M319 88L335 73" stroke="#79eaff" strokeOpacity=".6" strokeWidth="1.5"/>
        <circle cx="240" cy="67" r="3" fill="#b4ffff"/>
        <path d="M89 275V304H118 M391 275V304H362 M89 132V103H118 M391 132V103H362" stroke="#73eaff" strokeOpacity=".42" strokeWidth="1.5" fill="none"/>
      </svg>
      <div className="hologram-sweep" aria-hidden="true" />
      <div className="hologram-caption" aria-hidden="true">AURA <span> / </span> LIVE PRESENCE</div>
    </div>
  );
}
