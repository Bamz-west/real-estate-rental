# Havyn Financial System & Admin Hardening — Build Plan

> Source-of-truth document for the financial system overhaul, audit/compliance infrastructure, admin role hierarchy, and admin subdomain split.
>
> **Author:** Adeolu Fabamise (with Claude)
> **Created:** 2026-04-25
> **Status:** Approved, in build

---

## Table of Contents

1. [Locked Decisions](#1-locked-decisions)
2. [Money Flow & Split Model](#2-money-flow--split-model)
3. [Caution Deposit Lifecycle](#3-caution-deposit-lifecycle)
4. [Payout Mechanism — Programmatic, Not Manual](#4-payout-mechanism)
5. [Audit Log & Revenue Ledger Architecture](#5-audit-log--revenue-ledger)
6. [P&L Dashboard](#6-pl-dashboard)
7. [Admin Role Hierarchy & Lifecycle](#7-admin-role-hierarchy)
8. [SuperAdmin Bootstrap on EC2 — Step-by-Step](#8-superadmin-bootstrap-on-ec2)
9. [AWS SES Email Verification — Step-by-Step](#9-aws-ses-email-verification)
10. [Admin Subdomain Architecture (AWS Amplify)](#10-admin-subdomain-architecture)
11. [User 2FA Plan](#11-user-2fa-plan)
12. [Lawyer Stamp on Lease](#12-lawyer-stamp-on-lease)
13. [Build Phases & Order of Execution](#13-build-phases)
14. [Day-One SuperAdmin Identities](#14-day-one-superadmins)

---

## 1. Locked Decisions

| # | Decision |
|---|---|
| Agent fee model | Option A — agent fee is the manager/agent's service charge. **100% to manager, Havyn takes 0%.** |
| Rent split | Havyn 5%, landlord 95% (post-Havyn 95% may be split with manager — see Variant 2). |
| Application fee | 100% Havyn. |
| Caution deposit | Held in Havyn main account as `EscrowHold`. Default returns 100% to tenant at lease end. Disputable. |
| Legal/agreement fee | 100% Havyn (Havyn provides the lawyer). |
| Late penalty | 60% landlord, 40% Havyn. |
| Paystack architecture | **Subaccount per recipient** (1-recipient case) + **Multi-Split** (Variant 2 — 3 recipients). |
| Caution dispute window | 7 days (landlord/manager to file claim) + 7 days (tenant counter-dispute). Admin adjudicates. |
| Admin tiers | Four: **SuperAdmin / Admin / FinanceAdmin / SupportAdmin** |
| Admin MFA | TOTP only (no SMS). No Smile KYC for admins (employment-vetted). |
| 4-eyes threshold | ≥ ₦1,000,000 for refunds, escrow releases, role changes, admin creation/revocation. |
| User 2FA | Opt-in for tenants. **Enforced** for landlords/managers within 14 days of role assignment. Step-up MFA on bank-account/password/payment ≥ ₦1M. |
| SuperAdmins on day one | 2 (`fabamiseadeolu@gmail.com`, `deolubamise@gmail.com`) |
| Audit retention | 7 years (financial events). Archive to S3 Glacier after 1 year. |
| Bootstrap | Option 1 — offline script + 1Password recovery codes + `.bootstrap_complete` lock file. |

---

## 2. Money Flow & Split Model

### 2.1 Split allocation per transaction type

| Transaction | Tenant pays | Havyn | Landlord | Manager | Held in escrow |
|---|---|---|---|---|---|
| Application fee | ₦X | 100% | – | – | – |
| Caution deposit | ₦X | 0 | 0 | 0 | 100% (Havyn main, ledgered) |
| Agent fee (move-in) | ₦X | 0 | 0 | 100% | – |
| Legal/agreement fee | ₦X | 100% | 0 | 0 | – |
| First rent + recurring rent | ₦X | 5% | 95%* | 0%* | – |
| Late penalty | ₦X | 40% | 60% | 0 | – |
| Refunds | – | reverse-split | reverse-split | reverse-split | – |

*Variant 2 may further split the 95% between landlord and manager — see §2.3.

### 2.2 Why these numbers

- **5% rent commission:** market-competitive. Lower than typical Nigerian property platforms (10–15%) — drives adoption.
- **40% Havyn on late penalty:** keeps Havyn aligned with on-time payment enforcement (we win when penalties are charged), but landlord still benefits.
- **0% on agent fee, deposit, legal:** clean separation — Havyn's only routine revenue is the 5% rent + 100% application/legal fees.

### 2.3 Variant 2 — manager-on-behalf-of-landlord with rent share

When a manager negotiates an ongoing rent share with a landlord (e.g. 10% of rent as management fee), the property is configured with **Variant 2 enabled**:

- Havyn always takes 5% off the top
- Of the remaining 95%, configurable split between landlord and manager
- Default: landlord 100%, manager 0%
- Configurable: e.g. landlord 85.5%, manager 9.5% (where 85.5+9.5 = 95)

**Implementation:** `PropertyPayoutConfig.landlordRentSharePct` + `PropertyPayoutConfig.managerRentSharePct` (must sum to 100). When both > 0, a Paystack **Multi-Split** is created and `paystackSplitCode` is populated; rent transactions then use the split_code instead of subaccount. When manager share = 0, single-subaccount mode is used (landlord's subaccount + 5% transaction_charge).

### 2.4 Manager-only properties (no landlord registered)

Treated as: landlord = null, manager is sole rent recipient.
- Rent: 95% manager, 5% Havyn (single subaccount mode)
- Agent fee (move-in): 100% manager (still — same person, separate transaction)
- Application fee: 100% Havyn

### 2.5 Self-managed landlord (no manager)

- Rent: 95% landlord, 5% Havyn (single subaccount mode)
- Agent fee: not applicable — no agent
- Application fee: 100% Havyn

### 2.6 Paystack mechanics

| Recipients per transaction | Mechanism |
|---|---|
| 1 (single landlord OR single manager) | `initializeTransaction` with `subaccount: <recipientSubaccount>` + `transaction_charge: 5% of total` → 95% direct to recipient bank, 5% to Havyn main |
| 2 (Variant 2: landlord + manager + Havyn) | Pre-create Paystack `Multi-Split` group when Variant 2 is enabled, store `split_code` on `PropertyPayoutConfig`. Use `split_code` in `initializeTransaction` |
| 0 (app fee, caution, legal fee) | No subaccount, 100% lands in Havyn main, programmatic `Transfer` later if disbursement needed |

### 2.7 Subaccount creation flow

When a landlord/manager saves bank details:
1. Call `paystack.createSubaccount({ business_name, bank_code, account_number, percentage_charge: 5 })`
2. Store `paystackSubaccountCode` on `PayoutAccount`
3. Audit log: `payout_account.subaccount.created`
4. If property uses this account, recompute `paystackSplitCode` if Variant 2

### 2.8 No-bank-account handling

Today: payouts silently sit `Pending` if recipient has no `PayoutAccount`. Fix:
- `Payout.status = BlockedNoAccount` immediately upon creation if `PayoutAccount` is missing
- Notification sent to recipient: "₦X is waiting for you. Add bank details to receive."
- Auto-unblock job runs every 15 min: scans `BlockedNoAccount` payouts, transitions to `Pending` if `PayoutAccount` now exists
- Admin dashboard shows `BlockedNoAccount` count + lets admin nudge recipient

---

## 3. Caution Deposit Lifecycle

```
[Tenant pays move-in invoice]
    ↓
EscrowHold(status=Held, amount=fullCaution)
    ↓
[Lease ends — endDate reached]
    ↓
EscrowHold(status=PendingRelease)
    ↓ (7-day claim window opens for landlord/manager)
    ↓
    ├─ No claim filed → automatic Paystack Transfer to tenant's PayoutAccount → status=Released
    │
    └─ Claim filed (DepositClaim) → admin reviews evidence → admin enters split
       └─ Two Paystack Transfers fire (₦X to landlord, ₦Y to tenant) → status=Adjudicated
          ↓ (7-day counter-dispute window)
          ↓
          ├─ No counter-dispute → final
          └─ Tenant counter-disputes → ticket opens → re-review (4-eyes if total > ₦1M)
```

### 3.1 DepositClaim model
- `escrowHoldId`, `claimantCognitoId`, `claimantRole` (manager|landlord), `claimAmount`, `reason`, `evidenceUrls[]`
- `status`: Pending | Adjudicated | TenantDisputed | Final
- `adjudicatorAdminId`, `adjudicationReason`, `adjudicatedSplit` (jsonb: {landlord: X, tenant: Y})

---

## 4. Payout Mechanism

### 4.1 Why programmatic, not manual on Paystack dashboard

| Concern | Manual Paystack | Programmatic |
|---|---|---|
| Audit trail | None — no record of which Havyn admin clicked | Full chain via AuditLog |
| Idempotency | Easy to double-pay | DB transaction ensures at-most-once |
| Reconciliation | Manual matching against Havyn DB | Automated daily job |
| Reviewer attribution | None | Recorded with `actorId` |
| Scale | Breaks past ~50 transactions/month | Effortless |
| Compliance | Fails SOC 2 / NDPR | Compliant |

### 4.2 Three-layer payout system

1. **Automatic split at transaction time** — Paystack subaccount/Multi-Split sends 95% direct to landlord/manager. No transfer needed for routine rent. This is the bulk of payouts.

2. **Triggered transfers** — for caution deposits, refunds, manual disbursements. Cron drives `Payout.status=Pending` rows through Paystack Transfer API every 15 min. Idempotency key = `payout_id`.

3. **Admin review queue** — high-value transfers, BlockedNoAccount, disputed amounts. Admin clicks approve, never click-create.

### 4.3 4-eyes approval

Required for:
- Refund ≥ ₦1,000,000
- Escrow release ≥ ₦1,000,000
- Manual transfer ≥ ₦1,000,000
- Admin role change
- Admin creation/revocation
- Commission rate change
- Platform setting change

Implementation: `FourEyesApproval` table. First admin proposes → second admin approves → action fires. Both attributed in audit log.

---

## 5. Audit Log & Revenue Ledger

### 5.1 AuditLog (tamper-evident, append-only)

```prisma
model AuditLog {
  id             BigInt    @id @default(autoincrement())
  eventTime      DateTime  @default(now())
  actorType      ActorType // User | System | Webhook | Cron
  actorId        String?   // cognitoId or "system:<job>" or "webhook:paystack"
  actorIp        String?
  actorUserAgent String?
  action         String    // "payment.refund.processed", "user.role.changed", etc.
  entityType     String    // "Payment" | "Lease" | "User" | "Property" | "Refund" | etc.
  entityId       String
  before         Json?     // snapshot before change
  after          Json?     // snapshot after change
  metadata       Json?     // arbitrary context (reason, ticket id, ip, etc.)
  hash           String    // SHA256(prevHash + this row's content) — tamper-evident chain
  prevHash       String?

  @@index([entityType, entityId])
  @@index([actorId])
  @@index([eventTime])
  @@index([action])
}

enum ActorType {
  User
  System
  Webhook
  Cron
}
```

### 5.2 Hash chain integrity

Every row's `hash = SHA256(prevHash || canonicalJson({eventTime, actorType, actorId, action, entityType, entityId, before, after}))`.

Daily cron `verifyAuditChainIntegrity` walks the chain. If any row's hash doesn't match its content + prevHash, alerts SuperAdmins via email + Slack. This is **tamper-evident**, not tamper-proof — but any retroactive edit will break the chain visibly.

### 5.3 Two write paths

1. **Explicit `recordAudit({...})`** in controllers — full context (reason, ticket id, request body excerpts, request IP, user agent)
2. **Prisma middleware safety net** — auto-captures all writes to: `Payment`, `User`-equivalents (`Tenant`/`Manager`/`Landlord`/`Admin`), `Lease`, `Property`, `Booking`, `Refund`, `EscrowHold`, `Payout`, `MoveInInvoice`, `PropertyPayoutConfig`, `PayoutAccount`, `PlatformSetting`, `DepositClaim`, `FourEyesApproval`. Even if a developer forgets the explicit call, the middleware catches it.

### 5.4 What gets logged

- **Auth:** login, logout, password change, MFA enroll/disable, role change, IP geo anomaly
- **Money:** payment.created, payment.credited, payment.refund_initiated, payment.refund_completed, payout.created, payout.sent, payout.failed, escrow.held, escrow.released, escrow.adjudicated, split_config.changed, refund.initiated, refund.approved, refund.processed
- **Admin actions:** user_verified, user_deleted, listing_approved, listing_rejected, listing_suspended, ticket_assigned, ticket_resolved
- **KYC:** verification_submitted, verification_approved, verification_rejected
- **Data access:** admin.viewing.tenant_pii, admin.exported.report (sensitive PII reads tracked)
- **Platform:** setting_changed, lawyer_stamp_uploaded, commission_rate_changed
- **Auth meta:** audit_log.read (who reads the audit log is itself logged — meta-log)

### 5.5 Read access

- SuperAdmin: full read
- FinanceAdmin: financial events only (`action LIKE 'payment.%' OR 'payout.%' OR 'escrow.%' OR 'refund.%'`)
- Admin / SupportAdmin: scoped by entity (e.g. SupportAdmin can read tickets they're assigned to)
- All reads: themselves audit-logged

### 5.6 Export

CSV/JSON export endpoint with cryptographic signature (HMAC-SHA512 over the content + timestamp + exporter identity). External auditors verify the signature with Havyn's published public key.

### 5.7 Retention

7 years. Archive to S3 Glacier after 12 months (move + delete from Postgres). Retrieval costs ~$0.01/GB → cheap.

### 5.8 RevenueLedger (single source of truth for P&L)

```prisma
model RevenueLedger {
  id                BigInt   @id @default(autoincrement())
  eventTime         DateTime @default(now())
  type              LedgerEntryType
  amountKobo        BigInt   // signed: revenue +, cost -
  currency          String   @default("NGN")
  paymentId         Int?
  payoutId          Int?
  refundId          Int?
  bookingId         Int?
  leaseId           Int?
  propertyId        Int?
  counterpartyType  String?  // "landlord" | "manager" | "tenant" | "paystack" | "lawyer"
  counterpartyId    String?
  paystackReference String?
  settled           Boolean  @default(false)
  settledAt         DateTime?
  metadata          Json?

  @@index([eventTime])
  @@index([type])
  @@index([propertyId])
  @@index([counterpartyId])
  @@index([settled])
}

enum LedgerEntryType {
  RevenueRentCommission
  RevenueApplicationFee
  RevenueLegalFee
  RevenueLatePenalty
  RevenueListingPromotion
  RevenueSubscription
  CostPaystackProcessing
  CostPaystackTransfer
  CostSmsEmail
  CostSmileKyc
  CostAnthropicAi
  AdjustmentRefund
  AdjustmentDispute
}
```

Why kobo (BigInt): floating-point money is wrong. All money in Havyn DB will eventually move to kobo (smallest unit of NGN). For now, RevenueLedger uses kobo internally; existing `Payment.amountPaid` etc. remain Float but are converted to kobo at ledger-write time.

### 5.9 P&L computation

Dashboard endpoints query RevenueLedger:
- **GTV** = sum of all transactions processed (read from `Payment.amountPaid` + `Booking.totalAmount` + `MoveInInvoice.totalAmount`)
- **Revenue** = sum(amountKobo) where type starts with `Revenue*`
- **COGS** = -sum(amountKobo) where type starts with `Cost*`
- **Gross profit** = Revenue - COGS
- **Net income** = Gross profit - operating expenses (manual entry, separate model)

Period filters, per-property breakdown, reconciliation widget all read from this ledger.

---

## 6. P&L Dashboard

### 6.1 Layout

```
[Period selector: Today | WTD | MTD | YTD | Custom]

GROSS TRANSACTION VOLUME (GTV)               ₦12,450,000
  ├── Rent collected                        ₦10,000,000
  ├── Application fees collected              ₦450,000
  └── Move-in fees collected                 ₦2,000,000

REVENUE (Havyn's take)                          ₦950,000
  ├── Commission on rent (5%)                  ₦500,000
  ├── Application fee retained (100%)          ₦450,000
  ├── Legal fee retained (100%)                  ₦0
  └── Late penalty (40%)                         ₦0

(–) COST OF REVENUE                            ₦185,000
  ├── Paystack processing fees                  ₦150,000
  ├── Paystack transfer fees                     ₦5,000
  ├── SMS/email costs                           ₦20,000
  └── Smile KYC                                 ₦10,000

= GROSS PROFIT                                 ₦765,000
(–) OPERATING EXPENSES (manual entry)         ₦200,000
= NET INCOME                                   ₦565,000

[Per-property table | Per-manager table]

Reconciliation:
  Havyn ledger:    ₦12,450,000 received
  Paystack:        ₦12,450,000 settled
  Difference:               ₦0   ✓ in sync
```

### 6.2 Endpoints
- `GET /admin/financial/pnl?period=mtd&from=&to=`
- `GET /admin/financial/pnl/by-property?period=mtd`
- `GET /admin/financial/pnl/by-manager?period=mtd`
- `GET /admin/financial/reconciliation?date=YYYY-MM-DD`

---

## 7. Admin Role Hierarchy

### 7.1 Roles

```
SuperAdmin    — 1–2 humans, root authority
  └─ Admin            — operational ops, cannot manage other admins
       ├─ FinanceAdmin    — financial dashboards, refunds, escrow adjudication
       └─ SupportAdmin    — tickets, FAQ, no financial access
```

### 7.2 Permission matrix

| Permission | SuperAdmin | Admin | FinanceAdmin | SupportAdmin |
|---|---|---|---|---|
| Create/revoke admins | ✓ (4-eyes) | ✗ | ✗ | ✗ |
| Change platform settings | ✓ (4-eyes) | ✗ | ✗ | ✗ |
| Change commission rates | ✓ (4-eyes) | ✗ | ✗ | ✗ |
| Approve listings | ✓ | ✓ | ✗ | ✗ |
| Reject/suspend listings | ✓ | ✓ | ✗ | ✗ |
| Process refunds | ✓ | ✗ | ✓ | ✗ |
| Adjudicate escrow disputes | ✓ | ✗ | ✓ | ✗ |
| Trigger payouts | ✓ | ✗ | ✓ | ✗ |
| View P&L dashboard | ✓ | ✗ | ✓ | ✗ |
| Verify users | ✓ | ✓ | ✗ | ✗ |
| Resolve support tickets | ✓ | ✓ | ✓ | ✓ |
| Read audit log | full | scoped | financial events | own tickets |
| Export reports | ✓ | ✗ | ✓ | ✗ |
| Upload lawyer stamp | ✓ | ✓ | ✗ | ✗ |

### 7.3 Onboarding (creating an admin)

1. SuperAdmin clicks "Invite admin" → enters email, role, optional IP allowlist
2. System sends signed invite token to email (24h expiry, single-use, HMAC-signed)
3. Invitee opens link → forced flow:
   a. Cognito account creation (strong password — min 12 chars, no breach-list passwords via HaveIBeenPwned API)
   b. TOTP enrollment (authenticator app, backup codes printed once)
   c. Set name, profile image
4. Invitee completes signup → status = `pending_activation`
5. SuperAdmin reviews IP, device fingerprint → clicks "Activate"
6. **4-eyes:** if 2 SuperAdmins exist, second SuperAdmin must also approve activation
7. Account becomes active, audit row `admin.created` written with full chain of approvers

### 7.4 Runtime hardening

- **Forced re-MFA** on sensitive actions: refunds, escrow release, payouts ≥ ₦1M, role changes, platform setting changes
- **Sessions:** idle timeout 15 min, absolute timeout 8h, max 1 concurrent (2 for SuperAdmin). Stored in `AdminSession` table; revocable from SuperAdmin dashboard.
- **Password rotation:** mandatory every 90 days, last 5 passwords blocked
- **IP allowlist:** optional per-admin, off by default. SuperAdmin can enforce platform-wide.
- **Action rate limits:** max 10 refunds/hour per admin. Anomaly above triggers SuperAdmin alert.

### 7.5 Offboarding

1. SuperAdmin clicks "Revoke" → reason required → 4-eyes if revoking another SuperAdmin
2. Cognito user moved to `revoked` group, all sessions terminated, audit entry
3. 30-day grace: account disabled but data retained
4. Day 30: full Cognito user deletion (audit row remains immutable)

---

## 8. SuperAdmin Bootstrap on EC2

> One-time process to create the first two SuperAdmins on production EC2. After this, all admins go through the in-app invite flow.

### 8.1 Pre-flight (one-time AWS setup)

**Step 1: Add IAM permissions to EC2 instance role**

The EC2 instance role needs Cognito admin permissions. Add this policy (via AWS Console: IAM → Roles → [EC2 instance role] → Add inline policy):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "cognito-idp:AdminCreateUser",
        "cognito-idp:AdminAddUserToGroup",
        "cognito-idp:AdminRemoveUserFromGroup",
        "cognito-idp:AdminSetUserMFAPreference",
        "cognito-idp:AdminSetUserPassword",
        "cognito-idp:AdminGetUser",
        "cognito-idp:AdminUpdateUserAttributes",
        "cognito-idp:CreateGroup",
        "cognito-idp:ListGroups"
      ],
      "Resource": "arn:aws:cognito-idp:*:*:userpool/*"
    }
  ]
}
```

**Step 2: Create Cognito groups for the four admin tiers**

From your local machine (where AWS CLI is configured):

```bash
USER_POOL_ID="<your-user-pool-id>"   # find in AWS Console → Cognito → User Pools

aws cognito-idp create-group --user-pool-id "$USER_POOL_ID" \
  --group-name SuperAdmin --precedence 1
aws cognito-idp create-group --user-pool-id "$USER_POOL_ID" \
  --group-name Admin --precedence 10
aws cognito-idp create-group --user-pool-id "$USER_POOL_ID" \
  --group-name FinanceAdmin --precedence 20
aws cognito-idp create-group --user-pool-id "$USER_POOL_ID" \
  --group-name SupportAdmin --precedence 30
```

**Step 3: Generate and stage `BOOTSTRAP_SECRET`**

```bash
# On your local machine
openssl rand -hex 32
# → copy output, save to 1Password as "Havyn EC2 Bootstrap Secret"
```

SSH into EC2 and add it to the environment **temporarily**:

```bash
ssh ec2-user@<production-ec2-ip>

# Add to systemd service env file (path depends on your setup)
sudo nano /etc/systemd/system/havyn-backend.service.d/override.conf
```

Add (or append to existing `[Service]` section):

```ini
[Service]
Environment="BOOTSTRAP_SECRET=<paste-from-1password>"
```

Reload + restart:

```bash
sudo systemctl daemon-reload
sudo systemctl restart havyn-backend
```

### 8.2 Run the bootstrap script

```bash
# Still on EC2
cd /var/www/havyn/server     # or wherever your backend lives

# First SuperAdmin (you)
npx ts-node scripts/bootstrap-super-admin.ts \
  --email fabamiseadeolu@gmail.com \
  --name "Adeolu Fabamise"

# Second SuperAdmin (backup)
npx ts-node scripts/bootstrap-super-admin.ts \
  --email deolubamise@gmail.com \
  --name "Backup Person"
```

Each run will:
1. Verify `BOOTSTRAP_SECRET` matches what's in env (refuses if missing/wrong)
2. Refuse to run if `.bootstrap_complete` lock file exists
3. Call `cognito-idp:AdminCreateUser` with strong temp password
4. Add user to `SuperAdmin` Cognito group
5. Create `User`/`Admin` row in DB with role `SuperAdmin`
6. Generate TOTP secret + 8 backup recovery codes
7. **Print QR code to terminal** (scan with authenticator app there and then)
8. **Print backup codes once** (copy to 1Password)
9. Send invite email via SES with one-time login link
10. Write `system.bootstrap.first_super_admin` audit row

After both runs succeed, the script auto-creates `.bootstrap_complete` lock file.

### 8.3 Post-bootstrap (mandatory cleanup)

```bash
# Still on EC2
sudo nano /etc/systemd/system/havyn-backend.service.d/override.conf
# DELETE the BOOTSTRAP_SECRET line

sudo systemctl daemon-reload
sudo systemctl restart havyn-backend

# Confirm the lock file exists
ls -la /var/www/havyn/server/.bootstrap_complete
# -rw-r--r-- 1 ... .bootstrap_complete

# Confirm secret is gone from env
sudo systemctl show havyn-backend | grep -i bootstrap
# (should print nothing)
```

Subsequent attempts to run bootstrap script will fail because:
- No `BOOTSTRAP_SECRET` env
- `.bootstrap_complete` lock file exists

### 8.4 Recovery (if both SuperAdmin TOTP devices lost)

1. SSH into EC2
2. Re-add `BOOTSTRAP_SECRET` to systemd env (new random value, save to 1Password)
3. Delete `.bootstrap_complete` lock file
4. Re-run bootstrap script for affected email — **this overwrites existing admin record** and triggers a `system.bootstrap.recovery` audit entry that emails ALL existing admins

This recovery is itself logged so any abuse is visible.

---

## 9. AWS SES Email Verification

> Your SES is in **us-east-1 (N. Virginia)**, currently in sandbox.

### 9.1 Domain + DKIM verification

```bash
aws ses verify-domain-identity --domain havyn.homes --region us-east-1
aws ses verify-domain-dkim --domain havyn.homes --region us-east-1
```

The DKIM command returns 3 tokens. For each token, add a CNAME record in Route 53 (Hosted zone: havyn.homes):

| Name | Type | Value |
|---|---|---|
| `<token1>._domainkey.havyn.homes` | CNAME | `<token1>.dkim.amazonses.com` |
| `<token2>._domainkey.havyn.homes` | CNAME | `<token2>.dkim.amazonses.com` |
| `<token3>._domainkey.havyn.homes` | CNAME | `<token3>.dkim.amazonses.com` |

Wait 24–72h for verification.

### 9.2 SPF + DMARC

Add TXT records to Route 53:

| Name | Type | Value |
|---|---|---|
| `havyn.homes` | TXT | `"v=spf1 include:amazonses.com ~all"` |
| `_dmarc.havyn.homes` | TXT | `"v=DMARC1; p=quarantine; rua=mailto:dmarc@havyn.homes; pct=100"` |

### 9.3 Bounce/complaint SNS topics

```bash
aws sns create-topic --name ses-bounces --region us-east-1
aws sns create-topic --name ses-complaints --region us-east-1
```

Note the topic ARNs. Then in AWS Console (SES → Configuration sets):
1. Create configuration set `havyn-prod-emails`
2. Add event destinations:
   - Bounces → SNS topic `ses-bounces`
   - Complaints → SNS topic `ses-complaints`

Subscribe each SNS topic to your backend webhook:

```bash
aws sns subscribe --topic-arn <bounce-arn> --protocol https \
  --notification-endpoint https://api.havyn.homes/internal/ses-events/bounce
aws sns subscribe --topic-arn <complaint-arn> --protocol https \
  --notification-endpoint https://api.havyn.homes/internal/ses-events/complaint
```

The backend handler:
- Verifies SNS signature
- Marks recipient as suppressed in `User` table (sets `emailSuppressed=true`)
- Future emails to suppressed addresses are skipped (otherwise SES throttles us down platform-wide)

### 9.4 Move out of sandbox

In AWS Console: SES → Account dashboard → "Request production access".

Form text:
> **Use case:** Transactional emails for Havyn — a Nigerian property rental platform. We send: account verification, password reset, payment receipts, KYC notification, payment reminders, support ticket updates, and lease document delivery.
>
> **Sending volume:** Initially ~500 emails/day, scaling to 5,000–10,000/day in 6 months.
>
> **Bounce/complaint handling:** SNS topics configured, webhook handlers automatically suppress bounced/complained recipients. Compliance with CAN-SPAM and Nigerian NDPR.
>
> **Recipients:** Only platform users who have signed up and explicitly consented to transactional communications.

Approval typically takes 24–48h.

### 9.5 Backend env vars

Add to EC2 systemd env file:

```
SES_REGION=us-east-1
SES_FROM_ADDRESS=no-reply@havyn.homes
SES_REPLY_TO=support@havyn.homes
SES_CONFIGURATION_SET=havyn-prod-emails
```

### 9.6 Test

```bash
# On EC2
npm run test:email -- recipient@example.com
# Expected: success message + recipient receives test email
```

---

## 10. Admin Subdomain Architecture

> Current setup: `havyn.homes` and `dev.havyn.homes` are Next.js apps deployed on **AWS Amplify**. Backend is Express on EC2.

### 10.1 Architecture: 1 backend, 2 frontends, 1 Cognito pool, 2 App Clients

```
┌──────────────────────┐    ┌──────────────────────────┐
│ havyn.homes          │    │ admin.havyn.homes        │
│ (tenant/manager UI)  │    │ (admin UI only)          │
│ Next.js / Amplify    │    │ Next.js / Amplify        │
└─────────┬────────────┘    └────────┬─────────────────┘
          │                          │
          ▼                          ▼
   Cognito App Client A       Cognito App Client B
   (public users, 12h tokens) (admin: 1h tokens, MFA forced)
          │                          │
          └────────┬─────────────────┘
                   ▼
            Same Cognito User Pool
            (role enforced by group membership)
                   │
                   ▼
          ┌──────────────────────────────┐
          │ api.havyn.homes              │
          │ Single Express on EC2:        │
          │  • Verifies role from token   │
          │  • Verifies Origin header     │
          │    on /admin/* routes         │
          └──────────────────────────────┘
```

### 10.2 Recommended path: V1 = subdomain middleware in single Next.js app, V2 = separate Amplify app

**V1 (ship in 1–2 days):** add Next.js middleware to existing repo that detects `req.headers.host`:
- If host = `admin.havyn.homes` → only allow `/admin/*` paths, redirect everything else to admin login
- If host = `havyn.homes` → return 404 on `/admin/*`

Same Amplify build, same deploy. DNS routes both subdomains to the same Amplify app.

**V2 (after 1–2 months once stable):** extract admin to separate Amplify app for stronger isolation (different CSP, different WAF, independent deploy cadence).

### 10.3 Step-by-step AWS Amplify setup for V1

**Step 1: DNS (Route 53)**

In Route 53 hosted zone `havyn.homes`:
1. Add A record (alias to Amplify):
   - Name: `admin`
   - Type: A — Alias
   - Target: same Amplify domain target as `havyn.homes`
2. Add A record:
   - Name: `admin.dev`
   - Type: A — Alias
   - Target: same Amplify domain target as `dev.havyn.homes`

**Step 2: Amplify domain configuration**

In AWS Amplify Console → your app → Domain management:
1. Click "Add domain"
2. Enter `havyn.homes`
3. Add subdomains:
   - `admin` → main branch
4. Repeat for `dev.havyn.homes` with `admin.dev` → dev branch
5. Amplify will auto-issue ACM cert covering all subdomains. Wait 5–15 min for SSL provisioning.

**Step 3: SSL (ACM) — auto-handled by Amplify**

If you ever switch to V2 (separate Amplify app), you'll need an ACM cert covering `admin.havyn.homes` + `admin.dev.havyn.homes` in `us-east-1` (CloudFront-fronted). For V1, Amplify handles this automatically.

**Step 4: Next.js middleware (frontend)**

Create `client/middleware.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";

export function middleware(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  const isAdminHost =
    host === "admin.havyn.homes" || host === "admin.dev.havyn.homes";
  const path = req.nextUrl.pathname;

  if (isAdminHost) {
    // On admin subdomain, only /admin/* and /auth/* paths allowed
    if (!path.startsWith("/admin") && !path.startsWith("/auth")) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
  } else {
    // On public domain, /admin/* paths return 404
    if (path.startsWith("/admin")) {
      return new NextResponse(null, { status: 404 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
```

**Step 5: Cognito App Client B (admin)**

```bash
USER_POOL_ID="<your-user-pool-id>"

aws cognito-idp create-user-pool-client \
  --user-pool-id "$USER_POOL_ID" \
  --client-name havyn-admin \
  --refresh-token-validity 1 \
  --access-token-validity 1 \
  --id-token-validity 1 \
  --token-validity-units '{"AccessToken":"hours","IdToken":"hours","RefreshToken":"hours"}' \
  --explicit-auth-flows ALLOW_USER_SRP_AUTH ALLOW_REFRESH_TOKEN_AUTH \
  --callback-urls https://admin.havyn.homes/auth/callback https://admin.dev.havyn.homes/auth/callback \
  --logout-urls https://admin.havyn.homes/auth/logout https://admin.dev.havyn.homes/auth/logout \
  --prevent-user-existence-errors ENABLED \
  --read-attributes email name "custom:role" \
  --write-attributes name
```

Save the returned `ClientId` as `COGNITO_ADMIN_CLIENT_ID` in EC2 env.

**Step 6: Backend env (add to EC2 systemd env)**

```
ADMIN_ALLOWED_ORIGINS=https://admin.havyn.homes,https://admin.dev.havyn.homes
COGNITO_ADMIN_CLIENT_ID=<from-step-5>
COGNITO_USER_CLIENT_ID=<existing-public-client-id>
```

**Step 7: Backend `adminOriginMiddleware`**

Apply to all `/admin/*` routes — defense-in-depth against misconfigured CORS:

```typescript
// server/src/middleware/adminOriginMiddleware.ts
const ADMIN_ORIGINS = (process.env.ADMIN_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map(o => o.trim())
  .filter(Boolean);

export function adminOriginMiddleware(req, res, next) {
  const origin = req.headers.origin;
  if (!origin || !ADMIN_ORIGINS.includes(origin)) {
    return res.status(403).json({
      message: "Admin endpoints only accessible from admin portal",
    });
  }
  next();
}
```

**Step 8: WAF**

In AWS WAF, create Web ACL `havyn-admin-waf`:
- Rate limit: 100 req/5min per IP (vs 2000/5min for public)
- Geo restriction: Nigeria only by default
- AWS Managed Rules: Core Rule Set, Known Bad Inputs, IP Reputation List
- Optional: IP allowlist for SuperAdmins

Attach Web ACL to the CloudFront distribution serving `admin.havyn.homes`.

**Step 9: Custom admin login page**

Build `client/app/admin/login/page.tsx`:
- Email + password form
- TOTP code input (6 digits)
- Calls Cognito `initiateAuth` with `USER_SRP_AUTH` flow
- On `MFA_REQUIRED` challenge, prompts for TOTP, calls `respondToAuthChallenge` with `SOFTWARE_TOKEN_MFA`
- Stores access token in **httpOnly secure cookie** (NOT localStorage — admin sessions must not be accessible to JS)
- Redirects to `/admin` dashboard

### 10.4 Same Cognito user pool, different App Clients — why

- Single source of truth for user identity (no duplicate accounts)
- Role enforced at API level via Cognito group membership (`SuperAdmin`/`Admin`/`FinanceAdmin`/`SupportAdmin`)
- App Client A: public users, 12h tokens, no forced MFA
- App Client B: admins, 1h tokens, forced MFA, restricted callback URLs (only admin subdomains)
- An admin trying to use Client A would still get into the public site — but admin endpoints check Origin AND Cognito group, so they can't access admin functionality from the public domain

---

## 11. User 2FA Plan

### 11.1 Tenants — opt-in
- Banner after first successful payment ≥ ₦100k: "Add 2FA to protect your account"
- `/settings/security` → enroll TOTP, backup codes
- Lower-friction default since most tenants don't have authenticator apps installed

### 11.2 Landlords + Managers — enforced
- Within 14 days of role assignment, must enroll TOTP
- After 14 days: login is blocked until TOTP is enrolled
- Reason: they receive money; account compromise = direct financial loss

### 11.3 Step-up MFA (everyone, regardless of opt-in)
Forced TOTP/email OTP for:
- Bank account add/change
- Password change
- Account deletion
- Caution deposit refund withdrawal ≥ ₦500k
- First payment ≥ ₦1M

### 11.4 Backup option
SMS OTP fallback (8-digit code) for users who can't use authenticator apps. Lower security than TOTP (SIM-swap risk) but better than nothing — and matches Nigerian user reality.

### 11.5 Storage
- `UserMfa` table: `userCognitoId`, `userType`, `totpSecretEncrypted`, `backupCodesHashed[]`, `enrolledAt`, `lastUsedAt`
- TOTP secret encrypted at rest with AWS KMS
- Backup codes hashed with bcrypt, single-use

---

## 12. Lawyer Stamp on Lease

### 12.1 Storage
- `PlatformSetting.lawyerStampS3Key` — current stamp
- `PlatformSetting.lawyerStampUploadedBy`, `lawyerStampUploadedAt`, `lawyerName`, `lawyerBarNumber`
- On replacement, archive old stamp to `platform-settings/lawyer-stamp/archive/{timestamp}.png`

### 12.2 Snapshot on lease
- `Lease.lawyerStampS3Key` — set at lease generation (snapshot, not live link)
- If admin replaces stamp later, old leases keep their original — verifiable forever

### 12.3 Rendering
- Lease PDF generation overlays stamp on signature page (~120×120px, bottom-right of lawyer signature line)
- Adds lawyer name + bar number text below stamp
- Adds footer: "Verified by Havyn Legal — [lawyer name], Bar No. [X], stamped at [timestamp UTC], document hash [SHA256]"

### 12.4 Audit
- `lease.stamped` audit row at every lease PDF generation
- Records: lease id, stamp version, generator (admin/system), output S3 key, document SHA256

---

## 13. Build Phases

### Phase 1: Audit + revenue ledger foundation (everything else writes to these)
- Add `AuditLog` (with hash chain), `RevenueLedger` to Prisma schema
- `recordAudit()` helper + Prisma middleware safety net
- `recordRevenue()` helper called from payment webhook + refund + payout flows
- Daily integrity verification cron
- Audit log viewer endpoint (SuperAdmin/FinanceAdmin only)
- Migration safe to ship — purely additive

### Phase 2: Admin role tiers + bootstrap + 2FA
- Migrate `AdminRole` enum: keep `SuperAdmin` and `FinanceAdmin`, add `Admin` and `SupportAdmin`, deprecate `ContentModerator`/`SupportAgent`
- Cognito groups (script in §8.1 step 2)
- Bootstrap script + `.bootstrap_complete` lock
- TOTP enrollment endpoints + middleware
- Admin invite flow (SuperAdmin invites, 4-eyes activation)
- `UserMfa` table + step-up MFA middleware for bank/password/payment
- 14-day enforcement window for landlord/manager TOTP
- Session hardening (15-min idle, 8h absolute, 1 concurrent)

### Phase 3: Admin subdomain split
- DNS + ACM + WAF setup (manual AWS console)
- Second Cognito App Client (admin)
- `adminOriginMiddleware`
- Next.js middleware for subdomain routing (V1)
- Custom admin login page with TOTP

### Phase 4: Money flow correctness (the actual financial fixes)
- `PropertyPayoutConfig` table (replaces `PaymentSplit`) with new 95/5 model + Variant 2 toggle
- Subaccount creation per landlord/manager (on bank-account save)
- Multi-Split creation when Variant 2 enabled
- Rent transactions use subaccount/split correctly
- Application fee, agent fee, legal fee, late penalty — all routed correctly
- `EscrowHold` lifecycle: held → pending-release → released or adjudicated
- `DepositClaim` table + adjudication endpoints
- `Refund` flow: actually call `paystack.initiateRefund`, handle `refund.*` webhooks
- `Payout` flow: cron drives Pending payouts, `BlockedNoAccount` status when recipient has no bank, auto-unblock on `PayoutAccount` save
- `FourEyesApproval` table + middleware for actions ≥ ₦1M

### Phase 5: P&L dashboard
- New endpoints reading from `RevenueLedger`
- Admin dashboard with GTV / Revenue / COGS / Gross profit / Net income
- Period filters, per-property/per-manager breakdown
- Reconciliation widget (Havyn vs Paystack)

### Phase 6: Lawyer stamp on lease
- Stamp rendering in lease PDF generation
- Stamp version snapshot on `Lease` row
- Audit log for every lease generation

### Phase 7: Operational hardening
- SES bounce/complaint webhook handler
- Anomaly detection on admin actions (>10 refunds/hr alerts SuperAdmin)
- Daily reconciliation job (Havyn ledger vs Paystack settlement report)

### Estimated total effort
3–4 weeks of focused build. Phases 1, 2, 4 are the riskiest — they need the most careful testing.

---

## 14. Day-One SuperAdmins

| Email | Role | Notes |
|---|---|---|
| `fabamiseadeolu@gmail.com` | SuperAdmin | Primary (Adeolu, founder) |
| `deolubamise@gmail.com` | SuperAdmin | Backup (recovery in case primary loses TOTP device) |

Both bootstrapped via `scripts/bootstrap-super-admin.ts`. Both must enable TOTP at first login. Both must save backup codes to 1Password.

---

## 15. Reference

### 15.1 Out-of-code recommendations (future, not in this build)

- **YubiKey** for SuperAdmin (vs phone authenticator)
- **VPN-only access** to admin portal (network-level enforcement)
- **DB admin via SSH bastion** only, not direct
- **SOC 2 Type 1 audit** prep in 6–12 months once meaningful volume — the audit log + revenue ledger gets us 80% there

### 15.2 Threat model (what this hardens against)

- Admin account compromise (phishing, credential stuffing) → MFA + IP allowlist + session limits
- Insider threat (rogue admin) → 4-eyes + audit log + tamper-evidence
- Webhook spoofing → HMAC signature verification (already done)
- Race conditions on payment crediting → idempotent updateMany with status predicate (already done)
- Money disappearing in escrow → ledger + reconciliation widget catches imbalances
- No-bank-account silent failure → BlockedNoAccount status + notification + auto-unblock
- Lost SuperAdmin TOTP → recovery via re-bootstrap (logged + emails all admins)

### 15.3 Compliance notes (Nigeria)

- **NDPR (Nigeria Data Protection Regulation):** 7-year financial retention, audit log of PII access, right-to-erasure (account deletion already implemented)
- **CITA s.55:** business records 6+ years
- **CBN guidelines:** customer transaction history accessible for 7 years
