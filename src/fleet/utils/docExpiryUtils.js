/**
 * docExpiryUtils.js
 * Saudi Document Expiry, MHRSD Penalty Estimator & GRO Ticket Utilities
 * Fully normalized for Dual-Calendar (Hijri / Umm al-Qura & Gregorian) and AST (UTC+3) timezones.
 */

// Normalizes Arabic-Indic numerals (٠-٩) to standard ASCII digits (0-9)
export function normalizeDigits(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

/**
 * Converts a Hijri (Islamic / Umm al-Qura) calendar date to a Gregorian Date.
 * Uses the standard astronomical Kuwaiti / Umm al-Qura algorithm for exact civil alignment.
 */
export function hijriToGregorian(hy, hm, hd) {
  const jd = Math.floor((11 * hy + 3) / 30) + 354 * hy + 30 * hm - Math.floor((hm - 1) / 2) + hd + 1948440 - 385;
  let l = jd + 68569;
  const n = Math.floor((4 * l) / 146097);
  l = l - Math.floor((146097 * n + 3) / 4);
  const i = Math.floor((4000 * (l + 1)) / 1461001);
  l = l - Math.floor((1461 * i) / 4) + 31;
  const j = Math.floor((80 * l) / 2447);
  const d = l - Math.floor((2447 * j) / 80);
  l = Math.floor(j / 11);
  const m = j + 2 - 12 * l;
  const y = 100 * (n - 49) + i + l;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

/**
 * Robust date parser for Saudi statutory records (Istimara, Iqama, Fahas, Insurance).
 * Correctly interprets:
 * 1. Hijri dates: YYYY-MM-DD or YYYY/MM/DD (years 1300-1600, common from Tamm / Absher APIs)
 * 2. Day-first dates: DD/MM/YYYY or DD-MM-YYYY (the standard Saudi/UK civil format)
 * 3. ISO dates: YYYY-MM-DD or YYYY/MM/DD without destructive UTC/AST midnight shifts
 * 4. Arabic-Indic digits
 */
export function parseSaudiDate(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime()) ? null : dateInput;
  }
  
  const raw = normalizeDigits(String(dateInput).trim());
  if (!raw) return null;

  // 1. Check for Hijri ISO pattern: YYYY-MM-DD or YYYY/MM/DD (1300 <= year <= 1600)
  const hijriIso = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})/.exec(raw);
  if (hijriIso) {
    const y = parseInt(hijriIso[1], 10);
    const m = parseInt(hijriIso[2], 10);
    const d = parseInt(hijriIso[3], 10);
    if (y >= 1300 && y <= 1600 && m >= 1 && m <= 12 && d >= 1 && d <= 30) {
      return hijriToGregorian(y, m, d);
    }
  }

  // 2. Check for Day-First format: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})/.exec(raw);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    const y = parseInt(dmyMatch[3], 10);
    if (y >= 1300 && y <= 1600 && m >= 1 && m <= 12 && d >= 1 && d <= 30) {
      return hijriToGregorian(y, m, d);
    }
    if (y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    }
  }

  // 3. Check for standard Gregorian YYYY-MM-DD (read as pure calendar date without timezone shift)
  const ymdMatch = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})/.exec(raw);
  if (ymdMatch) {
    const y = parseInt(ymdMatch[1], 10);
    const m = parseInt(ymdMatch[2], 10);
    const d = parseInt(ymdMatch[3], 10);
    if (y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    }
  }

  // 4. Fallback to standard JS Date parsing
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function getDaysRemaining(expiryDateStr) {
  if (!expiryDateStr) return null;
  const expiry = parseSaudiDate(expiryDateStr);
  if (!expiry) return null;

  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const expiryUtc = Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth(), expiry.getUTCDate());

  const diffTime = expiryUtc - todayUtc;
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

export function getDocExpiryStatus(expiryDateStr, docType = 'IQAMA', forcedStatus = null) {
  // If an external verified sync (e.g. Tamm API / Absher) explicitly flagged status as valid
  if (forcedStatus && (String(forcedStatus).toUpperCase() === 'VALID' || String(forcedStatus).toUpperCase() === 'ACTIVE')) {
    const computedDays = getDaysRemaining(expiryDateStr);
    if (computedDays === null || computedDays >= 0) {
      const days = computedDays != null ? computedDays : 365;
      return {
        status: 'HEALTHY',
        label: `VALID (${days}d left)`,
        days,
        color: '#10b981',
        bg: 'rgba(16, 185, 129, 0.1)',
        border: 'rgba(16, 185, 129, 0.3)',
        penaltySar: 0
      };
    }
  }

  const days = getDaysRemaining(expiryDateStr);
  
  if (days === null || isNaN(days)) {
    return {
      status: 'UNSET',
      label: 'Not Set',
      days: null,
      color: '#6b7280',
      bg: 'rgba(107, 114, 128, 0.1)',
      border: 'rgba(107, 114, 128, 0.2)',
      penaltySar: 0
    };
  }

  // Expired: strictly past the expiration date (< 0 days)
  if (days < 0) {
    // Iqama late renewal fine = 500 SAR (1st violation) / 1000 SAR (subsequent)
    const penaltySar = docType === 'IQAMA' ? 500 : 0;
    return {
      status: 'EXPIRED',
      label: `EXPIRED (${Math.abs(days)}d ago)`,
      days,
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.1)',
      border: 'rgba(239, 68, 68, 0.3)',
      penaltySar
    };
  }

  // Expires today: still legally valid until 23:59:59 AST, flagged as Critical
  if (days === 0) {
    return {
      status: 'CRITICAL',
      label: 'EXPIRES TODAY',
      days: 0,
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.1)',
      border: 'rgba(239, 68, 68, 0.3)',
      penaltySar: 0
    };
  }

  if (days <= 30) {
    return {
      status: 'CRITICAL',
      label: `CRITICAL (${days}d left)`,
      days,
      color: '#f97316',
      bg: 'rgba(249, 115, 22, 0.1)',
      border: 'rgba(249, 115, 22, 0.3)',
      penaltySar: 0
    };
  }

  if (days <= 60) {
    return {
      status: 'WARNING',
      label: `WARNING (${days}d left)`,
      days,
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.1)',
      border: 'rgba(245, 158, 11, 0.3)',
      penaltySar: 0
    };
  }

  if (days <= 90) {
    return {
      status: 'UPCOMING',
      label: `UPCOMING (${days}d left)`,
      days,
      color: '#3b82f6',
      bg: 'rgba(59, 130, 246, 0.1)',
      border: 'rgba(59, 130, 246, 0.3)',
      penaltySar: 0
    };
  }

  return {
    status: 'HEALTHY',
    label: `VALID (${days}d left)`,
    days,
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.3)',
    penaltySar: 0
  };
}

export function getSampleExpiryDate(user, docType) {
  if (!user) return null;
  if (docType === 'IQAMA') return user.iqama_expiry || user.national_id_expiry || null;
  if (docType === 'PASSPORT') return user.passport_expiry || null;
  if (docType === 'INSURANCE') return user.insurance_expiry || null;
  if (docType === 'CONTRACT') return user.contract_end_date || user.contract_expiry || null;
  if (docType === 'SCE') return user.sce_expiry || null;
  if (docType === 'LICENSE') return user.driving_license_expiry || null;
  return null;
}

export function getEmployeeDocSummary(user) {
  if (!user) return { worstStatus: 'UNSET', highestPenalty: 0, docs: [] };

  const isSaudi = (user.nationality || 'EXPAT').toUpperCase() === 'SAUDI';
  const docs = [
    { type: 'IQAMA', name: isSaudi ? 'National ID' : 'Iqama / Muqeem', date: user.iqama_expiry || user.national_id_expiry || null, idVal: user.iqama_id || user.national_id },
    { type: 'PASSPORT', name: 'Passport', date: user.passport_expiry || null, idVal: user.passport_no },
    { type: 'INSURANCE', name: 'Medical Insurance (CCHI)', date: user.insurance_expiry || null, idVal: user.insurance_policy_no || user.insurance_no },
    { type: 'SCE', name: 'SCE Accreditation', date: user.sce_expiry || null, idVal: user.sce_number },
    { type: 'CONTRACT', name: 'Qiwa Contract', date: user.contract_end_date || user.contract_expiry || null, idVal: user.contract_type },
    { type: 'LICENSE', name: 'Driving / Operator License', date: user.driving_license_expiry || null, idVal: user.driving_license_no }
  ];

  let worstLevel = 0; // 0: UNSET/HEALTHY, 1: UPCOMING, 2: WARNING, 3: CRITICAL, 4: EXPIRED
  const levelMap = { UNSET: 0, HEALTHY: 0, UPCOMING: 1, WARNING: 2, CRITICAL: 3, EXPIRED: 4 };
  let highestPenalty = 0;
  let worstDoc = null;

  const evaluatedDocs = docs.map(d => {
    const evalRes = getDocExpiryStatus(d.date, d.type);
    const lvl = levelMap[evalRes.status] || 0;
    if (lvl > worstLevel) {
      worstLevel = lvl;
      worstDoc = { ...d, eval: evalRes };
    }
    highestPenalty += evalRes.penaltySar;
    return { ...d, eval: evalRes };
  });

  const worstStatusNames = ['HEALTHY', 'UPCOMING', 'WARNING', 'CRITICAL', 'EXPIRED'];
  return {
    worstStatus: worstLevel > 0 ? worstStatusNames[worstLevel] : (evaluatedDocs.some(d => d.date) ? 'HEALTHY' : 'UNSET'),
    worstDoc,
    highestPenalty,
    docs: evaluatedDocs
  };
}

export function getCompanyDocAlertMetrics(allUsers = []) {
  const active = allUsers.filter(u => u.status !== 'INACTIVE');
  let expiredCount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  let upcomingCount = 0;
  let healthyCount = 0;
  let totalPenaltyRiskSar = 0;

  active.forEach(u => {
    const summary = getEmployeeDocSummary(u);
    totalPenaltyRiskSar += summary.highestPenalty;
    if (summary.worstStatus === 'EXPIRED') expiredCount++;
    else if (summary.worstStatus === 'CRITICAL') criticalCount++;
    else if (summary.worstStatus === 'WARNING') warningCount++;
    else if (summary.worstStatus === 'UPCOMING') upcomingCount++;
    else healthyCount++;
  });

  return {
    totalEmployees: active.length,
    expiredCount,
    criticalCount,
    warningCount,
    upcomingCount,
    healthyCount,
    totalPenaltyRiskSar
  };
}

export function generateGroTicket(user, docType = 'IQAMA') {
  if (!user) return '';
  const nowStr = new Date().toISOString().split('T')[0];
  const isSaudi = (user.nationality || 'EXPAT').toUpperCase() === 'SAUDI';
  const effectiveDocType = docType === 'IQAMA' ? (isSaudi ? 'NATIONAL ID' : 'IQAMA / MUQEEM') : docType;
  const docNum = isSaudi 
    ? (user.national_id || user.national_id_number || user.id_number || 'Pending Registration')
    : (user.iqama_number || user.iqama_id || user.passport_no || 'Pending Registration');
  const expDate = isSaudi
    ? (user.national_id_expiry || user.id_expiry || user.iqama_expiry || null)
    : (user.iqama_expiry || user.passport_expiry || null);

  return `
=====================================================
  SSC ERP - ABSHER / MUQEEM GRO RENEWAL DISPATCH
=====================================================
DISPATCH DATE : ${nowStr}
PRIORITY      : URGENT RENEWAL TASK
SERVICE TYPE  : ${docType === 'IQAMA' ? (isSaudi ? 'NATIONAL ID RENEWAL' : 'IQAMA / MUQEEM RENEWAL') : `${docType} RENEWAL`}

--- EMPLOYEE IDENTIFICATION ---
NAME          : ${user.name}
EMAIL         : ${user.email}
NATIONALITY   : ${user.nationality || 'EXPAT'}
DESIGNATION   : ${user.designation || 'Staff'}
DEPARTMENT    : ${user.department || 'Operations'}

--- DOCUMENT DETAILS ---
DOCUMENT TYPE : ${effectiveDocType}
DOCUMENT NO   : ${docNum}
EXPIRY DATE   : ${expDate || 'Not Registered'}
STATUS        : ${getDocExpiryStatus(expDate, docType).label}

--- GRO ACTION REQUIRED ---
1. Login to official ${isSaudi ? 'Absher / Najiz' : 'Muqeem / Absher Business'} Portal.
2. Verify Medical Insurance validity on CCHI system.
3. Process renewal fee transfer via SAMA/SADAD.
4. Update renewed expiration date in SSC ERP.
=====================================================
`.trim();
}

/**
 * Usage/date-triggered maintenance-due status — mirrors getDocExpiryStatus's shape/severity
 * bucketing so it can sit in the same combined alert feed as document expiry. "Due" fires on
 * whichever of hours or the calendar date comes first, since Fleet vehicles often lack a
 * reliable hour meter and Assets often lack a fixed service calendar.
 */
export function getMaintenanceDueStatus(eq) {
  if (!eq) return { status: 'UNSET', label: 'Not Set', days: null, hoursRemaining: null, color: '#6b7280', bg: 'rgba(107, 114, 128, 0.1)', border: 'rgba(107, 114, 128, 0.2)' };

  const currentH = parseFloat(eq.current_hours) || 0;
  const lastServH = parseFloat(eq.last_service_hours) || 0;
  const intervalH = parseFloat(eq.service_interval) || 250;
  const nextServH = lastServH + intervalH;
  const hoursRemaining = Math.max(0, nextServH - currentH);
  const isOverdueHours = currentH >= nextServH;

  const dateDays = eq.next_service ? getDaysRemaining(eq.next_service) : null;
  const isOverdueDate = dateDays !== null && dateDays <= 0;

  if (isOverdueHours || isOverdueDate) {
    return {
      status: 'EXPIRED',
      label: isOverdueHours ? `OVERDUE (${Math.round(currentH - nextServH)}h past due)` : `OVERDUE (${Math.abs(dateDays)}d past due)`,
      days: dateDays,
      hoursRemaining: 0,
      triggerReason: isOverdueHours ? 'hours' : 'date',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.1)',
      border: 'rgba(239, 68, 68, 0.3)'
    };
  }

  const isDueSoonHours = hoursRemaining <= 50;
  const isDueSoonDate = dateDays !== null && dateDays <= 14;
  if (isDueSoonHours || isDueSoonDate) {
    return {
      status: 'CRITICAL',
      label: isDueSoonHours ? `DUE SOON (${Math.round(hoursRemaining)}h left)` : `DUE SOON (${dateDays}d left)`,
      days: dateDays,
      hoursRemaining,
      triggerReason: isDueSoonHours ? 'hours' : 'date',
      color: '#f97316',
      bg: 'rgba(249, 115, 22, 0.1)',
      border: 'rgba(249, 115, 22, 0.3)'
    };
  }

  return {
    status: 'HEALTHY',
    label: `OK (${Math.round(hoursRemaining)}h left)`,
    days: dateDays,
    hoursRemaining,
    triggerReason: null,
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.1)',
    border: 'rgba(16, 185, 129, 0.3)'
  };
}

/**
 * Unified Alerts feed — combines statutory document expiry with usage/date maintenance-due
 * into one flat, severity-sorted list per asset instead of two separately-computed tabs.
 */
export function getEquipmentAlertFeed(equipmentList = []) {
  const levelMap = { UNSET: -1, HEALTHY: 0, UPCOMING: 1, WARNING: 2, CRITICAL: 3, EXPIRED: 4 };
  const alerts = [];

  equipmentList.forEach(eq => {
    const compSummary = getEquipmentDocSummary(eq);
    compSummary.docs.forEach(d => {
      if (levelMap[d.eval.status] >= 1) {
        alerts.push({
          equipmentId: eq.id,
          equipmentName: eq.name,
          assetTag: eq.asset_id,
          alertType: 'doc_expiry',
          docType: d.type,
          label: `${d.name}: ${d.eval.label}`,
          status: d.eval.status,
          severityLevel: levelMap[d.eval.status],
          color: d.eval.color,
          bg: d.eval.bg,
          border: d.eval.border
        });
      }
    });

    const maintStatus = getMaintenanceDueStatus(eq);
    if (maintStatus.status === 'EXPIRED' || maintStatus.status === 'CRITICAL') {
      alerts.push({
        equipmentId: eq.id,
        equipmentName: eq.name,
        assetTag: eq.asset_id,
        alertType: 'maintenance_due',
        triggerReason: maintStatus.triggerReason,
        label: `Maintenance ${maintStatus.status === 'EXPIRED' ? 'Overdue' : 'Due Soon'}: ${maintStatus.label}`,
        status: maintStatus.status,
        severityLevel: levelMap[maintStatus.status],
        color: maintStatus.color,
        bg: maintStatus.bg,
        border: maintStatus.border
      });
    }
  });

  return alerts.sort((a, b) => b.severityLevel - a.severityLevel);
}

/**
 * Equipment Statutory Compliance & Certification Helpers
 */
export function getEquipmentDocSummary(eq) {
  if (!eq) return { worstStatus: 'UNSET', docs: [] };

  const docs = [
    {
      type: 'ISTIMARA',
      name: 'Vehicle / Machinery Registration (Istimara)',
      date: eq.istimara_expiry || eq.registration_expiry || eq.istimara_expiry_date || eq.istimara_date || null,
      idVal: eq.plate_number || eq.chassis_number || eq.asset_id,
      forcedStatus: eq.istimara_status || eq.registration_status || null
    },
    {
      type: 'FAHAS',
      name: 'Periodic Inspection (MVPI / Fahas)',
      date: eq.fahas_expiry || eq.periodic_inspection_expiry || eq.fahas_date || null,
      idVal: eq.fahas_cert_no || 'Pending Inspection',
      forcedStatus: eq.fahas_status || null
    },
    {
      type: 'INSURANCE',
      name: 'Equipment / Commercial Insurance',
      date: eq.insurance_expiry || eq.policy_expiry || null,
      idVal: eq.insurance_policy_no || eq.insurance_company,
      forcedStatus: eq.insurance_status || null
    },
    {
      type: 'LOAD_TEST',
      name: '3rd-Party Safety & Load Test (Aramco / SABIC / TUV)',
      date: eq.load_test_expiry || eq.aramco_sticker_expiry || eq.tuv_cert_expiry || null,
      idVal: eq.load_test_cert_no || eq.safety_cert_no,
      forcedStatus: eq.load_test_status || null
    },
    {
      type: 'WARRANTY',
      name: 'Manufacturer Warranty',
      date: eq.warranty_expiry || null,
      idVal: eq.warranty_provider || eq.asset_id,
      forcedStatus: eq.warranty_status || null
    }
  ];

  let worstLevel = 0; // 0: UNSET/HEALTHY, 1: UPCOMING, 2: WARNING, 3: CRITICAL, 4: EXPIRED
  const levelMap = { UNSET: 0, HEALTHY: 0, UPCOMING: 1, WARNING: 2, CRITICAL: 3, EXPIRED: 4 };
  let worstDoc = null;

  const evaluatedDocs = docs.map(d => {
    const evalRes = getDocExpiryStatus(d.date, d.type, d.forcedStatus);
    const lvl = levelMap[evalRes.status] || 0;
    if (lvl > worstLevel) {
      worstLevel = lvl;
      worstDoc = { ...d, eval: evalRes };
    }
    return { ...d, eval: evalRes };
  });

  const worstStatusNames = ['HEALTHY', 'UPCOMING', 'WARNING', 'CRITICAL', 'EXPIRED'];
  return {
    worstStatus: worstLevel > 0 ? worstStatusNames[worstLevel] : (evaluatedDocs.some(d => d.date) ? 'HEALTHY' : 'UNSET'),
    worstDoc,
    docs: evaluatedDocs
  };
}

export function getEquipmentComplianceMetrics(equipmentList = []) {
  let expiredCount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  let upcomingCount = 0;
  let healthyCount = 0;

  equipmentList.forEach(eq => {
    const summary = getEquipmentDocSummary(eq);
    if (summary.worstStatus === 'EXPIRED') expiredCount++;
    else if (summary.worstStatus === 'CRITICAL') criticalCount++;
    else if (summary.worstStatus === 'WARNING') warningCount++;
    else if (summary.worstStatus === 'UPCOMING') upcomingCount++;
    else healthyCount++;
  });

  return {
    totalAssets: equipmentList.length,
    expiredCount,
    criticalCount,
    warningCount,
    upcomingCount,
    healthyCount
  };
}

export function generateEquipmentGroTicket(eq, docType = 'ISTIMARA') {
  if (!eq) return '';
  const nowStr = new Date().toISOString().split('T')[0];
  const summary = getEquipmentDocSummary(eq);
  const matchedDoc = summary.docs.find(d => d.type === docType) || summary.docs[0];
  const expDate = matchedDoc?.date || 'Not Registered';
  const statusLabel = getDocExpiryStatus(expDate, docType).label;

  const docTypeLabels = {
    ISTIMARA: 'VEHICLE / MACHINERY ISTIMARA REGISTRATION RENEWAL',
    FAHAS: 'PERIODIC TECHNICAL INSPECTION (MVPI / FAHAS) RENEWAL',
    INSURANCE: 'COMMERCIAL EQUIPMENT INSURANCE POLICY RENEWAL',
    LOAD_TEST: '3RD-PARTY SAFETY & LOAD TEST INSPECTION (ARAMCO / SABIC / TUV)'
  };

  const portalSteps = {
    ISTIMARA: '1. Login to Moroor / Absher Business / Tamm Portal.\n2. Ensure MVPI (Fahas) and Insurance are active.\n3. Pay registration renewal fee via SAMA SADAD.\n4. Print updated Istimara card.',
    FAHAS: '1. Book inspection slot at closest MVPI (Fahas) Center.\n2. Dispatch lowbed trailer / equipment to test bay.\n3. Clear technical brake/emissions/safety check.\n4. Upload new MVPI sticker certificate to ERP.',
    INSURANCE: '1. Contact corporate insurance broker (Tawuniya/Medgulf/Malath).\n2. Endorse equipment asset under comprehensive/third-party policy.\n3. Upload renewed policy certificate to ERP.',
    LOAD_TEST: '1. Coordinate with approved 3rd-party inspection body (TUV/SGS/Bureau Veritas).\n2. Conduct on-site load cell proof test & NDT boom inspection.\n3. Secure Aramco/SABIC safety certification sticker.'
  };

  return `
=====================================================
  SSC ERP - EQUIPMENT STATUTORY COMPLIANCE DISPATCH
=====================================================
DISPATCH DATE : ${nowStr}
PRIORITY      : URGENT COMPLIANCE / MOBILIZATION CLEARANCE
SERVICE TYPE  : ${docTypeLabels[docType] || `${docType} RENEWAL`}

--- ASSET SPECIFICATIONS ---
ASSET NAME    : ${eq.name}
ASSET TAG/ID  : ${eq.asset_id || eq.tag || 'N/A'}
CATEGORY      : ${eq.type || 'Heavy Machinery'}
OWNERSHIP     : ${eq.ownership || 'OWNED'}
SITE LOCATION : ${eq.location || 'Warehouse'}
PLATE/CHASSIS : ${eq.plate_number || eq.chassis_number || 'N/A'}

--- STATUTORY DOCUMENT DETAILS ---
DOCUMENT TYPE : ${matchedDoc?.name || docType}
DOCUMENT NO   : ${matchedDoc?.idVal || 'Pending Registration'}
EXPIRY DATE   : ${expDate}
STATUS        : ${statusLabel}

--- WORK ORDER INSTRUCTIONS ---
${portalSteps[docType] || '1. Coordinate renewal with authorized vendor/authority.\n2. Update expiration date in SSC ERP.'}
=====================================================
`.trim();
}

