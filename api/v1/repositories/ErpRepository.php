<?php
/**
 * ERP Repository
 * Read models over the ERP module tables (ledger-adjacent data: AR balances,
 * asset register, transport billing). Journal writes stay server-side in the
 * modules through the core posting API; this repository is read-only.
 *
 * ERP add-on tables only exist when the corresponding module is installed,
 * so every query against them is guarded by a table-existence check.
 */

namespace NamosaAPI\Repositories;

class ErpRepository extends BaseRepository
{
    /**
     * Accounts-receivable balance for one invoicee person:
     * invoices issued (Issued / Paid / Paid - Partial) vs amounts paid.
     */
    public function getBalance($personID)
    {
        $row = $this->fetchOne(
            "SELECT
                COALESCE(SUM(lines.lineTotal), 0) AS invoiced,
                COALESCE(SUM(i.paidAmount), 0) AS paid,
                COUNT(i.gibbonFinanceInvoiceID) AS invoiceCount
            FROM {$this->tablePrefix}FinanceInvoice i
            JOIN {$this->tablePrefix}FinanceInvoicee e
              ON e.gibbonFinanceInvoiceeID = i.gibbonFinanceInvoiceeID
            LEFT JOIN (
                SELECT gibbonFinanceInvoiceID, COALESCE(SUM(fee), 0) AS lineTotal
                FROM {$this->tablePrefix}FinanceInvoiceFee
                GROUP BY gibbonFinanceInvoiceID
            ) lines ON lines.gibbonFinanceInvoiceID = i.gibbonFinanceInvoiceID
            WHERE e.gibbonPersonID = :person
              AND i.status IN ('Issued', 'Paid', 'Paid - Partial')",
            [':person' => (int) $personID]
        );

        $byStatus = $this->fetchAll(
            "SELECT
                i.status,
                COUNT(*) AS invoiceCount,
                COALESCE(SUM(i.paidAmount), 0) AS paidAmount
            FROM {$this->tablePrefix}FinanceInvoice i
            JOIN {$this->tablePrefix}FinanceInvoicee e
              ON e.gibbonFinanceInvoiceeID = i.gibbonFinanceInvoiceeID
            WHERE e.gibbonPersonID = :person
            GROUP BY i.status",
            [':person' => (int) $personID]
        );

        $invoiced = (float) ($row['invoiced'] ?? 0);
        $paid = (float) ($row['paid'] ?? 0);

        return [
            'personID' => (int) $personID,
            'invoiced' => $invoiced,
            'paid' => $paid,
            'balance' => round($invoiced - $paid, 2),
            'invoiceCount' => (int) ($row['invoiceCount'] ?? 0),
            'byStatus' => $byStatus,
        ];
    }

    /**
     * Asset register summary (ERP Assets module).
     * Returns ['installed' => false] when the module's tables are absent.
     */
    public function getAssets($limit = 100, $offset = 0, $filters = [])
    {
        if (!$this->tableExists('AccountingAsset')) {
            return ['installed' => false, 'data' => [], 'total' => 0];
        }

        $where = [];
        $params = [];

        if (!empty($filters['status'])) {
            $where[] = "a.status = :status";
            $params[':status'] = $filters['status'];
        }
        if (!empty($filters['category'])) {
            $where[] = "a.gibbonAccountingAssetCategoryID = :category";
            $params[':category'] = (int) $filters['category'];
        }

        $whereSql = count($where) ? 'WHERE ' . implode(' AND ', $where) : '';

        $baseFrom = "
            FROM {$this->tablePrefix}AccountingAsset a
            LEFT JOIN {$this->tablePrefix}AccountingAssetCategory c
              ON c.gibbonAccountingAssetCategoryID = a.gibbonAccountingAssetCategoryID
            $whereSql
        ";

        $totalRow = $this->fetchOne("SELECT COUNT(*) AS c $baseFrom", $params);
        $total = (int) ($totalRow['c'] ?? 0);

        $sql = "
            SELECT
                a.gibbonAccountingAssetID AS id,
                a.assetCode,
                a.name,
                c.name AS categoryName,
                a.purchaseDate,
                a.purchaseCost,
                a.salvageValue,
                a.usefulLifeYears,
                a.depreciationMethod,
                a.location,
                a.serialNumber,
                a.status
            $baseFrom
            ORDER BY a.assetCode
            LIMIT :limit OFFSET :offset
        ";

        $stmt = $this->db->prepare($sql);
        foreach ($params as $key => $value) {
            $stmt->bindValue($key, $value);
        }
        $stmt->bindValue(':limit', (int) $limit, \PDO::PARAM_INT);
        $stmt->bindValue(':offset', (int) $offset, \PDO::PARAM_INT);
        $stmt->execute();

        return [
            'installed' => true,
            'data' => $stmt->fetchAll(),
            'total' => $total,
        ];
    }

    /**
     * Transport billing status per person (Transport module billing table).
     * Returns ['installed' => false] when the table is absent.
     */
    public function getTransportBillingStatus($personID)
    {
        if (!$this->tableExists('AccountingTransportBill')) {
            return ['installed' => false, 'personID' => (int) $personID, 'periods' => []];
        }

        $periods = $this->fetchAll(
            "SELECT
                periodStart,
                periodEnd,
                frequency,
                amount,
                vatMode,
                status,
                gibbonFinanceInvoiceID AS invoiceID
            FROM {$this->tablePrefix}AccountingTransportBill
            WHERE gibbonPersonID = :person
            ORDER BY periodStart DESC",
            [':person' => (int) $personID]
        );

        return [
            'installed' => true,
            'personID' => (int) $personID,
            'periods' => $periods,
        ];
    }

    /**
     * Check whether an ERP module table exists (module installed).
     */
    private function tableExists($table)
    {
        $row = $this->fetchOne(
            "SHOW TABLES LIKE :table",
            [':table' => $this->tablePrefix . $table]
        );

        return !empty($row);
    }
}
