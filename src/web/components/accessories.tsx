// SVG accessories for the avatars. Hats are drawn with their brim centred on (0,0).

export function ElfHat() {
  return (
    <g>
      <path d="M-55 0 C-40 -40 -10 -95 30 -110 C55 -118 75 -100 85 -85 C65 -95 50 -85 45 -70 C40 -45 45 -20 55 0 Z" fill="#2e7d32" />
      <path d="M-55 0 C-40 -40 -10 -95 30 -110 C10 -80 -5 -40 -15 0 Z" fill="#66bb6a" opacity="0.5" />
      <path d="M-62 -14 L62 -14 L62 10 L-62 10 Z" fill="#d32f2f" />
      <path d="M-62 -14 l12 12 12 -12 12 12 12 -12 12 12 12 -12 12 12 12 -12 12 12 12 -12 12 12 4 -4" fill="none" stroke="#fff" strokeWidth="3" />
      <circle cx="86" cy="-82" r="10" fill="#ffd54f" stroke="#f9a825" strokeWidth="2" />
      <circle cx="86" cy="-78" r="2.5" fill="#6d4c00" />
    </g>
  );
}

export function Apron() {
  return (
    <g>
      <path d="M78 170 L122 170 L124 200 L150 205 L156 285 Q100 295 44 285 L50 205 L76 200 Z" fill="#fff" stroke="#d32f2f" strokeWidth="4" />
      <path d="M70 170 L78 150 M130 170 L122 150" stroke="#fff" strokeWidth="5" />
      <rect x="82" y="235" width="36" height="24" rx="4" fill="none" stroke="#d32f2f" strokeWidth="3" />
      <text x="100" y="228" textAnchor="middle" fontSize="13" fontWeight="900" fill="#d32f2f">KOKK</text>
    </g>
  );
}

// Held props are drawn around the right hand at (146, 256).


export function Spatula() {
  return (
    <g transform="rotate(-20 146 256)">
      <rect x="142" y="196" width="8" height="64" rx="3" fill="#6d4c41" />
      <rect x="132" y="176" width="28" height="26" rx="4" fill="#9e9e9e" stroke="#616161" strokeWidth="2" />
      <path d="M140 182 v14 M146 182 v14 M152 182 v14" stroke="#616161" strokeWidth="2" />
    </g>
  );
}

export function Bible() {
  return (
    <g transform="rotate(-8 146 256)">
      <rect x="120" y="232" width="44" height="56" rx="4" fill="#3e2723" stroke="#1b0f0c" strokeWidth="2" />
      <rect x="160" y="234" width="5" height="52" fill="#f5f0e1" />
      <path d="M142 244 v30 M132 254 h20" stroke="#ffd54f" strokeWidth="4" strokeLinecap="round" />
      <text x="142" y="284" textAnchor="middle" fontSize="6" fontWeight="700" fill="#ffd54f">BIBEL</text>
      <rect x="138" y="286" width="4" height="12" fill="#c62828" />
    </g>
  );
}

/** Over-ear headphones; (x, y) is the top of the head, w the head width. */
export function Headphones({ x, y, w, earY }: { x: number; y: number; w: number; earY: number }) {
  const r = w / 2;
  return (
    <g>
      <path d={`M${x - r} ${earY} C${x - r} ${y - 40} ${x + r} ${y - 40} ${x + r} ${earY}`} fill="none" stroke="#212121" strokeWidth="10" strokeLinecap="round" />
      <path d={`M${x - r} ${earY} C${x - r} ${y - 40} ${x + r} ${y - 40} ${x + r} ${earY}`} fill="none" stroke="#e53935" strokeWidth="3" />
      <rect x={x - r - 14} y={earY - 22} width="24" height="44" rx="11" fill="#212121" stroke="#e53935" strokeWidth="3" />
      <rect x={x + r - 10} y={earY - 22} width="24" height="44" rx="11" fill="#212121" stroke="#e53935" strokeWidth="3" />
    </g>
  );
}

/** Generic handheld game console. */
export function HandheldConsole() {
  return (
    <g>
      <rect x="104" y="236" width="84" height="44" rx="14" fill="#37474f" stroke="#102027" strokeWidth="2" />
      <rect x="128" y="242" width="36" height="28" rx="3" fill="#80deea" stroke="#102027" strokeWidth="2" />
      <path d="M133 262 l6 -8 5 5 6 -9 9 12 Z" fill="#26a69a" />
      <path d="M116 252 v12 M110 258 h12" stroke="#eceff1" strokeWidth="3" />
      <circle cx="176" cy="253" r="3.5" fill="#ef5350" />
      <circle cx="170" cy="262" r="3.5" fill="#ffd54f" />
    </g>
  );
}

/** White chef's toque; brim centred on (0,0). */
export function ChefHat() {
  return (
    <g>
      <g fill="#fff" stroke="#d0d0d0" strokeWidth="2">
        <circle cx="-34" cy="-48" r="30" />
        <circle cx="34" cy="-48" r="30" />
        <circle cx="-14" cy="-72" r="32" />
        <circle cx="18" cy="-74" r="32" />
        <rect x="-50" y="-52" width="100" height="40" stroke="none" />
      </g>
      <path d="M-22 -40 v-24 M0 -38 v-30 M22 -40 v-24" stroke="#e0e0e0" strokeWidth="3" strokeLinecap="round" />
      <rect x="-54" y="-18" width="108" height="30" rx="6" fill="#fff" stroke="#cfcfcf" strokeWidth="2" />
      <path d="M-54 -3 h108" stroke="#eeeeee" strokeWidth="3" />
    </g>
  );
}

/** Terry-cloth sweatband across the forehead; centred on (0,0). */
export function Sweatband() {
  return (
    <g>
      <path d="M-60 -4 Q0 -18 60 -4 L60 14 Q0 0 -60 14 Z" fill="#d32f2f" stroke="#8e0000" strokeWidth="2" />
      <path d="M-60 5 Q0 -9 60 5" fill="none" stroke="#fff" strokeWidth="5" />
      <path d="M-60 -4 Q0 -18 60 -4" fill="none" stroke="#ef5350" strokeWidth="2" />
    </g>
  );
}

/** Small volleyball held at the end of the arm. */
export function Volleyball() {
  return (
    <g>
      <circle cx="150" cy="266" r="21" fill="#fff" />
      <path d="M150 245 C139 258 139 274 150 287" fill="none" stroke="#ffd54f" strokeWidth="4" />
      <path d="M130 259 C143 267 158 267 170 257" fill="none" stroke="#1565c0" strokeWidth="4" />
      <path d="M133 279 C146 271 162 273 167 280" fill="none" stroke="#ffd54f" strokeWidth="4" />
      <circle cx="150" cy="266" r="21" fill="none" stroke="#0d47a1" strokeWidth="2.5" />
    </g>
  );
}

// Headwear below is centred on (0,0): hats at the brim, eyewear at the eye line,
// the pacifier at the mouth.

/** Fedora with a band. */
export function Fedora() {
  return (
    <g>
      <ellipse cx="0" cy="0" rx="78" ry="14" fill="#212121" />
      <path d="M-44 -2 C-46 -40 -36 -66 -14 -70 Q0 -60 14 -70 C36 -66 46 -40 44 -2 Z" fill="#303030" />
      <path d="M-14 -70 Q0 -56 14 -70" fill="none" stroke="#1a1a1a" strokeWidth="4" />
      <path d="M-45 -18 Q0 -10 45 -18 L44 -2 Q0 6 -44 -2 Z" fill="#8d6e63" />
      <ellipse cx="0" cy="0" rx="78" ry="14" fill="none" stroke="#111" strokeWidth="2" />
    </g>
  );
}

/** Swim goggles with a strap round the head; w = head width. */
export function Goggles({ w }: { w: number }) {
  return (
    <g>
      <path d={`M${-w / 2 - 4} -2 L-34 -4 M34 -4 L${w / 2 + 4} -2`} stroke="#1e88e5" strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="-19" cy="0" rx="17" ry="13" fill="#4fc3f7" fillOpacity="0.55" stroke="#1565c0" strokeWidth="4" />
      <ellipse cx="19" cy="0" rx="17" ry="13" fill="#4fc3f7" fillOpacity="0.55" stroke="#1565c0" strokeWidth="4" />
      <path d="M-2 0 h4" stroke="#1565c0" strokeWidth="4" />
      <path d="M-28 -6 q5 -4 10 -3 M10 -6 q5 -4 10 -3" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
    </g>
  );
}

export function Sunglasses() {
  return (
    <g>
      <path d="M-46 -8 L-38 -6 M38 -6 L46 -8" stroke="#111" strokeWidth="4" strokeLinecap="round" />
      <path d="M-38 -8 H-4 V2 Q-6 14 -20 14 Q-36 14 -38 2 Z" fill="#111" />
      <path d="M4 -8 H38 V2 Q36 14 20 14 Q6 14 4 2 Z" fill="#111" />
      <path d="M-4 -5 Q0 -8 4 -5" fill="none" stroke="#111" strokeWidth="3" />
      <path d="M-32 -3 l8 0 M10 -3 l8 0" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
    </g>
  );
}

export function Pacifier() {
  return (
    <g>
      <path d="M-24 -2 Q0 -14 24 -2 Q22 10 0 10 Q-22 10 -24 -2 Z" fill="#f48fb1" stroke="#c2185b" strokeWidth="2" />
      <circle cx="0" cy="12" r="10" fill="none" stroke="#81d4fa" strokeWidth="4" />
      <circle cx="0" cy="1" r="5" fill="#fff" opacity="0.8" />
    </g>
  );
}

/** Champagne flute with bubbles, held at the right hand. */
export function ChampagneGlass() {
  return (
    <g transform="rotate(-10 146 256)">
      <path d="M134 196 L158 196 L154 236 Q146 246 138 236 Z" fill="#fff8e1" fillOpacity="0.5" stroke="#bdbdbd" strokeWidth="2" />
      <path d="M135.5 208 L156.5 208 L154 236 Q146 246 138 236 Z" fill="#ffd54f" fillOpacity="0.85" />
      <g fill="#fff">
        <circle cx="142" cy="228" r="1.8" /><circle cx="149" cy="220" r="1.5" /><circle cx="145" cy="214" r="1.3" />
      </g>
      <rect x="144.5" y="242" width="3" height="26" fill="#e0e0e0" stroke="#bdbdbd" strokeWidth="1" />
      <ellipse cx="146" cy="269" rx="11" ry="3.5" fill="#e0e0e0" stroke="#bdbdbd" strokeWidth="1.5" />
    </g>
  );
}
