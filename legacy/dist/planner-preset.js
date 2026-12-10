// Applying a course preset must not erase user-selected inheritance or rental history.
export function plannerPreset(current = {}, runner, guide) {
 const hasRequirements = Array.isArray(current.requiredSkills) || Array.isArray(current.mandatory);
 const defaults = runner.pace === 'escape'
  ? guide.groups.escape.parentSkills.map(name => guide.inherited.find(s => s.name === name)?.cards[0]).filter(Boolean)
  : [];
 return {...current, runner:runner.id, style:runner.pace==='escape'?'escape':runner.style,
  surface:'turf', distance:2200, dirt:4, mile:6, output:'middle',
  ...(hasRequirements ? {} : {mandatory:defaults})};
}
