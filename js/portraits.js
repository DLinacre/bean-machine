/* =========================================================================
 * Bean Machine — Scenario opponent portraits (13 original cartoon robots)
 * Pure inline SVG: no external assets, fully offline. Each portrait carries
 * five face expressions switched by CSS classes on the root:
 *   .expr-default · .expr-surprised · .expr-worried · .expr-defeated ·
 *   .expr-victorious
 * Silhouettes and faces are original designs — no third-party characters.
 * ========================================================================= */

/* Shared expression faces (drawn at each robot's face origin). */
const FACE = {
  surprised: `
    <g class="expr expr-surprised">
      <circle cx="-15" cy="-7" r="11" fill="#fff"/>
      <circle cx="15" cy="-7" r="11" fill="#fff"/>
      <circle cx="-15" cy="-7" r="4.5" fill="#1c1440" stroke="none"/>
      <circle cx="15" cy="-7" r="4.5" fill="#1c1440" stroke="none"/>
      <path d="M-11 -23 Q0 -31 11 -23" fill="none" stroke-width="4"/>
      <ellipse cx="0" cy="17" rx="7" ry="9" fill="#1c1440"/>
    </g>`,
  worried: `
    <g class="expr expr-worried">
      <path d="M-25 -18 L-6 -11" stroke-width="5"/>
      <path d="M25 -18 L6 -11" stroke-width="5"/>
      <circle cx="-14" cy="-2" r="5.5" fill="#1c1440" stroke="none"/>
      <circle cx="14" cy="-2" r="5.5" fill="#1c1440" stroke="none"/>
      <path d="M-12 20 Q0 11 12 20" fill="none" stroke-width="4"/>
      <path d="M24 -14 q6 8 0 12 q-6 -4 0 -12" fill="#7fd0ff" stroke-width="3"/>
    </g>`,
  defeated: `
    <g class="expr expr-defeated">
      <path d="M-22 -12 L-7 3 M-7 -12 L-22 3" stroke-width="4.5"/>
      <path d="M7 -12 L22 3 M22 -12 L7 3" stroke-width="4.5"/>
      <path d="M-12 20 Q0 10 12 20" fill="none" stroke-width="4"/>
      <path d="M27 -6 q5 7 -1 10 q-5 -3 1 -10" fill="#7fd0ff" stroke-width="3"/>
    </g>`,
  victorious: `
    <g class="expr expr-victorious">
      <path d="M-25 -2 Q-15 -17 -5 -2" fill="none" stroke-width="5"/>
      <path d="M5 -2 Q15 -17 25 -2" fill="none" stroke-width="5"/>
      <path d="M-14 9 Q0 30 14 9 Z" fill="#7a2330"/>
      <path d="M-14 9 Q0 30 14 9" fill="none" stroke-width="4"/>
    </g>`,
};

const W = `stroke="#1c1440" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

/* ------------------------------------------------------------------ */
/* The13 opponents                                                     */

const ROBOTS = [
  /*1 — Cranky Cog: gear head, heavy brows, gate guard */
  {
    name: 'Cranky Cog', title: 'Gate Grunt', fx: 100, fy: 92,
    body: `
      <path d="M52 178 Q56 140 78 132 L122 132 Q144 140 148 178 Z" fill="#6b7c99"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#9fb0c9"/>
      <g fill="#9fb0c9">
        <rect x="-9" y="-64" width="18" height="20" rx="5"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(45)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(90)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(135)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(180)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(225)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(270)"/>
        <rect x="-9" y="-64" width="18" height="20" rx="5" transform="rotate(315)"/>
      </g>
      <circle r="52" fill="#8698b5"/>
      <circle r="40" fill="#5d6e8c"/>
      <circle cx="-14" cy="-16" r="10" fill="#fff" opacity="0.35" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-26 -16 L-6 -8" stroke-width="7"/>
        <path d="M26 -16 L6 -8" stroke-width="7"/>
        <circle cx="-14" cy="-1" r="6" fill="#ffd23f" stroke="none"/>
        <circle cx="14" cy="-1" r="6" fill="#ffd23f" stroke="none"/>
        <circle cx="-14" cy="-1" r="2.5" fill="#1c1440" stroke="none"/>
        <circle cx="14" cy="-1" r="2.5" fill="#1c1440" stroke="none"/>
        <path d="M-13 20 Q0 8 13 20" fill="none" stroke-width="4.5"/>
      </g>`,
  },
  /*2 — Bolt Bucket: bucket head, bolt ears, eager grin */
  {
    name: 'Bolt Bucket', title: 'Scrap Scout', fx: 100, fy: 94,
    body: `
      <path d="M50 178 Q54 142 76 134 L124 134 Q146 142 150 178 Z" fill="#c98850"/>
      <rect x="88" y="126" width="24" height="14" rx="5" fill="#e8b47c"/>
      <path d="M56 60 L144 60 L134 138 L66 138 Z" fill="#e8b47c"/>
      <path d="M56 60 L144 60 L140 76 L60 76 Z" fill="#c98850"/>
      <circle cx="48" cy="96" r="12" fill="#9fb0c9"/>
      <circle cx="152" cy="96" r="12" fill="#9fb0c9"/>
      <path d="M48 90 v12 M42 96 h12" stroke-width="3.5"/>
      <path d="M152 90 v12 M146 96 h12" stroke-width="3.5"/>
      <ellipse cx="82" cy="70" rx="12" ry="6" fill="#fff" opacity="0.4" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <circle cx="-15" cy="-6" r="10" fill="#fff"/>
        <circle cx="15" cy="-6" r="10" fill="#fff"/>
        <circle cx="-13" cy="-5" r="4.5" fill="#1c1440" stroke="none"/>
        <circle cx="17" cy="-5" r="4.5" fill="#1c1440" stroke="none"/>
        <path d="M-16 12 Q0 30 16 12 Z" fill="#5b2b2b"/>
        <path d="M-16 12 Q0 30 16 12" fill="none" stroke-width="4"/>
        <path d="M-8 15 v10 M0 17 v12 M8 15 v10" stroke="#fff" stroke-width="3"/>
      </g>`,
  },
  /*3 — Sprocket: sawblade head, manic grin */
  {
    name: 'Sprocket', title: 'Gear Grinder', fx: 100, fy: 92,
    body: `
      <path d="M48 178 Q52 140 74 132 L126 132 Q148 140 152 178 Z" fill="#4f8f8f"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#7fc4c4"/>
      <path d="M100 24 L112 44 L136 38 L134 62 L156 72 L142 92 L156 112 L134 122
               L136 146 L112 140 L100 160 L88 140 L64 146 L66 122 L44 112 L58 92
               L44 72 L66 62 L64 38 L88 44 Z" fill="#7fc4c4"/>
      <circle r="44" fill="#3f7575"/>
      <circle cx="-12" cy="-18" r="9" fill="#fff" opacity="0.3" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <circle cx="-16" cy="-6" r="11" fill="#fff"/>
        <circle cx="16" cy="-6" r="11" fill="#fff"/>
        <circle cx="-14" cy="-8" r="4.5" fill="#1c1440" stroke="none"/>
        <circle cx="18" cy="-4" r="4.5" fill="#1c1440" stroke="none"/>
        <path d="M-24 -20 L-8 -14 M24 -20 L8 -14" stroke-width="5"/>
        <path d="M-18 12 L-10 20 L-2 12 L6 20 L14 12 L18 18" fill="none" stroke-width="4"/>
      </g>`,
  },
  /*4 — Dusty Droid: box head, funnel hat, skeptical */
  {
    name: 'Dusty Droid', title: 'Dust Devil', fx: 100, fy: 96,
    body: `
      <path d="M50 178 Q54 144 74 136 L126 136 Q146 144 150 178 Z" fill="#a58a63"/>
      <rect x="88" y="128" width="24" height="14" rx="5" fill="#c8ad84"/>
      <rect x="54" y="46" width="92" height="86" rx="14" fill="#c8ad84"/>
      <path d="M78 46 L86 24 L114 24 L122 46 Z" fill="#a58a63"/>
      <rect x="92" y="12" width="16" height="14" rx="4" fill="#8a7050"/>
      <rect x="62" y="56" width="30" height="8" rx="4" fill="#8a7050"/>
      <circle cx="132" cy="70" r="6" fill="#7fd0ff" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-26 -14 L-6 -10" stroke-width="5.5"/>
        <rect x="-22" y="-6" width="16" height="11" rx="4" fill="#fff"/>
        <rect x="6" y="-6" width="16" height="11" rx="4" fill="#fff"/>
        <rect x="-17" y="-4" width="6" height="7" fill="#1c1440" stroke="none"/>
        <rect x="11" y="-4" width="6" height="7" fill="#1c1440" stroke="none"/>
        <path d="M-12 18 Q0 12 14 16" fill="none" stroke-width="4"/>
        <path d="M-30 8 h10 M20 8 h10" stroke-width="4"/>
      </g>`,
  },
  /*5 — Gasket: round head with O-ring rim, smug */
  {
    name: 'Gasket', title: 'Seal Breaker', fx: 100, fy: 92,
    body: `
      <path d="M52 178 Q56 142 78 134 L122 134 Q144 142 148 178 Z" fill="#5a7fd6"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#8aa8ea"/>
      <circle r="52" fill="#2f4f9e"/>
      <circle r="52" fill="none" stroke="#1c1440" stroke-width="10"/>
      <circle r="40" fill="#8aa8ea"/>
      <path d="M-30 -26 Q0 -40 30 -26" fill="none" stroke="#fff" stroke-width="7" opacity="0.4"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-26 -8 Q-15 -18 -4 -8" fill="none" stroke-width="5"/>
        <path d="M4 -8 Q15 -18 26 -8" fill="none" stroke-width="5"/>
        <circle cx="-15" cy="-3" r="4" fill="#1c1440" stroke="none"/>
        <circle cx="15" cy="-3" r="4" fill="#1c1440" stroke="none"/>
        <path d="M-4 16 Q10 22 20 10" fill="none" stroke-width="4.5"/>
      </g>`,
  },
  /*6 — Piston Pete: piston horns, confident smile */
  {
    name: 'Piston Pete', title: 'Pressure Pro', fx: 100, fy: 96,
    body: `
      <path d="M48 178 Q52 142 74 134 L126 134 Q148 142 152 178 Z" fill="#d4a017"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#f0c040"/>
      <rect x="56" y="50" width="88" height="80" rx="16" fill="#f0c040"/>
      <rect x="64" y="20" width="18" height="34" rx="6" fill="#d4a017"/>
      <rect x="118" y="20" width="18" height="34" rx="6" fill="#d4a017"/>
      <rect x="60" y="14" width="26" height="12" rx="5" fill="#9fb0c9"/>
      <rect x="114" y="14" width="26" height="12" rx="5" fill="#9fb0c9"/>
      <ellipse cx="80" cy="64" rx="14" ry="7" fill="#fff" opacity="0.45" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-26 -14 L-6 -12" stroke-width="5.5"/>
        <path d="M26 -14 L6 -12" stroke-width="5.5"/>
        <circle cx="-15" cy="-3" r="6" fill="#fff"/>
        <circle cx="15" cy="-3" r="6" fill="#fff"/>
        <circle cx="-14" cy="-2" r="2.8" fill="#1c1440" stroke="none"/>
        <circle cx="16" cy="-2" r="2.8" fill="#1c1440" stroke="none"/>
        <path d="M-14 12 Q0 26 16 10" fill="none" stroke-width="4.5"/>
      </g>`,
  },
  /*7 — Rusty Rivet: riveted dome, manic energy */
  {
    name: 'Rusty Rivet', title: 'Fastener Fiend', fx: 100, fy: 98,
    body: `
      <path d="M50 178 Q54 144 74 136 L126 136 Q146 144 150 178 Z" fill="#b0562a"/>
      <rect x="88" y="128" width="24" height="14" rx="5" fill="#d97e46"/>
      <path d="M54 100 A46 46 0 0 1 146 100 L146 122 L54 122 Z" fill="#d97e46"/>
      <rect x="54" y="100" width="92" height="24" rx="8" fill="#b0562a"/>
      <g fill="#f0c040" stroke-width="3">
        <circle cx="66" cy="60" r="5"/><circle cx="100" cy="48" r="5"/>
        <circle cx="134" cy="60" r="5"/><circle cx="62" cy="112" r="5"/>
        <circle cx="138" cy="112" r="5"/>
      </g>
      <path d="M118 78 l16 -6 l-4 16 z" fill="#8a3f1c"/>`,
    def: `
      <g class="expr expr-default">
        <circle cx="-16" cy="-4" r="10" fill="#fff"/>
        <circle cx="16" cy="-4" r="10" fill="#fff"/>
        <circle cx="-13" cy="-6" r="4" fill="#1c1440" stroke="none"/>
        <circle cx="19" cy="-2" r="4" fill="#1c1440" stroke="none"/>
        <path d="M-24 -20 Q-16 -26 -8 -20 M8 -20 Q16 -26 24 -20" stroke-width="4.5" fill="none"/>
        <path d="M-16 12 Q0 28 16 12 Z" fill="#5b2b2b"/>
        <path d="M-16 12 Q0 28 16 12" fill="none" stroke-width="4"/>
      </g>`,
  },
  /*8 — Widget: small antenna ball, big curious eyes */
  {
    name: 'Widget', title: 'Whiz Kid', fx: 100, fy: 98,
    body: `
      <path d="M58 178 Q60 148 80 140 L120 140 Q140 148 142 178 Z" fill="#7bc47f"/>
      <rect x="88" y="132" width="24" height="12" rx="5" fill="#a3dba6"/>
      <path d="M100 46 L100 22" stroke-width="5"/>
      <circle cx="100" cy="16" r="9" fill="#ff6b9d"/>
      <circle r="44" fill="#a3dba6"/>
      <circle cx="70" cy="76" r="6" fill="#5fa863" stroke="none"/>
      <circle cx="130" cy="76" r="6" fill="#5fa863" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <circle cx="-16" cy="-6" r="13" fill="#fff"/>
        <circle cx="16" cy="-6" r="13" fill="#fff"/>
        <circle cx="-14" cy="-4" r="5.5" fill="#1c1440" stroke="none"/>
        <circle cx="18" cy="-4" r="5.5" fill="#1c1440" stroke="none"/>
        <circle cx="-12" cy="-6" r="2" fill="#fff" stroke="none"/>
        <circle cx="20" cy="-6" r="2" fill="#fff" stroke="none"/>
        <path d="M-10 16 Q0 24 10 16" fill="none" stroke-width="4"/>
      </g>`,
  },
  /*9 — Clutch: angular head with jaw claws, stern */
  {
    name: 'Clutch', title: 'Grip Master', fx: 100, fy: 92,
    body: `
      <path d="M46 178 Q50 140 72 132 L128 132 Q150 140 154 178 Z" fill="#8f99b8"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#b7bfd8"/>
      <path d="M60 44 L140 44 L152 76 L138 96 L146 128 L100 140 L54 128 L62 96 L48 76 Z" fill="#b7bfd8"/>
      <path d="M60 44 L100 34 L140 44 L128 62 L72 62 Z" fill="#8f99b8"/>
      <path d="M54 128 L74 118 L70 138 Z" fill="#6d7794"/>
      <path d="M146 128 L126 118 L130 138 Z" fill="#6d7794"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-28 -14 L-6 -6" stroke-width="6"/>
        <path d="M28 -14 L6 -6" stroke-width="6"/>
        <rect x="-22" y="-2" width="17" height="10" rx="3" fill="#ffd23f"/>
        <rect x="5" y="-2" width="17" height="10" rx="3" fill="#ffd23f"/>
        <rect x="-14" y="0" width="6" height="6" fill="#1c1440" stroke="none"/>
        <rect x="8" y="0" width="6" height="6" fill="#1c1440" stroke="none"/>
        <path d="M-14 20 L0 14 L14 20" fill="none" stroke-width="4.5"/>
      </g>`,
  },
  /*10 — Flywheel: head inside a spoked wheel, dizzy-happy */
  {
    name: 'Flywheel', title: 'Spin Doctor', fx: 100, fy: 92,
    body: `
      <path d="M52 178 Q56 142 78 134 L122 134 Q144 142 148 178 Z" fill="#7f6fd0"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#a99ae8"/>
      <g stroke="#1c1440" stroke-width="7">
        <circle r="56" fill="none" stroke="#a99ae8" stroke-width="14"/>
        <path d="M0 -56 L0 -40 M0 56 L0 40 M-56 0 L-40 0 M56 0 L40 0
                 M-40 -40 L-28 -28 M40 -40 L28 -28 M-40 40 L-28 28 M40 40 L28 28"
              stroke="#7f6fd0" stroke-width="10"/>
      </g>
      <circle r="38" fill="#c9bef5"/>
      <circle cx="-12" cy="-16" r="9" fill="#fff" opacity="0.4" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <circle cx="-15" cy="-5" r="10" fill="#fff"/>
        <circle cx="15" cy="-5" r="10" fill="#fff"/>
        <path d="M-21 -5 a6 6 0 0 1 12 0 M9 -5 a6 6 0 0 1 12 0" fill="none" stroke-width="3.5"/>
        <circle cx="-15" cy="-5" r="4" fill="#1c1440" stroke="none"/>
        <circle cx="15" cy="-5" r="4" fill="#1c1440" stroke="none"/>
        <path d="M-13 14 Q0 26 13 14" fill="none" stroke-width="4.5"/>
      </g>`,
  },
  /*11 — Torque: wrench-jaw head, furious */
  {
    name: 'Torque', title: 'Twist Terror', fx: 100, fy: 96,
    body: `
      <path d="M48 178 Q52 142 74 134 L126 134 Q148 142 152 178 Z" fill="#c0392b"/>
      <rect x="86" y="126" width="28" height="14" rx="5" fill="#e5675a"/>
      <path d="M70 40 L130 40 L130 66 L118 66 L118 56 L82 56 L82 66 L70 66 Z" fill="#e5675a"/>
      <rect x="60" y="60" width="80" height="68" rx="12" fill="#e5675a"/>
      <path d="M60 74 L44 66 L48 88 L60 92 Z" fill="#c0392b"/>
      <path d="M140 74 L156 66 L152 88 L140 92 Z" fill="#c0392b"/>
      <path d="M92 60 L100 48 L108 60" fill="none" stroke="#f0c040" stroke-width="5"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-28 -18 L-6 -8" stroke-width="6.5"/>
        <path d="M28 -18 L6 -8" stroke-width="6.5"/>
        <circle cx="-15" cy="-1" r="6.5" fill="#ffd23f" stroke="none"/>
        <circle cx="15" cy="-1" r="6.5" fill="#ffd23f" stroke="none"/>
        <circle cx="-15" cy="-1" r="2.8" fill="#1c1440" stroke="none"/>
        <circle cx="15" cy="-1" r="2.8" fill="#1c1440" stroke="none"/>
        <path d="M-15 22 Q0 8 15 22" fill="none" stroke-width="5"/>
        <path d="M-22 12 l-8 4 M22 12 l8 4" stroke-width="4"/>
      </g>`,
  },
  /*12 — Magneto Max: horseshoe-magnet head, imposing */
  {
    name: 'Magneto Max', title: 'Pole Puller', fx: 100, fy: 100,
    body: `
      <path d="M42 178 Q46 138 70 130 L130 130 Q154 138 158 178 Z" fill="#4a5568"/>
      <rect x="84" y="122" width="32" height="14" rx="5" fill="#718096"/>
      <path d="M56 108 A44 44 0 0 1 144 108 L144 66 L122 66 L122 108
               A22 22 0 0 0 78 108 L78 66 L56 66 Z" fill="#e53e3e"/>
      <rect x="56" y="56" width="22" height="14" rx="4" fill="#edf2f7"/>
      <rect x="122" y="56" width="22" height="14" rx="4" fill="#edf2f7"/>
      <circle cx="100" cy="118" r="34" fill="#718096"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-27 -12 L-7 -16" stroke-width="6"/>
        <path d="M27 -12 L7 -16" stroke-width="6"/>
        <ellipse cx="-14" cy="-2" rx="7" ry="6" fill="#ffd23f"/>
        <ellipse cx="14" cy="-2" rx="7" ry="6" fill="#ffd23f"/>
        <circle cx="-14" cy="-2" r="3" fill="#1c1440" stroke="none"/>
        <circle cx="14" cy="-2" r="3" fill="#1c1440" stroke="none"/>
        <path d="M-16 18 L16 18" stroke-width="5"/>
        <path d="M-16 18 L-10 12 M16 18 L10 12" stroke-width="4"/>
      </g>`,
  },
  /*13 — OMEGA-0: final boss, horned visor, ominous */
  {
    name: 'OMEGA-0', title: 'The Machine', fx: 100, fy: 96,
    body: `
      <path d="M38 178 Q42 134 68 126 L132 126 Q158 134 162 178 Z" fill="#2d3748"/>
      <rect x="82" y="118" width="36" height="14" rx="5" fill="#4a5568"/>
      <path d="M62 44 L46 14 L74 34 Z" fill="#805ad5"/>
      <path d="M138 44 L154 14 L126 34 Z" fill="#805ad5"/>
      <path d="M58 40 L142 40 L154 78 L138 96 L146 126 L100 140 L54 126 L62 96 L46 78 Z" fill="#4a5568"/>
      <path d="M58 40 L100 28 L142 40 L128 58 L72 58 Z" fill="#2d3748"/>
      <path d="M64 126 L100 136 L136 126 L126 142 L74 142 Z" fill="#1a202c"/>
      <circle cx="74" cy="72" r="4" fill="#f6e05e" stroke="none"/>
      <circle cx="126" cy="72" r="4" fill="#f6e05e" stroke="none"/>`,
    def: `
      <g class="expr expr-default">
        <path d="M-30 -14 L-6 -6" stroke-width="6"/>
        <path d="M30 -14 L6 -6" stroke-width="6"/>
        <path d="M-26 0 L26 0 L20 14 L-20 14 Z" fill="#b78bfa"/>
        <path d="M-26 0 L26 0" stroke="#1c1440" stroke-width="5"/>
        <path d="M-14 3 L-14 11 M0 3 L0 11 M14 3 L14 11" stroke="#1c1440" stroke-width="3.5"/>
        <path d="M-12 26 L12 26" stroke-width="5"/>
      </g>`,
  },
];

/** Full <svg> markup for a stage portrait (0-based index). */
export function portraitSVG(idx) {
  const r = ROBOTS[idx % ROBOTS.length];
  const exprs = `${r.def}${FACE.surprised}${FACE.worried}${FACE.defeated}${FACE.victorious}`;
  return `<svg class="portrait expr-default" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${r.name}, ${r.title}">
    <g ${W}>
      ${r.body}
      <g class="face" transform="translate(${r.fx} ${r.fy})">${exprs}</g>
    </g>
  </svg>`;
}

/** Expression-aware markup: portraitMarkup(0, 'surprised'). */
export function portraitMarkup(idx, expr = 'default') {
  return portraitSVG(idx).replace('class="portrait expr-default"', `class="portrait expr-${expr}"`);
}

export const PORTRAIT_COUNT = ROBOTS.length;
export const PORTRAIT_NAMES = ROBOTS.map((r) => ({ name: r.name, title: r.title }));
