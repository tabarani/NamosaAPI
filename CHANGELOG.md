# Changelog

All notable changes to NamosaAPI are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Finance endpoints (read-only, scope `finance:read`):
  `GET /finance/invoices`, `GET /finance/invoices/{id}`,
  `GET /finance/receipts`. See `docs/finance-erp-endpoints.md`.
- ERP endpoints (read-mostly, scope `erp:read`):
  `GET /erp/balance`, `GET /erp/assets`,
  `GET /erp/transport/billing-status`.
- `FinanceRepository` and `ErpRepository` read models over the core Finance
  tables and the ERP module tables, with table-existence guards for modules
  that are not installed.
