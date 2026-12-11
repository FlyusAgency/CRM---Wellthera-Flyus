import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  limit,
  writeBatch,
  getDocs,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  Customer,
  Partner,
  ServiceBooking,
  Practitioner,
  ClinicProcedure,
} from '../types';
import { db, OperationType, handleFirestoreError } from './firebaseAuth';

export interface CloudClinicSettings {
  sheetId?: string;
  sheetUrl?: string;
  appsScriptUrl?: string;
  customInsurers?: string[];
  autoPushBookingsToSheet?: boolean;
}

export interface AuthorizedStaffRecord {
  email: string;
  role: 'admin' | 'staff';
  label: string;
}

export interface CloudSnapshotCallbacks {
  onBookings: (cloudBookings: ServiceBooking[]) => void;
  onCustomers: (cloudCustomers: Customer[]) => void;
  onPartners: (cloudPartners: Partner[]) => void;
  onPractitioners: (cloudPractitioners: Practitioner[]) => void;
  onProcedures: (cloudProcedures: ClinicProcedure[]) => void;
  onSettings: (settings: CloudClinicSettings | null) => void;
  onPermissionDenied?: (message: string) => void;
  onError?: (err: Error) => void;
}

const BOOTSTRAPPED_ADMIN_EMAILS = ['brunobiazzini@gmail.com', 'bruno@weflyus.com'];
const BOOTSTRAPPED_ADMIN_EMAIL = 'bruno@weflyus.com';

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return BOOTSTRAPPED_ADMIN_EMAILS.includes((email || '').trim().toLowerCase());
}

// Sanitize document ID to strictly satisfy ^[a-zA-Z0-9_\-]+$ (1..128 chars)
export function sanitizeDocId(rawId: string, prefix: string = 'doc'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `${prefix}-${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNonNegNum(val: unknown, maxVal: number = 1000000): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(maxVal, Math.round(num * 100) / 100);
}

function clampStringArray(arr: unknown, maxItems: number, maxItemLen: number = 200): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr) {
    if (out.length >= maxItems) break;
    const s = clampStr(item, maxItemLen);
    if (s) out.push(s);
  }
  return out;
}

function buildBookingPayload(booking: ServiceBooking, uid: string) {
  const safeId = sanitizeDocId(booking.id, 'b');
  const status =
    booking.status === 'Completed' ||
    booking.status === 'Upcoming' ||
    booking.status === 'Cancelled'
      ? booking.status
      : 'Completed';
  return {
    safeId,
    payload: {
      id: safeId,
      customerId: clampStr(booking.customerId || `c-${safeId}`, 128) || `c-${safeId}`,
      customerName: clampStr(booking.customerName || 'Unknown Patient', 160) || 'Unknown Patient',
      partnerId: clampStr(booking.partnerId || 'no-partner', 128),
      partnerName: clampStr(booking.partnerName || 'No partner', 160),
      serviceCategory:
        clampStr(booking.serviceCategory || 'Registered Massage Therapy', 100) ||
        'Registered Massage Therapy',
      serviceTitle:
        clampStr(booking.serviceTitle || booking.serviceCategory || 'Clinic Treatment', 200) ||
        'Clinic Treatment',
      bookingDate:
        clampStr(booking.bookingDate || new Date().toISOString().split('T')[0], 32) ||
        new Date().toISOString().split('T')[0],
      durationMinutes: clampNonNegNum(booking.durationMinutes || 60, 600),
      therapist: clampStr(booking.therapist || '', 160),
      priceCAD: clampNonNegNum(booking.priceCAD),
      insuranceBilledCAD: clampNonNegNum(booking.insuranceBilledCAD),
      patientPaidCAD: clampNonNegNum(booking.patientPaidCAD),
      status,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildCustomerPayload(customer: Customer, uid: string) {
  const safeId = sanitizeDocId(customer.id, 'c');
  const status =
    customer.status === 'Active' ||
    customer.status === 'At Risk' ||
    customer.status === 'Churned' ||
    customer.status === 'VIP' ||
    customer.status === 'Prospective'
      ? customer.status
      : 'Active';
  const payload: Record<string, any> = {
    id: safeId,
    name: clampStr(customer.name || 'Unknown Patient', 160) || 'Unknown Patient',
    email: clampStr(customer.email || '', 160),
    phone: clampStr(customer.phone || '', 64),
    partnerId: clampStr(customer.partnerId || 'no-partner', 128),
    partnerName: clampStr(customer.partnerName || 'No partner', 160),
    referralCode: clampStr(customer.referralCode || 'DIRECT', 64),
    firstVisitDate: clampStr(customer.firstVisitDate || '', 32),
    lastVisitDate: clampStr(customer.lastVisitDate || '', 32),
    totalVisits: Math.round(clampNonNegNum(customer.totalVisits)),
    totalSpendCAD: clampNonNegNum(customer.totalSpendCAD),
    preferredService: clampStr(customer.preferredService || 'Registered Massage Therapy', 200),
    insuranceProvider: clampStr(customer.insuranceProvider || 'None / Self-Pay', 120),
    status,
    recencyDays: Math.round(clampNonNegNum(customer.recencyDays)),
    recencyScore: Math.min(5, Math.round(clampNonNegNum(customer.recencyScore, 5))),
    frequencyScore: Math.min(5, Math.round(clampNonNegNum(customer.frequencyScore, 5))),
    monetaryScore: Math.min(5, Math.round(clampNonNegNum(customer.monetaryScore, 5))),
    rfmSegment: clampStr(customer.rfmSegment || 'Recent Customers', 64),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };
  if (customer.notes !== undefined) {
    payload.notes = clampStr(customer.notes, 1000);
  }
  return { safeId, payload };
}

function buildPartnerPayload(partner: Partner, uid: string) {
  const safeId = sanitizeDocId(partner.id, 'p');
  const status =
    partner.status === 'Active' || partner.status === 'Paused' || partner.status === 'Prospect'
      ? partner.status
      : 'Active';
  return {
    safeId,
    payload: {
      id: safeId,
      name: clampStr(partner.name || 'Unnamed Partner', 160) || 'Unnamed Partner',
      category: clampStr(partner.category || 'Clinic Referral Partner', 100),
      contactPerson: clampStr(partner.contactPerson || '', 160),
      email: clampStr(partner.email || '', 160),
      phone: clampStr(partner.phone || '', 64),
      commissionType: clampStr(partner.commissionType || 'Percentage', 64) || 'Percentage',
      commissionValue: clampNonNegNum(partner.commissionValue),
      referralCode: clampStr(partner.referralCode || '', 64),
      monthlyRetainerCAD: clampNonNegNum(partner.monthlyRetainerCAD),
      status,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildPractitionerPayload(practitioner: Practitioner, uid: string) {
  const safeId = sanitizeDocId(practitioner.id, 'pr');
  const status =
    practitioner.status === 'Active' ||
    practitioner.status === 'On Leave' ||
    practitioner.status === 'Inactive'
      ? practitioner.status
      : 'Active';
  return {
    safeId,
    payload: {
      id: safeId,
      name: clampStr(practitioner.name || 'Practitioner', 160) || 'Practitioner',
      title: clampStr(practitioner.title || 'Registered Massage Therapist', 160),
      discipline: clampStr(practitioner.discipline || 'Massage Therapy', 160),
      email: clampStr(practitioner.email || '', 160),
      phone: clampStr(practitioner.phone || '', 64),
      status,
      servicesOffered: clampStringArray(practitioner.servicesOffered, 60, 200),
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

function buildProcedurePayload(proc: ClinicProcedure, uid: string) {
  const safeId = sanitizeDocId(proc.id, 'proc');
  const status = proc.status === 'Inactive' ? 'Inactive' : 'Active';
  return {
    safeId,
    payload: {
      id: safeId,
      name: clampStr(proc.name || 'Treatment', 200) || 'Treatment',
      category:
        clampStr(proc.category || 'Registered Massage Therapy', 100) ||
        'Registered Massage Therapy',
      durationMinutes: clampNonNegNum(proc.durationMinutes || 60, 600),
      priceCAD: clampNonNegNum(proc.priceCAD),
      insuranceCovered: Boolean(proc.insuranceCovered),
      typicalInsuranceBillingCAD: clampNonNegNum(proc.typicalInsuranceBillingCAD),
      typicalCopayCAD: clampNonNegNum(proc.typicalCopayCAD),
      assignedPractitioners: clampStringArray(proc.assignedPractitioners, 40, 160),
      description: clampStr(proc.description || '', 1000),
      status,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    },
  };
}

// =========================================================================
// SINGLE-ITEM CLOUD WRITERS (Real-time sync in < 500ms)
// =========================================================================

export async function saveBookingToCloud(booking: ServiceBooking, uid: string): Promise<void> {
  const { safeId, payload } = buildBookingPayload(booking, uid);
  const path = `clinicBookings/${safeId}`;
  try {
    await setDoc(doc(db, 'clinicBookings', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCustomerToCloud(customer: Customer, uid: string): Promise<void> {
  const { safeId, payload } = buildCustomerPayload(customer, uid);
  const path = `clinicCustomers/${safeId}`;
  try {
    await setDoc(doc(db, 'clinicCustomers', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePartnerToCloud(partner: Partner, uid: string): Promise<void> {
  const { safeId, payload } = buildPartnerPayload(partner, uid);
  const path = `clinicPartners/${safeId}`;
  try {
    await setDoc(doc(db, 'clinicPartners', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePartnerFromCloud(partnerId: string): Promise<void> {
  const safeId = sanitizeDocId(partnerId, 'p');
  const path = `clinicPartners/${safeId}`;
  try {
    await deleteDoc(doc(db, 'clinicPartners', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePractitionerToCloud(
  practitioner: Practitioner,
  uid: string
): Promise<void> {
  const { safeId, payload } = buildPractitionerPayload(practitioner, uid);
  const path = `clinicPractitioners/${safeId}`;
  try {
    await setDoc(doc(db, 'clinicPractitioners', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePractitionerFromCloud(practitionerId: string): Promise<void> {
  const safeId = sanitizeDocId(practitionerId, 'pr');
  const path = `clinicPractitioners/${safeId}`;
  try {
    await deleteDoc(doc(db, 'clinicPractitioners', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProcedureToCloud(proc: ClinicProcedure, uid: string): Promise<void> {
  const { safeId, payload } = buildProcedurePayload(proc, uid);
  const path = `clinicProcedures/${safeId}`;
  try {
    await setDoc(doc(db, 'clinicProcedures', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProcedureFromCloud(procId: string): Promise<void> {
  const safeId = sanitizeDocId(procId, 'proc');
  const path = `clinicProcedures/${safeId}`;
  try {
    await deleteDoc(doc(db, 'clinicProcedures', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveClinicSettingsToCloud(
  settings: CloudClinicSettings,
  uid: string
): Promise<void> {
  const path = 'clinicSettings/main';
  const payload: Record<string, any> = {
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };
  if (settings.sheetId !== undefined) payload.sheetId = clampStr(settings.sheetId, 128);
  if (settings.sheetUrl !== undefined) payload.sheetUrl = clampStr(settings.sheetUrl, 500);
  if (settings.appsScriptUrl !== undefined) {
    payload.appsScriptUrl = clampStr(settings.appsScriptUrl, 500);
  }
  if (settings.customInsurers !== undefined) {
    payload.customInsurers = clampStringArray(settings.customInsurers, 60, 120);
  }
  if (settings.autoPushBookingsToSheet !== undefined) {
    payload.autoPushBookingsToSheet = Boolean(settings.autoPushBookingsToSheet);
  }

  try {
    await setDoc(doc(db, 'clinicSettings', 'main'), payload, { merge: false });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// REAL-TIME SUBSCRIPTIONS (Bounded queries for quota efficiency)
// =========================================================================

export function subscribeClinicCloudData(
  user: User,
  callbacks: CloudSnapshotCallbacks
): Unsubscribe {
  const unsubscribers: Unsubscribe[] = [];
  let permissionErrorHandled = false;

  const handleListenerError = (path: string, error: any) => {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.toLowerCase().includes('permission') ||
      msg.toLowerCase().includes('insufficient')
    ) {
      if (!permissionErrorHandled) {
        permissionErrorHandled = true;
        callbacks.onPermissionDenied?.(
          `Signed in as ${user.email || 'unknown'}, which is not yet authorized for clinic cloud sync. Ask the clinic admin (${BOOTSTRAPPED_ADMIN_EMAIL}) to add this email in "Manage Staff Access".`
        );
      }
      return;
    }
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped: any) {
      callbacks.onError?.(wrapped);
    }
  };

  // 1. Live Clinic Bookings delta (up to 500 latest/modified bookings)
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'clinicBookings'), limit(500)),
      (snap) => {
        const list: ServiceBooking[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: v.id || d.id,
            customerId: v.customerId || '',
            customerName: v.customerName || '',
            partnerId: v.partnerId || 'no-partner',
            partnerName: v.partnerName || 'No partner',
            serviceCategory: v.serviceCategory || 'Registered Massage Therapy',
            serviceTitle: v.serviceTitle || '',
            bookingDate: v.bookingDate || '',
            durationMinutes: Number(v.durationMinutes) || 60,
            therapist: v.therapist || '',
            priceCAD: Number(v.priceCAD) || 0,
            insuranceBilledCAD: Number(v.insuranceBilledCAD) || 0,
            patientPaidCAD: Number(v.patientPaidCAD) || 0,
            status: v.status || 'Completed',
          };
        });
        callbacks.onBookings(list);
      },
      (err) => handleListenerError('clinicBookings', err)
    )
  );

  // 2. Live Clinic Customers delta (up to 500 new/updated patients)
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'clinicCustomers'), limit(500)),
      (snap) => {
        const list: Customer[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: v.id || d.id,
            name: v.name || '',
            email: v.email || '',
            phone: v.phone || '',
            partnerId: v.partnerId || 'no-partner',
            partnerName: v.partnerName || 'No partner',
            referralCode: v.referralCode || 'DIRECT',
            firstVisitDate: v.firstVisitDate || '',
            lastVisitDate: v.lastVisitDate || '',
            totalVisits: Number(v.totalVisits) || 0,
            totalSpendCAD: Number(v.totalSpendCAD) || 0,
            preferredService: v.preferredService || 'Registered Massage Therapy',
            insuranceProvider: v.insuranceProvider || 'None / Self-Pay',
            status: v.status || 'Active',
            recencyDays: Number(v.recencyDays) || 0,
            recencyScore: Number(v.recencyScore) || 0,
            frequencyScore: Number(v.frequencyScore) || 0,
            monetaryScore: Number(v.monetaryScore) || 0,
            rfmSegment: v.rfmSegment || 'Recent Customers',
            notes: v.notes || undefined,
          };
        });
        callbacks.onCustomers(list);
      },
      (err) => handleListenerError('clinicCustomers', err)
    )
  );

  // 3. Shared Referral Partners
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'clinicPartners'), limit(100)),
      (snap) => {
        const list: Partner[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: v.id || d.id,
            name: v.name || '',
            category: v.category || 'Clinic Referral Partner',
            contactPerson: v.contactPerson || '',
            email: v.email || '',
            phone: v.phone || '',
            commissionType: v.commissionType || 'Percentage',
            commissionValue: Number(v.commissionValue) || 0,
            referralCode: v.referralCode || '',
            monthlyRetainerCAD: Number(v.monthlyRetainerCAD) || 0,
            referredCustomersCount: 0,
            activeCustomersCount: 0,
            totalBookingsCount: 0,
            totalRevenueCAD: 0,
            totalCommissionPaidCAD: 0,
            netRevenueCAD: 0,
            roiPercent: 0,
            averageCustomerSpendCAD: 0,
            status: v.status || 'Active',
          };
        });
        callbacks.onPartners(list);
      },
      (err) => handleListenerError('clinicPartners', err)
    )
  );

  // 4. Shared Practitioners Roster
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'clinicPractitioners'), limit(50)),
      (snap) => {
        const list: Practitioner[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: v.id || d.id,
            name: v.name || '',
            title: v.title || 'Registered Massage Therapist',
            discipline: v.discipline || 'Massage Therapy',
            email: v.email || '',
            phone: v.phone || '',
            status: v.status || 'Active',
            servicesOffered: Array.isArray(v.servicesOffered) ? v.servicesOffered : [],
          };
        });
        callbacks.onPractitioners(list);
      },
      (err) => handleListenerError('clinicPractitioners', err)
    )
  );

  // 5. Shared Procedures Catalog
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'clinicProcedures'), limit(100)),
      (snap) => {
        const list: ClinicProcedure[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: v.id || d.id,
            name: v.name || '',
            category: v.category || 'Registered Massage Therapy',
            durationMinutes: Number(v.durationMinutes) || 60,
            priceCAD: Number(v.priceCAD) || 0,
            insuranceCovered: Boolean(v.insuranceCovered),
            typicalInsuranceBillingCAD: Number(v.typicalInsuranceBillingCAD) || 0,
            typicalCopayCAD: Number(v.typicalCopayCAD) || 0,
            assignedPractitioners: Array.isArray(v.assignedPractitioners)
              ? v.assignedPractitioners
              : [],
            description: v.description || '',
            status: v.status || 'Active',
          };
        });
        callbacks.onProcedures(list);
      },
      (err) => handleListenerError('clinicProcedures', err)
    )
  );

  // 6. Shared Clinic Settings (Webhook URL, Sheet Link, Custom Insurers)
  unsubscribers.push(
    onSnapshot(
      doc(db, 'clinicSettings', 'main'),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onSettings(null);
          return;
        }
        const v = snap.data();
        callbacks.onSettings({
          sheetId: v.sheetId || '',
          sheetUrl: v.sheetUrl || '',
          appsScriptUrl: v.appsScriptUrl || '',
          customInsurers: Array.isArray(v.customInsurers) ? v.customInsurers : [],
          autoPushBookingsToSheet:
            v.autoPushBookingsToSheet !== undefined ? Boolean(v.autoPushBookingsToSheet) : true,
        });
      },
      (err) => handleListenerError('clinicSettings/main', err)
    )
  );

  return () => {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore cleanup errors
      }
    }
  };
}

// =========================================================================
// FRONT DESK LOCAL DATA RESCUE & SMART DELTA DETECTION (ZERO DATA LOSS)
// =========================================================================

export function detectUnsyncedLocalDelta(
  localBookings: ServiceBooking[],
  localCustomers: Customer[],
  baselineBookings: ServiceBooking[],
  baselineCustomers: Customer[],
  cloudBookings: ServiceBooking[],
  cloudCustomers: Customer[]
): {
  unsyncedBookings: ServiceBooking[];
  unsyncedCustomers: Customer[];
} {
  const baseBookMap = new Map(baselineBookings.map((b) => [b.id, b]));
  const cloudBookMap = new Map(cloudBookings.map((b) => [b.id, b]));

  const unsyncedBookings: ServiceBooking[] = [];
  for (const b of localBookings) {
    if (!b || !b.id) continue;
    const base = baseBookMap.get(b.id);
    const isModifiedFromBase =
      !base ||
      base.partnerId !== b.partnerId ||
      base.partnerName !== b.partnerName ||
      base.priceCAD !== b.priceCAD ||
      base.insuranceBilledCAD !== b.insuranceBilledCAD ||
      base.patientPaidCAD !== b.patientPaidCAD ||
      base.status !== b.status;

    if (!isModifiedFromBase) continue;

    const cloud = cloudBookMap.get(b.id);
    const alreadySyncedToCloud =
      cloud &&
      cloud.partnerId === b.partnerId &&
      cloud.priceCAD === b.priceCAD &&
      cloud.insuranceBilledCAD === b.insuranceBilledCAD &&
      cloud.patientPaidCAD === b.patientPaidCAD &&
      cloud.status === b.status;

    if (!alreadySyncedToCloud) {
      unsyncedBookings.push(b);
    }
  }

  const baseCustMap = new Map(baselineCustomers.map((c) => [c.id, c]));
  const cloudCustMap = new Map(cloudCustomers.map((c) => [c.id, c]));

  const unsyncedCustomers: Customer[] = [];
  for (const c of localCustomers) {
    if (!c || !c.id) continue;
    const base = baseCustMap.get(c.id);
    const isModifiedFromBase =
      !base ||
      base.partnerId !== c.partnerId ||
      base.partnerName !== c.partnerName ||
      base.totalVisits !== c.totalVisits ||
      Math.abs((base.totalSpendCAD || 0) - (c.totalSpendCAD || 0)) > 0.01 ||
      base.insuranceProvider !== c.insuranceProvider ||
      base.email !== c.email ||
      base.phone !== c.phone ||
      (base.notes || '') !== (c.notes || '');

    if (!isModifiedFromBase) continue;

    const cloud = cloudCustMap.get(c.id);
    const alreadySyncedToCloud =
      cloud &&
      cloud.partnerId === c.partnerId &&
      cloud.totalVisits === c.totalVisits &&
      Math.abs((cloud.totalSpendCAD || 0) - (c.totalSpendCAD || 0)) <= 0.01 &&
      cloud.insuranceProvider === c.insuranceProvider;

    if (!alreadySyncedToCloud) {
      unsyncedCustomers.push(c);
    }
  }

  return { unsyncedBookings, unsyncedCustomers };
}

export async function uploadLocalDeltaToCloud(
  bookingsToUpload: ServiceBooking[],
  customersToUpload: Customer[],
  partnersToUpload: Partner[],
  settings: CloudClinicSettings | null,
  uid: string
): Promise<{ bookingsUploaded: number; customersUploaded: number }> {
  const ops: { ref: ReturnType<typeof doc>; data: Record<string, any> }[] = [];

  for (const b of bookingsToUpload) {
    const { safeId, payload } = buildBookingPayload(b, uid);
    ops.push({ ref: doc(db, 'clinicBookings', safeId), data: payload });
  }
  for (const c of customersToUpload) {
    const { safeId, payload } = buildCustomerPayload(c, uid);
    ops.push({ ref: doc(db, 'clinicCustomers', safeId), data: payload });
  }
  for (const p of partnersToUpload) {
    const { safeId, payload } = buildPartnerPayload(p, uid);
    ops.push({ ref: doc(db, 'clinicPartners', safeId), data: payload });
  }

  // Commit in chunks of 400 (well under Firestore 500-write batch limit)
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      for (const op of chunk) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    if (settings && (settings.appsScriptUrl || settings.sheetUrl || settings.customInsurers?.length)) {
      await saveClinicSettingsToCloud(settings, uid);
    }

    return {
      bookingsUploaded: bookingsToUpload.length,
      customersUploaded: customersToUpload.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clinicBookings/batchUpload');
  }
}

// =========================================================================
// SAFE UNION MERGE HELPERS (Never erase local unsynced Front Desk data!)
// =========================================================================

export function mergeBookingsWithCloud(
  baselineBookings: ServiceBooking[],
  currentLocalBookings: ServiceBooking[],
  cloudBookings: ServiceBooking[]
): ServiceBooking[] {
  const byId = new Map<string, ServiceBooking>();
  for (const b of baselineBookings) byId.set(b.id, b);
  for (const b of currentLocalBookings) {
    if (b && b.id) byId.set(b.id, b);
  }
  for (const b of cloudBookings) {
    if (b && b.id) byId.set(b.id, b);
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.bookingDate || '').localeCompare(a.bookingDate || '')
  );
}

export function mergeCustomersWithCloud(
  baselineCustomers: Customer[],
  currentLocalCustomers: Customer[],
  cloudCustomers: Customer[]
): Customer[] {
  const byId = new Map<string, Customer>();
  for (const c of baselineCustomers) byId.set(c.id, c);
  for (const c of currentLocalCustomers) {
    if (c && c.id) byId.set(c.id, c);
  }
  for (const c of cloudCustomers) {
    if (c && c.id) byId.set(c.id, c);
  }
  return Array.from(byId.values());
}

// =========================================================================
// ADMIN-MANAGED AUTHORIZED STAFF EMAIL ALLOWLIST
// =========================================================================

export async function listAuthorizedStaffEmails(): Promise<AuthorizedStaffRecord[]> {
  const path = 'clinicAuthorizedEmails';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => {
      const v = d.data();
      return {
        email: v.email || d.id,
        role: v.role === 'admin' ? 'admin' : 'staff',
        label: v.label || '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAuthorizedStaffEmail(
  rawEmail: string,
  role: 'admin' | 'staff',
  label: string,
  uid: string
): Promise<void> {
  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(cleanEmail)) {
    throw new Error('Please enter a valid Google email address.');
  }
  const path = `clinicAuthorizedEmails/${cleanEmail}`;
  try {
    await setDoc(doc(db, 'clinicAuthorizedEmails', cleanEmail), {
      email: cleanEmail,
      role,
      label: clampStr(label, 120),
      addedByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAuthorizedStaffEmail(rawEmail: string): Promise<void> {
  const cleanEmail = rawEmail.trim().toLowerCase();
  const path = `clinicAuthorizedEmails/${cleanEmail}`;
  try {
    await deleteDoc(doc(db, 'clinicAuthorizedEmails', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
