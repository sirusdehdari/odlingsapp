// Warnings, tips and crop suggestions for one growing object.
// Depends on Geo, Model, Sun and Season, and reads the data global CROPS.
const Advice = (() => { // KARTA:rad
  const DEFAULT_EFFECT_RADIUS_M = 1;
  const MIN_JUGLONE_RADIUS_M = 5;
  const DEFAULT_WALNUT_HEIGHT_M = 3;
  // How well a crop follows another, by how much each takes from the soil.
  const FOLLOWUP_SCORE = { // KARTA:rad-naring
    builder: { heavy: 2, light: 1, builder: 0 },
    heavy: { builder: 2, light: 1, heavy: -1 },
    light: { builder: 1, heavy: 0, light: 0 }
  };
  const SAME_FAMILY = -99;
  const ROTATION_THRESHOLD = 2;
  const MAX_SUGGESTIONS = 3;

  const metres = m => m.toFixed(1).replace('.', ',');
  const has = (list, id) => (list || []).includes(id);
  const joinNames = ids => ids.map(id => CROPS[id].name).join(' och ');

  // ---------- Warnings and tips ----------

  function fillsBox(ids) {
    const fillers = ids.filter(id => CROPS[id].fillsBox);
    if (fillers.length && ids.length > fillers.length) return [{ kind: 'plats', cropIds: fillers, text: `${joinNames(fillers)} tar upp en hel låda. De andra grödorna får troligen inte plats.` }];
    if (fillers.length > 1) return [{ kind: 'plats', cropIds: fillers, text: `${joinNames(fillers)} tar upp en hel låda var. De får inte plats tillsammans.` }];
    return [];
  }

  function insideBox(ids) {
    const out = [];
    ids.forEach((a, i) => ids.slice(i + 1).forEach(b => {
      if (has(CROPS[a].companionBad, b) || has(CROPS[b].companionBad, a)) out.push({ kind: 'samodling', cropIds: [a, b], text: `${CROPS[a].name} och ${CROPS[b].name} trivs inte bra ihop i samma låda.` });
    }));
    return out;
  }

  // Compares with crops in other growing objects, by the distance between the footprints and the
  // larger of the two crops' effectRadius.
  function betweenObjects(state, object, ids) { // KARTA:rad-grannar
    const warnings = [], tips = [];
    state.objects.filter(o => o.id !== object.id && Model.isGrowing(o.type)).forEach(other => {
      const theirs = [...new Set(Model.getEntry(state, other.id).active.map(e => e.cropId))].filter(id => CROPS[id]);
      if (!theirs.length) return;
      const d = Geo.distance(object, other), where = `${Model.displayName(other)}, ${d < 0.1 ? 'alldeles intill' : `cirka ${metres(d)} m bort`}`;
      ids.forEach(mine => theirs.forEach(their => {
        const a = CROPS[mine], b = CROPS[their];
        if (d > Math.max(a.effectRadius ?? DEFAULT_EFFECT_RADIUS_M, b.effectRadius ?? DEFAULT_EFFECT_RADIUS_M)) return;
        const base = { kind: 'granne', cropIds: [mine, their], objectId: other.id };
        if (has(a.companionBad, their)) warnings.push({ ...base, text: `${a.name} trivs inte bra nära ${b.name} (${where}).` });
        else if (has(a.companionGood, their)) tips.push({ ...base, text: `${a.name} trivs bra nära ${b.name} (${where}).` });
      }));
    });
    return { warnings, tips };
  }

  // Walnut roots give off juglone, which is poisonous to the nightshade family. The zone is a rule
  // of thumb: about as wide as the tree is high.
  function juglone(state, object, ids) { // KARTA:rad-valnot
    const sensitive = ids.filter(id => CROPS[id].family === 'nattskatta');
    return state.objects.filter(o => o.type === 'trad' && o.species === 'valnot').flatMap(tree => {
      const height = tree.height ?? DEFAULT_WALNUT_HEIGHT_M, radius = Math.max(height, MIN_JUGLONE_RADIUS_M), d = Geo.distance(object, tree);
      if (d > radius) return [];
      return sensitive.map(id => ({ kind: 'juglon', cropIds: [id], objectId: tree.id, text: `${CROPS[id].name} är känslig för juglon, ett ämne som valnötsträdets rötter avger och som är giftigt för nattskatteväxter. Riskzonen är ungefär ${Math.round(radius)} m (en grov tumregel efter trädets höjd) och trädet står cirka ${metres(d)} m härifrån.` }));
    });
  }

  const sunConflict = (crop, sun) => !!sun && crop.zone === 'sol' && sun.bucket === 'skugga'; // KARTA:rad-sol

  // entries is the box's list as edited, saved or not: [{ cropId, plantedDate }]. Returns
  // { warnings, tips }, each a list of { kind, text, cropIds, objectId? } where objectId is the
  // neighbour or tree. Kinds: plats, samodling, granne, juglon, sen-sadd, sol.
  function boxAdvice(state, objectId, entries, date) { // KARTA:rad-lada
    const object = Model.getObject(state, objectId);
    if (!object) return { warnings: [], tips: [] };
    const known = entries.filter(e => CROPS[e.cropId]), ids = [...new Set(known.map(e => e.cropId))];
    const near = betweenObjects(state, object, ids), sun = ids.length ? Sun.seasonFor(state, object) : null;
    const late = known.flatMap(e => {
      // Once the harvest has begun, the warning has nothing left to say.
      const s = Season.stage(CROPS[e.cropId], e.plantedDate, date), text = Season.lateSowing(CROPS[e.cropId], e.plantedDate);
      return text && (!s || s.day < s.from) ? [{ kind: 'sen-sadd', cropIds: [e.cropId], text }] : [];
    });
    const dark = ids.filter(id => sunConflict(CROPS[id], sun)).map(id => ({ kind: 'sol', cropIds: [id], text: `${CROPS[id].name} vill ha full sol, men ${Model.displayName(object)} får bara ungefär ${String(sun.approxHours).replace('.', ',')} timmar sol per dag (uppskattning).` }));
    return { warnings: [...fillsBox(ids), ...insideBox(ids), ...near.warnings, ...juglone(state, object, ids), ...late, ...dark], tips: near.tips };
  }

  // ---------- What to grow next ----------

  function rotationScore(previous, candidate) {
    if (candidate.family && candidate.family === previous.family) return SAME_FAMILY;
    return (FOLLOWUP_SCORE[previous.feederType] || {})[candidate.feederType] ?? 0;
  }

  function previousCrop(state, objectId) {
    const { history } = Model.getEntry(state, objectId);
    return history.length ? CROPS[history[history.length - 1].cropId] || null : null;
  }

  function onePerFamily(ids) {
    const seen = new Set();
    return ids.filter(id => {
      const family = CROPS[id].family || id;
      return !seen.has(family) && seen.add(family);
    });
  }

  // Crops that suit the soil after the last harvest: up to three { id, crop, score }, at most one per
  // plant family. Empty if nothing is clearly better than anything else.
  function rotation(state, objectId) { // KARTA:rad-vaxtfoljd
    const object = Model.getObject(state, objectId), previous = previousCrop(state, objectId);
    if (!object || !previous) return [];
    const sun = Sun.seasonFor(state, object);
    const scored = Object.entries(CROPS)
      .filter(([, c]) => c !== previous && !sunConflict(c, sun))
      .map(([id, crop]) => ({ id, crop, score: rotationScore(previous, crop) }))
      .filter(s => s.score >= ROTATION_THRESHOLD)
      .sort((a, b) => b.score - a.score || a.crop.name.localeCompare(b.crop.name, 'sv'));
    const wanted = onePerFamily(scored.map(s => s.id)).slice(0, MAX_SUGGESTIONS);
    return scored.filter(s => wanted.includes(s.id));
  }

  // Up to three crop ids to sow or plant now in a free object, at most one per plant family. Ranks
  // by crop rotation, then sun, how rarely the crop is already suggested, and ease of care.
  function sowCandidates(state, objectId, date, alreadySuggested = {}) { // KARTA:rad-sa-nu
    const object = Model.getObject(state, objectId);
    if (!object) return [];
    const previous = previousCrop(state, objectId), sun = Sun.seasonFor(state, object), bucket = sun ? sun.bucket : null;
    // Shade crops first in shade, sun crops first in sun, and sun crops last in half shade.
    const sunFit = c => (!bucket ? 0 : c.zone === 'valfri' ? 1 : (c.zone === 'sol') === (bucket === 'sol') ? 2 : 0);
    const ease = { latt: 2, medel: 1, krav: 0 };
    const ranked = Object.entries(CROPS)
      .filter(([, c]) => Season.canStartNow(c, date) && !Season.isPerennial(c) && !sunConflict(c, sun))
      .map(([id, c]) => ({ id, name: c.name, order: [previous ? rotationScore(previous, c) : 0, sunFit(c), -(alreadySuggested[id] || 0), ease[c.maintenance] ?? 0] }))
      .filter(s => s.order[0] !== SAME_FAMILY)
      .sort((a, b) => b.order.map((v, i) => v - a.order[i]).find(v => v) || a.name.localeCompare(b.name, 'sv'));
    return onePerFamily(ranked.map(s => s.id)).slice(0, MAX_SUGGESTIONS);
  }

  return { boxAdvice, rotation, rotationScore, sowCandidates, sunConflict };
})();
