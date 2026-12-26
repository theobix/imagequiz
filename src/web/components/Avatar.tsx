import type { Character } from '../../shared/game';
import type { BodyId, HeadwearId, ItemId } from '../../shared/avatar-parts';
import {
  ChefHat, Sweatband, Apron, Spatula, Bible, Headphones, HandheldConsole, Volleyball,
  Fedora, Goggles, Sunglasses, Pacifier, ChampagneGlass,
} from './accessories';
import './avatar.css';

/**
 * Cartoon figure: a face (photo cutout or default cartoon face) on an SVG body
 * with jointed arms and legs.
 *
 * Coordinate system (viewBox -40 -70 280 430):
 *   chin at y=150, shoulders at y=165, hips at y=250, feet at about y=345.
 * Joints rotate with CSS (transform-box: view-box), see avatar.css.
 *
 * The face image is a square PNG drawn in HEAD (see below). The face editor
 * exports faces so that the eyes sit at 50 % and the chin at 93 % of its height,
 * which is what the headwear positions assume.
 */
// The chin (93 %) lands just over the collar, so the face sits on the body instead of floating above a neck.
export const HEAD = { x: 22, y: 20, s: 156 };
const at = (f: number) => HEAD.y + f * HEAD.s;
export const FACE_GUIDES = { eyes: 0.5, chin: 0.93, mouth: 0.75, width: 0.62 };
const EYE_Y = at(FACE_GUIDES.eyes);
const MOUTH_Y = at(FACE_GUIDES.mouth);
const BROW_Y = at(0.3);
const EAR_Y = at(0.55);
const HEAD_W = HEAD.s * 0.66;

export const SKIN = '#f2c4a8';
const SKIN_SHADE = '#e0a989';

export type Pose = 'idle' | 'celebrate';

export type AvatarLook = Pick<Character, 'color' | 'body' | 'headwear' | 'item' | 'face'>;

export function mediaUrl(rel: string | null | undefined): string | null {
  return rel ? (/^(data:|blob:|https?:|\/)/.test(rel) ? rel : `/media/${rel}`) : null;
}

export function Avatar({
  look,
  pose = 'idle',
  className = '',
  crop = 'full',
}: {
  look: AvatarLook;
  pose?: Pose;
  className?: string;
  /** 'head' frames just the head and shoulders (for small score cards). */
  crop?: 'full' | 'head';
}) {
  const b = BODY_STYLES[look.body] ?? BODY_STYLES['hverdag-mann'];
  const color = look.color;
  const top = b.top === 'color' ? color : b.top;
  const sleeve = b.sleeves === 'none' ? SKIN : top;
  const fore = b.sleeves === 'long' ? top : SKIN;
  const leg = b.legs === 'bare' ? SKIN : b.legs === 'color' ? color : b.legs;
  const shorts = b.shorts === 'color' ? color : b.shorts;
  const faceUrl = mediaUrl(look.face);
  const handVisible = look.item === null || look.item === 'stekespade';
  const foot = b.shoes ? '#222' : SKIN_SHADE;

  return (
    <svg className={`avatar pose-${pose} ${className}`} viewBox={crop === 'head' ? '-15 -45 230 250' : '-40 -70 280 430'}
      preserveAspectRatio="xMidYMax meet">
      <g className="body">
        {/* legs */}
        <g className="leg leg-l">
          <line x1="82" y1="245" x2="78" y2="330" stroke={leg} strokeWidth="24" strokeLinecap="round" />
          {shorts && <line x1="82" y1="245" x2="80" y2="280" stroke={shorts} strokeWidth="27" />}
          <ellipse cx="70" cy="338" rx="20" ry="10" fill={foot} />
        </g>
        <g className="leg leg-r">
          <line x1="118" y1="245" x2="122" y2="330" stroke={leg} strokeWidth="24" strokeLinecap="round" />
          {shorts && <line x1="118" y1="245" x2="120" y2="280" stroke={shorts} strokeWidth="27" />}
          <ellipse cx="130" cy="338" rx="20" ry="10" fill={foot} />
        </g>

        {/* torso */}
        <rect x="88" y="140" width="24" height="22" rx="8" fill={SKIN} />
        <Torso body={look.body} color={color} top={top} />

        {/* arm on the viewer's left */}
        <g className="arm arm-l">
          <line x1="62" y1="172" x2="56" y2="212" stroke={sleeve} strokeWidth="20" strokeLinecap="round" />
          {b.sleeves === 'short' && <line x1="62" y1="172" x2="59" y2="194" stroke={top} strokeWidth="22" strokeLinecap="round" />}
          <g className="fore fore-l">
            <line x1="56" y1="212" x2="54" y2="248" stroke={fore} strokeWidth="18" strokeLinecap="round" />
            <circle cx="54" cy="256" r="11" fill={SKIN} />
          </g>
        </g>
        {/* arm on the viewer's right (holds the item) */}
        <g className="arm arm-r">
          <line x1="138" y1="172" x2="144" y2="212" stroke={sleeve} strokeWidth="20" strokeLinecap="round" />
          {b.sleeves === 'short' && <line x1="138" y1="172" x2="141" y2="194" stroke={top} strokeWidth="22" strokeLinecap="round" />}
          <g className="fore fore-r">
            <line x1="144" y1="212" x2="146" y2="248" stroke={fore} strokeWidth="18" strokeLinecap="round" />
            <g className="held">{look.item && <Item id={look.item} />}</g>
            {handVisible && <circle cx="146" cy="256" r="11" fill={SKIN} />}
          </g>
        </g>

        {/* head */}
        <g className="head">
          {faceUrl ? (
            <image href={faceUrl} x={HEAD.x} y={HEAD.y} width={HEAD.s} height={HEAD.s} />
          ) : (
            <DefaultFace />
          )}
          {look.headwear && <Headwear id={look.headwear} />}
        </g>
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- bodies

interface BodyStyle {
  /** Main garment colour: 'color' = the character colour. */
  top: string;
  sleeves: 'long' | 'short' | 'none';
  /** Leg colour: 'bare' = skin, 'color' = character colour. */
  legs: string;
  /** Short trouser legs drawn over bare legs. */
  shorts?: string;
  shoes?: boolean;
}

const BODY_STYLES: Record<BodyId, BodyStyle> = {
  'hverdag-mann': { top: 'color', sleeves: 'short', legs: '#2f4b7c', shoes: true },
  'hverdag-kvinne': { top: 'color', sleeves: 'short', legs: SKIN_SHADE, shoes: true },
  julegenser: { top: 'color', sleeves: 'long', legs: '#3e2723', shoes: true },
  forkle: { top: 'color', sleeves: 'short', legs: '#424242', shoes: true },
  dress: { top: '#263238', sleeves: 'long', legs: '#263238', shoes: true },
  kjole: { top: 'color', sleeves: 'none', legs: 'bare', shoes: true },
  badeshorts: { top: SKIN, sleeves: 'none', legs: 'bare', shorts: 'color' },
  bikini: { top: SKIN, sleeves: 'none', legs: 'bare' },
  bleie: { top: SKIN, sleeves: 'none', legs: 'bare' },
};

const TORSO = 'M58 168 Q100 150 142 168 L150 252 Q100 262 50 252 Z';

function Torso({ body, color, top }: { body: BodyId; color: string; top: string }) {
  switch (body) {
    case 'julegenser':
      return (
        <g>
          <path d={TORSO} fill={top} />
          <path d="M54 205 l8 -8 8 8 8 -8 8 8 8 -8 8 8 8 -8 8 8 8 -8 8 8 8 -8 8 8"
            fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" opacity="0.9" />
          <g fill="#fff" opacity="0.9">
            <circle cx="75" cy="225" r="3" /><circle cx="100" cy="230" r="3" /><circle cx="125" cy="225" r="3" />
          </g>
          <path d="M60 182 h80" stroke="#fff" strokeWidth="3" opacity="0.6" />
        </g>
      );
    case 'forkle':
      return (
        <g>
          <path d={TORSO} fill={top} />
          <Apron />
        </g>
      );
    case 'dress':
      return (
        <g>
          <path d={TORSO} fill={top} />
          <path d="M84 160 L100 210 L116 160 Z" fill="#fff" />
          <path d="M96 166 L104 166 L106 172 L102 206 L100 210 L98 206 L94 172 Z" fill={color} />
          <path d="M84 160 L100 214 L92 252 M116 160 L100 214 L108 252" fill="none" stroke="#111" strokeWidth="2.5" />
          <circle cx="100" cy="228" r="2.5" fill="#111" />
          <path d="M124 190 l10 -2" stroke="#fff" strokeWidth="3" />
        </g>
      );
    case 'kjole':
      return (
        <g>
          <path d="M64 170 Q100 160 136 170 L130 214 Q100 220 70 214 Z" fill={top} />
          <path d="M70 212 Q100 220 130 212 L166 336 Q100 350 34 336 Z" fill={top} />
          <path d="M70 212 Q100 220 130 212" fill="none" stroke="#ffd54f" strokeWidth="4" />
          <path d="M84 170 Q100 182 116 170" fill="none" stroke="#fff" strokeWidth="2" opacity="0.6" />
          <g fill="#fff" opacity="0.5">
            <circle cx="70" cy="300" r="2" /><circle cx="100" cy="280" r="2" /><circle cx="130" cy="305" r="2" />
            <circle cx="88" cy="320" r="2" /><circle cx="116" cy="250" r="2" /><circle cx="84" cy="250" r="2" />
          </g>
        </g>
      );
    case 'badeshorts':
      return (
        <g>
          <path d={TORSO} fill={SKIN} />
          <path d="M80 196 q4 4 8 0 M112 196 q4 4 8 0" fill="none" stroke={SKIN_SHADE} strokeWidth="2.5" />
          <circle cx="100" cy="230" r="2" fill={SKIN_SHADE} />
          <path d="M51 240 Q100 250 149 240 L151 262 Q100 268 49 262 Z" fill={color} />
          <path d="M60 252 h80" stroke="#fff" strokeWidth="3" opacity="0.8" />
        </g>
      );
    case 'bikini':
      return (
        <g>
          <path d={TORSO} fill={SKIN} />
          <path d="M76 190 Q86 180 98 192 Q88 204 76 198 Z M102 192 Q114 180 124 190 L124 198 Q112 204 102 192 Z" fill={color} />
          <path d="M66 184 L76 192 M124 192 L134 184 M98 194 L102 194" stroke={color} strokeWidth="3" />
          <circle cx="100" cy="228" r="2" fill={SKIN_SHADE} />
          <path d="M52 244 Q100 252 148 244 L140 260 Q100 278 60 260 Z" fill={color} />
        </g>
      );
    case 'bleie':
      return (
        <g>
          <path d="M56 168 Q100 150 144 168 Q160 210 150 252 Q100 266 50 252 Q40 210 56 168 Z" fill={SKIN} />
          <circle cx="100" cy="224" r="2.5" fill={SKIN_SHADE} />
          <path d="M48 236 Q100 248 152 236 L150 268 Q100 300 50 268 Z" fill="#fafafa" stroke="#cfd8dc" strokeWidth="2" />
          <rect x="54" y="240" width="12" height="10" rx="2" fill={color} />
          <rect x="134" y="240" width="12" height="10" rx="2" fill={color} />
        </g>
      );
    case 'hverdag-kvinne':
      return (
        <g>
          <path d="M58 168 Q100 150 142 168 L146 236 Q100 244 54 236 Z" fill={top} />
          <path d="M84 162 Q100 176 116 162" fill="none" stroke="#fff" strokeWidth="2" opacity="0.5" />
          <path d="M54 232 Q100 240 146 232 L156 284 Q100 296 44 284 Z" fill="#37474f" />
        </g>
      );
    default: // hverdag-mann
      return (
        <g>
          <path d={TORSO} fill={top} />
          <path d="M86 162 Q100 172 114 162" fill="none" stroke="#000" strokeWidth="2" opacity="0.25" />
          <path d="M50 246 Q100 256 150 246 L150 254 Q100 264 50 254 Z" fill="#5d4037" />
        </g>
      );
  }
}

// ---------------------------------------------------------------- face

function DefaultFace() {
  const cx = 100;
  return (
    <g>
      <ellipse cx={cx - 50} cy={EAR_Y} rx="9" ry="14" fill={SKIN_SHADE} />
      <ellipse cx={cx + 50} cy={EAR_Y} rx="9" ry="14" fill={SKIN_SHADE} />
      <ellipse cx={cx} cy={at(0.6)} rx="50" ry="62" fill={SKIN} />
      <path d={`M${cx - 52} ${at(0.5)} Q${cx - 58} ${at(0.12)} ${cx} ${at(0.14)} Q${cx + 58} ${at(0.12)} ${cx + 52} ${at(0.5)}
        Q${cx + 44} ${at(0.3)} ${cx + 18} ${at(0.3)} Q${cx - 10} ${at(0.36)} ${cx - 30} ${at(0.27)} Q${cx - 46} ${at(0.36)} ${cx - 52} ${at(0.5)} Z`}
        fill="#6d4c41" />
      <ellipse cx={cx - 18} cy={EYE_Y} rx="6" ry="8" fill="#fff" />
      <ellipse cx={cx + 18} cy={EYE_Y} rx="6" ry="8" fill="#fff" />
      <circle cx={cx - 17} cy={EYE_Y + 1} r="4" fill="#3e2723" />
      <circle cx={cx + 19} cy={EYE_Y + 1} r="4" fill="#3e2723" />
      <path d={`M${cx - 4} ${at(0.6)} q4 8 8 0`} fill="none" stroke={SKIN_SHADE} strokeWidth="3" strokeLinecap="round" />
      <path d={`M${cx - 18} ${MOUTH_Y - 4} Q${cx} ${MOUTH_Y + 12} ${cx + 18} ${MOUTH_Y - 4}`} fill="#fff" stroke="#8d3b2f" strokeWidth="3" strokeLinejoin="round" />
      <circle cx={cx - 32} cy={at(0.66)} r="7" fill="#ef9a9a" opacity="0.5" />
      <circle cx={cx + 32} cy={at(0.66)} r="7" fill="#ef9a9a" opacity="0.5" />
    </g>
  );
}

// ---------------------------------------------------------------- headwear & items

function Headwear({ id }: { id: HeadwearId }) {
  const cx = 100;
  switch (id) {
    case 'hodetelefoner':
      return <Headphones x={cx} y={at(0.08)} w={HEAD_W} earY={EAR_Y} />;
    case 'kokkelue':
      return <g transform={`translate(${cx} ${at(0.2)}) scale(0.95)`}><ChefHat /></g>;
    case 'svettebaand':
      return <g transform={`translate(${cx} ${BROW_Y - 4}) scale(0.92)`}><Sweatband /></g>;
    case 'dresshatt':
      return <g transform={`translate(${cx} ${at(0.22)}) rotate(-5)`}><Fedora /></g>;
    case 'svommebriller':
      return <g transform={`translate(${cx} ${EYE_Y})`}><Goggles w={HEAD_W} /></g>;
    case 'solbriller':
      return <g transform={`translate(${cx} ${EYE_Y})`}><Sunglasses /></g>;
    case 'smokk':
      return <g transform={`translate(${cx} ${MOUTH_Y})`}><Pacifier /></g>;
  }
}

function Item({ id }: { id: ItemId }) {
  switch (id) {
    case 'bibel':
      return <Bible />;
    case 'stekespade':
      return <Spatula />;
    case 'spillkonsoll':
      return <HandheldConsole />;
    case 'volleyball':
      return <Volleyball />;
    case 'champagneglass':
      return <ChampagneGlass />;
  }
}
