// The lid, grille, hinges, fasteners, bay liner and battery housing.
// The operation lens stays solid and keeps its own power response.
const housing = new Set([
  "SCR-F01", "SCR-F02", "SCR-R01", "SCR-R02", "SCR-T01", "SCR-T02", "SCR-T03",
  "BAY-010", "BAT-001", "BAT-050", "BAT-051", "BAT-052", "BAT-060", "BAT-061", "BAT-062"
]);
export const shellPart = id => housing.has(id) || (id !== "EXT-061" && /^(EXT|GRL|HINGE)-/.test(id));
