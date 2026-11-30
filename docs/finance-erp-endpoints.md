# Finance & ERP Endpoints

Read-mostly endpoints over Gibbon's core Finance module and the ERP modules
([Accounting_module](https://github.com/tabarani/Accounting_module),
[ERP-Fees](https://github.com/tabarani/ERP-Fees),
[ERP-Assets](https://github.com/tabarani/ERP-Assets),
[Transport_Module](https://github.com/tabarani/Transport_Module)).

Finance stays the operational billing system (invoices, receipts, cashiering).
The ERP is the accounting system of record. These endpoints read from both,
but never write to the ledger: journal writes stay server-side in the modules
through the core posting API (`lib/posting_api.php`).

## Authentication

All endpoints require a bearer token (`POST /auth/token`) with the scopes
listed below. The `admin` scope bypasses scope checks, per the existing
middleware.

| Scope | Purpose |
| --- | --- |
| `finance:read` | Invoices and receipts |
| `erp:read` | Balances, assets, transport billing status |

## Finance

### GET /finance/invoices

List invoices with line-total amounts.

Query params: `status` (Pending, Issued, Paid, Paid - Partial, Cancelled,
Refunded), `from`, `to` (YYYY-MM-DD, on `invoiceIssueDate`), `person`
(gibbonPersonID of the invoicee), `limit` (max 200), `offset`.

Response: paginated list of invoices, each with `id`, `status`, `invoiceTo`,
`issueDate`, `dueDate`, `paidDate`, `paidAmount`, `totalAmount` (sum of line
items), `personID` / `companyName` of the invoicee.

### GET /finance/invoices/{id}

Invoice detail: header fields plus `lineItems` (fee type, name, description,
fee, category) and `payments` (from `gibbonPayment`).

### GET /finance/receipts

Payment history across invoices. Query params: `person`, `limit`, `offset`.

## ERP

### GET /erp/balance?person={gibbonPersonID}

Accounts-receivable balance for one invoicee person: total invoiced
(statuses Issued, Paid, Paid - Partial) vs total paid, the outstanding
`balance`, and a `byStatus` invoice breakdown.

### GET /erp/assets

Asset register summary from the ERP Assets module. Query params: `status`,
`category`, `limit`, `offset`. Returns 404 `MODULE_NOT_INSTALLED` when the
ERP Assets tables are absent.

### GET /erp/transport/billing-status?person={gibbonPersonID}

Billed transport periods for one person (period, frequency, amount, VAT mode,
status, linked invoice). Returns 404 `MODULE_NOT_INSTALLED` when the
Transport billing table is absent.

## Consumers

- Telegram mini-app ([yulpana_rag](https://github.com/tabarani/yulpana_rag),
  `miniapp/` folder): "my invoices", balance, payment history.
- RAG service ([rag_service](https://github.com/tabarani/rag_service)):
  finance answers grounded in live data.
- Identity ([IdentityReconciliation](https://github.com/tabarani/IdentityReconciliation)):
  person IDs resolved through the IdP before these endpoints are called.
