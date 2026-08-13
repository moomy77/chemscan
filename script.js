// ============================================================================
// ChemScan — main application script
// ----------------------------------------------------------------------------
// This file does 4 things, top to bottom:
//   1. Defines chemistry data: ELEMENTS (periodic-table facts we display) and
//      MOLECULES (every molecule the app can show, built either by hand or by
//      the buildRing() helper for ring structures).
//   2. Defines OBJECTS: which molecules "light up" for each scannable object
//      (leaf, pill, ice, salt, sugar) and where their pins sit on the photo.
//   3. Wires up the UI: tabs, the scan button, the real-camera button, pin
//      clicks, and the atom/functional-group popup ("bond-formation chain").
//   4. Renders everything as SVG strings built with plain string
//      concatenation (no template engine) and injected via innerHTML.
//
// Everything runs inside one IIFE (function(){ ... })() so nothing leaks
// into the global scope — safe to drop this file into any page.
// ============================================================================
(function(){

  // --------------------------------------------------------------------
  // LANGUAGE — Thai/English toggle. Every user-facing string in this file
  // is stored as { th: '...', en: '...' } instead of a plain string; T()
  // below picks the right one for whatever LANG currently is. Saved to
  // localStorage so the choice survives a page reload.
  // --------------------------------------------------------------------
  let LANG = localStorage.getItem('chemscan-lang') === 'en' ? 'en' : 'th';
  // Reads a bilingual {th,en} pair in the current language. Falls back to
  // Thai if somehow the English string is missing, and passes plain
  // strings through untouched (so this is safe to call on anything).
  function T(pair){
    if (pair == null) return '';
    if (typeof pair === 'string') return pair;
    return pair[LANG] || pair.th || '';
  }

  // --------------------------------------------------------------------
  // ELEMENTS — one entry per chemical element used anywhere in the app.
  // Each entry carries everything the UI needs to draw and describe it:
  //   symbol — periodic table symbol (shown inside the atom circle)
  //   name   — {th,en} display name (shown in the legend and atom popup)
  //   z      — atomic number (shown in the atom detail popup)
  //   shells — electron count per shell, outermost last; drives the Bohr
  //            model rings drawn by bohrSVG()
  //   color/stroke/text — CPK-style fill, outline, and label colors used
  //            everywhere this element is drawn
  //   role   — {th,en} one sentence explaining the element's bonding behaviour
  // --------------------------------------------------------------------
  const ELEMENTS = {
    // Hydrogen — smallest element, always ends chains/branches with 1 bond.
    H: { symbol:'H', name:{th:'ไฮโดรเจน', en:'Hydrogen'}, z:1, shells:[1], color:'#f5f5f2', stroke:'#b9bcb7', text:'#2a2a28',
         role:{th:'ธาตุที่เบาและเล็กที่สุด มี 1 อิเล็กตรอน มักสร้างพันธะเดี่ยวกับธาตุอื่นเพื่อให้เวเลนซ์เชลล์เต็ม',
               en:'The lightest, smallest element with 1 electron. Usually forms a single bond with another atom to fill its valence shell.'} },
    // Carbon — backbone of every organic molecule in this app (glucose, paracetamol).
    C: { symbol:'C', name:{th:'คาร์บอน', en:'Carbon'}, z:6, shells:[2,4], color:'#33383f', stroke:'#15181c', text:'#f5f5f2',
         role:{th:'มี 4 อิเล็กตรอนวงนอก สร้างพันธะได้ 4 พันธะ เป็นแกนหลักของสารอินทรีย์แทบทุกชนิดในสิ่งมีชีวิตและยา',
               en:'Has 4 outer electrons and can form 4 bonds. The backbone of nearly every organic molecule in living things and medicines.'} },
    // Nitrogen — appears in paracetamol's amide group.
    N: { symbol:'N', name:{th:'ไนโตรเจน', en:'Nitrogen'}, z:7, shells:[2,5], color:'#3b6fd6', stroke:'#254a99', text:'#ffffff',
         role:{th:'มี 5 อิเล็กตรอนวงนอก สร้างพันธะได้ 3 พันธะ พบมากในหมู่เอมีนและเอไมด์ของสารชีวโมเลกุลและยา',
               en:'Has 5 outer electrons and can form 3 bonds. Common in the amine and amide groups of biomolecules and drugs.'} },
    // Oxygen — appears in water, CO2, O2, glucose's -OH groups, paracetamol.
    O: { symbol:'O', name:{th:'ออกซิเจน', en:'Oxygen'}, z:8, shells:[2,6], color:'#e8483c', stroke:'#a92a20', text:'#ffffff',
         role:{th:'มี 6 อิเล็กตรอนวงนอก ต้องการอีก 2 อิเล็กตรอนเพื่อเสถียร จึงสร้างพันธะคู่ได้ง่าย เช่นใน O=O และ C=O',
               en:'Has 6 outer electrons and needs 2 more to be stable, so it readily forms double bonds — like in O=O and C=O.'} },
    // Sodium — only appears in salt (NaCl) and baking soda; loses its 1 outer electron.
    Na: { symbol:'Na', name:{th:'โซเดียม', en:'Sodium'}, z:11, shells:[2,8,1], color:'#ab5cf2', stroke:'#7a35b8', text:'#ffffff',
         role:{th:'โลหะแอลคาไล มีอิเล็กตรอนวงนอกแค่ 1 ตัว มักเสียอิเล็กตรอนตัวนี้ให้ธาตุอื่น กลายเป็นไอออนบวก Na⁺ เพื่อให้เสถียร',
               en:'An alkali metal with just 1 outer electron. Usually gives that electron away to become a stable Na⁺ cation.'} },
    // Chlorine — only appears in salt (NaCl); gains 1 electron from Na.
    Cl: { symbol:'Cl', name:{th:'คลอรีน', en:'Chlorine'}, z:17, shells:[2,8,7], color:'#3fae4a', stroke:'#256b2c', text:'#ffffff',
         role:{th:'ธาตุแฮโลเจน มีอิเล็กตรอนวงนอก 7 ตัว มักรับอิเล็กตรอนมา 1 ตัว กลายเป็นไอออนลบ Cl⁻ เพื่อให้เสถียร',
               en:'A halogen with 7 outer electrons. Usually gains 1 electron to become a stable Cl⁻ anion.'} },
  };

  // ========================================================================
  // GEOMETRY + GROUP-TAGGING HELPERS
  // These build the (x, y) coordinates and `group` tags for the two ring
  // molecules (glucose, paracetamol) programmatically instead of hand-typing
  // dozens of coordinates. The `group` tag on each atom is what later lets
  // clusterGroup() auto-detect "this atom belongs to the -OH group" etc.
  // ========================================================================

  // Running counter used to hand out unique atom ids like "a0", "a1", ...
  let uid = 0;
  // Returns a fresh unique atom id each call (e.g. 'a0', then 'a1', ...).
  function nid(){ return 'a' + (uid++); }
  // Converts degrees to radians because Math.cos/Math.sin expect radians.
  function deg2rad(d){ return d * Math.PI / 180; }

  // Returns the N corner points of a regular n-gon centered at (cx, cy) with
  // radius r, starting at rotationDeg. Each point also carries its own
  // `angle` (in radians) so callers can later attach substituents pointing
  // straight outward from that vertex. Originally hardcoded to 6 (hexagons
  // only); generalised to any n so buildRing() can also build the 5-membered
  // lactone ring used by vitamin C, not just 6-membered rings.
  function ringVerts(n, cx, cy, r, rotationDeg){
    const v = [];
    for (let i=0;i<n;i++){
      // Each vertex is (360/n)° apart around the circle.
      const ang = deg2rad(rotationDeg + i*(360/n));
      v.push({ x: cx + r*Math.cos(ang), y: cy + r*Math.sin(ang), angle: ang });
    }
    return v;
  }

  // Builds a full n-membered ring molecule (atoms + bonds) from a compact
  // config object, then attaches whatever substituents (H, OH, CH2OH, AMIDE,
  // CARBONYL, DIOL_TAIL) each vertex needs. This is what lets glucose,
  // paracetamol, and vitamin C be defined as short config objects instead of
  // dozens of manually-placed atoms. Ring size is inferred from how many
  // elements are listed in cfg.ringTypes (6 for glucose/paracetamol, 5 for
  // vitamin C's lactone ring).
  function buildRing(cfg){
    const { cx, cy, r, rotationDeg, ringTypes, substituents, aromatic } = cfg;
    const n = ringTypes.length;
    // n evenly-spaced points around the ring center.
    const verts = ringVerts(n, cx, cy, r, rotationDeg);
    const atoms = [], bonds = [], ringIds = [];

    // Place one ring atom at each vertex, using the element given in
    // ringTypes[i] (e.g. 'C','C','C','C','C','O' for glucose's pyranose ring).
    verts.forEach((v,i) => {
      const id = nid();
      atoms.push({ id, el: ringTypes[i], x: v.x, y: v.y, group:'ring' });
      ringIds.push(id);
    });
    // Connect each ring atom to the next one (wrapping the last back to the
    // first with % n) to close the ring with single bonds.
    for (let i=0;i<n;i++) bonds.push({ a: ringIds[i], b: ringIds[(i+1)%n], order: 1 });

    // place() draws ONE substituent (an H, -OH, -CH2OH, or the paracetamol
    // amide chain) sticking outward from a ring vertex at angle `ang`.
    // Every new atom it creates gets tagged with a `group` id — that tag is
    // what clusterGroup() later uses to auto-detect functional groups.
    function place(spec, fromVert, ang, parentId){
      if (spec.type === 'H'){
        // Simplest case: one hydrogen atom bonded straight out from the ring.
        const p = { x: fromVert.x + 42*Math.cos(ang), y: fromVert.y + 42*Math.sin(ang) };
        const id = nid();
        atoms.push({ id, el:'H', x:p.x, y:p.y, group:'ring' });
        bonds.push({ a:parentId, b:id, order:1 });
      } else if (spec.type === 'OH'){
        // A hydroxyl group: O bonded to the ring, then H bonded to that O.
        const o = { x: fromVert.x + 46*Math.cos(ang), y: fromVert.y + 46*Math.sin(ang) };
        const oid = nid();
        atoms.push({ id:oid, el:'O', x:o.x, y:o.y, group:'hydroxyl' });
        bonds.push({ a:parentId, b:oid, order:1 });
        // Offset the H's angle a little so it doesn't overlap the O.
        const hAng = ang + deg2rad(32);
        const h = { x: o.x + 30*Math.cos(hAng), y: o.y + 30*Math.sin(hAng) };
        const hid = nid();
        atoms.push({ id:hid, el:'H', x:h.x, y:h.y, group:'hydroxyl' });
        bonds.push({ a:oid, b:hid, order:1 });
      } else if (spec.type === 'CH2OH'){
        // Glucose's -CH2OH branch (carbon 6): C bonded to the ring, two H's
        // on that C, then an -OH hanging off the same C.
        const c = { x: fromVert.x + 46*Math.cos(ang), y: fromVert.y + 46*Math.sin(ang) };
        const cid = nid();
        atoms.push({ id:cid, el:'C', x:c.x, y:c.y, group:'ch2oh' });
        bonds.push({ a:parentId, b:cid, order:1 });
        // Two hydrogens on the CH2, fanned out to either side of the branch.
        [-30,30].forEach(off => {
          const hAng = ang + deg2rad(off);
          const h = { x: c.x + 30*Math.cos(hAng), y: c.y + 30*Math.sin(hAng) };
          const hid = nid();
          atoms.push({ id:hid, el:'H', x:h.x, y:h.y, group:'ch2oh' });
          bonds.push({ a:cid, b:hid, order:1 });
        });
        // The terminal -OH of the CH2OH branch.
        const o = { x: c.x + 42*Math.cos(ang), y: c.y + 42*Math.sin(ang) };
        const oid = nid();
        atoms.push({ id:oid, el:'O', x:o.x, y:o.y, group:'ch2oh' });
        bonds.push({ a:cid, b:oid, order:1 });
        const hAng2 = ang - deg2rad(30);
        const h2 = { x: o.x + 28*Math.cos(hAng2), y: o.y + 28*Math.sin(hAng2) };
        const hid2 = nid();
        atoms.push({ id:hid2, el:'H', x:h2.x, y:h2.y, group:'ch2oh' });
        bonds.push({ a:oid, b:hid2, order:1 });
      } else if (spec.type === 'AMIDE'){
        // Paracetamol's -NHCO-CH3 tail hanging off the benzene ring.
        // Built as: ring -> N -> H(on N) -> C(=O) -> O(double bond)
        //                                        -> C(methyl) -> 3x H
        const a1 = ang - deg2rad(18);
        const N = { x: fromVert.x + 44*Math.cos(a1), y: fromVert.y + 44*Math.sin(a1) };
        const nid1 = nid();
        atoms.push({ id:nid1, el:'N', x:N.x, y:N.y, group:'amide' });
        bonds.push({ a:parentId, b:nid1, order:1 });
        // Hydrogen on the amide nitrogen (the N-H part of -NH-CO-).
        const hAngN = a1 - deg2rad(80);
        const Hn = { x: N.x + 30*Math.cos(hAngN), y: N.y + 30*Math.sin(hAngN) };
        const hidN = nid();
        atoms.push({ id:hidN, el:'H', x:Hn.x, y:Hn.y, group:'amide' });
        bonds.push({ a:nid1, b:hidN, order:1 });

        // The carbonyl carbon (the C in -CO-).
        const a2 = ang + deg2rad(18);
        const C11 = { x: N.x + 44*Math.cos(a2), y: N.y + 44*Math.sin(a2) };
        const cid11 = nid();
        atoms.push({ id:cid11, el:'C', x:C11.x, y:C11.y, group:'amide' });
        bonds.push({ a:nid1, b:cid11, order:1 });

        // The carbonyl oxygen, attached with a DOUBLE bond (order:2) — this
        // is the C=O that makes it an amide rather than a plain amine.
        const aO = a2 + deg2rad(95);
        const O12 = { x: C11.x + 40*Math.cos(aO), y: C11.y + 40*Math.sin(aO) };
        const oid12 = nid();
        atoms.push({ id:oid12, el:'O', x:O12.x, y:O12.y, group:'amide' });
        bonds.push({ a:cid11, b:oid12, order:2 });

        // The terminal methyl carbon — tagged group:'methyl' (NOT 'amide')
        // so clusterGroup() treats -CH3 as its own separate functional group
        // even though it's chemically attached to the amide.
        const a3 = ang - deg2rad(18);
        const C13 = { x: C11.x + 44*Math.cos(a3), y: C11.y + 44*Math.sin(a3) };
        const cid13 = nid();
        atoms.push({ id:cid13, el:'C', x:C13.x, y:C13.y, group:'methyl' });
        bonds.push({ a:cid11, b:cid13, order:1 });

        // Three hydrogens fanned around the methyl carbon.
        [-40,0,40].forEach(off => {
          const hAng = a3 + deg2rad(off);
          const h = { x: C13.x + 32*Math.cos(hAng), y: C13.y + 32*Math.sin(hAng) };
          const hid = nid();
          atoms.push({ id:hid, el:'H', x:h.x, y:h.y, group:'methyl' });
          bonds.push({ a:cid13, b:hid, order:1 });
        });
      } else if (spec.type === 'CARBONYL'){
        // A single exocyclic =O, used for vitamin C's lactone carbonyl
        // (the C=O of its 5-membered ring). Tagged group:'ring' (not a
        // separate tag) so it merges into the same functional-group cluster
        // as the ring itself instead of appearing as its own single-atom group.
        const o = { x: fromVert.x + 44*Math.cos(ang), y: fromVert.y + 44*Math.sin(ang) };
        const oid = nid();
        atoms.push({ id:oid, el:'O', x:o.x, y:o.y, group:'ring' });
        bonds.push({ a:parentId, b:oid, order:2 });
      } else if (spec.type === 'DIOL_TAIL'){
        // Vitamin C's 2-carbon side chain: -CH(OH)-CH2OH. Built the same
        // way as CH2OH above, just one carbon longer with an extra -OH on
        // the first carbon (C5) before reaching the terminal CH2OH (C6).
        const c5 = { x: fromVert.x + 46*Math.cos(ang), y: fromVert.y + 46*Math.sin(ang) };
        const c5id = nid();
        atoms.push({ id:c5id, el:'C', x:c5.x, y:c5.y, group:'sidechain' });
        bonds.push({ a:parentId, b:c5id, order:1 });
        // -OH hanging off C5.
        const oh1Ang = ang - deg2rad(35);
        const o1 = { x: c5.x + 40*Math.cos(oh1Ang), y: c5.y + 40*Math.sin(oh1Ang) };
        const o1id = nid();
        atoms.push({ id:o1id, el:'O', x:o1.x, y:o1.y, group:'sidechain' });
        bonds.push({ a:c5id, b:o1id, order:1 });
        const h1Ang = oh1Ang - deg2rad(30);
        const h1 = { x: o1.x + 28*Math.cos(h1Ang), y: o1.y + 28*Math.sin(h1Ang) };
        const h1id = nid();
        atoms.push({ id:h1id, el:'H', x:h1.x, y:h1.y, group:'sidechain' });
        bonds.push({ a:o1id, b:h1id, order:1 });
        // The lone -H on C5 (its 4th bond, opposite side from the -OH).
        const hc5Ang = ang + deg2rad(35);
        const hc5 = { x: c5.x + 30*Math.cos(hc5Ang), y: c5.y + 30*Math.sin(hc5Ang) };
        const hc5id = nid();
        atoms.push({ id:hc5id, el:'H', x:hc5.x, y:hc5.y, group:'sidechain' });
        bonds.push({ a:c5id, b:hc5id, order:1 });
        // C6: the terminal -CH2OH carbon, same shape as the CH2OH case above.
        const c6 = { x: c5.x + 46*Math.cos(ang), y: c5.y + 46*Math.sin(ang) };
        const c6id = nid();
        atoms.push({ id:c6id, el:'C', x:c6.x, y:c6.y, group:'sidechain' });
        bonds.push({ a:c5id, b:c6id, order:1 });
        [-30,30].forEach(off => {
          const hAng = ang + deg2rad(off);
          const h = { x: c6.x + 30*Math.cos(hAng), y: c6.y + 30*Math.sin(hAng) };
          const hid = nid();
          atoms.push({ id:hid, el:'H', x:h.x, y:h.y, group:'sidechain' });
          bonds.push({ a:c6id, b:hid, order:1 });
        });
        const o2 = { x: c6.x + 42*Math.cos(ang), y: c6.y + 42*Math.sin(ang) };
        const o2id = nid();
        atoms.push({ id:o2id, el:'O', x:o2.x, y:o2.y, group:'sidechain' });
        bonds.push({ a:c6id, b:o2id, order:1 });
        const h2Ang = ang - deg2rad(30);
        const h2 = { x: o2.x + 28*Math.cos(h2Ang), y: o2.y + 28*Math.sin(h2Ang) };
        const h2id = nid();
        atoms.push({ id:h2id, el:'H', x:h2.x, y:h2.y, group:'sidechain' });
        bonds.push({ a:o2id, b:h2id, order:1 });
      }
    }

    // For every ring vertex, place whatever substituents `substituents[i]`
    // lists for it. When a vertex has 2 substituents (e.g. an -OH and an H
    // on the same ring carbon), spread them ±22° so they don't overlap.
    verts.forEach((v,i) => {
      const subs = substituents[i] || [];
      const n = subs.length;
      subs.forEach((s, si) => {
        const offsetDeg = n <= 1 ? 0 : (si === 0 ? -22 : 22);
        const ang = v.angle + deg2rad(offsetDeg);
        place(s, v, ang, ringIds[i]);
      });
    });

    // aromaticCenter is only set for aromatic rings (paracetamol's benzene
    // ring) — renderMoleculeSVG() draws a circle here to represent the
    // delocalised electron cloud of an aromatic ring.
    return { atoms, bonds, aromaticCenter: aromatic ? { cx, cy, r: r*0.58 } : null };
  }

  // ========================================================================
  // MOLECULE DEFINITIONS
  // ========================================================================

  // Build glucose's pyranose ring: 5 carbons + 1 ring oxygen, with -OH groups
  // on 4 of the carbons and a -CH2OH branch (carbon 6) on the 5th.
  const glucoseRing = buildRing({
    cx:200, cy:220, r:64, rotationDeg:-90,
    ringTypes:['C','C','C','C','C','O'],
    substituents:[
      [{type:'OH'},{type:'H'}],     // ring carbon 1: -OH and -H
      [{type:'OH'},{type:'H'}],     // ring carbon 2: -OH and -H
      [{type:'OH'},{type:'H'}],     // ring carbon 3: -OH and -H
      [{type:'OH'},{type:'H'}],     // ring carbon 4: -OH and -H
      [{type:'H'},{type:'CH2OH'}],  // ring carbon 5: -H and the -CH2OH branch
      [],                            // ring oxygen: no substituents
    ],
  });

  // Build paracetamol's benzene ring: 6 carbons, aromatic, with a hydroxyl
  // (-OH, making it a phenol) on one side and the amide tail on the other.
  const paracetamolRing = buildRing({
    cx:230, cy:190, r:62, rotationDeg:-90, aromatic:true,
    ringTypes:['C','C','C','C','C','C'],
    substituents:[
      [{type:'OH'}],     // ring carbon 1: the phenol -OH
      [{type:'H'}],       // ring carbon 2: just -H
      [{type:'H'}],       // ring carbon 3: just -H
      [{type:'AMIDE'}],   // ring carbon 4: the -NHCO-CH3 tail
      [{type:'H'}],       // ring carbon 5: just -H
      [{type:'H'}],       // ring carbon 6: just -H
    ],
  });

  // Vitamin C's 5-membered lactone ring: O5-C1(=O)-C2(-OH)-C3(-OH)-C4(-H,side chain)
  // Simplified from the real structure: the C2=C3 "enediol" double bond that
  // gives ascorbic acid its antioxidant behaviour is NOT drawn explicitly
  // here (every ring bond from buildRing() is a single bond) — it's called
  // out in the ring's group description text instead, the same way
  // paracetamol represents its aromatic ring with a circle rather than
  // alternating double bonds.
  const vitaminCRing = buildRing({
    cx:190, cy:190, r:62, rotationDeg:-90,
    ringTypes:['O','C','C','C','C'],
    substituents:[
      [],                              // O5: ring oxygen, no substituent
      [{type:'CARBONYL'}],             // C1: the lactone C=O
      [{type:'OH'}],                   // C2: enediol -OH #1
      [{type:'OH'}],                   // C3: enediol -OH #2
      [{type:'H'},{type:'DIOL_TAIL'}], // C4: -H and the -CH(OH)-CH2OH side chain
    ],
  });

  // MOLECULES — every molecule the app knows how to draw and explain.
  // Common fields on every entry:
  //   name/formula — shown in the pin label and the detail header
  //   desc         — the paragraph shown under the structure (may contain a
  //                  "did you know" style fact, e.g. O2's photolysis note)
  //   viewBox      — SVG viewBox for renderMoleculeSVG()
  //   atoms/bonds  — the actual structure (order: 1=single, 2=double).
  //                  A bond can also carry ionic:true (see NaCl / baking
  //                  soda) to make renderMoleculeSVG() draw THAT bond as a
  //                  dashed line instead of solid — ionic bonds are per-bond
  //                  because a molecule like baking soda has BOTH an ionic
  //                  bond (Na to the bicarbonate ion) and covalent bonds
  //                  (inside the bicarbonate ion) at the same time.
  //   compact      — true for ring molecules; shrinks atom radius so the
  //                  denser structure still fits its viewBox
  //   groups       — only present on molecules with functional groups; maps
  //                  a `group` tag to the name/formula/desc shown when that
  //                  group is tapped
  const MOLECULES = {
    h2o: {
      name: {th:'น้ำ', en:'Water'}, formula: 'H<sub>2</sub>O',
      // Text covers both the "leaf" context (water for photosynthesis) and
      // the "ice" context (same molecule, just frozen) since this one entry
      // is reused by both tabs.
      desc: {th:'โมเลกุลรูปตัววี มุมพันธะประมาณ 104.5° เป็นวัตถุดิบสำคัญของการสังเคราะห์แสง (รากพืชดูดขึ้นมาผ่านท่อลำเลียง) และเมื่อเย็นจนถึง 0°C จะแข็งตัวกลายเป็นน้ำแข็งที่โมเลกุลเรียงตัวเป็นผลึกหกเหลี่ยม',
            en:'A bent, V-shaped molecule with a bond angle of about 104.5°. A key raw material for photosynthesis (roots draw it up through vascular tissue), and once it cools to 0°C it freezes into ice, where the molecules line up into a hexagonal crystal.'},
      viewBox: '0 0 300 220',
      atoms: [
        { id:'w0', el:'O', x:150, y:120 },
        { id:'w1', el:'H', x:98,  y:70  },
        { id:'w2', el:'H', x:202, y:70  },
      ],
      // Two single O-H bonds — the classic bent/V shape of water.
      bonds: [ {a:'w0',b:'w1',order:1}, {a:'w0',b:'w2',order:1} ],
    },
    co2: {
      name: {th:'คาร์บอนไดออกไซด์', en:'Carbon Dioxide'}, formula: 'CO<sub>2</sub>',
      desc: {th:'แก๊สที่ใบไม้ดูดซับผ่านปากใบเพื่อใช้ในการสังเคราะห์แสง โครงสร้างเป็นเส้นตรง มีพันธะคู่ทั้งสองด้าน',
             en:'A gas that leaves absorb through their stomata for photosynthesis. It has a straight-line structure with a double bond on both sides.'},
      viewBox: '0 0 300 220',
      atoms: [
        { id:'c0', el:'O', x:70,  y:110 },
        { id:'c1', el:'C', x:150, y:110 },
        { id:'c2', el:'O', x:230, y:110 },
      ],
      // Two double bonds (O=C=O) — order:2 on both sides of the carbon.
      bonds: [ {a:'c0',b:'c1',order:2}, {a:'c1',b:'c2',order:2} ],
    },
    o2: {
      name: {th:'ออกซิเจน', en:'Oxygen'}, formula: 'O<sub>2</sub>',
      // Includes the photolysis "did you know" fact requested earlier —
      // clears up the common misconception that photosynthesis's O2 comes
      // from CO2 rather than from splitting water.
      desc: {th:'ผลผลิตจากการสังเคราะห์แสงที่ปล่อยออกทางปากใบ อะตอมออกซิเจนสองอะตอมยึดกันด้วยพันธะคู่ รู้ไหม? O₂ ตัวนี้มาจากการแตกตัวของน้ำ (photolysis) ไม่ใช่จาก CO₂ ตามที่หลายคนเข้าใจผิด — แสงกระตุ้นคลอโรฟิลล์ในเยื่อไทลาคอยด์ ฉีกโมเลกุลน้ำออกเป็น 2H₂O → 4H⁺ + 4e⁻ + O₂ ส่วน CO₂ ในสมการรวมจะไปกลายเป็นน้ำตาลในอีกขั้นแยกกัน (Calvin cycle)',
            en:'A photosynthesis product released through the stomata. Two oxygen atoms held together by a double bond. Did you know? This O₂ actually comes from splitting water (photolysis), not from CO₂ as many people assume — light excites chlorophyll in the thylakoid membrane, splitting 2H₂O into 4H⁺ + 4e⁻ + O₂. CO₂ instead becomes sugar in a separate step (the Calvin cycle).'},
      viewBox: '0 0 300 220',
      atoms: [
        { id:'o0', el:'O', x:108, y:110 },
        { id:'o1', el:'O', x:192, y:110 },
      ],
      bonds: [ {a:'o0',b:'o1',order:2} ], // O=O double bond
    },
    glucose: {
      name: {th:'กลูโคส', en:'Glucose'}, formula: 'C<sub>6</sub>H<sub>12</sub>O<sub>6</sub>',
      // Also reused by the "sugar" tab — desc is written to be honest that
      // table sugar is really sucrose (glucose + fructose), not glucose alone.
      desc: {th:'น้ำตาลโมเลกุลเดี่ยวที่ได้จากการสังเคราะห์แสง เป็นส่วนประกอบพื้นฐานของน้ำตาลทรายที่กินกัน (ซึ่งจริงๆ คือซูโครส เกิดจากกลูโคสเชื่อมกับฟรุกโตส) แสดงโครงสร้างแบบเต็มทุกอะตอม แตะวงแหวน หมู่ -OH หรือแขนง -CH₂OH เพื่อดูว่าแต่ละส่วนประกอบกันขึ้นมาอย่างไร',
             en:'A simple sugar produced by photosynthesis, and the basic building block of the table sugar we eat (which is actually sucrose — glucose linked to fructose). Shown here as a full atom-by-atom structure — tap the ring, an -OH group, or the -CH₂OH branch to see how each part is put together.'},
      viewBox: '0 0 400 440',
      compact: true, // ring molecule: smaller atom radii so it fits neatly
      atoms: glucoseRing.atoms, // built by buildRing() above
      bonds: glucoseRing.bonds,
      // groups: what shows up when the auto-chain feature clusters atoms
      // into a functional group (see clusterGroup() further down).
      groups: {
        ring: { name:{th:'วงไพราโนส (Ring)', en:'Pyranose Ring'}, formula:'C₅O',
                desc:{th:'วงหกเหลี่ยมที่มีออกซิเจน 1 อะตอมแทรกอยู่ในวง เกิดจากคาร์บอนตัวที่ 1 สร้างพันธะกับออกซิเจนที่ติดกับคาร์บอนตัวที่ 5 เป็นโครงสร้างหลักของน้ำตาลโมเลกุลเดี่ยว จุดจางรอบๆ คือหมู่ต่างๆ ที่เกาะอยู่',
                     en:'A six-membered ring with one oxygen atom inserted, formed when carbon 1 bonds to the oxygen attached to carbon 5. This is the core skeleton of a simple sugar; the faded dots around it are the groups attached to it.'} },
        hydroxyl: { name:{th:'หมู่ไฮดรอกซิล (Hydroxyl)', en:'Hydroxyl Group'}, formula:'-OH',
                    desc:{th:'พบอยู่รอบวงหลายตำแหน่ง ทำให้กลูโคสละลายน้ำได้ดีมาก และเป็นตำแหน่งที่น้ำตาลหลายโมเลกุลเชื่อมต่อกันจนเกิดเป็นแป้งหรือเซลลูโลส',
                         en:'Found at several positions around the ring, making glucose very water-soluble. These are also the exact spots where many sugar molecules link up to form starch or cellulose.'} },
        ch2oh: { name:{th:'หมู่ไฮดรอกซีเมทิล', en:'Hydroxymethyl Group'}, formula:'-CH₂OH',
                 desc:{th:'แขนงที่ยื่นออกจากวง นับเป็นคาร์บอนตัวที่ 6 ของกลูโคส เพิ่มตำแหน่งที่สร้างพันธะไฮโดรเจนกับโมเลกุลอื่นได้อีก',
                       en:'The branch sticking out of the ring — counted as carbon 6 of glucose. Adds one more spot where hydrogen bonds can form with other molecules.'} },
      },
    },
    paracetamol: {
      name: {th:'พาราเซตามอล', en:'Paracetamol'}, formula: 'C<sub>8</sub>H<sub>9</sub>NO<sub>2</sub>',
      desc: {th:'ตัวยาหลักในยาแก้ปวดลดไข้ แตะวงเบนซีน หมู่ -OH หรือโซ่ด้านล่าง เพื่อดูว่าแต่ละหมู่ประกอบกันขึ้นมาเป็นโครงสร้างเต็มได้อย่างไร',
             en:'The main active ingredient in pain-and-fever medicine. Tap the benzene ring, the -OH group, or the chain below it to see how each part builds up the full structure.'},
      viewBox: '0 0 460 460',
      compact: true,
      atoms: paracetamolRing.atoms, // built by buildRing() above
      bonds: paracetamolRing.bonds,
      // Draws the "electron cloud" circle inside the ring since it's aromatic.
      aromaticCenter: paracetamolRing.aromaticCenter,
      groups: {
        ring: { name:{th:'วงเบนซีน (Aromatic Ring)', en:'Benzene (Aromatic) Ring'}, formula:'C₆H₄',
                desc:{th:'วงหกเหลี่ยมของคาร์บอน 6 อะตอม มีอิเล็กตรอนกระจายทั่ววง (สื่อด้วยวงกลมตรงกลาง) ทำให้โครงสร้างแบนราบและเสถียรมาก เป็นแกนหลักที่พบในสารกลุ่มฟีนอลและยาหลายชนิด',
                     en:'A six-carbon hexagonal ring with electrons spread evenly around it (shown by the circle in the middle), making the structure flat and very stable. This core appears in phenols and many drugs.'} },
        hydroxyl: { name:{th:'หมู่ไฮดรอกซิล (Hydroxyl)', en:'Hydroxyl Group'}, formula:'-OH',
                    desc:{th:'ออกซิเจนสร้างพันธะกับไฮโดรเจน เมื่อเกาะอยู่บนวงเบนซีนแบบนี้จะเรียกว่า "ฟีนอล" มีสภาพเป็นกรดอ่อนๆ และช่วยให้ละลายน้ำได้บ้าง',
                         en:'Oxygen bonded to hydrogen. When attached directly to a benzene ring like this it\'s called a "phenol" — mildly acidic, and it helps with some water solubility.'} },
        amide: { name:{th:'หมู่เอไมด์ (Amide)', en:'Amide Group'}, formula:'-NH-CO-',
                 desc:{th:'ไนโตรเจนสร้างพันธะกับคาร์บอนที่มีออกซิเจนเกาะด้วยพันธะคู่ (C=O) พันธะนี้เป็นจุดสำคัญที่ทำให้พาราเซตามอลออกฤทธิ์ลดปวดลดไข้ได้',
                      en:'Nitrogen bonded to a carbon that carries a double-bonded oxygen (C=O). This bond is the key piece that lets paracetamol act as a pain and fever reliever.'} },
        methyl: { name:{th:'หมู่เมทิล (Methyl)', en:'Methyl Group'}, formula:'-CH₃',
                  desc:{th:'คาร์บอน 1 อะตอมเกาะไฮโดรเจน 3 อะตอม เป็นหมู่ปลายสุดของโซ่ ไม่มีขั้ว ช่วยให้บางส่วนของโมเลกุลละลายในไขมันได้ — นี่คือ C ที่มี H สามตัวที่เห็นด้านล่างสุดของโครงสร้าง',
                       en:'One carbon bonded to three hydrogens — the very end of the chain. Non-polar, which helps part of the molecule dissolve in fat. This is the C with three H\'s at the very bottom of the structure.'} },
      },
    },
    nacl: {
      name: {th:'โซเดียมคลอไรด์ (เกลือแกง)', en:'Sodium Chloride (Table Salt)'}, formula: 'NaCl',
      // Explains up front that this is the odd one out: ionic, not covalent.
      desc: {th:'องค์ประกอบหลักของเกลือแกงที่ใช้ปรุงอาหาร ต่างจากโมเลกุลอื่นในแอพนี้ตรงที่ยึดกันด้วย "พันธะไอออนิก" ไม่ใช่พันธะโคเวเลนต์ — โซเดียมเสียอิเล็กตรอนให้คลอรีนไปเลย กลายเป็นไอออน Na⁺ กับ Cl⁻ ที่ดึงดูดกันด้วยแรงไฟฟ้าสถิต (เส้นประในภาพสื่อถึงพันธะไอออนิกนี้) แล้วเรียงตัวกันเป็นผลึกลูกบาศก์นับล้านคู่ไอออน ไม่ใช่แค่โมเลกุลเดี่ยวแบบภาพนี้',
             en:'The main component of the table salt used in cooking. Unlike every other molecule in this app, it\'s held together by an "ionic bond", not a covalent one — sodium gives an electron away to chlorine entirely, becoming Na⁺ and Cl⁻ ions that attract each other electrostatically (the dashed line in the picture represents this ionic bond). In reality these ions stack into a cubic crystal made of millions of ion pairs, not just the single pair shown here.'},
      viewBox: '0 0 300 220',
      atoms: [
        { id:'s0', el:'Na', x:110, y:110 },
        { id:'s1', el:'Cl', x:200, y:110 },
      ],
      // ionic:true on the bond itself (not the whole molecule) — see the
      // comment on `atoms/bonds` above. renderMoleculeSVG() draws this one
      // dashed instead of solid.
      bonds: [ {a:'s0',b:'s1',order:1,ionic:true} ],
    },
    acetic_acid: {
      name: {th:'กรดอะซิติก (น้ำส้มสายชู)', en:'Acetic Acid (Vinegar)'}, formula: 'CH<sub>3</sub>COOH',
      desc: {th:'สารออกฤทธิ์ในน้ำส้มสายชู ทำให้มีรสเปรี้ยวและใช้ถนอมอาหารได้ เป็นกรดอินทรีย์อ่อนๆ ที่มีหมู่คาร์บอกซิล (-COOH) ซึ่งสามารถปล่อย H⁺ ออกมาในน้ำได้บางส่วน — เมื่อเจอผงฟู (โซเดียมไบคาร์บอเนต) จะเกิดปฏิกิริยากรด-เบส ปล่อยแก๊ส CO₂ ฟองฟู่ออกมา',
             en:'The active compound in vinegar, giving it a sour taste and letting it preserve food. A weak organic acid with a carboxyl group (-COOH) that can partially release H⁺ into water — meet baking soda (sodium bicarbonate) and it triggers an acid-base reaction, fizzing out CO₂ gas.'},
      viewBox: '0 0 320 260',
      atoms: [
        // -CH3 (methyl group)
        { id:'ac0', el:'C', x:90,  y:150, group:'methyl' },
        { id:'ac1', el:'H', x:50,  y:110, group:'methyl' },
        { id:'ac2', el:'H', x:45,  y:160, group:'methyl' },
        { id:'ac3', el:'H', x:65,  y:200, group:'methyl' },
        // -COOH (carboxyl group)
        { id:'ac4', el:'C', x:170, y:150, group:'carboxyl' },
        { id:'ac5', el:'O', x:170, y:80,  group:'carboxyl' }, // C=O
        { id:'ac6', el:'O', x:235, y:185, group:'carboxyl' }, // C-O-H
        { id:'ac7', el:'H', x:280, y:220, group:'carboxyl' },
      ],
      bonds: [
        { a:'ac0', b:'ac1', order:1 }, { a:'ac0', b:'ac2', order:1 }, { a:'ac0', b:'ac3', order:1 },
        { a:'ac0', b:'ac4', order:1 }, // methyl -> carboxyl carbon (crosses the group boundary)
        { a:'ac4', b:'ac5', order:2 }, // C=O
        { a:'ac4', b:'ac6', order:1 }, // C-O
        { a:'ac6', b:'ac7', order:1 }, // O-H
      ],
      groups: {
        methyl: { name:{th:'หมู่เมทิล (Methyl)', en:'Methyl Group'}, formula:'-CH₃',
                  desc:{th:'ปลายที่ไม่มีขั้วของกรดอะซิติก คาร์บอน 1 อะตอมเกาะไฮโดรเจน 3 อะตอม เหมือนหมู่เมทิลในพาราเซตามอล',
                        en:'The non-polar end of acetic acid — one carbon bonded to three hydrogens, just like the methyl group in paracetamol.'} },
        carboxyl: { name:{th:'หมู่คาร์บอกซิล (Carboxyl)', en:'Carboxyl Group'}, formula:'-COOH',
                    desc:{th:'หมู่ที่ทำให้สารนี้เป็น "กรด" — มีทั้งพันธะคู่ C=O และหมู่ -OH ที่สามารถปล่อย H⁺ ออกมาในน้ำ ทำให้เกิดรสเปรี้ยวและมีสมบัติเป็นกรดอ่อน',
                         en:'The group that makes this substance an "acid" — it has both a C=O double bond and an -OH that can release H⁺ into water, giving it a sour taste and mild acidity.'} },
      },
    },
    nahco3: {
      name: {th:'โซเดียมไบคาร์บอเนต (ผงฟู)', en:'Sodium Bicarbonate (Baking Soda)'}, formula: 'NaHCO<sub>3</sub>',
      desc: {th:'ผงฟูที่ใช้ทำขนมให้ฟู เกิดจากโซเดียมไอออน (Na⁺) ยึดกับไอออนไบคาร์บอเนต (HCO₃⁻) ด้วยพันธะไอออนิก (เส้นประ) ส่วนภายในไอออนไบคาร์บอเนตเองยึดกันด้วยพันธะโคเวเลนต์ (เส้นทึบ) — โมเลกุลนี้จึงมีพันธะทั้ง 2 แบบอยู่ในโครงสร้างเดียวกัน! เมื่อเจอกรด (เช่นน้ำส้มสายชู) จะสลายตัวปล่อยแก๊ส CO₂ ออกมาทำให้แป้งฟูขึ้น',
             en:'The leavening agent used to make baked goods rise. Formed when a sodium ion (Na⁺) holds onto a bicarbonate ion (HCO₃⁻) with an ionic bond (dashed line), while inside the bicarbonate ion itself the atoms are held by covalent bonds (solid lines) — so this one molecule has BOTH bond types at once! Meet an acid (like vinegar) and it decomposes, releasing CO₂ gas that makes dough rise.'},
      viewBox: '0 0 340 280',
      atoms: [
        { id:'nb0', el:'Na', x:60,  y:140 }, // no group tag: not part of the bicarbonate ion
        { id:'nb1', el:'O',  x:140, y:140, group:'bicarbonate' },
        { id:'nb2', el:'C',  x:210, y:140, group:'bicarbonate' },
        { id:'nb3', el:'O',  x:210, y:75,  group:'bicarbonate' }, // C=O
        { id:'nb4', el:'O',  x:270, y:180, group:'bicarbonate' }, // C-O-H
        { id:'nb5', el:'H',  x:310, y:215, group:'bicarbonate' },
      ],
      bonds: [
        { a:'nb0', b:'nb1', order:1, ionic:true }, // the Na–O ionic bond
        { a:'nb1', b:'nb2', order:1 },              // covalent, inside the ion
        { a:'nb2', b:'nb3', order:2 },              // C=O
        { a:'nb2', b:'nb4', order:1 },              // C-O
        { a:'nb4', b:'nb5', order:1 },              // O-H
      ],
      groups: {
        bicarbonate: { name:{th:'ไอออนไบคาร์บอเนต (Bicarbonate ion)', en:'Bicarbonate Ion'}, formula:'HCO₃⁻',
                       desc:{th:'กลุ่มอะตอมที่ยึดกันด้วยพันธะโคเวเลนต์แล้วมีประจุลบโดยรวม (โพลีอะตอมิกไอออน) จับกับ Na⁺ ด้วยแรงไฟฟ้าสถิต เมื่อเจอกรดจะสลายตัวให้น้ำและแก๊ส CO₂',
                            en:'A group of atoms held by covalent bonds that carries an overall negative charge (a polyatomic ion), held to Na⁺ by electrostatic force. Meets an acid and it decomposes into water and CO₂ gas.'} },
      },
    },
    ascorbic_acid: {
      name: {th:'กรดแอสคอร์บิก (วิตามินซี)', en:'Ascorbic Acid (Vitamin C)'}, formula: 'C<sub>6</sub>H<sub>8</sub>O<sub>6</sub>',
      desc: {th:'วิตามินที่พบมากในผลไม้รสเปรี้ยวอย่างส้มและมะนาว ร่างกายมนุษย์สร้างเองไม่ได้ ต้องได้รับจากอาหาร ทำหน้าที่เป็นสารต้านอนุมูลอิสระ (antioxidant) ที่สำคัญ โครงสร้างเป็นวงแลคโทน 5 เหลี่ยม พร้อมโซ่ข้างที่มีหมู่ -OH หลายตำแหน่งทำให้ละลายน้ำได้ดีมาก',
             en:'A vitamin abundant in sour fruits like oranges and lemons. The human body can\'t make it, so it must come from food. It acts as an important antioxidant. The structure is a 5-membered lactone ring with a side chain carrying several -OH groups, making it very water-soluble.'},
      viewBox: '0 0 460 460',
      compact: true,
      atoms: vitaminCRing.atoms,
      bonds: vitaminCRing.bonds,
      groups: {
        ring: { name:{th:'วงแลคโทน (Lactone Ring)', en:'Lactone Ring'}, formula:'C₄O + C=O',
                desc:{th:'วงห้าเหลี่ยมที่มีออกซิเจน 1 อะตอมแทรกอยู่ในวง ร่วมกับหมู่คาร์บอนิล (C=O) ที่ยื่นออกมา ทำให้เป็นโครงสร้างประเภท "แลคโทน" (เอสเทอร์วงแหวน) — ในโครงสร้างจริง ตำแหน่ง C ที่ติดกับ -OH ทั้งสอง (ดูหมู่ hydroxyl) ยังมีพันธะคู่ต่อกันด้วย (เรียกว่า enediol) ซึ่งไม่ได้วาดแบบพันธะคู่ในภาพนี้เพื่อความง่าย แต่เป็นจุดสำคัญที่ทำให้วิตามินซีทำหน้าที่ต้านอนุมูลอิสระได้',
                     en:'A five-membered ring with one oxygen inserted, plus a carbonyl group (C=O) sticking out — making this a "lactone" (a cyclic ester). In the real structure, the two carbons carrying the -OH groups (see the hydroxyl group) are also double-bonded to each other (called an enediol) — not drawn as a double bond here for simplicity, but it\'s the key feature that lets vitamin C act as an antioxidant.'} },
        hydroxyl: { name:{th:'หมู่ไฮดรอกซิลบนวง (Enediol -OH)', en:'Ring Hydroxyl (Enediol -OH)'}, formula:'-OH',
                    desc:{th:'ออกซิเจน 2 ตำแหน่งบนวงที่อยู่ติดกัน (enediol) เป็นจุดที่วิตามินซีปล่อยอิเล็กตรอนออกมาต้านอนุมูลอิสระได้ง่าย',
                          en:'Two adjacent oxygens on the ring (an enediol) — the spot where vitamin C readily donates electrons to neutralise free radicals.'} },
        sidechain: { name:{th:'โซ่ข้างไดออล (Side-chain diol)', en:'Side-Chain Diol'}, formula:'-CH(OH)-CH₂OH',
                     desc:{th:'โซ่ 2 คาร์บอนที่ยื่นออกจากวง มีหมู่ -OH ถึง 2 ตำแหน่ง เพิ่มความสามารถในการละลายน้ำให้วิตามินซีอย่างมาก',
                           en:'A 2-carbon chain sticking out of the ring with 2 -OH groups on it, greatly boosting vitamin C\'s water solubility.'} },
      },
    },
  };

  // ========================================================================
  // OBJECTS — what each scan tab "finds". Maps a tab id (leaf, paracetamol,
  // ice, salt, sugar, vinegar, bakingsoda, vitaminc) to the button labels
  // and the list of molecule pins to drop onto the photo once scanning
  // finishes.
  // pins: [{ mol: <MOLECULES key>, x: <percent from left>, y: <percent from top> }]
  // ========================================================================
  const OBJECTS = {
    leaf: {
      scanLabel: {th:'สแกนใบไม้', en:'Scan the Leaf'}, doneLabel: {th:'✓ พบสาร 4 ชนิด', en:'✓ Found 4 substances'},
      pins: [
        { mol:'h2o', x:28, y:46 },
        { mol:'co2', x:68, y:27 },
        { mol:'o2',  x:64, y:66 },
        { mol:'glucose', x:46, y:82 },
      ],
    },
    paracetamol: {
      scanLabel: {th:'สแกนเม็ดยา', en:'Scan the Pill'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'paracetamol', x:50, y:44 } ],
    },
    ice: {
      // Reuses the h2o molecule — ice is chemically just frozen water.
      scanLabel: {th:'สแกนน้ำแข็ง', en:'Scan the Ice'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'h2o', x:50, y:50 } ],
    },
    salt: {
      scanLabel: {th:'สแกนเกลือ', en:'Scan the Salt'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'nacl', x:50, y:50 } ],
    },
    sugar: {
      // Reuses the glucose molecule (see its desc for the sucrose caveat).
      scanLabel: {th:'สแกนน้ำตาล', en:'Scan the Sugar'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'glucose', x:50, y:52 } ],
    },
    vinegar: {
      scanLabel: {th:'สแกนน้ำส้มสายชู', en:'Scan the Vinegar'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'acetic_acid', x:50, y:50 } ],
    },
    bakingsoda: {
      scanLabel: {th:'สแกนผงฟู', en:'Scan the Baking Soda'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'nahco3', x:50, y:50 } ],
    },
    vitaminc: {
      scanLabel: {th:'สแกนวิตามินซี', en:'Scan the Vitamin C'}, doneLabel: {th:'✓ พบสาร 1 ชนิด', en:'✓ Found 1 substance'},
      pins: [ { mol:'ascorbic_acid', x:50, y:50 } ],
    },
  };

  // ========================================================================
  // DOM REFS — grabbed once up front so the rest of the file can just use
  // these short names instead of calling getElementById() everywhere.
  // ========================================================================
  const root = document.getElementById('csRoot');                 // outer widget container
  const scanBtn = document.getElementById('csScanBtn');            // "simulate scan" button
  const cameraBtn = document.getElementById('csCameraBtn');        // "real camera" button
  const cameraInput = document.getElementById('csCameraInput');    // hidden <input type=file capture>
  const capturedPhoto = document.getElementById('csCapturedPhoto');// <img> showing a real captured photo
  const quizBtn = document.getElementById('csQuizBtn');            // "take the quiz" button (CSS-hidden until .scanned)
  const themeBtn = document.getElementById('csThemeBtn');          // dark/light theme toggle
  const langBtn = document.getElementById('csLangBtn');            // TH/EN language toggle
  const logoutBtn = document.getElementById('csLogoutBtn');        // clears the login.html session gate
  const eyebrowEl = document.getElementById('csEyebrow');          // "Demo · ..." label
  const subEl = document.getElementById('csSub');                  // subtitle under the H1
  const hint = document.getElementById('csHint');                  // small status text under the buttons
  const detail = document.getElementById('csDetail');              // panel showing a tapped molecule's structure
  const pinsContainer = document.getElementById('csPins');         // holds the pin buttons over the photo
  const overlay = document.getElementById('csAtomOverlay');        // dark backdrop behind the atom/chain modal
  const atomModal = document.getElementById('csAtomModal');        // the modal box itself
  const illustrations = root.querySelectorAll('.cs-illust');       // all placeholder SVG illustrations
  const tabs = root.querySelectorAll('.cs-tab');                   // the object-picker tab buttons

  // Which OBJECTS key is currently selected (starts on 'leaf').
  let currentObject = 'leaf';
  // Which molecule (if any) is currently shown in the #csDetail panel —
  // tracked so applyLang() can re-render it in the new language without
  // needing the caller to remember and pass it back in.
  let currentMoleculeKey = null;

  // ========================================================================
  // SMALL DRAWING HELPERS shared by both the full-molecule renderer and the
  // functional-group renderer.
  // ========================================================================

  // Atom circle radius — hydrogens are drawn smaller than everything else,
  // and "compact" molecules (the ring ones) use smaller radii across the
  // board so the denser structure still fits.
  function radiusFor(el, compact){ if (el==='H') return compact?9:15; return compact?14:21; }
  // Font size for the element symbol inside the atom circle — scaled the
  // same way as radiusFor() so the label never overflows the circle.
  function fontFor(el, compact){ if (el==='H') return compact?8:13; return compact?10.5:15; }

  // Given two atoms and a bond order (1/2/3), returns the list of parallel
  // line segments to draw for that bond. A single bond is just one line
  // straight between the atoms. Double/triple bonds need 2/offset parallel
  // lines — this offsets each line perpendicular to the bond direction by
  // `offset` px so they read as distinct parallel strokes.
  // NOTE: this only ever gets called with order 1 or 2 in this app (no
  // triple bonds are used), so only the 2-line branch is exercised, but the
  // math generalises correctly if a triple bond were ever added.
  function bondLinePoints(a, b, order, offset){
    if (order === 1) return [[a.x,a.y,b.x,b.y]];
    // Direction vector from a to b, normalised to unit length.
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.sqrt(dx*dx+dy*dy)||1;
    // Perpendicular unit vector (rotate direction 90°), scaled by `offset`.
    const nx=-dy/len*offset, ny=dx/len*offset;
    // One line shifted +perpendicular, one shifted -perpendicular.
    return [[a.x+nx,a.y+ny,b.x+nx,b.y+ny],[a.x-nx,a.y-ny,b.x-nx,b.y-ny]];
  }

  // Renders a COMPLETE molecule (all atoms + all bonds) as an SVG string.
  // Used for the "full structure" panel under a tapped pin, and as the
  // top ("molecule") stage of the bond-formation chain.
  function renderMoleculeSVG(mol){
    const byId = {}; mol.atoms.forEach(a => byId[a.id] = a); // id -> atom lookup
    let bondsSVG = '';
    mol.bonds.forEach(bd => {
      const a = byId[bd.a], b = byId[bd.b];
      // Ionic bonds (Na-Cl, Na-O in baking soda) get a dashed line instead
      // of solid, so the picture itself hints that this isn't a
      // shared-electron covalent bond. This is per-BOND, not per-molecule,
      // because a molecule like baking soda has both an ionic bond AND
      // regular covalent bonds in the same structure.
      const dash = bd.ionic ? ' stroke-dasharray="5,4"' : '';
      // compact molecules get thinner bond lines (3px vs 4px).
      bondLinePoints(a,b,bd.order, mol.compact?3:4).forEach(([x1,y1,x2,y2]) => {
        bondsSVG += '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#565c63" stroke-width="'+(mol.compact?3:4)+'" stroke-linecap="round"'+dash+'/>';
      });
    });
    // Aromatic ring molecules (paracetamol) get an extra circle drawn in the
    // middle of the ring to represent the delocalised electron cloud.
    let aromaticSVG = '';
    if (mol.aromaticCenter){
      const c = mol.aromaticCenter;
      aromaticSVG = '<circle cx="'+c.cx+'" cy="'+c.cy+'" r="'+c.r+'" fill="none" stroke="#8a8f96" stroke-width="2.4"/>';
    }
    // Draw every atom as a filled circle (CPK color) with its symbol as text
    // on top. Each atom group carries data-el/data-id attributes so click
    // handlers attached later (in showMolecule()) know which atom was
    // tapped. tabindex="0" + role="button" + an aria-label make each atom
    // keyboard-focusable (SVG <g> isn't focusable by default) — combined
    // with the keydown listener showMolecule() attaches below, this lets a
    // keyboard-only user Tab to an atom and press Enter/Space to open it,
    // the same as clicking it with a mouse.
    let atomsSVG = '';
    mol.atoms.forEach(a => {
      const el = ELEMENTS[a.el];
      const r = radiusFor(a.el, mol.compact);
      const fs = fontFor(a.el, mol.compact);
      atomsSVG += '<g class="cs-atom" data-el="'+a.el+'" data-id="'+a.id+'" tabindex="0" role="button" aria-label="'+T(el.name)+'">'
        + '<circle cx="'+a.x+'" cy="'+a.y+'" r="'+r+'" fill="'+el.color+'" stroke="'+el.stroke+'" stroke-width="'+(mol.compact?1.5:2)+'"/>'
        + '<text x="'+a.x+'" y="'+(a.y+fs*0.36)+'" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="'+fs+'" fill="'+el.text+'">'+el.symbol+'</text>'
        + '</g>';
    });
    // Bonds first (so they sit UNDER the atom circles), then atoms on top.
    return '<svg viewBox="'+mol.viewBox+'" xmlns="http://www.w3.org/2000/svg">'+bondsSVG+aromaticSVG+atomsSVG+'</svg>';
  }

  // Builds the little colored-dot legend under a molecule ("● C — คาร์บอน"
  // etc.) by looking at which elements actually appear in that molecule.
  function legendFor(mol){
    const used = [...new Set(mol.atoms.map(a=>a.el))]; // de-duplicated element list
    return '<div class="cs-legend">' + used.map(el => {
      const e = ELEMENTS[el];
      return '<div class="cs-legend-item"><span class="cs-legend-swatch" style="background:'+e.color+'"></span>'+e.symbol+' — '+T(e.name)+'</div>';
    }).join('') + '</div>';
  }

  // Called when a pin is tapped: fills the #csDetail panel with the full
  // structure, description, and legend for that molecule, and wires up
  // click handlers on every atom so tapping one opens the bond-formation
  // chain (openFromMain) for that specific atom.
  // Given a molecule key, finds which OBJECTS tab has a pin pointing at it —
  // used both by the ?molecule= deep-link startup logic and could be reused
  // anywhere else that needs to jump straight to a molecule from its key.
  // Returns the first matching tab id, or null if no tab contains it.
  function findObjectForMolecule(molKey){
    const objKey = Object.keys(OBJECTS).find(k => OBJECTS[k].pins.some(p => p.mol === molKey));
    return objKey || null;
  }

  // Builds a shareable URL for one specific molecule: the current page URL
  // with its query string replaced by ?molecule=<key>, so opening that link
  // later (see the startup deep-link logic near the bottom of this file)
  // jumps straight to this molecule without any manual tapping.
  function shareUrlFor(molKey){
    const url = new URL(location.href);
    url.search = '?molecule=' + encodeURIComponent(molKey);
    return url.toString();
  }

  function showMolecule(key){
    const mol = MOLECULES[key];
    currentMoleculeKey = key; // remembered so applyLang() can re-render this panel on language switch
    // Highlight the tapped pin (adds/removes the 'active' style) so the
    // user can see which pin they're currently looking at.
    pinsContainer.querySelectorAll('.cs-pin').forEach(p => p.classList.toggle('active', p.dataset.mol === key));
    detail.innerHTML =
      '<div class="cs-detail-head"><span class="cs-detail-name">'+T(mol.name)+'</span><span class="cs-detail-formula">'+mol.formula+'</span></div>'
      + '<p class="cs-detail-desc">'+T(mol.desc)+'</p>'
      + '<div class="cs-mol-wrap">'+renderMoleculeSVG(mol)+'</div>'
      + '<div class="cs-caption">'+T({th:'แตะอะตอมสี เพื่อดูรายละเอียดเพิ่มเติม', en:'Tap a colored atom to see more detail'})+'</div>'
      + legendFor(mol)
      + '<button class="cs-sharebtn" id="csShareBtn">🔗 '+T({th:'คัดลอกลิงก์เฉพาะโมเลกุลนี้', en:'Copy link to this molecule'})+'</button>';
    detail.classList.add('show');
    // Every atom circle drawn by renderMoleculeSVG() got a data-id — use it
    // here to open the bond-formation chain for that exact atom.
    detail.querySelectorAll('.cs-atom').forEach(g => {
      g.addEventListener('click', () => openFromMain(key, g.dataset.id));
      // Keyboard access: Enter or Space activates a focused atom exactly
      // like a click would (SVG elements don't get this "for free" the way
      // a real <button> does).
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' '){
          e.preventDefault();
          openFromMain(key, g.dataset.id);
        }
      });
    });
    // Copies a ?molecule=<key> deep link to the clipboard and briefly swaps
    // the button label to confirm it worked, then reverts after 1.6s.
    const shareBtn = document.getElementById('csShareBtn');
    shareBtn.addEventListener('click', () => {
      const url = shareUrlFor(key);
      const done = () => {
        shareBtn.textContent = '✓ ' + T({th:'คัดลอกลิงก์แล้ว', en:'Link copied'});
        setTimeout(() => { shareBtn.textContent = '🔗 ' + T({th:'คัดลอกลิงก์เฉพาะโมเลกุลนี้', en:'Copy link to this molecule'}); }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(url).then(done).catch(done);
      } else {
        // Fallback for browsers without the async Clipboard API: a hidden
        // textarea + the legacy execCommand('copy').
        const ta = document.createElement('textarea');
        ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch(e){}
        document.body.removeChild(ta);
        done();
      }
    });
    // Keep the address bar in sync with whatever molecule is currently
    // shown, WITHOUT adding a new history entry per tap (replaceState, not
    // pushState) — so the back button doesn't have to click through every
    // molecule the user looked at.
    history.replaceState(null, '', shareUrlFor(key));
    // Smooth-scroll the newly-revealed panel into view.
    detail.scrollIntoView({ behavior:'smooth', block:'nearest' });
  }

  // Draws the pin buttons (small yellow formula tags) over the photo for
  // whichever object tab is currently selected, using OBJECTS[objKey].pins.
  function renderPins(objKey){
    pinsContainer.innerHTML = ''; // clear any pins from the previous tab
    OBJECTS[objKey].pins.forEach(p => {
      const mol = MOLECULES[p.mol];
      const btn = document.createElement('button');
      btn.className = 'cs-pin';
      btn.dataset.mol = p.mol;
      // Position as a percentage of the viewfinder so it scales with layout.
      btn.style.left = p.x + '%';
      btn.style.top = p.y + '%';
      btn.innerHTML = '<span class="cs-pin-label">'+mol.formula+'</span><span class="cs-pin-dot"></span>';
      btn.addEventListener('click', () => showMolecule(p.mol));
      pinsContainer.appendChild(btn);
    });
  }

  // Switches the active object tab: resets the scan state, swaps which
  // illustration is visible, clears any previously-shown molecule detail
  // and captured photo, and re-renders the pins for the new object.
  // `keepPhoto` is used by the real object-detection flow (classifyAndScan()
  // below): when AI auto-redirects to a different tab after recognising
  // what's in the photo, we want to KEEP showing that photo (not reset back
  // to the placeholder illustration) while still updating everything else.
  function switchObject(key, keepPhoto){
    currentObject = key;
    root.classList.remove('scanned','scanning'); // reset scan animation state
    scanBtn.disabled = false;
    cameraBtn.disabled = false;
    scanBtn.textContent = '📷 ' + T(OBJECTS[key].scanLabel);
    if (!keepPhoto) hint.textContent = T({th:'แตะปุ่มเพื่อจำลองการสแกนภาพถ่าย หรือถ่ายรูปจริงจากกล้อง', en:'Tap a button to simulate a scan, or take a real photo with the camera'});
    detail.classList.remove('show');
    detail.innerHTML = '';
    currentMoleculeKey = null; // no molecule panel showing anymore after a tab switch
    if (!keepPhoto){
      // Normal tab switch (user tapped a tab, or a fresh page load): drop
      // any previously-captured photo and go back to the placeholder
      // illustration for whichever tab is now selected.
      capturedPhoto.classList.remove('show');
      capturedPhoto.src = '';
      illustrations.forEach(el => { el.style.display = (el.dataset.object === key) ? 'block' : 'none'; });
    } else {
      // AI-driven redirect mid real-photo flow: the captured photo stays
      // visible (it's already showing and already .show), and every
      // illustration stays hidden since a real photo is standing in for them.
      illustrations.forEach(el => { el.style.display = 'none'; });
    }
    // Update which tab button has the 'active' highlight style.
    tabs.forEach(t => t.classList.toggle('active', t.dataset.object === key));
    renderPins(key);
  }

  // Wire every tab button to switchObject() with its own data-object value.
  tabs.forEach(t => t.addEventListener('click', () => switchObject(t.dataset.object)));

  // Runs the simulated "scanning" animation: shows the scanline sweep for
  // 1.4s, then reveals the pins. Shared by the simulate-scan button, the
  // real-camera flow, and the AI object-detection flow below — all three
  // eventually converge on this same function to reveal the same preset
  // pins for whichever tab ends up selected.
  function runScan(){
    if (root.classList.contains('scanned')) return; // no-op if already scanned
    root.classList.add('scanning'); // triggers the CSS scanline animation
    scanBtn.disabled = true;
    cameraBtn.disabled = true;
    setTimeout(() => {
      root.classList.remove('scanning');
      root.classList.add('scanned'); // reveals the pins via CSS
      scanBtn.textContent = T(OBJECTS[currentObject].doneLabel);
      hint.textContent = T({th:'แตะป้ายสีเหลืองเพื่อดูโครงสร้างโมเลกุลแบบเต็ม', en:'Tap a yellow tag to see the full molecular structure'});
    }, 1400);
  }

  scanBtn.addEventListener('click', runScan);

  // ========================================================================
  // REAL OBJECT DETECTION — client-side image classification with a
  // pretrained MobileNet model (via TensorFlow.js, loaded from CDN — see
  // the <script defer> tags in index.html's <head>). Nothing is trained
  // here: MobileNet already knows ~1000 general everyday object classes
  // from ImageNet. classifyAndScan() maps whatever it recognises to the
  // closest ChemScan tab using simple keyword matching, then auto-switches
  // there before running the same preset scan every other flow uses.
  // Runs entirely in the browser — the photo never leaves the device.
  // ========================================================================

  // Keyword lists checked (as case-insensitive substrings) against
  // MobileNet's ImageNet class names to guess which ChemScan tab a
  // recognised object belongs to. ImageNet doesn't have exact classes for
  // things like "table salt" or "baking soda", so this is deliberately
  // best-effort — see mapPredictionsToTab()'s fallback behaviour below.
  const CLASSIFY_KEYWORDS = {
    leaf: ['leaf', 'plant', 'tree', 'vegetable', 'broccoli', 'cabbage', 'corn'],
    paracetamol: ['pill', 'medicine', 'capsule', 'tablet', 'drug'],
    ice: ['ice', 'popsicle', 'lolly', 'snow'],
    salt: ['salt', 'shaker'],
    sugar: ['sugar', 'candy', 'sweet', 'cube'],
    vinegar: ['bottle', 'vinegar', 'jar', 'flask'],
    bakingsoda: ['carton', 'box', 'container', 'powder'],
    vitaminc: ['orange', 'lemon', 'citrus', 'fruit', 'grapefruit'],
  };

  let mobilenetModel = null;   // cached once loaded, reused for every later photo
  let mobilenetLoading = null; // in-flight load promise, so a second photo taken
                                // while still loading doesn't start a 2nd download

  // Loads (and caches) the MobileNet model. Rejects if the CDN script never
  // loaded (offline, blocked, ad-blocker) — callers handle that rejection
  // by falling back to the normal (non-AI) scan flow.
  function loadMobilenet(){
    if (mobilenetModel) return Promise.resolve(mobilenetModel);
    if (mobilenetLoading) return mobilenetLoading;
    if (typeof mobilenet === 'undefined'){
      return Promise.reject(new Error('mobilenet script did not load'));
    }
    mobilenetLoading = mobilenet.load().then(m => { mobilenetModel = m; return m; });
    return mobilenetLoading;
  }

  // Walks MobileNet's predictions (already sorted most-to-least confident)
  // and returns the first one whose class name contains any keyword for
  // some ChemScan tab. Returns null if nothing in the top predictions
  // matches anything we recognise.
  function mapPredictionsToTab(predictions){
    for (const p of predictions){
      const label = p.className.toLowerCase();
      for (const tabKey of Object.keys(CLASSIFY_KEYWORDS)){
        if (CLASSIFY_KEYWORDS[tabKey].some(kw => label.includes(kw))){
          return { tabKey, label: p.className };
        }
      }
    }
    return null;
  }

  // Runs after a real photo is captured: classifies it, auto-switches to
  // the best-matching tab if the AI is confident about something different
  // from what's currently selected, tells the user what it detected, then
  // hands off to the normal runScan() flow either way. Any failure (model
  // never loaded, classify() throws, etc.) is caught and silently falls
  // back to just scanning whatever tab is currently selected — the feature
  // is a nice-to-have layered on top of the demo, never a hard requirement
  // for the app to work.
  async function classifyAndScan(){
    hint.textContent = '🧠 ' + T({th:'กำลังวิเคราะห์ภาพด้วย AI...', en:'Analyzing the photo with AI...'});
    try {
      const model = await loadMobilenet();
      const predictions = await model.classify(capturedPhoto);
      const match = mapPredictionsToTab(predictions);
      if (match && match.tabKey !== currentObject){
        switchObject(match.tabKey, true); // true = keep showing the captured photo
        hint.textContent = T({th:'AI ตรวจพบ "', en:'AI detected "'}) + match.label + T({th:'" → สลับไปแท็บที่ใกล้เคียงที่สุดให้อัตโนมัติ', en:'" → auto-switched to the closest matching tab'});
      } else if (match){
        hint.textContent = T({th:'AI ตรวจพบ "', en:'AI detected "'}) + match.label + T({th:'" ตรงกับแท็บที่เลือกไว้อยู่แล้ว', en:'" which matches the tab already selected'});
      } else {
        hint.textContent = T({th:'AI ไม่แน่ใจว่าคือวัตถุใด แสดงผลตามแท็บที่เลือกไว้แทน', en:"AI wasn't sure what this is — showing results for the tab you selected instead"});
      }
    } catch (err){
      hint.textContent = T({th:'ไม่สามารถใช้ AI วิเคราะห์ภาพได้ตอนนี้ แสดงผลตามแท็บที่เลือกไว้แทน', en:"Couldn't run AI analysis right now — showing results for the tab you selected instead"});
    }
    runScan();
  }

  // Real camera capture — opens the device's actual camera (via the hidden
  // file input below) and, once a photo comes back, runs it through real
  // client-side object detection instead of just trusting whichever tab
  // happens to be selected.
  cameraBtn.addEventListener('click', () => {
    if (root.classList.contains('scanned')) return;
    // Clicking the hidden <input type="file" capture="environment"> is what
    // actually opens the device's real camera UI on mobile.
    cameraInput.click();
  });

  // Fires once the user has taken (or picked) a photo via cameraInput.
  cameraInput.addEventListener('change', () => {
    const file = cameraInput.files && cameraInput.files[0];
    if (!file) return; // user cancelled the camera without taking a photo
    scanBtn.disabled = true; cameraBtn.disabled = true; // block double-taps during classification
    const reader = new FileReader();
    reader.onload = () => {
      // Hide the placeholder illustration now that a real photo is showing.
      illustrations.forEach(el => { el.style.display = 'none'; });
      capturedPhoto.classList.add('show');
      // Wait for the <img> to actually finish decoding the data: URL before
      // classifying it — MobileNet needs real pixel data to read, not just
      // an src attribute that hasn't rendered yet.
      capturedPhoto.onload = () => { classifyAndScan(); };
      capturedPhoto.src = reader.result;
    };
    reader.readAsDataURL(file);
    // Reset the input's value so choosing the SAME file again still fires
    // the change event (browsers don't fire `change` if the value didn't
    // technically change).
    cameraInput.value = '';
  });

  // ========================================================================
  // FUNCTIONAL-GROUP CLUSTERING
  // This is what makes "tap the C with 3 H's underneath -> get the methyl
  // group popped out on its own" work for ANY molecule that has `group`
  // tags on its atoms, without hand-coding which atoms belong together.
  // ========================================================================

  // Given a molecule and one atom id, returns every atom connected to it
  // (via bonds) that shares the SAME `group` tag — i.e. a breadth-first
  // search that stops at the group boundary. This is the general algorithm
  // that makes -OH, -CH3, -NHCO-, the ring, etc. all "just work" without
  // being hardcoded per molecule.
  function clusterGroup(mol, startId){
    const byId = {}; mol.atoms.forEach(a=>byId[a.id]=a);
    // Build an adjacency list: atom id -> list of directly-bonded atom ids.
    const adj = {};
    mol.bonds.forEach(b => { (adj[b.a]=adj[b.a]||[]).push(b.b); (adj[b.b]=adj[b.b]||[]).push(b.a); });
    const groupId = byId[startId].group; // the group tag we're expanding
    const visited = new Set([startId]); const queue=[startId];
    // Standard BFS: keep expanding to neighbours that share the same group
    // tag, until there are no more to visit.
    while (queue.length){
      const cur = queue.shift();
      (adj[cur]||[]).forEach(n => { if (!visited.has(n) && byId[n].group === groupId){ visited.add(n); queue.push(n); } });
    }
    return { groupId, memberIds: visited };
  }

  // Renders JUST a functional group (the atoms in memberIds) as its own
  // small SVG, but also draws faint "ghost" atoms for whatever it's still
  // physically attached to (boundary atoms just outside the group) so the
  // popup shows context without pulling in the whole molecule.
  function renderGroupSVG(mol, memberIds){
    const byId = {}; mol.atoms.forEach(a=>byId[a.id]=a);
    // Bonds fully inside the group (both ends are member atoms).
    const internal = mol.bonds.filter(b => memberIds.has(b.a) && memberIds.has(b.b));
    // Bonds that cross the group boundary (one end inside, one end outside).
    const boundary = mol.bonds.filter(b => memberIds.has(b.a) !== memberIds.has(b.b));
    // The "ghost" atoms are the outside ends of those boundary bonds.
    const ghostIds = new Set(boundary.map(b => memberIds.has(b.a) ? b.b : b.a));
    // Compute a bounding box over member + ghost atoms, with padding, so the
    // group's own SVG viewBox is tightly cropped around just this group.
    const allPts = [...memberIds].map(id=>byId[id]).concat([...ghostIds].map(id=>byId[id]));
    const pad = 34;
    const minX = Math.min(...allPts.map(p=>p.x)) - pad, maxX = Math.max(...allPts.map(p=>p.x)) + pad;
    const minY = Math.min(...allPts.map(p=>p.y)) - pad, maxY = Math.max(...allPts.map(p=>p.y)) + pad;

    // Internal bonds drawn normally (same style as the full molecule).
    let bondsSVG = '';
    internal.forEach(bd => {
      const a=byId[bd.a], b=byId[bd.b];
      bondLinePoints(a,b,bd.order,4).forEach(([x1,y1,x2,y2]) => {
        bondsSVG += '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#565c63" stroke-width="4" stroke-linecap="round"/>';
      });
    });
    // Boundary bonds drawn as a light dotted line — this is the "faint
    // connection point" that shows where this group attaches to the rest
    // of the molecule without cluttering the popup.
    boundary.forEach(bd => {
      const insideId = memberIds.has(bd.a) ? bd.a : bd.b;
      const outsideId = memberIds.has(bd.a) ? bd.b : bd.a;
      const a=byId[insideId], b=byId[outsideId];
      bondsSVG += '<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#b9bcc0" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1,6"/>';
    });

    // Member atoms drawn at full opacity, same style as the main renderer.
    let atomsSVG = '';
    [...memberIds].forEach(id => {
      const a=byId[id], el=ELEMENTS[a.el], r=(a.el==='H'?15:20), fs=(a.el==='H'?13:15);
      atomsSVG += '<g class="cs-atom" data-el="'+a.el+'">'
        + '<circle cx="'+a.x+'" cy="'+a.y+'" r="'+r+'" fill="'+el.color+'" stroke="'+el.stroke+'" stroke-width="2"/>'
        + '<text x="'+a.x+'" y="'+(a.y+fs*0.36)+'" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="'+fs+'" fill="'+el.text+'">'+el.symbol+'</text></g>';
    });
    // Ghost (outside) atoms drawn at 40% opacity — visible for context but
    // clearly "not part of this group".
    [...ghostIds].forEach(id => {
      const a=byId[id], el=ELEMENTS[a.el], r=(a.el==='H'?13:17);
      atomsSVG += '<g opacity="0.4"><circle cx="'+a.x+'" cy="'+a.y+'" r="'+r+'" fill="'+el.color+'" stroke="'+el.stroke+'" stroke-width="1.5"/>'
        + '<text x="'+a.x+'" y="'+(a.y+4)+'" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="12" fill="'+el.text+'">'+el.symbol+'</text></g>';
    });

    const vb = minX+' '+minY+' '+(maxX-minX)+' '+(maxY-minY); // computed viewBox
    return '<svg viewBox="'+vb+'" xmlns="http://www.w3.org/2000/svg">'+bondsSVG+atomsSVG+'</svg>';
  }

  // ========================================================================
  // AUTO-GENERATED BOND-FORMATION CHAIN
  // Clicking one atom builds the WHOLE chain (molecule -> functional group
  // -> atom) in a single view automatically. No manual drill-down needed —
  // this replaced an earlier version where the user had to tap through each
  // level by hand.
  // ========================================================================

  // Turns a bond order (and whether THIS bond is ionic) into the Thai word
  // for that bond type, used inside the auto-generated bond summary.
  function bondWordFor(order, ionic){
    if (ionic) return T({th:'พันธะไอออนิก', en:'an ionic bond'}); // ionic bonds override order entirely — not covalent
    return order === 3 ? T({th:'พันธะสาม', en:'a triple bond'})
      : order === 2 ? T({th:'พันธะคู่', en:'a double bond'})
      : T({th:'พันธะเดี่ยว', en:'a single bond'});
  }

  // Human-readable sentence describing exactly which atoms this atom is
  // bonded to in THIS structure, derived straight from the bonds array
  // (not hardcoded per molecule) — this is the "why was this atom built
  // with these other atoms" summary shown in the chain's last stage.
  function describeBonds(mol, atomId){
    const byId = {}; mol.atoms.forEach(a => byId[a.id] = a);
    // Every bond touching this atom, from either side.
    const rel = mol.bonds.filter(b => b.a === atomId || b.b === atomId);
    if (!rel.length) return ''; // isolated atom (shouldn't normally happen)
    // Count how many times each "bond type + partner element" combination
    // occurs, so e.g. 3 identical H bonds collapse into one line with a
    // "(3 ตำแหน่ง)" / "(x3)" count instead of repeating 3 times.
    const counts = {};
    rel.forEach(b => {
      const otherId = b.a === atomId ? b.b : b.a;
      const otherEl = ELEMENTS[byId[otherId].el];
      // b.ionic is checked per-bond (not mol.ionic) so a mixed-bonding
      // molecule like baking soda correctly describes its Na-O bond as
      // ionic while still describing its C=O/C-O/O-H bonds as covalent.
      const key = bondWordFor(b.order, b.ionic) + T({th:'กับ', en:' with '}) + T(otherEl.name);
      counts[key] = (counts[key] || 0) + 1;
    });
    const parts = Object.keys(counts).map(k => counts[k] > 1
      ? k + (LANG === 'en' ? ' (x' + counts[k] + ')' : ' (' + counts[k] + ' ตำแหน่ง)')
      : k);
    return T({th:'ในโครงสร้างนี้อะตอมนี้สร้าง ', en:'In this structure, this atom forms '}) + parts.join(T({th:' และ ', en:' and '}));
  }

  // Builds the ordered list of "stages" for the bond-formation chain modal:
  //   1. always: the full molecule
  //   2. only if this atom belongs to a tagged functional group: that group
  //   3. always: the specific atom (Bohr model + bonding summary)
  // Returning this as plain data (rather than rendering directly) lets the
  // playback code below step through it forwards/backwards freely.
  function buildChainStages(molKey, atomId){
    const mol = MOLECULES[molKey];
    const atom = mol.atoms.find(a => a.id === atomId);
    const stages = [];

    // Stage 1 — the whole molecule, for context.
    stages.push({
      badge: T({th:'โมเลกุลเต็ม', en:'Full molecule'}),
      title: T(mol.name),
      tag: mol.formula,
      svg: renderMoleculeSVG(mol),
      desc: T(mol.desc),
    });

    // Stage 2 (optional) — only added when this atom is part of a tagged,
    // documented functional group (glucose and paracetamol have these;
    // h2o/co2/o2/nacl don't, so their chains skip straight to the atom).
    if (atom.group && mol.groups && mol.groups[atom.group]){
      const cluster = clusterGroup(mol, atomId); // BFS out to the whole group
      const meta = mol.groups[cluster.groupId];
      stages.push({
        badge: T({th:'หมู่ฟังก์ชันที่สังกัด', en:'Belongs to functional group'}),
        title: T(meta.name),
        tag: meta.formula,
        svg: renderGroupSVG(mol, cluster.memberIds),
        desc: T(meta.desc),
      });
    }

    // Final stage — the specific atom that was tapped: its Bohr model,
    // general bonding role, and the bond summary computed by describeBonds().
    const data = ELEMENTS[atom.el];
    stages.push({
      badge: T({th:'อะตอมที่เลือก', en:'Selected atom'}),
      title: T(data.name),
      tag: T({th:'สัญลักษณ์ ', en:'Symbol '}) + data.symbol + ' · ' + T({th:'เลขอะตอม ', en:'Atomic number '}) + data.z,
      svg: bohrSVG(atom.el),
      desc: T(data.role),
      bondLine: describeBonds(mol, atomId),
    });

    return stages;
  }

  // ========================================================================
  // ANIMATED STEP-BY-STEP CHAIN PLAYBACK
  // Plays the stages built above one at a time. Starts on autoplay (so the
  // user gets a quick automatic preview), but the INSTANT the user touches
  // any control (a nav button or a dot), autoplay stops permanently for
  // that chain — this was added specifically because the earlier pure-timer
  // version advanced too fast to read and had no way to go back.
  // ========================================================================

  let chainTimer = null;      // handle for the pending setTimeout, so it can be cancelled
  let chainAutoplay = true;   // turns off the moment the user takes manual control

  // Renders ONE stage's HTML: badge, title, formula tag, its SVG, the
  // description paragraph, an optional bond-summary line, and the
  // prev/next navigation buttons. `i`/`total` decide whether "prev" is
  // disabled (on the first stage) and whether "next" reads "ถัดไป" or
  // becomes "⟲ ดูอีกครั้ง" (replay) on the last stage.
  function renderStageFrame(s, i, total){
    const prevDisabled = i === 0 ? ' disabled' : '';
    const nextLabel = i === total - 1 ? T({th:'⟲ ดูอีกครั้ง', en:'⟲ View again'}) : T({th:'ถัดไป ›', en:'Next ›'});
    return '<div class="cs-chain-stage cs-chain-frame" id="csChainFrame">'
      + '<span class="cs-chain-badge">' + s.badge + '</span>'
      + '<div class="cs-modal-title">' + s.title + '</div>'
      + '<div class="cs-modal-tag">' + s.tag + '</div>'
      + '<div class="cs-chain-svg-wrap">' + s.svg + '</div>'
      + '<p class="cs-modal-role">' + s.desc + '</p>'
      + (s.bondLine ? '<div class="cs-chain-bondline">' + s.bondLine + '</div>' : '') // only atom stages have this
      + '<div class="cs-chain-nav">'
      + '<button class="cs-chain-navbtn" id="csChainPrev"' + prevDisabled + '>‹ ' + T({th:'ย้อนกลับ', en:'Back'}) + '</button>'
      + '<button class="cs-chain-navbtn primary" id="csChainNext">' + nextLabel + '</button>'
      + '</div>'
      + '</div>';
  }

  // Small transition caption shown ABOVE the stage while autoplay is about
  // to advance ("▼ กำลังแยกออกเป็นหมู่ฟังก์ชัน…" etc.). Empty on stage 0
  // since there's nothing to transition FROM yet.
  function transitLabel(stages, i){
    if (i <= 0) return '';
    // A 3-stage chain (has a functional-group stage) gets a different label
    // for its middle transition than a 2-stage chain (straight to the atom).
    return (stages.length === 3 && i === 1)
      ? T({th:'▼ กำลังแยกออกเป็นหมู่ฟังก์ชัน…', en:'▼ Splitting into a functional group…'})
      : T({th:'▼ กำลังเจาะลึกไปที่อะตอม…', en:'▼ Zooming into the atom…'});
  }

  // Entry point: called once per atom tap. Builds the stage list, lays out
  // the modal's static chrome (close button, title, transition caption,
  // dots, and an empty viewport div), wires up the dots, then shows stage 0.
  function playChain(molKey, atomId){
    clearTimeout(chainTimer); // cancel any leftover timer from a previous chain
    chainAutoplay = true;     // every new chain starts on autoplay again
    const stages = buildChainStages(molKey, atomId);

    atomModal.innerHTML = '<div class="cs-modal-icons"><span></span><button class="cs-modal-close" id="csModalClose">✕</button></div>'
      + '<div class="cs-modal-title" style="margin-bottom:2px;">' + T({th:'ห่วงโซ่การเกิดพันธะ', en:'Bond-Formation Chain'}) + '</div>'
      + '<div class="cs-chain-transit" id="csChainTransit"></div>'
      + '<div class="cs-chain-dots" id="csChainDots">' + stages.map((_, i) => '<button class="cs-chain-dot" data-i="' + i + '"></button>').join('') + '</div>'
      + '<div class="cs-chain-viewport" id="csChainViewport"></div>';

    document.getElementById('csModalClose').addEventListener('click', () => { clearTimeout(chainTimer); overlay.classList.remove('show'); });
    // Tapping a dot jumps straight to that stage AND stops autoplay.
    atomModal.querySelectorAll('.cs-chain-dot').forEach(d => d.addEventListener('click', () => { takeManualControl(); showStage(stages, parseInt(d.dataset.i, 10)); }));

    showStage(stages, 0); // kick off on the first stage
  }

  // Called by any manual interaction (dot, prev, next). Permanently
  // disables autoplay for the current chain and cancels whatever timer
  // might currently be pending, so the auto-advance never sneaks in after
  // the user has taken control.
  function takeManualControl(){
    chainAutoplay = false;
    clearTimeout(chainTimer);
  }

  // Renders stage `i` into the viewport, updates the dots/transition text,
  // wires up that stage's own prev/next buttons, and — ONLY if autoplay is
  // still on — schedules the automatic advance to the next stage.
  function showStage(stages, i){
    // Highlight the current stage's dot.
    atomModal.querySelectorAll('.cs-chain-dot').forEach((d, di) => d.classList.toggle('active', di === i));
    const transit = document.getElementById('csChainTransit');
    if (transit) transit.textContent = transitLabel(stages, i);
    const viewport = document.getElementById('csChainViewport');
    viewport.innerHTML = renderStageFrame(stages[i], i, stages.length);

    // Each call to renderStageFrame() creates brand-new prev/next buttons,
    // so they need fresh listeners every time showStage() runs.
    const prevBtn = document.getElementById('csChainPrev');
    const nextBtn = document.getElementById('csChainNext');
    if (prevBtn) prevBtn.addEventListener('click', () => { takeManualControl(); if (i > 0) showStage(stages, i - 1); });
    if (nextBtn) nextBtn.addEventListener('click', () => {
      takeManualControl();
      // On the last stage, "next" becomes "replay" and loops back to stage 0.
      showStage(stages, i < stages.length - 1 ? i + 1 : 0);
    });

    // Auto-advance only while the user hasn't touched any control yet —
    // gives a quick automatic preview, but reading/going back always wins.
    if (chainAutoplay && i < stages.length - 1){
      chainTimer = setTimeout(() => {
        if (!chainAutoplay) return; // user took control while this was waiting
        const frame = document.getElementById('csChainFrame');
        if (frame) frame.classList.add('out'); // trigger the fade-out CSS animation
        // Wait for the fade-out animation (260ms) to finish before swapping
        // in the next stage, so the transition looks smooth instead of abrupt.
        chainTimer = setTimeout(() => { if (chainAutoplay) showStage(stages, i + 1); }, 260);
      }, 2600); // how long each stage stays on screen before auto-advancing
    }
  }

  // Called from showMolecule()'s atom click handlers — opens the modal
  // overlay and starts the chain for the given molecule + atom.
  function openFromMain(molKey, atomId){
    overlay.classList.add('show');
    playChain(molKey, atomId);
  }

  // Draws a simple Bohr-model diagram (nucleus + concentric electron
  // shells) for one element, used in the last stage of the bond chain.
  // Shell electron counts come straight from ELEMENTS[el].shells.
  function bohrSVG(el){
    const data = ELEMENTS[el];
    const shells = data.shells;
    const size = 220, cx = size/2, cy = size/2; // fixed square canvas, centered
    const maxR = size/2 - 14; // leave a little margin so shells don't clip the edge
    // Multi-shell elements space their rings evenly out to maxR; single-shell
    // elements (just H) use a fixed smaller radius so the ring doesn't touch
    // the canvas edge for such a simple case.
    const step = shells.length > 1 ? maxR / shells.length : maxR * 0.62;
    let shellsSVG = '';
    shells.forEach((count, i) => {
      const rad = shells.length === 1 ? step : step*(i+1);
      // Dashed circle for the shell itself (an orbit, not a solid ring).
      shellsSVG += '<circle cx="'+cx+'" cy="'+cy+'" r="'+rad+'" fill="none" stroke="#9aa0a6" stroke-width="1.4" stroke-dasharray="3,3"/>';
      // Evenly space `count` small electron dots around this shell's circle.
      for (let k=0;k<count;k++){
        const ang = (2*Math.PI/count)*k - Math.PI/2; // start at the top (-90°)
        const ex = cx + rad*Math.cos(ang), ey = cy + rad*Math.sin(ang);
        shellsSVG += '<circle cx="'+ex+'" cy="'+ey+'" r="4.2" fill="#2f6fd6" stroke="#12161c" stroke-width="0.6"/>';
      }
    });
    // Nucleus drawn last (on top) as a circle in the element's CPK color
    // with its symbol as the label.
    return '<svg viewBox="0 0 '+size+' '+size+'" xmlns="http://www.w3.org/2000/svg">'
      + shellsSVG
      + '<circle cx="'+cx+'" cy="'+cy+'" r="17" fill="'+data.color+'" stroke="'+data.stroke+'" stroke-width="2"/>'
      + '<text x="'+cx+'" y="'+(cy+5)+'" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="13" fill="'+data.text+'">'+data.symbol+'</text></svg>';
  }

  // Clicking the dark backdrop (outside the modal box itself) closes the
  // chain modal and stops autoplay, same as the ✕ button does.
  overlay.addEventListener('click', (e) => { if (e.target === overlay){ chainAutoplay = false; clearTimeout(chainTimer); overlay.classList.remove('show'); } });

  // Keyboard access: Escape closes the modal (chain or quiz) from anywhere,
  // without needing to Tab all the way to the ✕ button first.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('show')){
      chainAutoplay = false;
      clearTimeout(chainTimer);
      overlay.classList.remove('show');
    }
  });

  // ========================================================================
  // QUIZ — auto-generated multiple-choice questions built entirely from
  // data already in MOLECULES (formulas, group names, per-bond ionic flags).
  // No question text is hand-written per molecule: adding a new molecule to
  // MOLECULES automatically makes it quizzable too. Reuses the same
  // #csAtomOverlay/#csAtomModal the bond-formation chain uses, so there's no
  // new overlay markup needed.
  // ========================================================================

  // Fisher-Yates shuffle — used everywhere below to randomise answer order
  // and pick random distractors, without mutating the caller's array.
  function shuffle(arr){
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--){
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Question type 1: "What's the chemical formula of <name>?" — correct
  // answer is the real molecule's formula; the 3 distractors are formulas
  // sampled from any OTHER molecule in MOLECULES (global pool, not just the
  // current tab, so repeat plays of the same tab still see some variety).
  function formulaQuestion(molKey){
    const mol = MOLECULES[molKey];
    const otherKeys = Object.keys(MOLECULES).filter(k => k !== molKey);
    const distractorKeys = shuffle(otherKeys).slice(0, 3);
    const options = shuffle([molKey, ...distractorKeys]).map(k => MOLECULES[k].formula);
    const correctIndex = options.indexOf(mol.formula);
    return {
      prompt: T({th:'สูตรเคมีของ "', en:'What is the chemical formula of "'}) + T(mol.name) + T({th:'" คือข้อใด?', en:'"?'}),
      options,
      correctIndex,
    };
  }

  // Question type 2: covalent vs ionic vs both — derived purely from
  // whether any of the molecule's bonds carry ionic:true (see the `ionic`
  // field comment on MOLECULES above). Only really interesting for
  // NaCl (ionic-only) and baking soda (both at once); still generatable
  // (and still correct) for every other molecule, which are covalent-only.
  function bondTypeQuestion(molKey){
    const mol = MOLECULES[molKey];
    const hasIonic = mol.bonds.some(b => b.ionic);
    const hasCovalent = mol.bonds.some(b => !b.ionic);
    const BOTH = T({th:'มีทั้งพันธะโคเวเลนต์และพันธะไอออนิกในโครงสร้างเดียวกัน', en:'Has both covalent AND ionic bonds in the same structure'});
    const COVALENT_ONLY = T({th:'มีแต่พันธะโคเวเลนต์อย่างเดียว', en:'Covalent bonds only'});
    const IONIC_ONLY = T({th:'มีแต่พันธะไอออนิกอย่างเดียว', en:'Ionic bonds only'});
    const NEITHER = T({th:'ไม่มีพันธะเคมีเลย', en:'No chemical bonds at all'});
    const correctAnswer = (hasIonic && hasCovalent) ? BOTH : hasIonic ? IONIC_ONLY : COVALENT_ONLY;
    const options = shuffle([BOTH, COVALENT_ONLY, IONIC_ONLY, NEITHER]);
    return {
      prompt: '"' + T(mol.name) + T({th:'" ยึดกันด้วยพันธะประเภทใด?', en:'" is held together by which type of bond?'}),
      options,
      correctIndex: options.indexOf(correctAnswer),
    };
  }

  // Question type 3: "which functional group appears in <name>?" — only
  // generated for molecules that HAVE a `groups` map. Correct answer is one
  // real group's name from this molecule; distractors are real group names
  // pulled from every OTHER molecule's groups (never from this molecule's
  // own groups, so there's exactly one defensible correct answer). Returns
  // null for molecules with no groups (e.g. h2o, co2, o2, nacl) so callers
  // can skip adding this question type for them.
  function groupQuestion(molKey){
    const mol = MOLECULES[molKey];
    if (!mol.groups) return null;
    const groupKeys = Object.keys(mol.groups);
    const targetKey = groupKeys[Math.floor(Math.random() * groupKeys.length)];
    const correctName = T(mol.groups[targetKey].name);
    const distractorPool = [];
    Object.keys(MOLECULES).forEach(k => {
      if (k === molKey) return; // never pull a distractor from this molecule's own groups
      const g = MOLECULES[k].groups;
      if (g) Object.keys(g).forEach(gk => distractorPool.push(T(g[gk].name)));
    });
    // De-duplicate AND exclude anything that happens to have the exact same
    // name text as the correct answer — some group names (e.g. "หมู่เมทิล
    // (Methyl)" / "Methyl Group") are reused verbatim across different
    // molecules (paracetamol and vinegar both have a methyl group), so
    // without this filter a "distractor" could silently be identical text
    // to the correct option. Comparing T()'d strings (not the raw {th,en}
    // objects) is what makes this dedup actually work.
    const uniquePool = [...new Set(distractorPool)].filter(name => name !== correctName);
    const distractors = shuffle(uniquePool).slice(0, 3);
    const options = shuffle([correctName, ...distractors]);
    return {
      prompt: T({th:'หมู่ฟังก์ชันใดต่อไปนี้ พบในโครงสร้างของ "', en:'Which functional group appears in the structure of "'}) + T(mol.name) + T({th:'"?', en:'"?'}),
      options,
      correctIndex: options.indexOf(correctName),
    };
  }

  // Assembles the full question set for one object tab: every molecule
  // found on that tab always gets a formula question; molecules with
  // functional groups also get a group question; molecules with at least
  // one ionic bond also get a bond-type question. Order is shuffled so the
  // quiz doesn't always start with the same molecule.
  function buildQuiz(objKey){
    const molKeys = [...new Set(OBJECTS[objKey].pins.map(p => p.mol))];
    const questions = [];
    molKeys.forEach(mk => {
      questions.push(formulaQuestion(mk));
      const gq = groupQuestion(mk);
      if (gq) questions.push(gq);
      if (MOLECULES[mk].bonds.some(b => b.ionic)) questions.push(bondTypeQuestion(mk));
    });
    return shuffle(questions);
  }

  // Renders one question: progress line (question number + running score),
  // the prompt, and one button per answer option.
  function renderQuizQuestion(q, i, total, score){
    return '<div class="cs-quiz-stage" id="csQuizFrame">'
      + '<div class="cs-quiz-progress">' + T({th:'ข้อ ', en:'Question '}) + (i + 1) + ' / ' + total + ' · ' + T({th:'คะแนน ', en:'Score '}) + score + '</div>'
      + '<p class="cs-quiz-prompt">' + q.prompt + '</p>'
      + '<div class="cs-quiz-options" id="csQuizOptions">'
      + q.options.map((opt, oi) => '<button class="cs-quiz-opt" data-i="' + oi + '">' + opt + '</button>').join('')
      + '</div>'
      + '</div>';
  }

  // Renders the final results screen once every question has been answered,
  // with an encouraging message scaled to the score and a retry button.
  function renderQuizResult(score, total){
    const pct = total ? Math.round((score / total) * 100) : 0;
    const verdict = pct === 100 ? T({th:'เข้าใจแม่นยำมาก! 🎉', en:'Spot-on understanding! 🎉'})
      : pct >= 60 ? T({th:'เข้าใจดีระดับหนึ่งแล้ว 👍', en:'Pretty solid understanding 👍'})
      : T({th:'ลองอ่านรายละเอียดอีกรอบแล้วมาลองใหม่นะ 💪', en:'Give the details another read and try again 💪'});
    return '<div class="cs-quiz-stage">'
      + '<div class="cs-quiz-progress">' + T({th:'สรุปผล', en:'Results'}) + '</div>'
      + '<p class="cs-quiz-score">' + score + ' / ' + total + '</p>'
      + '<p class="cs-quiz-verdict">' + verdict + '</p>'
      + '<button class="cs-chain-navbtn primary" id="csQuizRetry" style="width:100%;">🔁 ' + T({th:'ลองอีกครั้ง', en:'Try again'}) + '</button>'
      + '</div>';
  }

  // Runs one full quiz session for an object tab: builds the question set,
  // lays out the modal's static chrome once, then steps through questions
  // one at a time. Each answer click locks the buttons, highlights
  // correct/wrong, and auto-advances after a short pause.
  function playQuiz(objKey){
    const quiz = buildQuiz(objKey);
    let idx = 0, score = 0;

    atomModal.innerHTML = '<div class="cs-modal-icons"><span></span><button class="cs-modal-close" id="csModalClose">✕</button></div>'
      + '<div class="cs-modal-title" style="margin-bottom:10px;">' + T({th:'ควิซทดสอบความเข้าใจ', en:'Understanding Quiz'}) + '</div>'
      + '<div class="cs-quiz-viewport" id="csQuizViewport"></div>';
    document.getElementById('csModalClose').addEventListener('click', () => { overlay.classList.remove('show'); });

    function showQuizQuestion(){
      const viewport = document.getElementById('csQuizViewport');
      if (idx >= quiz.length){
        // Ran out of questions — show the results screen with a retry button.
        viewport.innerHTML = renderQuizResult(score, quiz.length);
        document.getElementById('csQuizRetry').addEventListener('click', () => { idx = 0; score = 0; showQuizQuestion(); });
        return;
      }
      const q = quiz[idx];
      viewport.innerHTML = renderQuizQuestion(q, idx, quiz.length, score);
      viewport.querySelectorAll('.cs-quiz-opt').forEach(btn => {
        btn.addEventListener('click', () => {
          // Lock every option immediately so a second click can't double-count.
          const allBtns = viewport.querySelectorAll('.cs-quiz-opt');
          allBtns.forEach(b => { b.disabled = true; });
          const chosen = parseInt(btn.dataset.i, 10);
          const correct = chosen === q.correctIndex;
          if (correct) score++;
          btn.classList.add(correct ? 'correct' : 'wrong');
          // If the user picked wrong, also highlight which one WAS correct.
          if (!correct) allBtns[q.correctIndex].classList.add('correct');
          setTimeout(() => { idx++; showQuizQuestion(); }, 1100);
        });
      });
    }

    showQuizQuestion();
  }

  // Opens the modal and starts a quiz for the given object tab. Called from
  // the "🧠 ทำควิซ" button, which CSS only shows once root has .scanned.
  function openQuiz(objKey){
    overlay.classList.add('show');
    playQuiz(objKey);
  }

  quizBtn.addEventListener('click', () => openQuiz(currentObject));

  // ========================================================================
  // THEME (dark/light) + LANGUAGE (TH/EN) TOGGLES
  // ========================================================================

  // Static header/button labels that live in the HTML markup rather than in
  // MOLECULES/OBJECTS — bilingual pairs kept here so applyLang() has
  // somewhere to pull the English text from.
  const TOPBAR_STRINGS = {
    eyebrow: {th:'Demo · เคมีจากภาพถ่าย', en:'Demo · Chemistry from Photos'},
    sub: {th:'ถ่ายรูปสิ่งรอบตัว แล้วดูโครงสร้างเคมีแบบเต็มที่ซ่อนอยู่ — แตะป้ายสูตร แตะอะตอมเพื่อดูว่าเป็นส่วนของหมู่ใด แล้วแตะต่อเพื่อดูตัวธาตุนั้นเจาะลึก',
         en:'Photograph anything around you and see the full chemical structure hiding inside — tap a formula tag, tap an atom to see which group it belongs to, then tap again to dig into that element.'},
  };
  const STATIC_LABELS = {
    cameraBtn: {th:'📸 ถ่ายรูปจริง', en:'📸 Real Camera'},
    quizBtn: {th:'🧠 ทำควิซทดสอบความเข้าใจ', en:'🧠 Take the Understanding Quiz'},
  };
  // English (+ Thai, matching the HTML defaults) label for every tab —
  // keeps the emoji, only the text after it changes with LANG.
  const TAB_LABELS = {
    leaf: {th:'🍃 ใบไม้', en:'🍃 Leaf'},
    paracetamol: {th:'💊 ยาพารา', en:'💊 Pill'},
    ice: {th:'🧊 น้ำแข็ง', en:'🧊 Ice'},
    salt: {th:'🧂 เกลือ', en:'🧂 Salt'},
    sugar: {th:'🍬 น้ำตาล', en:'🍬 Sugar'},
    vinegar: {th:'🍶 น้ำส้มสายชู', en:'🍶 Vinegar'},
    bakingsoda: {th:'🥣 ผงฟู', en:'🥣 Baking Soda'},
    vitaminc: {th:'🍊 วิตามินซี', en:'🍊 Vitamin C'},
  };

  // Re-renders every piece of currently-visible static/dynamic text in the
  // widget after LANG changes, WITHOUT resetting scan progress or closing
  // an open molecule detail panel. Anything more complex that's mid-flow
  // when the language changes (an open bond-chain or quiz modal) is simply
  // closed rather than translated live — re-generating THAT state correctly
  // (preserving quiz score, chain stage position, etc.) isn't worth the
  // complexity for a language toggle.
  function applyLang(){
    langBtn.textContent = LANG === 'th' ? 'EN' : 'TH'; // shows the language you'd switch TO
    eyebrowEl.textContent = T(TOPBAR_STRINGS.eyebrow);
    subEl.textContent = T(TOPBAR_STRINGS.sub);
    cameraBtn.textContent = T(STATIC_LABELS.cameraBtn);
    quizBtn.textContent = T(STATIC_LABELS.quizBtn);
    tabs.forEach(t => { const key = t.dataset.object; if (TAB_LABELS[key]) t.textContent = T(TAB_LABELS[key]); });

    // scanBtn/hint depend on whether this tab has been scanned yet.
    if (root.classList.contains('scanned')){
      scanBtn.textContent = T(OBJECTS[currentObject].doneLabel);
      hint.textContent = T({th:'แตะป้ายสีเหลืองเพื่อดูโครงสร้างโมเลกุลแบบเต็ม', en:'Tap a yellow tag to see the full molecular structure'});
    } else {
      scanBtn.textContent = '📷 ' + T(OBJECTS[currentObject].scanLabel);
      hint.textContent = T({th:'แตะปุ่มเพื่อจำลองการสแกนภาพถ่าย หรือถ่ายรูปจริงจากกล้อง', en:'Tap a button to simulate a scan, or take a real photo with the camera'});
    }

    // If a molecule detail panel is currently open, re-render it so its
    // name/description/legend/atom aria-labels pick up the new language too.
    if (currentMoleculeKey) showMolecule(currentMoleculeKey);

    // A mid-flow chain or quiz modal isn't worth live-translating (see
    // comment above) — just close it so the person re-opens it fresh in
    // whichever language they just picked.
    if (overlay.classList.contains('show')){
      chainAutoplay = false;
      clearTimeout(chainTimer);
      overlay.classList.remove('show');
    }
  }

  langBtn.addEventListener('click', () => {
    LANG = LANG === 'th' ? 'en' : 'th';
    localStorage.setItem('chemscan-lang', LANG);
    applyLang();
  });

  // Theme toggle: swaps the .dark class (see the CSS token overrides under
  // .chemscan-root.dark in style.css) and remembers the choice.
  function applyTheme(){
    const isDark = root.classList.contains('dark');
    themeBtn.textContent = isDark ? '☀️' : '🌙'; // shows the icon for the mode you'd switch TO
  }
  themeBtn.addEventListener('click', () => {
    root.classList.toggle('dark');
    localStorage.setItem('chemscan-theme', root.classList.contains('dark') ? 'dark' : 'light');
    applyTheme();
  });
  // Apply whatever theme was saved from a previous visit before the first paint's
  // worth of interactivity — default is light (no .dark class) if nothing saved.
  if (localStorage.getItem('chemscan-theme') === 'dark') root.classList.add('dark');
  applyTheme();

  // Logout: clears the login.html session flag (see index.html's auth-guard
  // script and login.html's own header comment for what this gate is and
  // isn't) and sends the visitor back to the login page.
  logoutBtn.addEventListener('click', () => {
    sessionStorage.removeItem('chemscan-auth');
    location.href = 'login.html';
  });

  // ========================================================================
  // STARTUP — run once the script loads.
  // Default state is the "leaf" tab with its pins/illustration shown, UNLESS
  // the page was opened with a ?molecule=<key> deep link (e.g. from the
  // "🔗 copy link" button in showMolecule() above) — in that case, jump
  // straight to the right tab, skip the scan animation, and open that
  // molecule's detail panel immediately.
  // ========================================================================
  const deepLinkMol = new URLSearchParams(location.search).get('molecule');
  const deepLinkObj = deepLinkMol && MOLECULES[deepLinkMol] ? findObjectForMolecule(deepLinkMol) : null;
  if (deepLinkObj){
    switchObject(deepLinkObj);
    // Skip the scanning animation entirely — jump straight to "scanned" so
    // the pins (and the requested molecule's detail) are visible right away.
    root.classList.add('scanned');
    scanBtn.textContent = T(OBJECTS[deepLinkObj].doneLabel);
    hint.textContent = T({th:'แตะป้ายสีเหลืองเพื่อดูโครงสร้างโมเลกุลแบบเต็ม', en:'Tap a yellow tag to see the full molecular structure'});
    showMolecule(deepLinkMol);
  } else {
    switchObject('leaf');
  }
  // Apply the saved (or default) language to every static string now that
  // the widget has finished its initial render above.
  applyLang();
})();