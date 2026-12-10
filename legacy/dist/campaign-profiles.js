// Presets are stored data; no remote inference is used to build a deck.
export function presetDeck(preset, owned = []) {
 const ownedIds = new Set(owned.map(String));
 const own = preset.cards.filter(id => ownedIds.has(id));
 const missing = preset.cards.filter(id => !ownedIds.has(id));
 if (!missing.length) return {deck:[...preset.cards], missing:[]};
 return {deck:[...own, ...Array(5-own.length).fill(''), missing[0]], missing:missing.slice(1)};
}
export function initializeCampaignProfile(profile, guide, owned) {
 if(profile.event!==guide?.event || profile.mainDeckPreset || profile.mainDeck?.some(Boolean)) return false;
 const preset=guide.runners.find(r=>r.id===profile.runner)?.mainDeckPresets?.[0];
 if(!preset) return false;
 profile.mainDeck=presetDeck(preset,owned).deck;
 profile.mainDeckPreset=preset.id;
 return true;
}
