'use strict';
// Original synthetic mannequin & tailoring silhouettes on a shared 280x410 pattern grid.
const hemPosition = Object.freeze({ trench: 342, wrap: 296, box: 176, jean: 218 });

function dressForm({ id, hex, part = 'outfit' }) {
  const long = id === 'trench';
  const wrap = id === 'wrap';
  const crop = id === 'box';
  const denim = id === 'jean';
  const hem = hemPosition[id] || 220;
  const stitch = denim ? '#eccc92' : '#ffefdb';
  const mirror = part => part + `<g transform="translate(280 0) scale(-1 1)">${part}</g>`;
  const dot = (x, y) => `<g transform="translate(${x} ${y})"><circle cy="1" r="4.1" fill="#201913" opacity=".48"/><circle r="3.4" fill="url(#brass)"/><circle r="2.2" stroke="#fff" stroke-opacity=".4" stroke-width=".6" fill="#65422c"/><path d="M-1 0h2" stroke="#ecc995"/></g>`;

  // Distinct silhouette geometry per garment so cut & length differences read immediately
  let bodyPath;
  let armPath;
  if (long) {
    // Cinched waist flaring into a below-knee A-line trench skirt
    bodyPath = `M121 47 L81 63 Q92 106 94 150 L54 ${hem} Q140 ${hem + 11} 226 ${hem} L186 150 Q188 106 199 63 L159 47Z`;
    armPath = 'M83 63 Q65 69 63 105 L46 218 L77 224 L98 117Z';
  } else if (wrap) {
    // Soft dropped shoulder, belted waist, gently tapered midi wrap cocoon
    bodyPath = `M121 48 L80 65 Q87 109 93 151 Q70 226 64 ${hem} Q140 ${hem + 9} 216 ${hem} Q210 226 187 151 Q193 109 200 65 L159 48Z`;
    armPath = 'M82 65 Q64 73 61 110 L46 216 L79 221 L98 122Z';
  } else if (crop) {
    // Wide boxy cropped block ending above hip
    bodyPath = `M122 47 L77 62 L73 ${hem} Q140 ${hem + 4} 207 ${hem} L203 62 L158 47Z`;
    armPath = 'M79 62 Q61 68 58 104 L43 206 L74 211 L93 114Z';
  } else {
    // Structured straight-column hip-length utility chore coat
    bodyPath = `M122 47 L82 63 L77 ${hem} Q140 ${hem + 5} 203 ${hem} L198 63 L158 47Z`;
    armPath = 'M84 63 Q67 69 65 104 L48 214 L78 220 L99 116Z';
  }

  const coatDetails = long
    ? `
      <!-- Right-shoulder storm gun flap -->
      <path d="M84 64 L126 60 L122 104 L88 99Z" fill="${hex}" stroke="#26180e" stroke-opacity=".42"/>
      <path d="M84 64 L126 60 L122 104 L88 99Z" fill="url(#fabric)"/>
      <!-- Double-breasted overlap & angled welt pockets -->
      <path d="M123 94 L114 ${hem + 5}" stroke="#1e1611" stroke-opacity=".5" stroke-width="2"/>
      ${mirror(`<path d="M101 180 L83 214" stroke="#22170f" stroke-width="6.5" opacity=".36" stroke-linecap="round"/>
        <path d="M99 178 L81 212" stroke="${hex}" stroke-width="4.5" stroke-linecap="round"/>`)}
      ${mirror([122, 178, 218, 258].map(y => dot(126, y)).join(''))}
      <!-- Buckled waist belt -->
      <path d="M90 144 H190 V163 H90Z" fill="#000" opacity=".2"/>
      <rect x="89" y="141" width="102" height="18" rx="2" fill="${hex}"/>
      <rect x="89" y="141" width="102" height="18" rx="2" fill="url(#fabric)"/>
      <rect x="130" y="141" width="20" height="18" rx="2" fill="none" stroke="url(#brass)" stroke-width="4"/>
      <path d="M141 150 H152" stroke="#f1d190" stroke-width="2"/>
    `
    : wrap
    ? `
      <!-- Draped asymmetric wrap front & shawl collar -->
      <path d="M158 48 Q162 86 116 146 L108 ${hem + 4}" fill="none" stroke="#182721" stroke-opacity=".55" stroke-width="2.2"/>
      <path d="M122 48 Q112 78 136 120 Q156 90 158 48" fill="#fbf3e4"/>
      ${mirror(`<path d="M122 44 Q102 64 106 96 L138 136 L142 118 Q118 88 122 44Z" fill="${hex}" stroke="#192b24" stroke-opacity=".45"/>
        <path d="M122 44 Q102 64 106 96 L138 136 L142 118 Q118 88 122 44Z" fill="url(#fabric)"/>`)}
      <!-- Tied waist sash with draped tails -->
      <path d="M90 145 H190 V162 H90Z" fill="#000" opacity=".18"/>
      <rect x="89" y="142" width="102" height="17" rx="3" fill="${hex}"/>
      <rect x="89" y="142" width="102" height="17" rx="3" fill="url(#fabric)"/>
      <path d="M152 149 L133 230 L146 226 L157 161 L167 207 L178 201 L165 147Z" fill="${hex}" stroke="#1a2c24" stroke-opacity=".55"/>
      <rect x="148" y="140" width="17" height="20" rx="5" fill="${hex}" stroke="#1a2c24" stroke-opacity=".45"/>
      <rect x="148" y="140" width="17" height="20" rx="5" fill="url(#fabric)"/>
    `
    : crop
    ? `
      <!-- Cropped boxy center placket, hem band & twin chest flap pockets -->
      <path d="M140 84 L140 ${hem + 2}" stroke="#1e1611" stroke-opacity=".5" stroke-width="2"/>
      <rect x="73" y="${hem - 12}" width="134" height="12" rx="1" fill="#000" opacity=".14"/>
      <path d="M75 ${hem - 12} H205" stroke="${stitch}" stroke-dasharray="2.2 2" opacity=".6"/>
      ${mirror(`<path d="M89 102 H123 V137 L106 143 L89 137Z" stroke="#000" stroke-opacity=".3" fill="${hex}"/>
        <path d="M92 104 v31 l14 5 l14 -5 v-31" stroke="${stitch}" stroke-dasharray="2 2" opacity=".65" fill="none"/>
        <path d="M88 100 H124 V111 L106 117 L88 111Z" fill="#000" opacity=".23"/>${dot(106, 111)}`)}
      ${Array.from({ length: 4 }, (_, i) => dot(140, 93 + i * 20)).join('')}
    `
    : `
      <!-- Straight hip-length utility chore jacket with 4 pockets & contrast topstitch -->
      <path d="M140 84 L140 ${hem + 3}" stroke="#1e1611" stroke-opacity=".5" stroke-width="2"/>
      <path d="M136 84 L136 ${hem}" stroke="${stitch}" stroke-dasharray="2.2 2" opacity=".55"/>
      ${mirror(`<path d="M91 96 H123 V129 L107 134 L91 129Z" stroke="#000" stroke-opacity=".3" fill="${hex}"/>
        <path d="M94 98 v29 l13 4 l13 -4 v-29" stroke="${stitch}" stroke-dasharray="2 2" opacity=".7" fill="none"/>
        <path d="M90 94 H124 V104 L107 109 L90 104Z" fill="#000" opacity=".22"/>${dot(107, 104)}
        <path d="M87 154 H124 V201 H87Z" stroke="#000" stroke-opacity=".28" fill="${hex}"/>
        <path d="M90 157 H121 V198 H90Z" stroke="${stitch}" stroke-dasharray="2 2" opacity=".68" fill="none"/>`)}
      ${Array.from({ length: 6 }, (_, i) => dot(140, 92 + i * 21)).join('')}
    `;

  const standardLapels = wrap
    ? ''
    : `
      <path d="M121 48 Q140 63 159 48 L140 ${long ? 119 : 78}Z" fill="#fbf3e4"/>
      ${mirror(`<path d="M122 44 L95 68 L111 74 L101 82 L140 ${long ? 132 : 85} V${long ? 112 : 72}Z" fill="#000" opacity=".2" transform="translate(1 4)"/>
        <path d="M122 44 L95 68 L111 74 L101 82 L140 ${long ? 132 : 85} V${long ? 112 : 72}Z" fill="${hex}" stroke="#26180e" stroke-opacity=".45"/>
        <path d="M122 44 L95 68 L111 74 L101 82 L140 ${long ? 132 : 85} V${long ? 112 : 72}Z" fill="url(#fabric)"/>
        <path d="M111 74 L123 78" stroke="#191713" opacity=".5"/>`)}
    `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 410">
  <defs>
    <linearGradient id="fabric">
      <stop stop-color="#000" stop-opacity=".28"/><stop offset=".13" stop-color="#fff" stop-opacity=".14"/><stop offset=".24" stop-opacity=".07"/>
      <stop offset=".41" stop-color="#fff" stop-opacity=".09"/><stop offset=".64" stop-opacity=".05"/><stop offset=".77" stop-color="#fff" stop-opacity=".11"/><stop offset="1" stop-opacity=".31"/>
    </linearGradient>
    <linearGradient id="brass"><stop stop-color="#61412a"/><stop offset=".35" stop-color="#edc689"/><stop offset=".8" stop-color="#92683c"/><stop offset="1" stop-color="#49321c"/></linearGradient>
    <pattern id="weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#fff" stroke-opacity=".11" stroke-width=".7"/></pattern>
    <path id="body" d="${bodyPath}"/>
    <path id="arm" d="${armPath}"/>
  </defs>
  <g opacity="${part === 'outfit' ? 1 : 0}">
  <!-- Shared tailor proportion scale lines (Waist / Hip / Knee) -->
  <g stroke="#b7aa99" stroke-opacity=".48" stroke-dasharray="3 4" stroke-width="1">
    <line x1="14" y1="152" x2="266" y2="152"/>
    <line x1="14" y1="214" x2="266" y2="214"/>
    <line x1="14" y1="318" x2="266" y2="318"/>
  </g>
  <g font-family="Arial,sans-serif" font-size="8.5" letter-spacing="0.9" fill="#8b7d6e" opacity=".88">
    <text x="16" y="149">WAIST</text>
    <text x="16" y="211">HIP</text>
    <text x="16" y="315">KNEE</text>
  </g>
  </g>
  <g opacity="${part === 'garment' ? 0 : 1}">
  <!-- Synthetic brass dress-form stand -->
  <ellipse cx="140" cy="387" rx="80" ry="7" fill="#452e1a" opacity=".1"/>
  <rect x="136" y="102" width="8" height="278" fill="url(#brass)"/>
  <path d="M93 386 Q95 380 130 377 L136 366 H144 L150 377 Q185 380 187 386Z" fill="url(#brass)"/>
  <ellipse cx="140" cy="386" rx="47" ry="3" fill="#493722"/>
  <!-- Dress-form finial neck & linen mannequin torso (visible below cropped/hip hems) -->
  <circle cx="140" cy="14" r="8" fill="url(#brass)"/>
  <path d="M132 24 L138 14 H142 L148 24Z" fill="url(#brass)"/>
  <path d="M124 26 H156 V46 L186 67 L177 152 Q188 186 189 220 Q140 232 91 220 Q92 186 103 152 L94 67 L124 46Z" fill="#e8dac5" stroke="#bfa98e" stroke-width="1"/>
  <path d="M124 26 H156 V46 L186 67 L177 152 Q188 186 189 220 Q140 232 91 220 Q92 186 103 152 L94 67 L124 46Z" fill="url(#fabric)" opacity=".55"/>
  <path d="M140 29 V224" stroke="#9f8e74" stroke-dasharray="2 2"/>
  <path d="M103 152 H177" stroke="#9d3b4b" stroke-width="1.4" opacity=".62"/>
  <rect x="122" y="23" width="36" height="5" rx="2" fill="url(#brass)"/>
  </g>
  <g opacity="${part === 'model' ? 0 : 1}">
  <!-- Garment sleeves -->
  ${mirror(`<use href="#arm" fill="${hex}"/><use href="#arm" fill="url(#fabric)"/><use href="#arm" fill="url(#weave)"/>
    <path d="M70 121 l-2 68 12 -40 -14 10 13 -1" opacity=".12"/>
    <path d="M51 ${crop ? 186 : 195} L82 ${crop ? 191 : 201} L78 ${crop ? 209 : 219} L48 ${crop ? 204 : 214}Z" fill="${hex}" stroke="#231a14" stroke-opacity=".4"/>
    <path d="M52 ${crop ? 190 : 199} L80 ${crop ? 195 : 205} M49 ${crop ? 201 : 211} L78 ${crop ? 206 : 216}" stroke="${stitch}" opacity=".55" stroke-dasharray="2 2"/>${dot(60, crop ? 198 : 207)}`)}
  <!-- Garment body -->
  <use href="#body" fill="${hex}"/><use href="#body" fill="url(#fabric)"/><use href="#body" fill="url(#weave)"/>
  <!-- Hemline topstitching & silhouette drape shadow -->
  ${mirror(`<path d="M84 68 Q103 82 100 122 L${long ? 78 : wrap ? 84 : crop ? 84 : 88} ${hem - 3}" fill="none" stroke="#211810" opacity=".26"/>
    <path d="M${long ? 56 : wrap ? 66 : crop ? 74 : 78} ${hem - 5} Q106 ${hem} 140 ${hem - 1}" fill="none" stroke="${stitch}" stroke-dasharray="2 2" opacity=".62"/>`)}
  ${coatDetails}
  ${standardLapels}
  </g>
  <g opacity="${part === 'outfit' ? 1 : 0}">
  <text x="140" y="404" text-anchor="middle" font-family="Arial,sans-serif" font-size="9.5" letter-spacing="1.2" fill="#655448">SIMULATED · MANNEQUIN</text>
  </g>
  </svg>`;
}

// Snapshot of the original Hemline pattern, independent of the browser runtime.
module.exports = dressForm;
