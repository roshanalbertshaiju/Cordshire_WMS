// Module names that were renamed or split but can still be stored in ssc_users.allowed_modules
// and the Firestore companies/company_ssc.modules array. Each legacy name grants every module it
// was split into, so the rename is invisible to existing users while those stored lists still
// hold the old string (the Assets/Fleet split hid the module for 12 users when only the data was
// renamed -- see archive/20260921100601). Drop an entry once its data migrations are applied.
export const LEGACY_MODULE_ALIASES = {
  'Procurement & Inventory': ['Procurement', 'Stores']
};

// True when a stored module list grants moduleName, directly or through a legacy alias.
export const moduleListGrants = (list, moduleName) => {
  if (!Array.isArray(list)) return false;
  if (list.includes(moduleName)) return true;
  return list.some(m => (LEGACY_MODULE_ALIASES[m] || []).includes(moduleName));
};

// Replaces each legacy module name with the modules it was split into (order kept, deduped).
export const expandLegacyModules = (list) => {
  if (!Array.isArray(list)) return list;
  return Array.from(new Set(list.flatMap(m => LEGACY_MODULE_ALIASES[m] || [m])));
};
