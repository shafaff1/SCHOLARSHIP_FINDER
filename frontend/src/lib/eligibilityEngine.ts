import type {
  CriteriaItem,
  EligibilityEvaluation,
  EligibilityStatus,
  MissingInfoItem,
  RequiredDocStatus,
  Scholarship,
  StudentProfile,
  VaultDocument,
} from '../types';

export interface ScholarshipCriterionRule {
  id: string;
  label: string;
  field: keyof StudentProfile | string;
  op: 'eq' | 'gte' | 'lte' | 'in' | 'non_empty';
  value: string | number | boolean | string[];
  weight?: number;
  required?: boolean;
}

export interface RawScholarshipRecord {
  id: string;
  name: string;
  provider: string;
  scheme_category: string;
  state_scope: string;
  portal_name: string;
  official_url: string;
  submission_mode: string;
  degree_levels: string[];
  courses: string[];
  fields: string[];
  award_amount: number;
  award_display: string;
  deadline: string;
  verified_source: boolean;
  source_domain: string;
  renewal_rule: string;
  description: string;
  criteria: ScholarshipCriterionRule[];
  required_docs: string[];
  featured: boolean;
}

export function formatInrAmount(amount: number): string {
  const n = Math.round(amount);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n));
  if (digits.length <= 3) return `${sign}₹${digits}`;
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) groups.unshift(rest);
  return `${sign}₹${groups.join(',')},${last3}`;
}

function formatExpected(val: unknown, field: string): string {
  if (Array.isArray(val)) return val.map(String).join(', ');
  if (field === 'family_income_inr' && typeof val === 'number') return formatInrAmount(val);
  if ((field === 'marks_10th' || field === 'marks_12th') && typeof val === 'number') {
    return `${val}%`;
  }
  return String(val);
}

function formatActual(val: unknown, field: string): string {
  if (val === null || val === undefined || String(val).trim() === '') return 'Not provided';
  if (field === 'family_income_inr') {
    const num = Number(val);
    return Number.isFinite(num) ? formatInrAmount(num) : String(val);
  }
  if (field === 'marks_10th' || field === 'marks_12th') return `${val}%`;
  return String(val);
}

export function computeDaysUntilDeadline(deadline: string): number {
  if (!deadline) return 0;
  const parsed = new Date(`${deadline.slice(0, 10)}T23:59:59Z`);
  if (Number.isNaN(parsed.getTime())) return 0;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dlUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return Math.floor((dlUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function computeOnboardingCompleted(profile: Partial<StudentProfile>): boolean {
  const requiredStrings = [profile.state, profile.college, profile.degree_level, profile.course];
  const hasStrings = requiredStrings.every((v) => typeof v === 'string' && v.trim() !== '');
  const hasIncome =
    profile.family_income_inr !== null &&
    profile.family_income_inr !== undefined &&
    !Number.isNaN(Number(profile.family_income_inr));
  const hasAcademicMarks =
    (profile.marks_12th !== null &&
      profile.marks_12th !== undefined &&
      !Number.isNaN(Number(profile.marks_12th))) ||
    (['Class 10 / SSLC', 'Diploma', 'ITI'].includes(profile.degree_level || '') &&
      profile.marks_10th !== null &&
      profile.marks_10th !== undefined &&
      !Number.isNaN(Number(profile.marks_10th)));

  return hasStrings && hasIncome && hasAcademicMarks;
}

const FIELD_LABELS: Record<string, string> = {
  nationality: 'Nationality',
  state: 'Indian State (Domicile)',
  district: 'District',
  college: 'College / Institution',
  institution_type: 'Institution Type',
  institution_recognition: 'Institution Recognition',
  degree_level: 'Degree Level',
  course: 'Course',
  branch: 'Branch / Stream',
  academic_year: 'Academic Year',
  marks_10th: '10th / SSLC Marks (%)',
  marks_12th: '12th / HSC Marks (%)',
  cgpa: 'Current CGPA',
  family_income_inr: 'Annual Family Income (₹ INR)',
  community_category: 'Community / Category',
  gender: 'Gender',
  disability_status: 'Disability Status',
  first_graduate: 'First-Generation Graduate Status',
  special_category: 'Special Welfare Category',
};

export function evaluateScholarship(
  scholarship: RawScholarshipRecord,
  profile: StudentProfile,
  documents: VaultDocument[]
): EligibilityEvaluation {
  const eligibleCriteria: CriteriaItem[] = [];
  const failedCriteria: CriteriaItem[] = [];
  const unknownCriteria: CriteriaItem[] = [];
  const missingInfo: MissingInfoItem[] = [];
  const seenMissingFields = new Set<string>();

  let totalWeight = 0;
  let earnedWeight = 0;
  let requiredFailed = false;

  const daysLeft = computeDaysUntilDeadline(scholarship.deadline);
  const rules: ScholarshipCriterionRule[] = [...(scholarship.criteria || [])];

  // Ensure Indian nationality and degree-level applicability are always validated honestly,
  // even if a seeded rule set omitted them.
  const checkedFields = new Set(rules.map((r) => String(r.field)));
  if (!checkedFields.has('nationality')) {
    rules.unshift({
      id: 'implicit-nationality',
      label: 'Indian Nationality',
      field: 'nationality',
      op: 'eq',
      value: 'Indian',
      weight: 15,
      required: true,
    });
  }
  if (
    scholarship.degree_levels.length > 0 &&
    !checkedFields.has('degree_level') &&
    !checkedFields.has('course')
  ) {
    rules.push({
      id: 'implicit-degree',
      label: `Eligible Degree Level (${scholarship.degree_levels.join(' / ')})`,
      field: 'degree_level',
      op: 'in',
      value: scholarship.degree_levels,
      weight: 15,
      required: true,
    });
  }

  for (const rule of rules) {
    const weight = Number(rule.weight ?? 20);
    totalWeight += weight;
    const field = String(rule.field);
    const required = rule.required !== false;
    const actualVal = (profile as unknown as Record<string, unknown>)[field];

    const isBlank =
      actualVal === null ||
      actualVal === undefined ||
      (typeof actualVal === 'string' && actualVal.trim() === '') ||
      (typeof actualVal === 'number' && Number.isNaN(actualVal));

    if (isBlank) {
      unknownCriteria.push({
        id: rule.id,
        label: rule.label,
        field,
        expected: formatExpected(rule.value, field),
        actual: 'Not provided',
        detail: `Profile field '${FIELD_LABELS[field] || field.replace(/_/g, ' ')}' is missing; eligibility is never assumed.`,
      });
      if (!seenMissingFields.has(field)) {
        seenMissingFields.add(field);
        missingInfo.push({
          field,
          label: FIELD_LABELS[field] || field.replace(/_/g, ' '),
          reason: `Required to verify '${rule.label}' without guessing.`,
        });
      }
      continue;
    }

    let passed = false;
    let detail = '';

    if (rule.op === 'eq') {
      passed = String(actualVal).trim().toLowerCase() === String(rule.value).trim().toLowerCase();
      detail = passed
        ? `Matches required value (${formatExpected(rule.value, field)}).`
        : `Requires ${formatExpected(rule.value, field)}; profile lists ${formatActual(actualVal, field)}.`;
    } else if (rule.op === 'gte') {
      const num = Number(actualVal);
      const target = Number(rule.value);
      if (Number.isFinite(num) && Number.isFinite(target)) {
        passed = num >= target;
        detail = passed
          ? `Your ${formatActual(num, field)} meets the minimum ${formatExpected(target, field)}.`
          : `Your ${formatActual(num, field)} is below the required ${formatExpected(target, field)}.`;
      } else {
        passed = false;
        detail = 'Invalid numeric profile value.';
      }
    } else if (rule.op === 'lte') {
      const num = Number(actualVal);
      const target = Number(rule.value);
      if (Number.isFinite(num) && Number.isFinite(target)) {
        passed = num <= target;
        detail = passed
          ? `Your ${formatActual(num, field)} is within the ${formatExpected(target, field)} ceiling.`
          : `Your ${formatActual(num, field)} exceeds the ${formatExpected(target, field)} limit.`;
      } else {
        passed = false;
        detail = 'Invalid numeric profile value.';
      }
    } else if (rule.op === 'in') {
      const expectedArr = Array.isArray(rule.value) ? rule.value : [String(rule.value)];
      const allowed = expectedArr.map((v) => String(v).trim().toLowerCase());
      passed = allowed.includes(String(actualVal).trim().toLowerCase());
      detail = passed
        ? `Profile value '${formatActual(actualVal, field)}' is eligible.`
        : `Scheme covers ${expectedArr.join(', ')}; profile lists '${String(actualVal)}'.`;
    } else if (rule.op === 'non_empty') {
      const normalized = String(actualVal).trim().toLowerCase();
      passed = Boolean(normalized) && !['none', 'n/a', 'na', 'no'].includes(normalized);
      detail = passed
        ? 'Confirmed in student profile.'
        : 'Not applicable or not declared under qualifying special category.';
    }

    const entry: CriteriaItem = {
      id: rule.id,
      label: rule.label,
      field,
      expected: formatExpected(rule.value, field),
      actual: formatActual(actualVal, field),
      detail,
    };

    if (passed) {
      eligibleCriteria.push(entry);
      earnedWeight += weight;
    } else {
      failedCriteria.push(entry);
      if (required) requiredFailed = true;
    }
  }

  // Document Vault readiness check
  const docsByCategory = new Map<string, VaultDocument[]>();
  for (const doc of documents) {
    const existing = docsByCategory.get(doc.category) || [];
    existing.push(doc);
    docsByCategory.set(doc.category, existing);
  }

  const requiredDocsStatus: RequiredDocStatus[] = [];
  let readyDocs = 0;
  let hasMissingOrPendingDocs = false;

  for (const reqCat of scholarship.required_docs || []) {
    const matched = docsByCategory.get(reqCat) || [];
    if (matched.length === 0) {
      hasMissingOrPendingDocs = true;
      requiredDocsStatus.push({
        category: reqCat,
        status: 'Missing',
        document_title: null,
        detail: 'Upload this Indian scheme certificate in Document Vault.',
      });
    } else {
      const chosen = matched.find((d) => d.verification_state === 'Verified') || matched[0];
      const state = chosen.verification_state;
      if (state === 'Verified') {
        readyDocs += 1;
      } else if (state === 'Pending Review') {
        readyDocs += 0.5;
        hasMissingOrPendingDocs = true;
      } else {
        hasMissingOrPendingDocs = true;
      }
      requiredDocsStatus.push({
        category: reqCat,
        status: state,
        document_title: chosen.title,
        document_id: chosen.id,
        expiry_date: chosen.expiry_date,
        detail: chosen.notes || `Linked ${chosen.file_name}`,
      });
    }
  }

  const totalReqDocs = (scholarship.required_docs || []).length;
  const docRatio = totalReqDocs > 0 ? readyDocs / totalReqDocs : 1;
  let rawScore = Math.round((earnedWeight / Math.max(totalWeight, 1)) * 100);
  if (requiredFailed) {
    rawScore = Math.min(rawScore, 45);
  }

  let eligibilityStatus: EligibilityStatus;
  if (daysLeft < 0) {
    eligibilityStatus = 'Expired';
  } else if (!scholarship.verified_source) {
    eligibilityStatus = 'Not verified';
  } else if (requiredFailed) {
    eligibilityStatus = 'Not eligible';
  } else if (unknownCriteria.length > 0) {
    eligibilityStatus = 'More information required';
  } else if (failedCriteria.length > 0 || hasMissingOrPendingDocs) {
    eligibilityStatus = 'Potentially eligible';
  } else {
    eligibilityStatus = 'Eligible';
  }

  const docReadinessPct = Math.round(docRatio * 100);
  let explanation = '';
  if (eligibilityStatus === 'Expired') {
    explanation = `This scholarship cycle closed on ${scholarship.deadline} (${Math.abs(daysLeft)} day(s) ago) and is marked Expired. Check ${scholarship.portal_name} for the next cycle.`;
  } else if (eligibilityStatus === 'Not verified') {
    explanation = `Source unverified. ${scholarship.name} lacks a verified government, university, or registered foundation portal. Verify directly with your college scholarship cell before sharing personal documents.`;
  } else if (eligibilityStatus === 'Not eligible') {
    const blocker = failedCriteria[0]?.detail || 'Mandatory Indian scholarship criteria not met.';
    explanation = `Not eligible under your current profile (${rawScore}% criteria fit). Blocking rule: ${blocker}`;
  } else if (eligibilityStatus === 'More information required') {
    const missingLabels = unknownCriteria.map((c) => c.label).join(', ');
    explanation = `More information required (${rawScore}% verified so far). ScholarFind AI never assumes eligibility when criteria are incomplete: ${missingLabels}.`;
  } else if (eligibilityStatus === 'Potentially eligible') {
    explanation = `Potentially eligible (${rawScore}% criteria verified). Required academic, domicile, and income checks pass for ${profile.full_name || 'your profile'}, with ${docReadinessPct}% of required Document Vault certificates verified. Upload/verify pending certificates before submitting on ${scholarship.portal_name}.`;
  } else {
    const incomeTxt =
      profile.family_income_inr !== null ? formatInrAmount(profile.family_income_inr) : 'verified income';
    explanation = `Eligible (${rawScore}% match). Your ${profile.state || 'Indian'} domicile, ${profile.course || profile.degree_level} track, and ${incomeTxt} annual family income pass all criteria with 100% certificate readiness. Proceed to manual filing on ${scholarship.portal_name}.`;
  }

  return {
    scholarship_id: scholarship.id,
    match_percentage: rawScore,
    eligibility_status: eligibilityStatus,
    days_until_deadline: daysLeft,
    doc_readiness_percentage: docReadinessPct,
    eligible_criteria: eligibleCriteria,
    failed_criteria: failedCriteria,
    unknown_criteria: unknownCriteria,
    missing_info: missingInfo,
    required_docs_status: requiredDocsStatus,
    ai_explanation: explanation,
  };
}

export function enrichScholarship(
  raw: RawScholarshipRecord,
  profile: StudentProfile,
  documents: VaultDocument[],
  saved: boolean,
  applicationStatus: string | null
): Scholarship {
  const ev = evaluateScholarship(raw, profile, documents);
  return {
    id: raw.id,
    name: raw.name,
    provider: raw.provider,
    scheme_category: raw.scheme_category,
    state_scope: raw.state_scope,
    portal_name: raw.portal_name,
    official_url: raw.official_url,
    submission_mode: raw.submission_mode,
    degree_levels: raw.degree_levels,
    courses: raw.courses,
    fields: raw.fields,
    award_amount: raw.award_amount,
    award_display: raw.award_display,
    deadline: raw.deadline,
    verified_source: raw.verified_source,
    source_domain: raw.source_domain,
    renewal_rule: raw.renewal_rule,
    description: raw.description,
    required_docs: raw.required_docs,
    saved,
    featured: raw.featured,
    match_percentage: ev.match_percentage,
    eligibility_status: ev.eligibility_status,
    days_until_deadline: ev.days_until_deadline,
    doc_readiness_percentage: ev.doc_readiness_percentage,
    application_status: applicationStatus,
  };
}
