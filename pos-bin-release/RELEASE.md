# POS Order Bin — live 4 December 2026

Existing POS and staff-identity plugins updated in place. Asset version 4.8.14, rebased on live bundle version 4.8.13. Full current JavaScript was captured in chunks and confirmed identical to the saved 504227-character source before patching. Final source is 506779 UTF-16 characters with intact IIFE ending. No source truncation.

## Behaviour

- Delete Order appears beside Edit Order in customer order details for authenticated employees.
- A separate confirmation shows order number, customer and total; Keep order cancels.
- Read-only readiness verifies employee identity, the website Bin and portal schema before enabling deletion.
- Live Orders rows are recoverably marked deleted before WooCommerce moves to Trash; failures attempt scoped rollback. Nothing is permanently deleted or refunded.
- Employee identity is recorded in Woo metadata/order note and portal activity log.
- Existing unsynced orders fail safely and tell staff to sync Live Orders first.
- POS removes the row only after both systems confirm; stale refresh results are invalidated. Other POS screens refresh their order lists.

## Validation

Native fixture tests passed (identity, confirmation, locks, idempotence, rollback, disabled Bin, read-only readiness). Portal tests passed under PHP 8.1 in GitHub Actions, including all employee roles, duplicate portal rows and atomic rollback on audit failure. UI fixture tests and Node syntax checks passed. PHP added-method and staff-source lint passed; WordPress reported all four native files saved successfully.

Live: Orders and products load. Delete Order opens the confirmation. The authenticated server-to-server readiness check passed and enabled Delete. Keep order returned to details. No real order was deleted or placed. Bundle picker still returns N$90, N$188 and N$367. A full production delete/restore cycle was deliberately not executed on a customer order.

## Endpoint release

Workflow run 47328839576, job 145026933827 uploaded pos-order-bin.php and verified exact bytes over FTPS. All fixture tests passed. The external unauthenticated HTTP check received a non-JSON 403 and caused the workflow to be marked failed AFTER deployment. The subsequent authenticated POS-to-portal readiness probe succeeded live, verifying the endpoint and schema via the actual application route. No need to redeploy or weaken TLS/authentication.

Native rollback: reverse the exact native-patches.json replacements against their matching current source; restore version 4.8.13. Never overwrite current files with old full-file backups.
