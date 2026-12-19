'use strict';
// Original, front-facing tailoring studies. All garments share the same pattern grid.
const hemPosition = Object.freeze({trench:337,wrap:294,box:175,jean:212});
function dressForm({id,hex}) {
  const long = id === 'trench', wrap = id === 'wrap', denim = id === 'jean';
  const hem = hemPosition[id];
  const width = {trench:79,wrap:74,box:61,jean:62}[id];
  const belt = long || wrap;
  const stitch = denim ? '#eccc92' : '#ffefdb';
  const mirror = part => part + `<g transform="translate(280 0) scale(-1 1)">${part}</g>`;
  const dot = (x,y) => `<g transform="translate(${x} ${y})"><circle cy="1" r="4.3" fill="#201913" opacity=".5"/><circle r="3.6" fill="url(#brass)"/><circle r="2.4" stroke="#fff" stroke-opacity=".4" stroke-width=".6" fill="#65422c"/><path d="M-1 0h2" stroke="#ecc995"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 410">
  <defs>
    <linearGradient id="fabric">
      <stop stop-color="#000" stop-opacity=".29"/><stop offset=".12" stop-color="#fff" stop-opacity=".13"/><stop offset=".22" stop-opacity=".08"/>
      <stop offset=".39" stop-color="#fff" stop-opacity=".08"/><stop offset=".63" stop-opacity=".05"/><stop offset=".76" stop-color="#fff" stop-opacity=".11"/><stop offset="1" stop-opacity=".32"/>
    </linearGradient>
    <linearGradient id="brass"><stop stop-color="#61412a"/><stop offset=".35" stop-color="#edc689"/><stop offset=".8" stop-color="#92683c"/><stop offset="1" stop-color="#49321c"/></linearGradient>
    <pattern id="weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#fff" stroke-opacity=".11" stroke-width=".7"/></pattern>
    <path id="body" d="M122 47 L83 64 Q93 101 ${belt?'95 149':'82 142'} L${140-width} ${hem} Q140 ${hem+9} ${140+width} ${hem} L${belt?'185 149 Q187 102':'198 142 Q193 100'} 197 64 L158 47Z"/>
    <path id="arm" d="M85 64 Q68 70 66 105 L48 217 L78 223 L100 117Z"/>
  </defs>
  <ellipse cx="140" cy="387" rx="80" ry="7" fill="#452e1a" opacity=".1"/>
  <rect x="136" y="102" width="8" height="278" fill="url(#brass)"/>
  <path d="M93 386 Q95 380 130 377 L136 366 H144 L150 377 Q185 380 187 386Z" fill="url(#brass)"/>
  <ellipse cx="140" cy="386" rx="47" ry="3" fill="#493722"/>
  <circle cx="140" cy="14" r="8" fill="url(#brass)"/>
  <path d="M132 24L138 14H142L148 24Z" fill="url(#brass)"/>
  <path d="M124 26H156V46L180 67L140 142L100 67L124 46Z" fill="#e6d7c0"/>
  <path d="M124 26H156V46L180 67L140 142L100 67L124 46Z" fill="url(#fabric)"/>
  <rect x="122" y="23" width="36" height="5" rx="2" fill="url(#brass)"/>
  <path d="M140 29V95" stroke="#9f8e74" stroke-dasharray="2 2"/>
  ${mirror(`<use href="#arm" fill="${hex}"/><use href="#arm" fill="url(#fabric)"/><use href="#arm" fill="url(#weave)"/>
    <path d="M70 121l-2 71 12-42-14 10 13-1" opacity=".13"/>
    <path d="M51 196L82 202L78 221L48 216Z" fill="${hex}" stroke="#231a14" stroke-opacity=".4"/>
    <path d="M52 200L80 206M49 213L78 218" stroke="${stitch}" opacity=".55" stroke-dasharray="2 2"/>${dot(60,208)}`)}
  <use href="#body" fill="${hex}"/><use href="#body" fill="url(#fabric)"/><use href="#body" fill="url(#weave)"/>
  ${mirror(`<path d="M84 68Q104 80 101 120L${156-width} ${hem-3}" fill="none" stroke="#211810" opacity=".3"/>
    <path d="M99 141 L${155-width} ${hem} L${166-width} ${hem}Z" opacity=".1"/>
    <path d="M${140-width} ${hem-5}Q103 ${hem} 140 ${hem-1}" fill="none" stroke="${stitch}" stroke-dasharray="2 2" opacity=".6"/>
    ${belt ? `<path d="M107 181l-16 33" stroke="#22170f" stroke-width="7" opacity=".4"/><path d="M105 179l-16 33" stroke="${hex}" stroke-width="5"/>` :
    `<path d="M92 105H124V140L108 146L92 140Z" stroke="#000" stroke-opacity=".3" fill="${hex}"/>
    <path d="M95 106v32l13 5 13-5v-32" stroke="${stitch}" stroke-dasharray="2 2" opacity=".65" fill="none"/>
    <path d="M91 103H125V114L108 120L91 114Z" fill="#000" opacity=".23"/>${dot(108,114)}`}`)}
  <path d="M121 48Q140 63 159 48L140 ${belt?119:76}Z" fill="#fbf3e4"/>
  <path d="M${belt?124:140} 94L${belt?116:140} ${hem+4}" stroke="#1e1611" stroke-opacity=".48" stroke-width="2"/>
  ${mirror(`<path d="M122 44L95 68L111 74L101 82L140 ${belt?132:85}V${belt?112:72}Z" fill="#000" opacity=".22" transform="translate(1 4)"/>
    <path d="M122 44L95 68L111 74L101 82L140 ${belt?132:85}V${belt?112:72}Z" fill="${hex}" stroke="#26180e" stroke-opacity=".45"/>
    <path d="M122 44L95 68L111 74L101 82L140 ${belt?132:85}V${belt?112:72}Z" fill="url(#fabric)"/>
    <path d="M111 74L123 78" stroke="#191713" opacity=".55"/>`)}
  ${long ? mirror([126,180,218,256].map(y=>dot(127,y)).join('')) : wrap ? '' :
    Array.from({length:denim?6:4},(_,i)=>dot(140,93+i*20)).join('')}
  ${belt ? `<path d="M92 144H188V163H92Z" fill="#000" opacity=".2"/><rect x="91" y="141" width="98" height="18" rx="2" fill="${hex}"/>
    <rect x="91" y="141" width="98" height="18" rx="2" fill="url(#fabric)"/>
    ${long?`<rect x="132" y="141" width="20" height="18" rx="2" fill="none" stroke="url(#brass)" stroke-width="4"/><path d="M143 150H154" stroke="#f1d190" stroke-width="2"/>`:
    `<path d="M153 148l-18 80 13-4 10-65 10 45 10-5-13-55Z" fill="${hex}" stroke="#1d2e26"/><rect x="149" y="140" width="16" height="20" rx="4" fill="url(#fabric)"/>`}`:''}
  <text x="140" y="405" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" letter-spacing="1.2" fill="#655448">SIMULATED · DRESS FORM</text>
  </svg>`;
}
