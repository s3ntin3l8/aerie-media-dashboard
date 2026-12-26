/**
 * The drawn covers of the demo catalogue (./catalog.mjs), by TMDB id: flat shapes in a 200 x 300 box, painted over
 * the title's two-colour gradient by ./posters.mjs. They are the covers of the mockups in docs/mockups/. A cover
 * carries no text, because the app writes the title next to it.
 */

/** @type {Record<number, string>} */
export const COVERS = {
  // Lantern Street
  9101: `<path d="M0 110h44v190H0zM156 90h44v210h-44z" fill="#2a1420" opacity="1"/><path d="M0 60Q100 120 200 50M0 120q100 60 200-10" fill="none" stroke="#0a0d18" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><circle cx="40" cy="94" r="24" fill="#ffb04a" opacity="0.25"/><path d="M31 82h18l4 12-4 14h-18l-4-14z" fill="#ffcf7a" opacity="1"/><circle cx="100" cy="104" r="24" fill="#ffb04a" opacity="0.25"/><path d="M91 92h18l4 12-4 14h-18l-4-14z" fill="#ffcf7a" opacity="1"/><circle cx="158" cy="86" r="24" fill="#ffb04a" opacity="0.25"/><path d="M149 74h18l4 12-4 14h-18l-4-14z" fill="#ffcf7a" opacity="1"/><circle cx="66" cy="158" r="24" fill="#ffb04a" opacity="0.25"/><path d="M57 146h18l4 12-4 14h-18l-4-14z" fill="#ffcf7a" opacity="1"/><circle cx="134" cy="156" r="24" fill="#ffb04a" opacity="0.25"/><path d="M125 144h18l4 12-4 14h-18l-4-14z" fill="#ffcf7a" opacity="1"/><path d="M44 300l40-90h32l40 90z" fill="#ffe9c4" opacity="0.16"/>`,
  // Salt Meridian
  9102: `<circle cx="100" cy="150" r="48" fill="#ffe9c4" opacity="1"/><path d="M0 150h200v150H0z" fill="#0d2622" opacity="1"/><path d="M70 160h60v4h-60z" fill="#ffe9c4" opacity="0.7"/><path d="M65 176h70v4h-70z" fill="#ffe9c4" opacity="0.61"/><path d="M60 192h80v4h-80z" fill="#ffe9c4" opacity="0.52"/><path d="M55 208h90v4h-90z" fill="#ffe9c4" opacity="0.42999999999999994"/><path d="M50 224h100v4h-100z" fill="#ffe9c4" opacity="0.33999999999999997"/><path d="M45 240h110v4h-110z" fill="#ffe9c4" opacity="0.25"/><path d="M40 256h120v4h-120z" fill="#ffe9c4" opacity="0.15999999999999992"/><path d="M100 0V300" fill="none" stroke="#ffe9c4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.6"/>`,
  // Fourth Ferry
  9103: `<circle cx="48" cy="70" r="22" fill="#ffe9c4" opacity="0.8"/><path d="M30 186h140l-18 40H46z" fill="#0a0d18" opacity="1"/><path d="M52 160h92v26H52z" fill="#f3f6f7" opacity="1"/><path d="M70 140h44v20H70zM122 124h14v36h-14z" fill="#d8483e" opacity="1"/><path d="M60 168h10v9h-10z" fill="#142414" opacity="1"/><path d="M80 168h10v9h-10z" fill="#142414" opacity="1"/><path d="M100 168h10v9h-10z" fill="#142414" opacity="1"/><path d="M120 168h10v9h-10z" fill="#142414" opacity="1"/><path d="M0 220q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#142414" opacity="1"/><path d="M0 248q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#0a0d18" opacity="0.7"/>`,
  // Night Tram to Veldt
  9104: `<circle cx="145" cy="85" r="34" fill="#ffe9c4" opacity="1"/><path d="M0 180h30v-40h34v26h30v-52h28v44h30v-24h48v166H0z" fill="#3b1220" opacity="1"/><path d="M0 172H200" fill="none" stroke="#0a0d18" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><path d="M28 200q0-14 14-14h104q18 0 24 18l8 34v18H28z" fill="#e4483e" opacity="1"/><path d="M40 200h19v22h-19z" fill="#ffe9c4" opacity="1"/><path d="M67 200h19v22h-19z" fill="#ffe9c4" opacity="1"/><path d="M94 200h19v22h-19z" fill="#ffe9c4" opacity="1"/><path d="M121 200h19v22h-19z" fill="#ffe9c4" opacity="1"/><circle cx="60" cy="258" r="8" fill="#0a0d18" opacity="1"/><circle cx="138" cy="258" r="8" fill="#0a0d18" opacity="1"/><path d="M0 264h200v36H0z" fill="#0a0d18" opacity="1"/>`,
  // Second Harvest
  9105: `<circle cx="100" cy="112" r="44" fill="#ffe9c4" opacity="1"/><path d="M0 150h200v150H0z" fill="#2a1606" opacity="1"/><path d="M100 150L-120 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L-50 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L10 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L62 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L100 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L138 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L190 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L250 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M100 150L320 300" fill="none" stroke="#d98f3d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/><path d="M0 150q60-18 200 0z" fill="#0a0d18" opacity="1"/>`,
  // The Cartographer's Daughter
  9106: `<path d="M-10 70q50 -46 100 0t120 -14" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M-6 92q50 -41 100 0t120 -11" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M-2 114q50 -36 100 0t120 -8" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M2 136q50 -31 100 0t120 -5" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M6 158q50 -26 100 0t120 -2" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M10 180q50 -21 100 0t120 1" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M14 202q50 -16 100 0t120 4" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M18 224q50 -11 100 0t120 7" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M22 246q50 -6 100 0t120 10" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M26 268q50 -1 100 0t120 13" fill="none" stroke="#2c1e0c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/><path d="M36 236q24-50 56-52t34-46 40-56" fill="none" stroke="#c8372d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><circle cx="36" cy="236" r="7" fill="#c8372d" opacity="1"/><path d="M158 74l16 16M174 74l-16 16" fill="none" stroke="#c8372d" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="1"/>`,
  // Ember & Static
  9107: `<path d="M20 60H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.12"/><path d="M20 73H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.15"/><path d="M20 86H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.18"/><path d="M20 99H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.21"/><path d="M20 112H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.24"/><path d="M20 125H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.27"/><path d="M20 138H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.3"/><path d="M20 151H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.32999999999999996"/><path d="M20 164H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.36"/><path d="M20 177H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.39"/><path d="M20 190H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.42"/><path d="M20 203H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.44999999999999996"/><path d="M20 216H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.48"/><path d="M20 229H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.51"/><path d="M20 242H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.54"/><path d="M20 255H180" fill="none" stroke="#ffe9c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.57"/><path d="M100 90q52 58 40 104a40 40 0 01-80 4q-2-34 24-54 4 18 14 20 12-34 2-74z" fill="#ffb04a" opacity="1"/><path d="M100 172q22 24 14 46a16 16 0 01-30-2q0-22 16-44z" fill="#ffe9c4" opacity="1"/>`,
  // The Far Quay
  9108: `<circle cx="100" cy="96" r="34" fill="#ffe9c4" opacity="1"/><path d="M0 130h200v170H0z" fill="#0d2622" opacity="1"/><path d="M92 132h16l70 168H22z" fill="#0a0d18" opacity="0.85"/><path d="M84 150h5v-22h-5zM111 150h5v-22h-5z" fill="#0a0d18" opacity="1"/><path d="M69 184h5v-28h-5zM126 184h5v-28h-5z" fill="#0a0d18" opacity="1"/><path d="M54 218h5v-34h-5zM141 218h5v-34h-5z" fill="#0a0d18" opacity="1"/><path d="M39 252h5v-40h-5zM156 252h5v-40h-5z" fill="#0a0d18" opacity="1"/>`,
  // Glasswing
  9109: `<path d="M100 150Q60 60 18 84q-4 60 82 74zM100 150q40-90 82-66 4 60-82 74z" fill="#fff" opacity="0.45"/><path d="M100 156q-60 6-56 54 40 20 56-46zM100 156q60 6 56 54-40 20-56-46z" fill="#fff" opacity="0.28"/><path d="M100 150Q60 60 18 84q-4 60 82 74q40-90 82-66 4 60-82 74" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/><path d="M100 134v62M100 134l-10-20M100 134l10-20" fill="none" stroke="#0a0d18" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="1"/>`,
  // Under the Tin Moon
  9110: `<circle cx="100" cy="110" r="68" fill="#ffe9c4" opacity="1"/><circle cx="78" cy="92" r="12" fill="#e8b93c" opacity="0.5"/><circle cx="122" cy="130" r="18" fill="#e8b93c" opacity="0.4"/><circle cx="112" cy="78" r="7" fill="#e8b93c" opacity="0.5"/><path d="M0 236l36-26 34 26h22v-34h18v34l40-30 50 34v60H0z" fill="#0a0d18" opacity="1"/>`,
  // Winter Signal
  9111: `<path d="M0 210l56-80 40 50 36-44 68 74v90H0z" fill="#e6eefb" opacity="1"/><path d="M56 130l40 50-20 40z" fill="#141b36" opacity="0.3"/><path d="M0 246q100-30 200 0v54H0z" fill="#0a0d18" opacity="1"/><path d="M148 246l8-96 8 96M151 214h10M153 186h6" fill="none" stroke="#0a0d18" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><path d="M140 146a20 20 0 0132 0M130 134a34 34 0 0152 0" fill="none" stroke="#ffe9c4" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="1"/>`,
  // Harbour Lights
  9201: `<path d="M0 160v-50h30v-26h26v40h24v-62h30v50h26v-30h28v44h36v34z" fill="#0a0d18" opacity="1"/><path d="M12 122h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M38 96h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M40 116h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M88 76h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M98 94h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M88 116h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M144 104h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M150 126h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M178 136h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M66 136h6v8h-6z" fill="#ffe9c4" opacity="1"/><path d="M0 160h200v140H0z" fill="#0b1a3a" opacity="1"/><path d="M14 170h5v60h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M40 178h5v76h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M66 186h5v92h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M90 170h5v108h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M112 178h5v60h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M146 186h5v76h-5z" fill="#ffe9c4" opacity="0.45"/><path d="M178 170h5v92h-5z" fill="#ffe9c4" opacity="0.45"/>`,
  // The Long Thaw
  9202: `<path d="M0 176l44-92 34 60 40-86 82 118z" fill="#fff" opacity="0.9"/><path d="M118 58l24 36-18 82H96z" fill="#1a2a33" opacity="0.25"/><path d="M0 176h200v124H0z" fill="#a9c7d6" opacity="0.7"/><path d="M10 200l60-8 14 20-50 12z" fill="#fff" opacity="0.85"/><path d="M100 196l70 4 10 18-64 8z" fill="#fff" opacity="0.85"/><path d="M30 246l70-10 26 22-70 16z" fill="#fff" opacity="0.85"/><path d="M146 240l54 6v24l-44-4z" fill="#fff" opacity="0.85"/>`,
  // Paper Cranes
  9203: `<g transform="translate(24 60) scale(1)"><path d="M0 30L46 0 60 34z" fill="#fff" opacity="0.95"/><path d="M60 34L46 0 104 14z" fill="#fff" opacity="0.7"/><path d="M60 34l44-20 16 22z" fill="#e87fa6" opacity="1"/><path d="M0 30l60 4-30 22z" fill="#fff" opacity="0.8"/></g><g transform="translate(76 140) scale(0.8)"><path d="M0 30L46 0 60 34z" fill="#fff" opacity="0.95"/><path d="M60 34L46 0 104 14z" fill="#fff" opacity="0.7"/><path d="M60 34l44-20 16 22z" fill="#e87fa6" opacity="1"/><path d="M0 30l60 4-30 22z" fill="#fff" opacity="0.8"/></g><g transform="translate(20 212) scale(0.6)"><path d="M0 30L46 0 60 34z" fill="#fff" opacity="0.95"/><path d="M60 34L46 0 104 14z" fill="#fff" opacity="0.7"/><path d="M60 34l44-20 16 22z" fill="#e87fa6" opacity="1"/><path d="M0 30l60 4-30 22z" fill="#fff" opacity="0.8"/></g>`,
  // Saltwater Kin
  9204: `<circle cx="100" cy="92" r="30" fill="#ffe9c4" opacity="0.9"/><path d="M0 140q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#5fa8d3" opacity="0.75"/><path d="M0 172q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#0c2030" opacity="0.75"/><path d="M0 204q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#5fa8d3" opacity="0.75"/><path d="M0 236q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#0c2030" opacity="0.75"/><path d="M0 268q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#5fa8d3" opacity="0.75"/>`,
  // Little Orbit
  9205: `<circle cx="30" cy="40" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="160" cy="50" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="48" cy="120" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="176" cy="150" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="24" cy="230" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="140" cy="262" r="1.6" fill="#ffe9c4" opacity="1"/><circle cx="96" cy="30" r="1.6" fill="#ffe9c4" opacity="1"/><path d="M22 184q78 34 156-60" fill="none" stroke="#ffe9c4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/><circle cx="100" cy="150" r="46" fill="#6fc7d8" opacity="1"/><path d="M100 104a46 46 0 010 92 60 60 0 000-92z" fill="#10252d" opacity="0.5"/><path d="M22 184q-10-14 34-34" fill="none" stroke="#ffe9c4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/><circle cx="172" cy="128" r="8" fill="#ffe9c4" opacity="1"/>`,
  // Midnight Ledger
  9206: `<path d="M66 118h68l40 116H26z" fill="#ffe9c4" opacity="0.3"/><path d="M66 118l14-34h40l14 34z" fill="#d8a24a" opacity="1"/><path d="M100 84V0" fill="none" stroke="#0a0d18" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><path d="M0 234h200v66H0z" fill="#0a0d18" opacity="1"/><path d="M44 234l12-24h40l4 6 4-6h40l12 24z" fill="#efe6d2" opacity="1"/><path d="M100 216v18" fill="none" stroke="#a99c82" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="1"/>`,
  // Brightwater Station
  9207: `<path d="M100 94l100-46v62zM88 94L0 70v44z" fill="#ffe9c4" opacity="0.35"/><path d="M84 106h26l10 122H74z" fill="#f3f6f7" opacity="1"/><path d="M80 150h34l3 30H77z" fill="#d8483e" opacity="1"/><path d="M82 84h30v22H82zM80 84l17-16 17 16z" fill="#0a0d18" opacity="1"/><path d="M0 226q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#05242b" opacity="1"/><path d="M0 250q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#0a0d18" opacity="0.8"/>`,
  // The Paper Harbour
  9208: `<circle cx="150" cy="70" r="20" fill="#ffe9c4" opacity="0.8"/><path d="M36 176h128l-26 40H62z" fill="#fff" opacity="1"/><path d="M100 104v72H58z" fill="#fff" opacity="0.85"/><path d="M100 104v72h42z" fill="#fff" opacity="0.6"/><path d="M0 214q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#2a1018" opacity="1"/><path d="M0 242q25 -10 50 0t50 0q25 -10 50 0t50 0V300H0z" fill="#0a0d18" opacity="0.7"/>`,
  // Copper Hollow
  9209: `<circle cx="60" cy="80" r="26" fill="#ffe9c4" opacity="0.8"/><path d="M0 170l50-46 40 34 48-60 62 66v136H0z" fill="#2b1208" opacity="0.75"/><path d="M0 226q100-50 200 0v74H0z" fill="#0a0d18" opacity="1"/><path d="M112 214l16-66 16 66M118 190h20" fill="none" stroke="#0a0d18" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="1"/><circle cx="128" cy="146" r="9" fill="#0a0d18" opacity="1"/>`,
  // The Understudies
  9210: `<path d="M70 0h60l50 250H20z" fill="#ffe9c4" opacity="0.28"/><path d="M0 0h52q-6 130-34 300H0zM200 0h-52q6 130 34 300h18z" fill="#7a1f3d" opacity="1"/><path d="M0 250h200v50H0z" fill="#0a0d18" opacity="1"/><circle cx="82" cy="190" r="11" fill="#0a0d18" opacity="1"/><path d="M66 250q0-46 16-46t16 46z" fill="#0a0d18" opacity="1"/><circle cx="120" cy="196" r="11" fill="#0a0d18" opacity="1"/><path d="M104 250q0-40 16-40t16 40z" fill="#0a0d18" opacity="1"/>`,
};

/**
 * Where a backdrop looks at the cover: the top edge of the 200 x 112.5 window that shows the subject.
 *
 * @type {Record<number, number>}
 */
export const BACKDROP_TOP = {
  9101: 62,
  9102: 98,
  9103: 118,
  9105: 62,
  9106: 100,
  9107: 88,
  9108: 62,
  9109: 92,
  9110: 70,
  9111: 112,
  9201: 70,
  9202: 78,
  9203: 52,
  9204: 60,
  9205: 96,
  9207: 46,
  9208: 96,
  9209: 130,
  9210: 146,
};

/**
 * Backdrops drawn on their own, as a view box and its shapes.
 *
 * @type {Record<number, { viewBox: string, body: string }>}
 */
export const BACKDROPS = {
  // Night Tram to Veldt
  9104: {
    viewBox: "0 0 1440 640",
    body: `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#150b2e"/><stop offset=".5" stop-color="#5b1f4a"/><stop offset=".82" stop-color="#d4574f"/><stop offset="1" stop-color="#f59a66"/></linearGradient></defs>
<rect width="1440" height="640" fill="url(#sky)"/>
<circle cx="663" cy="77" r="1" fill="#fff" opacity="0.85"/>
<circle cx="98" cy="37" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="748" cy="298" r="1" fill="#fff" opacity="0.85"/>
<circle cx="439" cy="19" r="1" fill="#fff" opacity="0.6"/>
<circle cx="856" cy="35" r="1" fill="#fff" opacity="0.35"/>
<circle cx="1128" cy="217" r="1" fill="#fff" opacity="0.85"/>
<circle cx="253" cy="114" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="1193" cy="31" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="812" cy="25" r="1" fill="#fff" opacity="0.35"/>
<circle cx="1140" cy="68" r="1" fill="#fff" opacity="0.6"/>
<circle cx="295" cy="276" r="1" fill="#fff" opacity="0.85"/>
<circle cx="631" cy="286" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="211" cy="297" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="384" cy="190" r="1" fill="#fff" opacity="0.85"/>
<circle cx="128" cy="288" r="1" fill="#fff" opacity="0.85"/>
<circle cx="421" cy="254" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="875" cy="160" r="1" fill="#fff" opacity="0.85"/>
<circle cx="928" cy="185" r="1" fill="#fff" opacity="0.35"/>
<circle cx="368" cy="124" r="1" fill="#fff" opacity="0.85"/>
<circle cx="614" cy="268" r="1" fill="#fff" opacity="0.6"/>
<circle cx="919" cy="147" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="241" cy="262" r="1" fill="#fff" opacity="0.35"/>
<circle cx="700" cy="77" r="1" fill="#fff" opacity="0.6"/>
<circle cx="80" cy="39" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="642" cy="174" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="1217" cy="254" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="140" cy="47" r="1" fill="#fff" opacity="0.6"/>
<circle cx="1427" cy="33" r="1" fill="#fff" opacity="0.85"/>
<circle cx="1436" cy="158" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="1395" cy="228" r="1" fill="#fff" opacity="0.85"/>
<circle cx="790" cy="177" r="1" fill="#fff" opacity="0.6"/>
<circle cx="727" cy="86" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="1011" cy="30" r="1" fill="#fff" opacity="0.6"/>
<circle cx="264" cy="126" r="1" fill="#fff" opacity="0.6"/>
<circle cx="1016" cy="41" r="1" fill="#fff" opacity="0.6"/>
<circle cx="822" cy="281" r="1" fill="#fff" opacity="0.35"/>
<circle cx="881" cy="281" r="1" fill="#fff" opacity="0.85"/>
<circle cx="850" cy="183" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="472" cy="77" r="1" fill="#fff" opacity="0.35"/>
<circle cx="309" cy="118" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="24" cy="248" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="538" cy="144" r="1" fill="#fff" opacity="0.35"/>
<circle cx="858" cy="273" r="1" fill="#fff" opacity="0.85"/>
<circle cx="1159" cy="163" r="1" fill="#fff" opacity="0.85"/>
<circle cx="1055" cy="27" r="1" fill="#fff" opacity="0.85"/>
<circle cx="1145" cy="200" r="1" fill="#fff" opacity="0.6"/>
<circle cx="807" cy="53" r="1" fill="#fff" opacity="0.85"/>
<circle cx="820" cy="31" r="1" fill="#fff" opacity="0.35"/>
<circle cx="427" cy="225" r="1" fill="#fff" opacity="0.35"/>
<circle cx="696" cy="26" r="1" fill="#fff" opacity="0.35"/>
<circle cx="1160" cy="77" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="744" cy="13" r="1" fill="#fff" opacity="0.35"/>
<circle cx="1257" cy="192" r="1" fill="#fff" opacity="0.85"/>
<circle cx="516" cy="177" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="971" cy="62" r="1" fill="#fff" opacity="0.6"/>
<circle cx="954" cy="245" r="1" fill="#fff" opacity="0.6"/>
<circle cx="175" cy="73" r="1" fill="#fff" opacity="0.85"/>
<circle cx="701" cy="135" r="1" fill="#fff" opacity="0.85"/>
<circle cx="330" cy="264" r="1" fill="#fff" opacity="0.35"/>
<circle cx="1081" cy="185" r="1" fill="#fff" opacity="0.85"/>
<circle cx="1112" cy="13" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="1316" cy="46" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="1061" cy="187" r="1" fill="#fff" opacity="0.6"/>
<circle cx="456" cy="272" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="675" cy="114" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="490" cy="205" r="1.6" fill="#fff" opacity="0.35"/>
<circle cx="409" cy="265" r="1" fill="#fff" opacity="0.6"/>
<circle cx="59" cy="14" r="1" fill="#fff" opacity="0.6"/>
<circle cx="530" cy="99" r="1.6" fill="#fff" opacity="0.85"/>
<circle cx="705" cy="228" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="1130" cy="215" r="105" fill="#ffd3a6"/>
<rect x="-20" y="285" width="65" height="435" fill="#4a1c45"/>
<rect x="58" y="313" width="58" height="407" fill="#4a1c45"/>
<rect x="127" y="286" width="90" height="434" fill="#4a1c45"/>
<rect x="215" y="359" width="88" height="361" fill="#4a1c45"/>
<rect x="314" y="290" width="66" height="430" fill="#4a1c45"/>
<rect x="383" y="269" width="62" height="451" fill="#4a1c45"/>
<rect x="456" y="253" width="84" height="467" fill="#4a1c45"/>
<rect x="553" y="310" width="80" height="410" fill="#4a1c45"/>
<rect x="633" y="279" width="64" height="441" fill="#4a1c45"/>
<rect x="697" y="294" width="105" height="426" fill="#4a1c45"/>
<rect x="810" y="359" width="97" height="361" fill="#4a1c45"/>
<rect x="905" y="263" width="60" height="457" fill="#4a1c45"/>
<rect x="979" y="322" width="52" height="398" fill="#4a1c45"/>
<rect x="1027" y="250" width="102" height="470" fill="#4a1c45"/>
<rect x="1133" y="284" width="80" height="436" fill="#4a1c45"/>
<rect x="1221" y="260" width="95" height="460" fill="#4a1c45"/>
<rect x="1325" y="267" width="75" height="453" fill="#4a1c45"/>
<rect x="1414" y="343" width="78" height="377" fill="#4a1c45"/>
<rect x="-20" y="352" width="79" height="438" fill="#2a1236"/>
<rect x="-4" y="389" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="20" y="425" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="57" y="360" width="71" height="430" fill="#2a1236"/>
<rect x="129" y="373" width="95" height="417" fill="#2a1236"/>
<rect x="158" y="417" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="153" y="451" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="238" y="331" width="54" height="459" fill="#2a1236"/>
<rect x="297" y="344" width="63" height="446" fill="#2a1236"/>
<rect x="331" y="380" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="368" y="387" width="67" height="403" fill="#2a1236"/>
<rect x="376" y="453" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="400" y="463" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="435" y="400" width="51" height="390" fill="#2a1236"/>
<rect x="446" y="490" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="467" y="488" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="449" y="456" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="482" y="420" width="107" height="370" fill="#2a1236"/>
<rect x="492" y="466" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="553" y="468" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="598" y="380" width="54" height="410" fill="#2a1236"/>
<rect x="630" y="405" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="625" y="486" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="649" y="396" width="53" height="394" fill="#2a1236"/>
<rect x="676" y="429" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="716" y="415" width="52" height="375" fill="#2a1236"/>
<rect x="731" y="439" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="765" y="384" width="97" height="406" fill="#2a1236"/>
<rect x="784" y="442" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="819" y="455" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="864" y="405" width="75" height="385" fill="#2a1236"/>
<rect x="873" y="467" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="945" y="375" width="50" height="415" fill="#2a1236"/>
<rect x="960" y="445" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="955" y="428" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="994" y="330" width="83" height="460" fill="#2a1236"/>
<rect x="1026" y="487" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1047" y="407" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1091" y="422" width="97" height="368" fill="#2a1236"/>
<rect x="1128" y="442" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1146" y="471" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1195" y="345" width="58" height="445" fill="#2a1236"/>
<rect x="1219" y="366" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1214" y="426" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1252" y="412" width="88" height="378" fill="#2a1236"/>
<rect x="1263" y="483" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1284" y="463" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1347" y="412" width="68" height="378" fill="#2a1236"/>
<rect x="1372" y="443" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect x="1420" y="415" width="94" height="375" fill="#2a1236"/>
<rect x="1485" y="438" width="7" height="10" fill="#ffd9a0" opacity=".75"/>
<rect y="545" width="1440" height="95" fill="#0b0a1c"/>
<path d="M0 408H1440" stroke="#0b0a1c" stroke-width="2.5"/>
<path d="M1080 432l26-24 26 24" fill="none" stroke="#0b0a1c" stroke-width="4"/>
<path d="M905 445q0-15 16-15h370q24 0 32 24l12 52v36H905z" fill="#e4483e"/>
<rect x="905" y="506" width="430" height="10" fill="#fff0da"/>
<rect x="930" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<rect x="988" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<rect x="1046" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<rect x="1104" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<rect x="1162" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<rect x="1220" y="455" width="46" height="42" rx="5" fill="#ffe2ad"/>
<path d="M1284 455h16l14 42h-30z" fill="#ffe2ad"/>
<circle cx="975" cy="547" r="13" fill="#05050f"/>
<circle cx="1020" cy="547" r="13" fill="#05050f"/>
<circle cx="1220" cy="547" r="13" fill="#05050f"/>
<circle cx="1265" cy="547" r="13" fill="#05050f"/>
<path d="M1335 520l105 26v14h-105z" fill="#ffe2ad" opacity=".35"/>
<rect y="560" width="1440" height="3" fill="#7a3a55"/>`,
  },
  // Midnight Ledger
  9206: {
    viewBox: "0 0 1440 560",
    body: `<defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2b3a"/><stop offset="1" stop-color="#5d7381"/></linearGradient></defs>
<rect width="1440" height="560" fill="url(#lg)"/>
<path d="M880 0h380l150 560H730z" fill="#ffe2ad" opacity=".13"/>
<path d="M1010 0h120v70h-120z" fill="#0c141c"/>
<path d="M985 70h170l34 46H951z" fill="#d8a24a"/>
<rect x="720" y="440" width="720" height="120" fill="#241a17"/>
<rect x="720" y="440" width="720" height="9" fill="#5a4033"/>
<path d="M930 440l22-60h250l22 60z" fill="#efe6d2"/>
<path d="M1077 380v60" stroke="#a99c82" stroke-width="3"/>
<path d="M965 400h92M961 415h95M1097 400h92M1098 415h95" stroke="#8b8069" stroke-width="3"/>
<rect x="1290" y="330" width="60" height="110" rx="6" fill="#0f1a22"/>
<rect x="1300" y="340" width="40" height="34" fill="#ffe2ad" opacity=".8"/>`,
  },
};
