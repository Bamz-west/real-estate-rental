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
8. [SuperAdmin Bootstrap on EC2 — Step-by-Step (AWS Console + PM2)](#8-superadmin-bootstrap-on-ec2)
9. [AWS SES Email Verification — Step-by-Step](#9-aws-ses-email-verification)
10. [Admin Subdomain Architecture (AWS Amplify)](#10-admin-subdomain-architecture)
11. [User 2FA Plan](#11-user-2fa-plan)
12. [Lawyer Stamp on Lease](#12-lawyer-stamp-on-lease)
13. [Build Phases & Order of Execution](#13-build-phases)
14. [Day-One SuperAdmin Identities](#14-day-one-superadmins)
15. [Reference / Threat Model / Compliance](#15-reference)
16. [End-to-End Testing With Seeds](#16-e2e-testing)
17. [Two-Environment EC2 / PM2 Deployment Runbook](#17-deployment-runbook)
18. [Admin Levels — How They Work and How to Test Them](#18-admin-levels-explainer)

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
>
> **Deployment shape:** single EC2 host, AWS Console–driven (no CLI required), two backend processes managed by **PM2**:
>
> | PM2 process | Working dir | Env file | Port |
> |---|---|---|---|
> | `havyn-api-dev` | `/home/ec2-user/havyn/server` | `.env.development` | 3001 |
> | `havyn-api-prod` | `/home/ec2-user/havyn/server` | `.env.production` | 3002 |
>
> Both processes share one source tree but read different `.env.*` files. nginx (or ALB) terminates TLS and reverse-proxies `api.dev.havyn.homes` → :3001 and `api.havyn.homes` → :3002.

### 8.1 Pre-flight (one-time AWS setup — all via AWS Console)

**Step 1: Attach Cognito-admin IAM permissions to the EC2 instance role**

AWS Console → **IAM → Roles** → click the role attached to the EC2 instance → **Add permissions → Create inline policy** → JSON tab → paste:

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
        "cognito-idp:AdminDisableUser",
        "cognito-idp:AdminEnableUser",
        "cognito-idp:AdminUserGlobalSignOut",
        "cognito-idp:AdminListGroupsForUser",
        "cognito-idp:ListUsers",
        "cognito-idp:CreateGroup",
        "cognito-idp:ListGroups"
      ],
      "Resource": "arn:aws:cognito-idp:*:*:userpool/*"
    }
  ]
}
```

Name it `HavynCognitoAdminPolicy`. Save.

**Step 2: Create the four Cognito groups (AWS Console)**

AWS Console → **Cognito → User pools → `<your pool>` → Groups → Create group**. Repeat four times:

| Group name | Precedence | Description |
|---|---|---|
| `SuperAdmin` | 1 | Root authority. Manages other admins. |
| `Admin` | 10 | Operational ops. No admin-management. |
| `FinanceAdmin` | 20 | Refunds, escrow adjudication, P&L. |
| `SupportAdmin` | 30 | Tickets + FAQ. No financial access. |

(Lower precedence wins when a user is in multiple groups. Leave the IAM-role field blank — we don't use AWS Identity-Pool federated roles.)

**Step 3: Generate `BOOTSTRAP_SECRET` and `MFA_ENCRYPTION_KEY`**

On your local machine:

```bash
openssl rand -hex 32      # → BOOTSTRAP_SECRET
openssl rand -hex 32      # → MFA_ENCRYPTION_KEY
```

Save both to 1Password as **"Havyn EC2 Bootstrap Secret"** and **"Havyn MFA Encryption Key"**. The MFA key is permanent — losing it bricks every TOTP enrollment.

**Step 4: Stage env vars on EC2 (no CLI — use AWS Console "Session Manager")**

AWS Console → **EC2 → Instances** → select instance → **Connect → Session Manager → Connect**. This opens a browser shell on the EC2 host (no SSH keys, no bastion). Then:

```bash
sudo su - ec2-user
cd ~/havyn/server

# Edit production env. Use the editor you have (nano works).
nano .env.production
```

Append (or update) these lines in **`.env.production`**:

```bash
NODE_ENV=production
DATABASE_URL=postgresql://postgres:<prod-password>@re-rds.col2ku48o3v5.us-east-1.rds.amazonaws.com:5432/realestate?schema=public

AWS_REGION=us-east-1
COGNITO_USER_POOL_ID=us-east-1_WUf6NbFvH
COGNITO_CLIENT_ID=<existing-public-client-id>
ADMIN_COGNITO_CLIENT_ID=<admin-client-id-from-§10>

MFA_ENCRYPTION_KEY=<paste-from-1password>
BOOTSTRAP_SECRET=<paste-from-1password>          # REMOVE after bootstrap

ADMIN_ALLOWED_ORIGINS=https://admin.havyn.homes
SES_FROM_EMAIL=noreply@havyn.homes
SES_WEBHOOK_SECRET=<openssl rand -hex 32>
PAYSTACK_SECRET_KEY=sk_live_xxxxxxxxxxxx
ALLOWED_ORIGINS=https://havyn.homes,https://admin.havyn.homes
DEV_AUTH_BYPASS=false
PORT=3002
```

Repeat for **`.env.development`** with the dev RDS, Paystack test key, dev origins, and `PORT=3001`. **In dev `.env`, keep `DEV_AUTH_BYPASS=true` only if you genuinely want the dev-login flow active on `api.dev.havyn.homes` — most operators only enable it on localhost.**

PM2 reads each `.env` per-process (see §17 for the `ecosystem.config.js`).

**Step 5: Reload the prod process so it sees `BOOTSTRAP_SECRET`**

```bash
pm2 restart havyn-api-prod --update-env
pm2 logs havyn-api-prod --lines 30      # confirm clean startup
```

### 8.2 Run the bootstrap script

In the same Session Manager shell, on the EC2 host:

```bash
cd ~/havyn/server

# Load .env.production into the current shell so the script picks it up.
# (The script uses `dotenv/config` but we run it from a temp shell, so be
# explicit.)
export $(grep -v '^#' .env.production | xargs)

# The script is interactive — it will prompt twice (one prompt set per
# SuperAdmin) for email, name, and a temporary password. Defaults to the
# Day-One emails from §14.
npx ts-node scripts/bootstrap-super-admin.ts
```

Each run:
1. Verifies `BOOTSTRAP_SECRET` is set and ≥32 chars (refuses otherwise)
2. Refuses if `.bootstrap_complete` lock file already exists
3. Refuses if there's already an active SuperAdmin in the DB
4. Calls `cognito-idp:AdminCreateUser` with the temp password (suppresses the Cognito invite email — we send our own)
5. Adds user to the `SuperAdmin` Cognito group
6. Sets the temp password as `Permanent` so the operator can log straight in
7. Creates the `Admin` row in Postgres
8. Generates TOTP secret + 8 backup recovery codes
9. **Prints QR data URL + secret to the terminal** — paste the data URL into a browser to render the QR, then scan with Authy/1Password/Google Authenticator
10. **Prints backup codes once** — copy to 1Password
11. Writes `system.bootstrap.first_super_admin` audit row (hash-chained)

After both runs complete, `.bootstrap_complete` is written to the project root (one directory above `server/`).

### 8.3 Post-bootstrap (mandatory cleanup)

```bash
# Still on EC2 in the Session Manager shell
nano ~/havyn/server/.env.production
# DELETE the line: BOOTSTRAP_SECRET=...

pm2 restart havyn-api-prod --update-env

# Confirm the lock file exists
ls -la ~/havyn/.bootstrap_complete

# Confirm secret is gone from process env
pm2 env havyn-api-prod | grep -i bootstrap
# (should print nothing)
```

Subsequent bootstrap-script invocations will fail because:
- `BOOTSTRAP_SECRET` is no longer in the env
- `.bootstrap_complete` lock file exists
- An active SuperAdmin already exists in the DB

### 8.4 Recovery (if both SuperAdmin TOTP devices are lost)

1. Open Session Manager on the EC2 host
2. Add a fresh `BOOTSTRAP_SECRET` (new random value) to `.env.production`, save to 1Password
3. Delete `~/havyn/.bootstrap_complete`
4. **Manually delete the orphaned `Admin` row** in RDS (`DELETE FROM "Admin" WHERE email = '<recovering email>'`) and the matching Cognito user (Cognito Console → Users → delete) — the script refuses if either still exists
5. `pm2 restart havyn-api-prod --update-env` then re-run the script
6. The new run writes a `system.bootstrap.recovery` audit row that the daily reconciliation report flags to all surviving admins

Recovery is itself logged so abuse is visible in the audit trail.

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

**Step 5: Cognito App Client B (admin) — AWS Console**

AWS Console → **Cognito → User pools → `<your pool>` → App integration** tab → scroll to **App clients and analytics → Create app client**.

| Field | Value |
|---|---|
| App type | Public client |
| App client name | `havyn-admin` |
| Authentication flows | `ALLOW_USER_SRP_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH` (uncheck the rest) |
| ID token expiration | **1 hour** |
| Access token expiration | **1 hour** |
| Refresh token expiration | **1 hour** (forces refresh-token rotation aggressively for admins) |
| Prevent user existence errors | Enabled |
| Hosted UI → Allowed callback URLs | `https://admin.havyn.homes/auth/callback`, `https://admin.dev.havyn.homes/auth/callback`, `http://localhost:3000/auth/callback` |
| Hosted UI → Allowed sign-out URLs | `https://admin.havyn.homes/auth/logout`, `https://admin.dev.havyn.homes/auth/logout`, `http://localhost:3000/` |
| Read attributes | `email`, `name`, `custom:role` |
| Write attributes | `name` |

Save. AWS shows the new **App client ID** — copy it. This is your `ADMIN_COGNITO_CLIENT_ID`.

**App client A (havyn-public)** is your existing one (`1eq82fhcegpi99j7bgn8a302r1`) — leave it alone. The backend's `authMiddleware` already accepts tokens from either client when both env vars are set.

**Step 6: Backend env (PM2-managed `.env.production` and `.env.development`)**

Open Session Manager on EC2 → `nano ~/havyn/server/.env.production` and append:

```bash
COGNITO_USER_POOL_ID=us-east-1_WUf6NbFvH
COGNITO_CLIENT_ID=<existing-public-client-id>
ADMIN_COGNITO_CLIENT_ID=<from-step-5>
ADMIN_ALLOWED_ORIGINS=https://admin.havyn.homes
ALLOWED_ORIGINS=https://havyn.homes,https://admin.havyn.homes
```

Repeat for `.env.development` with the dev origins:

```bash
COGNITO_USER_POOL_ID=us-east-1_WUf6NbFvH
COGNITO_CLIENT_ID=<existing-public-client-id>
ADMIN_COGNITO_CLIENT_ID=<from-step-5>
ADMIN_ALLOWED_ORIGINS=https://admin.dev.havyn.homes
ALLOWED_ORIGINS=https://dev.havyn.homes,https://admin.dev.havyn.homes,http://localhost:3000
```

Then:

```bash
pm2 restart havyn-api-prod --update-env
pm2 restart havyn-api-dev --update-env
```

The `--update-env` flag is critical — without it PM2 keeps the old environment.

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

---

<a id="16-e2e-testing"></a>
## 16. End-to-End Testing With Seeds

> Goal: a single `npm run seed` boots a fully populated DB that exercises every admin tier, financial path, MFA gate, and 4-eyes flow without needing real Cognito or real Paystack.

### 16.1 What the seed produces

The seed (`server/prisma/seed.ts`) loads `seedData/*.json` plus a few programmatic inserts:

| File / step | Rows | Why |
|---|---|---|
| `location.json`, `manager.json`, `landlord.json`, `property.json`, `tenant.json`, `lease.json`, `application.json`, `payment.json` | unchanged | Existing rental graph |
| `admin.json` (rewritten) | 5 admins covering all 4 tiers (2 SuperAdmins, 1 Admin, 1 FinanceAdmin, 1 SupportAdmin) | E2E coverage of `requireAdminRole` |
| `platformSetting.json` (new) | `lawyerStampUrl`, `lawyerName`, `lawyerBarNumber` | Lease PDF stamping path has data |
| `propertyPayoutConfig.json` (new) | 3 rows: classic 95/5, Variant 2 (85.5/9.5/5), and a third 95/5 | Exercises both single-subaccount and Multi-Split branches in `paymentHandlers.ts` |
| `userMfa.json` (new) | One enrolled row per admin, with placeholder ciphertext | `isMfaEnrolled()` returns true so step-up MFA gate proceeds to freshness check |
| Programmatic: free Subscription per manager | unchanged | Subscription gate passes |
| Programmatic: `MfaVerification` per admin (timestamp = now) | 5 rows | `requireFreshMfa({ withinMinutes: 5 })` returns true so refunds, 4-eyes approvals, lawyer-stamp upload all succeed without a TOTP roundtrip |

The placeholder TOTP ciphertext in `userMfa.json` is intentionally non-decryptable: real verification (`verifyTotpCode`) will fail, but the dev-login flow doesn't go through TOTP at all. The freshness gate is satisfied entirely by the seeded `MfaVerification` row, which is what the dev-login operator wants.

### 16.2 How to run

```bash
cd server
npx prisma migrate deploy        # ensure schema is current
npm run seed
```

Re-running clears all dependent tables in the right order (see `deleteAllData()` in `seed.ts`) and re-inserts.

### 16.3 Day-One identities the seed creates (and that the dev-login picker exposes)

| cognitoId | Email | Tier | Use to test |
|---|---|---|---|
| `adm-cog-001` | `fabamiseadeolu@gmail.com` | SuperAdmin | Lawyer-stamp upload, admin invite, 4-eyes, platform settings |
| `adm-cog-002` | `deolubamise@gmail.com` | SuperAdmin | Second approver in 4-eyes flow (refunds ≥ ₦1M) |
| `adm-cog-003` | `shade@havyn.ng` | Admin | Listing approve/reject, user verify, support tickets |
| `adm-cog-004` | `tayo@havyn.ng` | FinanceAdmin | P&L dashboard, refunds, escrow adjudication, payout config |
| `adm-cog-005` | `bisi@havyn.ng` | SupportAdmin | Tickets only — confirm financial routes return 403 |

### 16.4 Smoke checklist after seeding (paste into a tracker)

- [ ] `GET /admin/financial/pnl` succeeds as `adm-cog-004` (FinanceAdmin), 403s as `adm-cog-005` (SupportAdmin)
- [ ] `POST /admin/settings/lawyer-stamp` succeeds as `adm-cog-001` (SuperAdmin + fresh MFA)
- [ ] `POST /admin/four-eyes/:id/approve` accepts the second SuperAdmin's call (use `adm-cog-002` to approve a request initiated by `adm-cog-001`)
- [ ] `GET /admin/audit-log` returns the seeded `system.bootstrap.first_super_admin` rows + `verify` endpoint reports chain integrity
- [ ] `GET /admin/email-suppressions` returns `[]` initially; POST a synthetic SES bounce JSON to `/ses/webhook?secret=$SES_WEBHOOK_SECRET` and confirm the address shows up
- [ ] `GET /admin/properties/2/payout-config` returns Variant 2 (85.5/9.5/5)
- [ ] Open `/dev-login` on localhost, pick each admin tier, confirm the dashboard renders the menu items their role permits

---

<a id="17-deployment-runbook"></a>
## 17. Two-Environment EC2 / PM2 Deployment Runbook

> One EC2 instance, one source tree, two Node processes — one for dev, one for prod. PM2 + `ecosystem.config.js` selects which `.env.*` each process reads.

### 17.1 PM2 ecosystem file

Create `server/ecosystem.config.js`:

```javascript
module.exports = {
  apps: [
    {
      name: "havyn-api-dev",
      script: "dist/index.js",
      cwd: "/home/ec2-user/havyn/server",
      env_file: ".env.development",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "512M",
      out_file: "/home/ec2-user/.pm2/logs/havyn-api-dev.out.log",
      error_file: "/home/ec2-user/.pm2/logs/havyn-api-dev.err.log",
      time: true,
    },
    {
      name: "havyn-api-prod",
      script: "dist/index.js",
      cwd: "/home/ec2-user/havyn/server",
      env_file: ".env.production",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "1G",
      out_file: "/home/ec2-user/.pm2/logs/havyn-api-prod.out.log",
      error_file: "/home/ec2-user/.pm2/logs/havyn-api-prod.err.log",
      time: true,
    },
  ],
};
```

> PM2's `env_file` directive (PM2 ≥ 5.4) loads the file at start. On older PM2 versions, replace with `env: { ...require('dotenv').parse(fs.readFileSync('.env.production')) }`.

### 17.2 First-time install on EC2 (AWS Console Session Manager)

```bash
# Open EC2 Console → Connect → Session Manager
sudo su - ec2-user
sudo yum install -y nodejs git
sudo npm install -g pm2

git clone https://github.com/<you>/havyn.git ~/havyn
cd ~/havyn/server
npm ci
npx prisma migrate deploy
npm run build      # → dist/

# Stage env files (paste from 1Password)
nano .env.development
nano .env.production

# Boot both processes
pm2 start ecosystem.config.js
pm2 save
pm2 startup           # follow the printed instruction once to register PM2 with systemd
```

### 17.3 nginx reverse proxy (one nginx, two upstreams)

```nginx
# /etc/nginx/conf.d/havyn-api.conf

server {
  listen 443 ssl http2;
  server_name api.havyn.homes;
  ssl_certificate     /etc/letsencrypt/live/api.havyn.homes/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/api.havyn.homes/privkey.pem;

  client_max_body_size 6m;

  location / {
    proxy_pass http://127.0.0.1:3002;     # havyn-api-prod
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}

server {
  listen 443 ssl http2;
  server_name api.dev.havyn.homes;
  ssl_certificate     /etc/letsencrypt/live/api.dev.havyn.homes/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/api.dev.havyn.homes/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3001;     # havyn-api-dev
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

The Express app already calls `app.set("trust proxy", 1)` so `req.ip` reflects the real client when fronted by nginx.

### 17.4 Routine deployment (no downtime)

```bash
# Session Manager → ec2-user → ~/havyn/server
git pull
npm ci
npx prisma migrate deploy        # additive migrations only — see §17.5
npm run build

# Reload one process at a time so the other absorbs traffic
pm2 reload havyn-api-prod --update-env
pm2 reload havyn-api-dev --update-env

pm2 status                        # confirm both online
pm2 logs havyn-api-prod --lines 100 --nostream
```

### 17.5 Migrations on a live process

`prisma migrate deploy` only runs migrations that have already been generated locally and committed. To roll out:

1. Locally: `npx prisma migrate dev --name <descriptive_name>` against your local DB
2. Commit the generated `prisma/migrations/<timestamp>_<name>/` directory
3. Push, then on EC2: `git pull && npx prisma migrate deploy`
4. Then `pm2 reload` (in that order — schema first, code second)

Destructive migrations (DROP, ALTER … DROP COLUMN) are not safe with this workflow — split into expand → backfill → contract phases across two deploys.

### 17.6 Subdomain routing (Amplify side)

| Frontend host | Amplify branch | Backend it talks to (`NEXT_PUBLIC_API_BASE_URL`) | Notes |
|---|---|---|---|
| `havyn.homes` | `main` | `https://api.havyn.homes` | Public users only; Next.js middleware 404s `/admin/*` |
| `admin.havyn.homes` | `main` | `https://api.havyn.homes` | Same Amplify build; Next.js middleware redirects non-`/admin/*` paths |
| `dev.havyn.homes` | `dev` | `https://api.dev.havyn.homes` | Dev branch, dev DB |
| `admin.dev.havyn.homes` | `dev` | `https://api.dev.havyn.homes` | Dev admin |

Set `NEXT_PUBLIC_API_BASE_URL` per branch in **Amplify Console → App settings → Environment variables** (per-branch overrides). Same for `NEXT_PUBLIC_AWS_COGNITO_USER_POOL_CLIENT_ID` if dev should target the dev App Client B.

### 17.7 Logs, alerts, rollbacks

- **Logs:** `pm2 logs havyn-api-prod` or via `~/.pm2/logs/*.log`. For alerting, ship `~/.pm2/logs/havyn-api-prod.err.log` to CloudWatch Logs via the CloudWatch agent (Console → CloudWatch → "Install agent" wizard).
- **Process alerts:** PM2 Plus (`pm2 link`) gives memory + crash alerts free for 1 process.
- **Rollback:** `git checkout <prev-sha> && npm ci && npm run build && pm2 reload havyn-api-prod --update-env`. Migrations rarely need rollback because we only ship additive ones (§17.5).

---

<a id="18-admin-levels-explainer"></a>
## 18. Admin Levels — How They Work and How to Test Them

### 18.1 The two-layer authorization model

Every `/admin/*` route runs through **two layers** stacked in `routes/adminRoutes.ts`:

```
1. adminOriginMiddleware     →  enforces Origin/Referer is in ADMIN_ALLOWED_ORIGINS (no-op if env unset)
2. authMiddleware(["admin"]) →  validates Cognito JWT + checks coarse role from custom:role attribute
                                (or, in dev, accepts x-dev-user-id + x-dev-user-role headers)
3. requireAdminRole([...])   →  per-route: loads Admin row from DB, checks fine-grained tier
4. requireFreshMfa()         →  for sensitive routes: checks MfaVerification within last N minutes
```

The Cognito JWT only knows `custom:role: "admin"`. The **tier** (SuperAdmin / Admin / FinanceAdmin / SupportAdmin) lives in the `Admin` table and is checked at runtime by `requireAdminRole`. This separation is intentional: tier changes don't require a Cognito-side group change to take effect.

### 18.2 Tier permission matrix (authoritative — derived from the route file)

| Route | Tier required | Extra gate |
|---|---|---|
| `GET /admin/me/:cognitoId` | any admin | – |
| `GET /admin/listings`, `/admin/listings/pending` | any admin | – |
| `PUT /admin/listings/:id/approve\|reject\|suspend\|verify` | any admin | – |
| `GET /admin/users`, `/admin/users/pending-verifications` | any admin | – |
| `PUT /admin/users/:cognitoId/verify` | any admin | – |
| `GET /admin/reports`, `PUT /admin/reports/:id/...` | any admin | – |
| `GET /admin/support/...` | any admin | – |
| `GET /admin/financial/overview\|escrow\|transactions` | any admin (read-only) | – |
| `GET /admin/financial/pnl`, `.../export` | **FinanceAdmin** (or SuperAdmin) | – |
| `GET /admin/email-suppressions`, `DELETE …` | any admin | – |
| `POST /admin/settings/lawyer-stamp` | **SuperAdmin** | requireFreshMfa(5min) |
| `PUT /admin/settings` | **SuperAdmin** | requireFreshMfa(5min) |
| `GET /admin/audit-log`, `…/verify`, `…/export` | any admin (full chain visible) | – |
| `GET /admin/four-eyes`, `POST …/approve\|reject` | any admin | requireFreshMfa(5min) |
| `GET /admin/properties/:id/payout-config`, `PUT …` | **FinanceAdmin** | – |
| `GET /admin/deposit-claims`, `POST …/adjudicate` | **FinanceAdmin** | – |
| `GET /admin/admins` | **SuperAdmin** | – |
| `PUT /admin/admins/:id/deactivate\|reactivate\|role` | **SuperAdmin** | requireFreshMfa(5min) |
| `GET /admin/invitations` | **SuperAdmin** | – |
| `POST /admin/invitations` | **SuperAdmin** | requireFreshMfa(5min) |
| `DELETE /admin/invitations/:id` | **SuperAdmin** | requireFreshMfa(5min) |
| `POST /admin/invitations/:id/activate` | **SuperAdmin (≠ inviter)** | requireFreshMfa(5min) — 4-eyes enforced inside controller |
| `POST /admin-invite/accept` | **public** (token in body) | rate-limited |

`requireFinanceAdmin()` accepts `[SuperAdmin, FinanceAdmin]`. `requireSupportAdmin()` accepts `[SuperAdmin, Admin, SupportAdmin, SupportAgent]`. The deprecated tiers (`ContentModerator`, `SupportAgent`) still pass legacy gates so old DB rows keep working — drop them once all users are migrated.

### 18.3 Testing in localhost (zero AWS cost)

Set in `server/.env`:

```bash
NODE_ENV=development
DEV_AUTH_BYPASS=true
# Leave ADMIN_ALLOWED_ORIGINS UNSET so the origin middleware is a no-op
```

Set in `client/.env`:

```bash
NEXT_PUBLIC_DEV_AUTH_BYPASS=true
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001
```

Then:

```bash
# Terminal 1
cd server && npm run dev

# Terminal 2
cd server && npm run seed       # creates the 5-tier admin set + MFA freshness rows

# Terminal 3
cd client && npm run dev
```

Open `http://localhost:3000/dev-login`. You'll see five admin buttons, each labelled with its tier. Click one → it stores `{ id, role: "admin" }` in `localStorage` and redirects to the admin dashboard. Every API call from then on includes `x-dev-user-id` + `x-dev-user-role: admin` headers; `authMiddleware`'s `isDevBypass` short-circuits the JWT check, and `requireAdminRole` queries the seeded `Admin` row to read the tier.

**Confirm the matrix is enforced:**

| Pick this user | Hit | Expected |
|---|---|---|
| Bisi (SupportAdmin) | `GET /admin/financial/pnl` | 403 `insufficient_role` |
| Tayo (FinanceAdmin) | `GET /admin/financial/pnl` | 200 |
| Tayo (FinanceAdmin) | `POST /admin/settings/lawyer-stamp` | 403 `insufficient_role` (needs SuperAdmin) |
| Adeolu (SuperAdmin) | `POST /admin/settings/lawyer-stamp` | 200 (seed pre-fresh-MFA covers the step-up gate) |

### 18.4 Testing on `dev.havyn.homes` (real Cognito, real DB)

Two options for the dev environment:

**Option A — keep `DEV_AUTH_BYPASS=true` on `api.dev.havyn.homes`** (least friction; only safe because the dev API is internal)
- The dev-login page on `dev.havyn.homes` works the same as localhost
- Dev DB needs to have been seeded with the same 5 admins (run `npm run seed` against the dev `DATABASE_URL` once, then never again — re-seeding wipes real test data)

**Option B — real Cognito on dev** (mirrors prod exactly; recommended once dev stabilizes)
- `DEV_AUTH_BYPASS=false` on `api.dev.havyn.homes`
- Run the bootstrap script once against the dev pool to provision SuperAdmins
- Use real TOTP for step-up MFA — slower to test but catches MFA-flow bugs

Switch between A and B by editing `.env.development` and `pm2 restart havyn-api-dev --update-env`.

### 18.5 Testing on production (`havyn.homes`)

Production never has `DEV_AUTH_BYPASS=true`. Authentication is real Cognito. To exercise tiers without burning a real admin's TOTP:

1. Use the bootstrap script to provision the two SuperAdmins (§8.2)
2. From the SuperAdmin UI, send admin invitations to test addresses for each tier (Admin, FinanceAdmin, SupportAdmin)
3. Each invitee enrolls TOTP through the in-app flow
4. Day-Two onwards: use those test admins for tier-specific QA. They are real DB rows — track them in 1Password.

### 18.6 Frontend tier enforcement

**Same Next.js app, same git branch.** Admin pages live at `client/src/app/(dashboard)/admin/*`. The "subdomain" is just two custom domains in Amplify pointing at the same build; `client/middleware.ts` reads the request `Host` header and blocks `/admin/*` on the app host (302 to admin host) and blocks non-admin routes on the admin host (302 to `/admin/dashboard`). On `localhost`, the middleware is a no-op so dev-login works unchanged.

Three frontend pieces work together:

1. **`client/src/lib/adminTiers.ts`** — single source of truth for which tiers can see which routes. The matrix here mirrors §18.2.
2. **`client/src/components/AppSidebar.tsx`** — calls `canAccessAdminRoute(adminTier, href)` to filter the admin nav. The tier comes from `authUser.userInfo.role` (the DB Admin row, not the Cognito JWT).
3. **`client/src/components/RequireAdminTier.tsx`** — wraps every admin page so direct URL navigation by the wrong tier renders a clean "section restricted" card instead of a half-loaded page hitting 403s. Each existing admin page (`dashboard`, `listings`, `users`, `subscriptions`, `fraud`, `finance`, `refunds`, `reports`, `support`) plus the new SuperAdmin pages exports a `Guarded` wrapper.

**New SuperAdmin pages shipped with this PR:**

| Page | Allowed tiers | Backend |
|---|---|---|
| `/admin/admins` | SuperAdmin | `GET /admin/admins`, `PUT /admin/admins/:id/...` |
| `/admin/admins` (invite + activate flow) | SuperAdmin | `POST /admin/invitations`, `POST /admin/invitations/:id/activate`, `DELETE /admin/invitations/:id` |
| `/admin/audit` | SuperAdmin, FinanceAdmin | `GET /admin/audit-log` |
| `/admin/four-eyes` | SuperAdmin, FinanceAdmin | `GET /admin/four-eyes`, `POST .../approve\|reject` |
| `/admin/settings` | SuperAdmin | `GET /admin/settings`, `PUT /admin/settings` |
| `/admin-invite/accept?token=...` | public | `POST /admin-invite/accept` (token-gated, rate-limited) |

The invitation flow is two-step on purpose: invitee accepts (creates Cognito user + Admin row with `isActive=false`), then a **different** SuperAdmin must call `/activate` to flip `isActive=true`. The controller refuses if `invitedBy === callerId` (4-eyes enforcement).

### 18.7 Common dev-environment failures and their fixes

| Symptom | Cause | Fix |
|---|---|---|
| `401 Unauthorized: No token provided` on dev-login | `DEV_AUTH_BYPASS` not `true` in server env | Add `DEV_AUTH_BYPASS=true` to `.env`, restart server |
| Same as above but env is right | `NODE_ENV` is undefined or not `development` | Add `NODE_ENV=development` to `.env` (Node doesn't auto-set it) |
| 403 `admin_origin_required` on localhost | `ADMIN_ALLOWED_ORIGINS` set without including `http://localhost:3000` | Either unset it locally (legacy mode) or add the localhost origin |
| 403 `insufficient_role` for SuperAdmin actions | Picked the wrong dev user | Pick `adm-cog-001` or `adm-cog-002` — tier badge is shown on the picker |
| 403 `mfa_required` on refunds/payouts/lawyer-stamp | Re-seed required after `MfaVerification` rows expired (5-min window) | `npm run seed` again, or hit `/mfa/verify` with a real code |
| 403 `mfa_not_enrolled` | UserMfa row missing for the chosen admin | Re-seed; confirm `userMfa.json` was loaded in `seed.ts` |
| Dev login picker shows "Dev login is disabled" | Client missing `NEXT_PUBLIC_DEV_AUTH_BYPASS=true` | Add to `client/.env`, restart `next dev` |

