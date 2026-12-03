# Security Audit & Verification Walkthrough

# Security Summary

**Reviewed Files**: 121
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Relative URL Validation | `lib/security.ts` | 68 | `sanitizeUrl()` allowed strings starting with `//` (protocol-relative external redirects) as relative paths. | Medium | Fixed | Explicitly rejected `//` and `/\\` prefixes before returning local relative paths. |
| Refunded Buy Order Reactivation | `app/api/admin/orders/[id]/route.ts` | 63 | Admin status transitions blocked changes on `completed` orders, but allowed reopening a `rejected`/`cancelled` wallet-funded buy order that had already refunded LYD to the user wallet. | High | Fixed | Added a pre-check blocking any status transition out of `rejected` or `cancelled` once a wallet-funded buy order has been refunded. |
| Wallet Order Resubmission Scope | `app/api/orders/[id]/route.ts` | 62 | During `needs_edit` resubmission on a wallet-funded buy order, callers could supply `senderBank`, `transferReference`, or `receiptUrl` fields in the payload. | Medium | Fixed | Checked `isWalletFundedBuyOrder` on `PATCH` and restricted edits on wallet-funded buy orders strictly to `customerWalletAddress`, while requiring `/api/files/receipts/` on direct-pay receipts. |
| Receipt Origin & Fallback Idempotency | `app/api/wallet/route.ts`, `app/api/wallet/topups/[id]/route.ts`, `app/api/orders/buy/route.ts` | 121 / 30 / 110 | Receipt URLs accepted any sanitized `http(s)` URL instead of platform-uploaded receipts, and missing client `idempotencyKey` values fell back to deterministic keys without a unique nonce. | Medium | Fixed | Enforced `/api/files/receipts/` prefix validation on all customer receipt submissions and used `crypto.randomUUID()` when `idempotencyKey` is omitted. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `.env.example`, `lib/supabase.ts`, `lib/resala.ts`, `lib/push.ts`, `lib/security.ts` | Private credentials (`SUPABASE_SERVICE_ROLE_KEY`, `RESALA_API_TOKEN`, `VAPID_PRIVATE_KEY`, `TELEGRAM_BOT_TOKEN`, `ADMIN_PASSCODE`, `SESSION_SECRET`) stay strictly server-side via `process.env` with no secret leaks to client bundles. |
| Internal Storage Isolation | `lib/db.ts`, `app/api/site-config/route.ts` | Internal keys prefixed with `__` (such as `__wallet_state`, `__vapid_keys`, `__admin_credential_hash`, `__site_analytics`) are stripped from `getSiteContent()` and public config responses. |
| Wallet Balance Concurrency & Ledger | `lib/db.ts`, `app/api/orders/buy/route.ts`, `app/api/admin/wallet/**` | All LYD balance debits, top-up credits, admin adjustments, and automatic single-shot refunds execute sequentially under a server mutex (`__zarnixWalletMutex`) with double-credit and double-refund guards. |
| File Access & Upload Validation | `app/api/upload/route.ts`, `app/api/files/[...path]/route.ts` | Uploads verify actual file magic bytes (`PNG`, `JPG`, `WEBP`, `PDF`), store private documents under user-ID folders, normalize paths with `path.resolve`, and enforce strict ownership or scoped admin permissions (`X-Content-Type-Options: nosniff`). |
| Auth, Sessions & Origin Checks | `lib/auth.ts`, `lib/security.ts`, `app/api/auth/**` | HttpOnly/Secure/SameSite=None partitioned cookies + timing-safe secret/OTP verification, account ban revocation, role-based staff permissions, rate limits on auth/contact/analytics endpoints, and `verifyOrigin()` checks on all state-changing routes. |
| Dependency Hygiene | `package.json`, `bun.lock` | Removed unused heavy packages; `bun audit` shows only dev/build-tool transitive advisories (`cross-spawn`, `postcss`, `tar`) with zero exposed runtime database/auth secrets. |

---

## PoC Verification

### 1. Reopening a Refunded Wallet-Funded Buy Order
#### Summary
| Field | Value |
|---|---|
| Issue Type | Double-Benefit State Transition After Refund |
| Impact | High |
| Affected File | `app/api/admin/orders/[id]/route.ts:63` |
| Test Scenario | `PATCH /api/admin/orders/<id>` attempting `{ "status": "completed" }` on a `rejected` wallet-paid buy order whose LYD was already refunded (`wallet_refunded_at != null`). |

#### How It Was Fixed
Added a guard checking `walletMetaPrecheck?.wallet_refunded_at || isWalletFundedBuyOrder(order, walletMetaPrecheck)` whenever the current order status is `rejected` or `cancelled`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin request enters `PATCH /api/admin/orders/[id]` | Origin and `orders` permission verified |
| 2 | Handler loads `order` and `walletMetaPrecheck` at lines 30 & 63 | Confirms `order.status === 'rejected'` and `wallet_refunded_at` is populated |
| 3 | Condition at lines 64–76 triggers | **Rejected with HTTP 400** before `db.updateOrder()` runs |

#### Conclusion
**Fix Verified** - Once a wallet-funded buy order is rejected or cancelled and refunded, it can never be transitioned back to active/completed.

### 2. Forging Non-Wallet Fields or External Receipt URLs
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Field Update & External URL Injection |
| Impact | Medium |
| Affected File | `app/api/orders/[id]/route.ts:62`, `app/api/wallet/route.ts:120`, `lib/security.ts:68` |
| Test Scenario | Submitting `receiptUrl: "//evil.example/payload.png"` or `https://external.example/track.png` to `POST /api/wallet` or `PATCH /api/orders/[id]`. |

#### How It Was Fixed
Blocked protocol-relative `//` URLs in `sanitizeUrl()` and enforced the `/api/files/receipts/` prefix on all receipt submissions, while locking wallet-funded `buy` order edits to `customerWalletAddress` only.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload arrives at `POST /api/wallet` or `PATCH /api/orders/[id]` | Origin and authenticated user session verified |
| 2 | `sanitizeUrl()` rejects `//evil.example/...`; prefix check checks `.startsWith('/api/files/receipts/')` | External or protocol-relative receipt URL is rejected |
| 3 | For wallet-paid buy orders, non-wallet fields are bypassed at `app/api/orders/[id]/route.ts:65` | **Rejected with HTTP 400 / Ignored Safely** |

#### Conclusion
**Fix Verified** - Customer receipts must originate from validated `/api/upload` storage paths, and wallet-paid buy orders cannot be disguised as direct bank transfers.
