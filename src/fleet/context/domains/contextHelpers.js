// Shared, dependency-free helpers used across the split AppContextProvider domains.
// Moved verbatim out of AppContextProvider.jsx as part of the "Splitting the God Files"
// refactor — no behavior changes, byte-for-byte identical logic.
import { supabase } from '../../supabaseClient';
import { safeJsonParse } from '../../utils/storageUtils';
import { createOfflineOutbox, OFFLINE } from '../../lib/offlineOutbox';

export const generateId = () => {
  return Math.random().toString(36).substring(2, 11);
};

export const generateEntityId = (prefix = 'id') => {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
};

// Several "next number" generators (enquiry versions, PO/enquiry numbers, badge IDs, ...) compute
// their value from locally-cached React state rather than the DB, because that state is only
// fetched once on login (see the NOTE ON REALTIME comments in the context domain files) and can go
// stale relative to another tab/session's writes. When that happens the locally-computed value
// collides with a real row and Postgres returns 23505 (unique_violation) -- this is the single
// place that recognizes that specific failure so every call site handles it the same way instead
// of surfacing the raw constraint-name error to the user. `hintPattern` is an optional fallback for
// the rare client where `.code` doesn't survive the PostgREST response.
export const isUniqueViolation = (error, hintPattern) => {
  if (!error) return false;
  if (error.code === '23505') return true;
  return Boolean(hintPattern && new RegExp(hintPattern).test(error.message || ''));
};

export const generateSecurePassword = (length = 14) => {
  if (length < 12) length = 12;
  const uppercaseChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowercaseChars = 'abcdefghijklmnopqrstuvwxyz';
  const digitChars = '0123456789';
  const specialChars = '!@#$%^&*()_+-=[]{}|;:,.<>?';

  const allChars = uppercaseChars + lowercaseChars + digitChars + specialChars;

  const getRandomChar = (charSet) => {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    return charSet[array[0] % charSet.length];
  };

  // Ensure we get at least one of each required type
  const passwordParts = [
    getRandomChar(uppercaseChars),
    getRandomChar(lowercaseChars),
    getRandomChar(digitChars),
    getRandomChar(specialChars),
  ];

  // Fill the rest with random characters from all sets
  for (let i = passwordParts.length; i < length; i++) {
    passwordParts.push(getRandomChar(allChars));
  }

  // Shuffle the password components using cryptographic values
  const shuffleArray = new Uint32Array(passwordParts.length);
  window.crypto.getRandomValues(shuffleArray);

  const shuffledPassword = passwordParts
    .map((value, idx) => ({ value, sort: shuffleArray[idx] }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ value }) => value)
    .join('');

  return shuffledPassword;
};

export const ALL_SYSTEM_MODULES = [
  'Executive Hub', 'Finance & Accounting', 'HR & Payroll', 'Project Hub',
  'Projects', 'Estimation & Proposals', 'Procurement', 'Stores', 'Assets', 'Fleet',
  'Documents', 'Reports', 'Settings'
];

// Legacy module-name coexistence helpers live in a dependency-free module so node tests can
// import them; re-exported here so components keep importing from contextHelpers.
export { LEGACY_MODULE_ALIASES, moduleListGrants, expandLegacyModules } from '../../utils/moduleAliases.js';

export const DEFAULT_ROLE_MODULES = {
  'Managing Director': ALL_SYSTEM_MODULES,
  'General Manager': ALL_SYSTEM_MODULES,
  // Dedicated IT & ERP Access Administrator (strict Segregation of Duties):
  // provisions accounts/roles/module access via HR & Payroll's directory and manages
  // company profile/configuration in Settings without financial or approval authority.
  'System Administrator': ['HR & Payroll', 'Settings'],
  // Financer prices the margin on client proposals (spec §1), so they need the Estimation module
  // — but note the DB, not this list, is what actually exposes cost/margin data to them.
  // Assets/Fleet: RLS already grants Financer the same unconditional manage_operations rights as
  // GM/MD on every equipment table (ssc_equipment, depreciation entries, etc — see
  // 20260921100305), and Equipment.jsx's own isManagement check already includes Financer. Without
  // the module grant here, though, App.jsx's sidebar/routing gate (isAllowedModule) never lets them
  // navigate to either module at all, so the shared finance-gated depreciation tab was unreachable
  // in practice — same bug shape already found and fixed once for the "Requests" nav item
  // (canAccessRequests, App.jsx:205).
  // Financer and Procurement Officer both hold `projects.view` in Postgres role_permissions
  // and read all org projects under `projects_read_authenticated`, so granting 'Projects' here
  // reconciles the module router with RLS (needed for Project PURCHASE ORDERS & By Client views).
  'Financer': ['Finance & Accounting', 'Reports', 'Projects', 'Procurement', 'Stores', 'Estimation & Proposals', 'Assets', 'Fleet'],
  'HR': ['HR & Payroll', 'Documents', 'Reports'],
  'Employee': ['HR & Payroll'],
  'Temporary Employee': ['HR & Payroll'],
  // Role simplification (Aug 2026) — seniority ladder + a few maker/checker-distinct roles.
  'Project Manager': ['Project Hub', 'Projects', 'Estimation & Proposals', 'Procurement', 'Stores', 'Assets', 'Fleet', 'Reports'],
  'Engineering Manager': ['Project Hub', 'Projects', 'Estimation & Proposals', 'Procurement', 'Stores', 'Reports'],
  'Estimation Engineer': ['Project Hub', 'Estimation & Proposals', 'Procurement', 'Reports'],
  'Project Coordinator': ['Project Hub', 'Projects', 'Estimation & Proposals', 'Reports'],
  'Draftsman': ['Project Hub', 'Projects', 'Estimation & Proposals'],
  'Site Engineer': ['Project Hub', 'Projects', 'Estimation & Proposals', 'Procurement', 'Stores', 'Assets', 'Fleet'],
  'Site Supervisor': ['Project Hub', 'Projects', 'HR & Payroll'],
  'Procurement Officer': ['Projects', 'Procurement', 'Stores', 'Estimation & Proposals', 'Reports'],
  // Yard assets, not the vehicle fleet -- Storekeeper deliberately does NOT get 'Fleet'.
  // Keeps 'Procurement' as well as 'Stores': Goods Receipt lives in Procurement and is the
  // Storekeeper's job.
  'Storekeeper': ['Procurement', 'Stores', 'Assets'],
  // The two halves of the old single "Equipment" module, each owned by a different person.
  // Both are RLS-scoped server-side to their own category whitelist -- Fleet Manager to
  // private.is_fleet_equipment_type(), Asset Manager to private.is_asset_equipment_type()
  // (see 20260910090000 and 20260921100305) -- so the separation holds against direct API
  // calls, not just the sidebar. The module grant here is what narrows the UI to match.
  'Fleet Manager': ['Fleet'],
  'Asset Manager': ['Assets']
};

export const getDefaultModulesForRole = (role) => {
  if (!role) return ['HR & Payroll'];
  return DEFAULT_ROLE_MODULES[role] || ['HR & Payroll'];
};

// Roles that can never be granted as a SECONDARY role (via ssc_user_roles) --
// only as the primary ssc_users.role. Mirrors the server-side
// ssc_user_roles_no_executive_tier CHECK constraint and
// admin_set_user_secondary_roles()'s guard clause (see
// 20260902050213_harden_and_expose_secondary_roles.sql); this is the single
// JS-side source of truth so the "additional roles" checklist doesn't need
// its own hand-retyped copy of the list.
export const EXECUTIVE_TIER_ROLES = ['Managing Director', 'General Manager', 'System Administrator'];

// ── Equipment categorisation ──────────────────────────────────────────────────
// The line between the two modules is "does it need a driver / operator?" -- that is the real
// distinction between the two people who own them, not vehicle-vs-machine. A lorry and an
// excavator both need someone licensed behind the controls, so both are Fleet; a drill and a
// generator do not, so both are Assets.
//
// Two independent whitelists, never "everything not in the other list": ssc_equipment.type has no
// CHECK constraint, so a typo or a category added on one side only would otherwise fall silently
// into the other owner's scope. A type in NEITHER list belongs to neither module and stays
// management-only -- a visible gap rather than a silent mis-assignment.
//
// Both lists must be kept in sync BY HAND with their SQL counterparts,
// private.is_fleet_equipment_type() and private.is_asset_equipment_type(); nothing ties them
// together automatically.

// Driver/operator-controlled -- the Fleet module.
export const FLEET_EQUIPMENT_TYPES = [
  'Truck', 'Car', 'Van', 'Bus', 'Pickup',
  'Excavator', 'Loader', 'Bulldozer', 'Mobile Crane', 'Forklift',
  // Legacy catch-all: retained so pre-split rows stay visible somewhere. Driver-operated plant,
  // so it lands on the Fleet side. Not offered when adding new equipment -- see
  // ASSIGNABLE_FLEET_EQUIPMENT_TYPES.
  'Heavy Machinery', 'Crane'
];

// Not driver-operated -- the Assets module.
export const ASSET_EQUIPMENT_TYPES = [
  'Generator', 'Compressor', 'Welding Machine', 'Drill', 'Power Tool', 'Compactor', 'Tower Crane',
  // Legacy catch-all, same reasoning as 'Heavy Machinery' above.
  'Light Machinery'
];

// Categories no longer offered when REGISTERING equipment. They stay recognised above so existing
// rows keep resolving to a module -- dropping them outright would strand those rows in neither
// register -- but nothing new should be filed under a vague bucket again. 'Heavy Machinery' was
// exactly that: it had accumulated a lorry and an SUV alongside actual plant.
export const LEGACY_EQUIPMENT_TYPES = ['Heavy Machinery', 'Light Machinery', 'Crane'];

const withoutLegacy = (types) => types.filter(t => !LEGACY_EQUIPMENT_TYPES.includes(t));

export const ASSIGNABLE_FLEET_EQUIPMENT_TYPES = withoutLegacy(FLEET_EQUIPMENT_TYPES);
export const ASSIGNABLE_ASSET_EQUIPMENT_TYPES = withoutLegacy(ASSET_EQUIPMENT_TYPES);

// Every category the system recognises, legacy included.
export const ALL_EQUIPMENT_TYPES = [...FLEET_EQUIPMENT_TYPES, ...ASSET_EQUIPMENT_TYPES];

// Self-contained SVG avatar (a generic person silhouette on a solid circle) encoded as a
// data: URI — no network round-trip, so it can never show a broken-image icon the way the
// previous hotlinked Vecteezy/Unsplash URLs did once those third-party hosts stopped serving
// them. `buildAvatarDataUri` also backs the picker options in Profile.jsx.
export const buildAvatarDataUri = (bgHex = '#1f2937', fgHex = '#94a3b8') => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>` +
    `<rect width='100' height='100' fill='${bgHex}'/>` +
    `<circle cx='50' cy='38' r='18' fill='${fgHex}'/>` +
    `<path d='M50 60c-22 0-34 12-34 26v14h68V86c0-14-12-26-34-26z' fill='${fgHex}'/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

// Downscales a user-picked photo (HR uploading an employee's actual photo, unlike the preset
// silhouette icons above) to a small square JPEG data: URI before it's stored directly on
// ssc_users.avatar. That column comes back on every get_users_safe() row across the whole app
// (Navbar, directory lists, Projects team chips, etc.), so an un-resized multi-MB photo would
// multiply egress on every single fetch -- capping the source dimension and re-encoding as JPEG
// keeps each stored avatar in the tens-of-KB range regardless of the original file size.
export const resizeImageFileToDataUrl = (file, maxDim = 256, quality = 0.85) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a readable image.'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const outSide = Math.min(maxDim, side);
        const canvas = document.createElement('canvas');
        canvas.width = outSide;
        canvas.height = outSide;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, outSide, outSide);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

// Default seed data for fallbacks and database initialization
export const DEFAULT_AVATAR = buildAvatarDataUri();

// Hosts this app has hotlinked default avatars from over time (Unsplash originally, then
// Vecteezy) — both have since served broken images for at least one real user's stored avatar,
// including Vecteezy asset paths never referenced in this codebase (so an exact-URL list would
// miss them). Matched by substring against the *host*, not a fixed URL list, so it also catches
// any variant/asset-id we haven't seen. `isLegacyBrokenAvatar` backs the auto-migration in
// AppContextProvider.jsx/AuthContext.js that heals any user still stuck on one of these to the
// current DEFAULT_AVATAR (self-hosted, no third-party host left to go dark on us again).
const LEGACY_AVATAR_HOSTS = ['unsplash.com', 'vecteezy.com'];
export const isLegacyBrokenAvatar = (avatarUrl) =>
  typeof avatarUrl === 'string' && LEGACY_AVATAR_HOSTS.some(host => avatarUrl.includes(host));

export const defaultUser = {
  employee_id: 'EMP-001',
  name: 'General Manager',
  designation: 'Managing Director',
  department: 'Executive Management',
  contact: '',
  email: 's.shaunbenedict@gmail.com',
  avatar: DEFAULT_AVATAR,
  role: 'Managing Director',
  allowed_modules: [
    'Executive Hub', 'Finance & Accounting', 'HR & Payroll', 'Project Hub',
    'Projects', 'Procurement', 'Stores', 'Assets', 'Fleet',
    'Documents', 'Reports', 'Settings'
  ],
  nationality: 'SAUDI',
  work_site: 'Head Office',
  iqama_id: '',
  iqama_profession: 'Executive Management',
  iqama_expiry: '',
  passport_expiry: '',
  gosi_no: '',
  salary: 0,
  allowance: 0,
  housing_allowance: 0,
  transport_allowance: 0,
  mobile_allowance: 0,
  food_allowance: 0,
  other_allowance: 0,
  deductions: 0,
  bank_name: '',
  iban: '',
  emergency_name: '',
  emergency_phone: '',
  blood_group: 'O+',
  sce_number: '',
  sce_expiry: '',
  insurance_provider: '',
  insurance_policy_no: '',
  insurance_class: '',
  insurance_expiry: '',
  driving_license_no: '',
  driving_license_type: 'None',
  driving_license_expiry: '',
  site_badge_no: 'SSC-EXEC-01',
  camp_location: '',
  camp_room_no: '',
  nearest_police_station_name: '',
  nearest_police_station_phone: '',
  nearest_police_station_location: '',
  leave_balance: 30,
  joining_date: new Date().toISOString().split('T')[0],
  probation_end_date: '',
  contract_end_date: '',
  contract_type: 'Full-Time Executive',
  status: 'ACTIVE'
};

// Takes the full user object, not a bare role string -- named isManagementUser
// (not isManagementRole) specifically so it can't be mistaken for the old
// role-string-based check it replaced; a bare role string has no .role or
// .secondary_roles property, so passing one here silently evaluates to
// false rather than throwing. Checks secondary roles too (a secondary
// Financer grant counts), see userHasAnyRole below.
export const isManagementUser = (user) => {
  return userHasAnyRole(user, ['General Manager', 'Managing Director', 'Financer', 'HR']);
};

// Multi-role-aware permission check: true if `role` is the user's primary
// ssc_users.role OR one of their granted secondary roles (see
// 20260902045534_add_multi_role_support.sql). Use this instead of a bare
// `user.role === '...'` comparison anywhere that check is meant to gate a
// functional capability (Financer/Procurement Officer/Storekeeper/Project
// Manager/Site Engineer/Site Supervisor/etc.) rather than executive identity
// -- Managing Director/General Manager can never be a secondary role (enforced by
// the ssc_user_roles_no_executive_tier CHECK constraint), so checks scoped to
// those three are unaffected either way and don't need to change.
export const userHasRole = (user, role) =>
  user?.role === role || (user?.secondary_roles || []).includes(role);

// Convenience for the common OR-chain-of-roles pattern.
export const userHasAnyRole = (user, roles) =>
  (roles || []).some(r => userHasRole(user, r));

export const sanitizeUsersList = (usersList, currentUser) => {
  if (!Array.isArray(usersList)) return [];
  const isMgmt = isManagementUser(currentUser);
  const currentEmail = currentUser?.email?.toLowerCase();

  return usersList
    .filter(u => u && u.status !== 'DELETED' && u.status !== 'PURGED')
    .map(u => {
    // 1. Password and password hashes must NEVER exist in allUsers state or localStorage for ANY user
    const { password: _pw, password_hash: _ph, ...userWithoutPassword } = u;

    // 2. If viewing user has management/HR privileges, return full record (minus password)
    if (isMgmt) {
      return userWithoutPassword;
    }

    // 3. If viewing user is a standard employee, only allow full data for THEMSELVES
    if (u.email?.toLowerCase() === currentEmail) {
      return userWithoutPassword;
    }

    // 4. For other employees, redact sensitive compensation, banking, and confidential government/compliance fields
    const {
      salary: _salary,
      allowance: _allowance,
      housing_allowance: _housing_allowance,
      transport_allowance: _transport_allowance,
      mobile_allowance: _mobile_allowance,
      food_allowance: _food_allowance,
      other_allowance: _other_allowance,
      deductions: _deductions,
      mudad_declared_salary: _mudad_declared_salary,
      last_salary_increment_date: _last_salary_increment_date,
      bank_name: _bank_name,
      iban: _iban,
      iqama_id: _iqama_id,
      gosi_no: _gosi_no,
      emergency_name: _emergency_name,
      emergency_phone: _emergency_phone,
      insurance_policy_no: _insurance_policy_no,
      nearest_police_station_phone: _nearest_police_station_phone,
      appraisal_logs: _appraisal_logs,
      ...publicDirectoryProfile
    } = userWithoutPassword;

    return publicDirectoryProfile;
  });
};

export const defaultProjects = [];
export const defaultSeedEquipment = [];
export const defaultSeedMaintenance = [];
export const defaultSeedFuel = [];
export const defaultSeedInvoices = [];
export const defaultSeedJournalEntries = [];

export const FAKE_PROJECT_IDS = new Set();
export const FAKE_PROJECT_NAMES = new Set();

export const normalizeMonthString = (month) => {
  if (!month) return '';
  const str = String(month).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const monthNum = parseInt(isoMatch[2], 10);
    const date = new Date(year, monthNum - 1, 1);
    return date.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  }
  return str;
};

export const monthMatches = (m1, m2) => {
  if (!m1 || !m2) return false;
  const s1 = String(m1).toLowerCase().trim();
  const s2 = String(m2).toLowerCase().trim();
  if (s1 === s2) return true;
  return normalizeMonthString(s1).toLowerCase() === normalizeMonthString(s2).toLowerCase();
};

export const getDeletedProjectIds = () => {
  const saved = localStorage.getItem('ssc_deleted_project_ids');
  const list = safeJsonParse(saved, []);
  return new Set([...(Array.isArray(list) ? list : []), ...FAKE_PROJECT_IDS]);
};

export const getDeletedUserEmails = () => {
  const saved = localStorage.getItem('ssc_deleted_user_emails');
  const list = safeJsonParse(saved, []);
  return (Array.isArray(list) ? list : []).map(e => (e || '').toLowerCase().trim());
};

// ── Offline Outbox (Phase 2 Slice 5, S5.1) ─────────────────────────────────
// Owner-scoped, INSERT-only queue for genuinely offline new records; see
// ssc/src/lib/offlineOutbox.js and ssc/docs/architecture/phase2/SLICE_5_OUTBOX_DESIGN.md.
// One instance per browser tab, bound to the real storage and Supabase client.
const outbox = createOfflineOutbox({
  storage: typeof localStorage !== 'undefined' ? localStorage : null,
  client: supabase,
  getSessionUserId: async () => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  },
});

export { OFFLINE };

// Queues a new record only for a genuine connectivity failure (cause = OFFLINE, or the Supabase
// result { error, status }). Returns true when queued; false means the caller must report a visible
// failure and undo its optimistic local change. UPDATE/DELETE and frozen tables never queue.
export const enqueueOfflineMutation = (mutation, cause) => outbox.enqueue(mutation, cause).queued;
// All-or-nothing variant for several new records created by one user action.
export const enqueueOfflineMutations = (mutations, cause) => outbox.enqueueBatch(mutations, cause).queued;

// Replays the current owner's queue (authenticated owner session only). Safe to call often.
export const processOfflineQueue = (notifyCallback) => outbox.drain(notifyCallback);

export const setOutboxOwner = (owner) => outbox.setOwner(owner);
export const setOutboxNotifier = (fn) => outbox.setNotifier(fn);
export const lastKnownOutboxOrganization = (userId) => outbox.lastKnownOrganization(userId);
export const pendingOfflineChangeCount = () => outbox.pendingCount();
export const discardOfflineQueue = () => outbox.discardOwnerQueue();
export const migrateLegacyOfflineQueue = () => outbox.migrateLegacy();

// Offline-refusal message for operations that cannot be saved while offline.
export const OFFLINE_NOT_SAVED = 'You are offline. This change requires a connection and was not saved.';

// Finance release R1: an invoice is paid only through the payments ledger (record_invoice_payment).
// Until the ledger has answered a read in this session there is no confirmed way to record one.
export const PAYMENTS_LEDGER_NOT_CONFIRMED = 'The payments ledger has not loaded yet, so this payment was not recorded. Refresh Finance and try again.';
export const CREDIT_NOTE_NOT_PAYABLE = 'A credit note is not paid. It reduces the original invoice; record payments against that invoice instead.';

// Legacy shim. Before the double-entry refactor, payroll/fuel/maintenance postings were
// written as a SINGLE row carrying the outflow amount in `debit`, when what was meant was a
// credit to the cash account. This predicate marks those rows so they can be flipped on read.
//
// It must only ever be applied to a genuinely single-leg entry -- see normalizeJournalEntries.
export const shouldPostAsCredit = (entry = {}) => {
  const ref = `${entry.ref || ''}`.toUpperCase();
  const text = `${entry.description || ''} ${entry.account || ''}`.toLowerCase();

  return (
    ref.startsWith('JV-PAY-') ||
    ref.startsWith('PY-') ||
    ref.startsWith('JV-FUEL-') ||
    ref.startsWith('JV-MAINT-') ||
    text.includes('payroll payment') ||
    text.includes('monthly payroll disbursement') ||
    text.includes('fuel refill') ||
    text.includes('maintenance service') ||
    text.includes('maintenance -')
  );
};

export const normalizeJournalEntry = (entry) => {
  if (!entry) return entry;

  const mapped = {
    ...entry,
    ref: entry.ref || entry.reference || `JV-${Date.now().toString().slice(-4)}`,
    account: entry.account || entry.debitAccount || entry.creditAccount || 'General Expense',
    date: entry.date || new Date().toISOString().split('T')[0]
  };

  if (mapped.__skipCreditFlip) {
    const { __skipCreditFlip, ...rest } = mapped;
    return rest;
  }

  if (!shouldPostAsCredit(mapped)) return mapped;

  const debitAmount = Number(mapped.debit) || 0;
  const creditAmount = Number(mapped.credit) || 0;

  if (debitAmount > 0 && creditAmount <= 0) {
    return {
      ...mapped,
      debit: null,
      credit: debitAmount
    };
  }

  return mapped;
};

// Applied to every journal entry batch read back from Supabase (and to the localStorage
// fallback), so it must not damage correctly posted data.
//
// It previously mapped normalizeJournalEntry over each row in isolation, which flipped the
// debit leg of any entry whose ref started with JV-PAY-/JV-FUEL-/JV-MAINT- (or whose text
// mentioned payroll/fuel/maintenance) into a credit -- including the properly balanced
// two-leg entries those flows have posted since the double-entry refactor. A payroll entry
// stored correctly in the database as Dr Salary Expense 1,000 / Cr Bank 1,000 was rewritten
// on every sync into TWO credits and written back over the cache, which is what left the
// General Ledger permanently out of balance (the "historical single-entry imbalance" banner),
// made the Trial Balance impossible to balance, and dropped the salary/fuel/maintenance debit
// out of the Balance Sheet and the monthly chart.
//
// The flip is now scoped to what it was actually written for: an entry that consists of a
// single leg, where there is no counter-leg and the sign genuinely was recorded the wrong way
// round. Balanced multi-leg entries are passed through untouched.
export const normalizeJournalEntries = (entries = []) => {
  // Entries with neither ref nor reference get a per-row unique fallback key so that two
  // unrelated blank-ref rows never collide into looking like a single multi-leg entry.
  const keyFor = e => e?.ref || e?.reference || `__norefid_${e?.id}`;
  const legCountByRef = new Map();
  entries.forEach(e => {
    const key = keyFor(e);
    legCountByRef.set(key, (legCountByRef.get(key) || 0) + 1);
  });
  return entries.map(entry => {
    const key = keyFor(entry);
    if ((legCountByRef.get(key) || 0) > 1) {
      // Multi-leg: already a real double entry, normalize the shape only.
      return normalizeJournalEntry({ ...entry, __skipCreditFlip: true });
    }
    return normalizeJournalEntry(entry);
  });
};

export const defaultSeedUsers = [
  defaultUser
];

export const defaultSeedTempWorkers = [];

// Field names are snake_case to match the ssc_company_profile table's columns 1:1 (see
// 20260905170000_add_ssc_company_profile.sql) -- the same convention defaultSeedGovernanceSettings
// below already uses, so syncFromSupabase()'s fetch and updateCompanyProfile()'s upsert need no
// camelCase<->snake_case mapping layer.
// No id: the profile row is one per organization, and its id comes from the database (a generated
// default since Phase 2; SSC's existing row keeps 'ssc_main_company_profile'). updateCompanyProfile
// upserts on organization_id and reads the saved row back.
export const defaultSeedCompanyProfile = {
  company_name: 'Strategic Structures Company (SSC)',
  cr_number: '',
  vat_number: '',
  national_address: 'King Fahd Road, Building 402, Olaya District, Riyadh, Kingdom of Saudi Arabia',
  bank_name: '',
  bank_iban: '',
  company_email: 'info@ssc.sa',
  company_phone: '+966 11 492 8100',
  currency: 'SAR',
  vat_rate: 15,
  date_format: 'YYYY-MM-DD',
  language: 'EN',
  doc_vault: {},
  achievements: [],
  updated_at: new Date().toISOString()
};

// What an organization with NO profile row starts from: neutral, no company identity. The sync uses it
// instead of the seed above (or a profile cached from another organization in this browser), so a new
// organization's first save never copies someone else's name, CR, VAT, IBAN or document vault.
export const emptyCompanyProfile = {
  company_name: '',
  cr_number: '',
  vat_number: '',
  national_address: '',
  bank_name: '',
  bank_iban: '',
  company_email: '',
  company_phone: '',
  currency: 'SAR',
  vat_rate: 15,
  date_format: 'YYYY-MM-DD',
  language: 'EN',
  doc_vault: {},
  achievements: []
};

// No id: the settings row is one per organization, and its id comes from the database (a generated
// default since Phase 2 GSET). updateGovernanceSettings upserts on organization_id and reads the saved
// row back. These are also what an organization with no row yet starts from (no company identity).
export const defaultSeedGovernanceSettings = {
  po_approval_threshold: 10000,
  finance_payment_threshold: 20000,
  require_po_approval: true,
  require_bank_change_approval: true,
  require_budget_change_approval: true,
  enforce_maker_checker: true,
  high_risk_threshold: 50000,
  require_subcontract_po_approval: true,
  subcontract_po_approval_threshold: 10000,
  require_subcontract_variation_approval: true,
  subcontract_variation_threshold: 5000,
  require_subcontract_invoice_certification: true,
  require_mrn_approval: true,
  mrn_approval_threshold: 5000,
  require_rfq_award_approval: true,
  rfq_award_approval_threshold: 10000,
  require_journal_approval: true,
  journal_approval_threshold: 20000,
  require_stock_adjustment_approval: true,
  stock_adjustment_threshold: 1000,
  require_project_variation_approval: true,
  project_variation_threshold: 10000,
  updated_at: new Date().toISOString(),
  updated_by: 'General Manager'
};

export const defaultSeedSuppliers = [];
export const defaultSeedPurchaseOrders = [];
export const defaultSeedPODocuments = [];
export const defaultSeedApprovalRequests = [];
export const defaultSeedSubcontractPOs = [];
export const defaultSeedSubcontractBOQItems = [];
export const defaultSeedSubcontractVariations = [];
export const defaultSeedSubcontractProgress = [];
export const defaultSeedSubcontractMeasurements = [];
export const defaultSeedSubcontractMaterials = [];
export const defaultSeedSubcontractInvoices = [];
export const defaultSeedSubcontractCompletions = [];
export const defaultSeedMaterialRequisitions = [];
export const defaultSeedGoodsReceipts = [];
export const defaultSeedRfis = [];
export const defaultSeedRfqs = [];
export const defaultSeedRfqVendors = [];
