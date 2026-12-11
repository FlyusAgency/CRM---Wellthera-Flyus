# Wellthera Clinic Cloud Sync — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Clinic Staff Isolation (Zero Public Access):** Patient PII (`clinicCustomers`, `clinicBookings`) and clinic operational catalogs (`clinicPartners`, `clinicPractitioners`, `clinicProcedures`, `clinicSettings`) are readable and writable ONLY by verified clinic staff (`request.auth != null && request.auth.token.email_verified == true` AND either bootstrapped clinic admin `brunobiazzini@gmail.com`, `@wellthera.ca` verified domain, or an explicit admin-created record in `clinicAuthorizedEmails/{email}`).
2. **Admin-Only Allowlist Control:** Only verified clinic admins (`brunobiazzini@gmail.com` or `clinicAuthorizedEmails/{email}.role == 'admin'`) can add, edit, or revoke authorized staff emails in `clinicAuthorizedEmails`. Regular staff can never escalate their own role.
3. **Identity & Timestamp Integrity:** Every create/update must stamp `updatedByUid == request.auth.uid` (or `addedByUid == request.auth.uid`) and server timestamp `updatedAt == request.time` (or `createdAt == request.time`), preventing impersonation and client clock tampering.
4. **Strict Schema & Volumetric Guards:** Every collection enforces strict `hasAll` + `hasOnly` allowlists, string `.size()` caps, numeric bounds (`>= 0`), bounded arrays (`<= 60` items), and regex path ID validation (`isValidId`).
5. **Default Deny Catch-All:** Any unspecified path is explicitly denied (`match /{document=**} { allow read, write: if false; }`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Customer Read:** Anonymous client attempts `get /clinicCustomers/c-001`.
2. **Unverified Email Spoofing:** Authenticated user with `email == 'brunobiazzini@gmail.com'` and `email_verified == false` attempts `list /clinicBookings`.
3. **Unauthorized External Gmail:** Verified Gmail user (`stranger@gmail.com`) not in `clinicAuthorizedEmails` attempts `get /clinicBookings/b-101`.
4. **Self-Privilege Escalation:** Verified external user attempts `create /clinicAuthorizedEmails/stranger@gmail.com` with `{ role: 'admin' }`.
5. **Staff Role Escalation:** Authorized `staff` user attempts `update /clinicAuthorizedEmails/{self}` to change `role` from `'staff'` to `'admin'`.
6. **Shadow Field Injection (Booking):** Authorized staff attempts `create /clinicBookings/b-999` with an undeclared ghost field `isAudited: true`.
7. **Identity Spoofing on Write:** Authorized staff attempts `create /clinicBookings/b-999` with `updatedByUid: 'someone-else-uid'`.
8. **Client Timestamp Forgery:** Authorized staff attempts `create /clinicBookings/b-999` with a client-supplied past timestamp instead of `request.time`.
9. **Path ID Poisoning:** Authorized staff attempts `create /clinicBookings/../../../evil$id` or a 200-char ID.
10. **Denial-of-Wallet String Overflow:** Authorized staff attempts `create /clinicCustomers/c-999` with a 50,000-character `notes` string.
11. **Unbounded Array Injection:** Authorized staff attempts `create /clinicPractitioners/pr-99` with 200 elements in `servicesOffered`.
12. **Negative Monetary Manipulation:** Authorized staff attempts `create /clinicBookings/b-999` with `priceCAD: -500` or `insuranceBilledCAD: '100'` (wrong type).
