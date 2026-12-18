/**
 * Utilities for flexible vehicle & equipment maintenance service logs.
 * Supports arbitrary service types (presets + custom free-text), any number of
 * component/work items, and backward-compatibility with legacy
 * battery_tracking / brake_pads_tracking / oil_service_tracking columns.
 */

export const CUSTOM_SERVICE_TYPE_VALUE = '__CUSTOM__';

export const SERVICE_TYPE_PRESETS = [
  { value: '250-Hour Minor Service', label: '250-Hour / 5,000 km Minor Service (Oil & Filters)' },
  { value: '500-Hour Mid Service', label: '500-Hour / 10,000 km Mid Service (Fluids & Belts)' },
  { value: '1000-Hour Major Overhaul', label: '1000-Hour / Major Overhaul' },
  { value: 'Oil & Filter Change', label: 'Oil & Filter Change' },
  { value: 'Brake System Service', label: 'Brake System Service' },
  { value: 'Battery & Electrical Repair', label: 'Battery & Electrical Repair' },
  { value: 'Tire / Wheel / Track Service', label: 'Tire / Wheel / Track Service' },
  { value: 'AC & Cooling System Service', label: 'AC & Cooling System Service' },
  { value: 'Engine & Transmission Service', label: 'Engine & Transmission Service' },
  { value: 'Suspension & Steering Service', label: 'Suspension & Steering Service' },
  { value: 'Bodywork, Glass & Interior', label: 'Bodywork, Glass & Interior' },
  { value: 'MVPI (Fahas) / Safety Inspection', label: 'MVPI (Fahas) / Safety Inspection' },
  { value: 'Emergency Breakdown Repair', label: 'Emergency Breakdown Repair' }
];

export const SERVICE_COMPONENT_CATEGORIES = [
  {
    key: 'oil',
    label: 'Oil & Fluids',
    shortLabel: 'Oil',
    defaultName: 'Oil Service',
    defaultAction: 'CHANGED_SYNTHETIC',
    tint: { color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.32)' }
  },
  {
    key: 'battery',
    label: 'Battery',
    shortLabel: 'Battery',
    defaultName: 'Battery',
    defaultAction: 'INSPECTED',
    tint: { color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.14)', border: 'rgba(59, 130, 246, 0.32)' }
  },
  {
    key: 'brakes',
    label: 'Brakes & Pads',
    shortLabel: 'Brakes',
    defaultName: 'Brake Pads & System',
    defaultAction: 'INSPECTED',
    tint: { color: '#f87171', bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.32)' }
  },
  {
    key: 'tires',
    label: 'Tires & Wheels',
    shortLabel: 'Tires',
    defaultName: 'Tires / Wheels / Tracks',
    defaultAction: 'REPLACED',
    tint: { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.32)' }
  },
  {
    key: 'ac_cooling',
    label: 'AC & Cooling',
    shortLabel: 'AC / Cooling',
    defaultName: 'AC & Cooling System',
    defaultAction: 'SERVICED',
    tint: { color: '#22d3ee', bg: 'rgba(6, 182, 212, 0.14)', border: 'rgba(6, 182, 212, 0.32)' }
  },
  {
    key: 'engine_trans',
    label: 'Engine & Transmission',
    shortLabel: 'Engine / Trans',
    defaultName: 'Engine / Transmission',
    defaultAction: 'REPAIRED',
    tint: { color: '#fb923c', bg: 'rgba(249, 115, 22, 0.14)', border: 'rgba(249, 115, 22, 0.32)' }
  },
  {
    key: 'electrical',
    label: 'Electrical & Lighting',
    shortLabel: 'Electrical',
    defaultName: 'Electrical / Alternator / Lights',
    defaultAction: 'REPAIRED',
    tint: { color: '#facc15', bg: 'rgba(234, 179, 8, 0.14)', border: 'rgba(234, 179, 8, 0.32)' }
  },
  {
    key: 'suspension',
    label: 'Suspension & Steering',
    shortLabel: 'Suspension',
    defaultName: 'Suspension & Steering',
    defaultAction: 'ADJUSTED',
    tint: { color: '#a78bfa', bg: 'rgba(139, 92, 246, 0.14)', border: 'rgba(139, 92, 246, 0.32)' }
  },
  {
    key: 'body_glass',
    label: 'Body, Glass & Safety',
    shortLabel: 'Body / Glass',
    defaultName: 'Bodywork / Windshield / Safety',
    defaultAction: 'REPLACED',
    tint: { color: '#34d399', bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.32)' }
  },
  {
    key: 'custom',
    label: 'Custom Service / Part',
    shortLabel: 'Custom Item',
    defaultName: '',
    defaultAction: 'SERVICED',
    tint: { color: '#cbd5e1', bg: 'rgba(148, 163, 184, 0.14)', border: 'rgba(148, 163, 184, 0.32)' }
  }
];

export const CATEGORY_MAP = Object.fromEntries(
  SERVICE_COMPONENT_CATEGORIES.map((c) => [c.key, c])
);

export const GENERIC_SERVICE_ACTIONS = [
  { value: 'SERVICED', label: 'Serviced / Cleaned' },
  { value: 'REPLACED', label: 'Replaced New Part' },
  { value: 'REPAIRED', label: 'Repaired / Fixed' },
  { value: 'INSPECTED', label: 'Inspected — Good Condition' },
  { value: 'ADJUSTED', label: 'Adjusted / Aligned / Calibrated' },
  { value: 'TOPPED_UP', label: 'Topped Up / Recharged' },
  { value: 'OVERHAULED', label: 'Overhauled / Rebuilt' },
  { value: 'PENDING_FOLLOWUP', label: 'Needs Follow-up' }
];

export const BATTERY_ACTIONS = [
  { value: 'INSPECTED', label: 'Inspected & Tested OK' },
  { value: 'REPLACED', label: 'Replaced New Battery' },
  { value: 'RECHARGED', label: 'Recharged / Serviced' }
];

export const BRAKE_ACTIONS = [
  { value: 'INSPECTED', label: 'Inspected — Good Condition' },
  { value: 'REPLACED_FRONT', label: 'Replaced Front Pads' },
  { value: 'REPLACED_REAR', label: 'Replaced Rear Pads' },
  { value: 'REPLACED_ALL', label: 'Replaced All (Front & Rear)' },
  { value: 'REPAIRED', label: 'Repaired / Adjusted' }
];

export const OIL_ACTIONS = [
  { value: 'CHANGED_SYNTHETIC', label: 'Engine Oil Changed (Synthetic)' },
  { value: 'CHANGED_STANDARD', label: 'Engine Oil Changed (Standard)' },
  { value: 'CHANGED_HYDRAULIC', label: 'Hydraulic Oil Flushed / Changed' },
  { value: 'CHANGED_TRANSMISSION', label: 'Transmission / Gear Oil Changed' },
  { value: 'TOP_UP', label: 'Oil Level Topped Up' }
];

const GENERIC_ACTION_MAP = Object.fromEntries(GENERIC_SERVICE_ACTIONS.map((a) => [a.value, a.label]));
const CATEGORY_ACTION_MAPS = {
  battery: Object.fromEntries(BATTERY_ACTIONS.map((a) => [a.value, a.label])),
  brakes: Object.fromEntries(BRAKE_ACTIONS.map((a) => [a.value, a.label])),
  oil: Object.fromEntries(OIL_ACTIONS.map((a) => [a.value, a.label]))
};

export function getServiceActionLabel(category, action) {
  if (!action) return '';
  return CATEGORY_ACTION_MAPS[category]?.[action] || GENERIC_ACTION_MAP[action] || action;
}

/**
 * Splits a persisted `service_type` string into preset select state + custom input state.
 */
export function resolveServiceTypeSelection(storedType, fallbackDefault = '250-Hour Minor Service') {
  const trimmed = String(storedType || '').trim();
  if (!trimmed) {
    return { selectValue: fallbackDefault, customValue: '' };
  }
  const isPreset = SERVICE_TYPE_PRESETS.some((p) => p.value === trimmed);
  if (isPreset) {
    return { selectValue: trimmed, customValue: '' };
  }
  return { selectValue: CUSTOM_SERVICE_TYPE_VALUE, customValue: trimmed };
}

/**
 * Resolves the final `service_type` string from preset select + custom input.
 */
export function resolveFinalServiceType(selectValue, customValue) {
  if (selectValue === CUSTOM_SERVICE_TYPE_VALUE) {
    return String(customValue || '').trim();
  }
  return String(selectValue || '').trim();
}

let itemCounter = 0;
function nextItemId() {
  itemCounter += 1;
  return `svc-item-${Date.now().toString(36)}-${itemCounter}`;
}

/**
 * Creates a blank service/component item for the given category key.
 */
export function createEmptyServiceItem(categoryKey = 'custom') {
  const cat = CATEGORY_MAP[categoryKey] || CATEGORY_MAP.custom;
  const base = {
    id: nextItemId(),
    category: cat.key,
    name: cat.defaultName,
    action: cat.defaultAction,
    spec: '',
    next_due: '',
    notes: ''
  };

  if (cat.key === 'battery') {
    return { ...base, voltage: '', brand: '', expiry: '' };
  }
  if (cat.key === 'brakes') {
    return { ...base, thickness: '', axle: 'FRONT_REAR' };
  }
  if (cat.key === 'oil') {
    return { ...base, grade: '', filter_replaced: true };
  }
  return base;
}

/**
 * Normalizes any persisted item shape into a consistent UI/storage object.
 */
export function normalizeServiceItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const cat = CATEGORY_MAP[raw.category] || CATEGORY_MAP.custom;
  const item = {
    id: raw.id || nextItemId(),
    category: cat.key,
    name: String(raw.name ?? cat.defaultName ?? '').trim(),
    action: String(raw.action || raw.status || cat.defaultAction).trim(),
    spec: String(raw.spec ?? '').trim(),
    next_due: String(raw.next_due ?? '').trim(),
    notes: String(raw.notes ?? '').trim()
  };

  if (cat.key === 'battery') {
    item.voltage = String(raw.voltage ?? '').trim();
    item.brand = String(raw.brand ?? '').trim();
    item.expiry = String(raw.expiry ?? raw.expiry_date ?? '').trim();
  } else if (cat.key === 'brakes') {
    item.thickness = String(raw.thickness ?? raw.thickness_mm ?? '').trim();
    item.axle = String(raw.axle || 'FRONT_REAR').trim();
  } else if (cat.key === 'oil') {
    item.grade = String(raw.grade ?? raw.oil_grade ?? '').trim();
    item.filter_replaced = raw.filter_replaced !== false;
  }

  return item;
}

/**
 * Hydrates unified service items from a maintenance record, falling back cleanly
 * to legacy battery_tracking / brake_pads_tracking / oil_service_tracking fields.
 */
export function hydrateServiceItemsFromRecord(record) {
  if (!record || typeof record !== 'object') return [];

  if (Array.isArray(record.service_items) && record.service_items.length > 0) {
    return record.service_items.map(normalizeServiceItem).filter(Boolean);
  }

  const legacyItems = [];
  const bat = record.battery_tracking;
  if (bat && bat.status && bat.status !== 'NOT_SERVICED') {
    legacyItems.push(normalizeServiceItem({
      category: 'battery',
      name: 'Battery',
      action: bat.status,
      voltage: bat.voltage || '',
      brand: bat.brand || '',
      expiry: bat.expiry || bat.expiry_date || ''
    }));
  }

  const brk = record.brake_pads_tracking;
  if (brk && brk.status && brk.status !== 'NOT_SERVICED') {
    legacyItems.push(normalizeServiceItem({
      category: 'brakes',
      name: 'Brake Pads & System',
      action: brk.status,
      thickness: brk.thickness || brk.thickness_mm || '',
      axle: brk.axle || 'FRONT_REAR'
    }));
  }

  const oil = record.oil_service_tracking;
  if (oil && oil.status && oil.status !== 'NOT_SERVICED') {
    legacyItems.push(normalizeServiceItem({
      category: 'oil',
      name: 'Oil Service',
      action: oil.status,
      grade: oil.grade || oil.oil_grade || '',
      filter_replaced: oil.filter_replaced !== false,
      next_due: oil.next_due || oil.next_due_km_or_hours || ''
    }));
  }

  return legacyItems.filter(Boolean);
}

/**
 * Builds the `service_items` array plus backward-compatible legacy tracking objects
 * (`battery_tracking`, `brake_pads_tracking`, `oil_service_tracking`) from the UI list.
 */
export function buildComponentTrackingPayloads(items) {
  const cleaned = (items || [])
    .map(normalizeServiceItem)
    .filter((item) => {
      if (!item) return false;
      if (item.action === 'NOT_SERVICED') return false;
      if (item.category === 'custom') {
        return Boolean(item.name || item.spec || item.notes || item.next_due);
      }
      return true;
    })
    .map((item) => ({
      ...item,
      name: item.name || CATEGORY_MAP[item.category]?.label || 'Service Item'
    }));

  const firstBat = cleaned.find((i) => i.category === 'battery');
  const firstBrk = cleaned.find((i) => i.category === 'brakes');
  const firstOil = cleaned.find((i) => i.category === 'oil');

  const battery_tracking = firstBat
    ? {
        status: firstBat.action || 'INSPECTED',
        voltage: firstBat.voltage || '',
        brand: firstBat.brand || '',
        expiry: firstBat.expiry || ''
      }
    : { status: 'NOT_SERVICED', voltage: '', brand: '', expiry: '' };

  const brake_pads_tracking = firstBrk
    ? {
        status: firstBrk.action || 'INSPECTED',
        thickness: firstBrk.thickness || '',
        axle: firstBrk.axle || 'FRONT_REAR'
      }
    : { status: 'NOT_SERVICED', thickness: '', axle: 'FRONT_REAR' };

  const oil_service_tracking = firstOil
    ? {
        status: firstOil.action || 'CHANGED_SYNTHETIC',
        grade: firstOil.grade || '',
        filter_replaced: firstOil.filter_replaced !== false,
        next_due: firstOil.next_due || ''
      }
    : { status: 'NOT_SERVICED', grade: '', filter_replaced: true, next_due: '' };

  return {
    service_items: cleaned,
    battery_tracking,
    brake_pads_tracking,
    oil_service_tracking,
    oilNextDue: firstOil?.next_due || ''
  };
}

/**
 * Formats a single service item into a compact badge object for table rendering.
 */
export function formatServiceItemBadge(item) {
  const cat = CATEGORY_MAP[item?.category] || CATEGORY_MAP.custom;
  const actionText = getServiceActionLabel(item?.category, item?.action);
  let detail;

  if (item?.category === 'battery') {
    detail = item.voltage || item.brand || actionText;
  } else if (item?.category === 'brakes') {
    detail = item.thickness || actionText;
  } else if (item?.category === 'oil') {
    detail = item.grade || actionText;
  } else {
    const parts = [actionText, item?.spec].filter(Boolean);
    detail = parts.join(' — ');
  }

  const titleName = item?.name || cat.label;
  return {
    label: detail ? `${titleName}: ${detail}` : titleName,
    tint: cat.tint
  };
}

/**
 * Summarizes service items into a readable text suffix for description fallback
 * (e.g., if a remote database has not yet applied the jsonb column migration).
 */
export function formatServiceItemsSummary(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const lines = items.map((item) => {
    const badge = formatServiceItemBadge(item);
    const extras = [item.next_due ? `Next: ${item.next_due}` : '', item.notes || ''].filter(Boolean);
    return extras.length > 0 ? `${badge.label} (${extras.join('; ')})` : badge.label;
  });
  return `Serviced items: ${lines.join(' | ')}`;
}
