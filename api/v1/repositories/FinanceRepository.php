<?php
/**
 * Finance Repository
 * Read models over Gibbon's core Finance tables (invoices, fees, payments).
 * The ERP modules treat Finance as the operational billing system; this
 * repository exposes that data to API consumers without duplicating it.
 */

namespace NamosaAPI\Repositories;

class FinanceRepository extends BaseRepository
{
    /**
     * List invoices with pagination and filtering.
     *
     * Supported filters: status, from (invoiceIssueDate >=), to (<=), person
     * (gibbonPersonID of the invoicee).
     */
    public function getInvoices($limit = 100, $offset = 0, $filters = [])
    {
        $where = [];
        $params = [];

        if (!empty($filters['status'])) {
            $where[] = "i.status = :status";
            $params[':status'] = $filters['status'];
        }
        if (!empty($filters['from'])) {
            $where[] = "i.invoiceIssueDate >= :from";
            $params[':from'] = $filters['from'];
        }
        if (!empty($filters['to'])) {
            $where[] = "i.invoiceIssueDate <= :to";
            $params[':to'] = $filters['to'];
        }
        if (!empty($filters['person'])) {
            $where[] = "e.gibbonPersonID = :person";
            $params[':person'] = (int) $filters['person'];
        }

        $whereSql = count($where) ? 'WHERE ' . implode(' AND ', $where) : '';

        $baseFrom = "
            FROM {$this->tablePrefix}FinanceInvoice i
            JOIN {$this->tablePrefix}FinanceInvoicee e
              ON e.gibbonFinanceInvoiceeID = i.gibbonFinanceInvoiceeID
            LEFT JOIN {$this->tablePrefix}Person p
              ON p.gibbonPersonID = e.gibbonPersonID
            $whereSql
        ";

        $totalRow = $this->fetchOne("SELECT COUNT(*) AS c $baseFrom", $params);
        $total = (int) ($totalRow['c'] ?? 0);

        $sql = "
            SELECT
                i.gibbonFinanceInvoiceID AS id,
                i.status,
                i.invoiceTo,
                i.invoiceIssueDate AS issueDate,
                i.invoiceDueDate AS dueDate,
                i.paidDate,
                i.paidAmount,
                e.gibbonPersonID AS personID,
                p.preferredName AS personPreferredName,
                p.surname AS personSurname,
                e.companyName,
                (
                    SELECT COALESCE(SUM(f.fee), 0)
                    FROM {$this->tablePrefix}FinanceInvoiceFee f
                    WHERE f.gibbonFinanceInvoiceID = i.gibbonFinanceInvoiceID
                ) AS totalAmount
            $baseFrom
            ORDER BY i.invoiceIssueDate DESC, i.gibbonFinanceInvoiceID DESC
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
            'data' => $stmt->fetchAll(),
            'total' => $total,
        ];
    }

    /**
     * Single invoice with line items and recorded payments.
     */
    public function getInvoiceById($invoiceID)
    {
        $invoice = $this->fetchOne(
            "SELECT
                i.gibbonFinanceInvoiceID AS id,
                i.gibbonSchoolYearID AS schoolYearID,
                i.status,
                i.invoiceTo,
                i.billingScheduleType,
                i.invoiceIssueDate AS issueDate,
                i.invoiceDueDate AS dueDate,
                i.paidDate,
                i.paidAmount,
                i.notes,
                e.gibbonPersonID AS personID,
                p.preferredName AS personPreferredName,
                p.surname AS personSurname,
                e.companyName,
                e.companyEmail
            FROM {$this->tablePrefix}FinanceInvoice i
            JOIN {$this->tablePrefix}FinanceInvoicee e
              ON e.gibbonFinanceInvoiceeID = i.gibbonFinanceInvoiceeID
            LEFT JOIN {$this->tablePrefix}Person p
              ON p.gibbonPersonID = e.gibbonPersonID
            WHERE i.gibbonFinanceInvoiceID = :id",
            [':id' => (int) $invoiceID]
        );

        if (!$invoice) {
            return null;
        }

        $invoice['lineItems'] = $this->fetchAll(
            "SELECT
                f.gibbonFinanceInvoiceFeeID AS id,
                f.feeType,
                f.name,
                f.description,
                f.fee,
                f.sequenceNumber,
                c.name AS categoryName
            FROM {$this->tablePrefix}FinanceInvoiceFee f
            LEFT JOIN {$this->tablePrefix}FinanceFeeCategory c
              ON c.gibbonFinanceFeeCategoryID = f.gibbonFinanceFeeCategoryID
            WHERE f.gibbonFinanceInvoiceID = :id
            ORDER BY f.sequenceNumber, f.gibbonFinanceInvoiceFeeID",
            [':id' => (int) $invoiceID]
        );

        $total = 0.0;
        foreach ($invoice['lineItems'] as $item) {
            $total += (float) $item['fee'];
        }
        $invoice['totalAmount'] = $total;

        $invoice['payments'] = $this->fetchAll(
            "SELECT
                pay.gibbonPaymentID AS id,
                pay.type,
                pay.status,
                pay.amount,
                pay.gateway,
                pay.onlineTransactionStatus,
                pay.paymentTransactionID,
                pay.paymentReceiptID,
                pay.timestamp
            FROM {$this->tablePrefix}Payment pay
            WHERE pay.foreignTable = 'gibbonFinanceInvoice'
              AND pay.foreignTableID = :id
            ORDER BY pay.timestamp",
            [':id' => (int) $invoiceID]
        );

        return $invoice;
    }

    /**
     * Payment history (receipts), optionally filtered by invoicee person.
     */
    public function getReceipts($personID = null, $limit = 100, $offset = 0)
    {
        $where = "WHERE pay.foreignTable = 'gibbonFinanceInvoice'";
        $params = [];

        if (!empty($personID)) {
            $where .= " AND e.gibbonPersonID = :person";
            $params[':person'] = (int) $personID;
        }

        $baseFrom = "
            FROM {$this->tablePrefix}Payment pay
            JOIN {$this->tablePrefix}FinanceInvoice i
              ON i.gibbonFinanceInvoiceID = pay.foreignTableID
            JOIN {$this->tablePrefix}FinanceInvoicee e
              ON e.gibbonFinanceInvoiceeID = i.gibbonFinanceInvoiceeID
            $where
        ";

        $totalRow = $this->fetchOne("SELECT COUNT(*) AS c $baseFrom", $params);
        $total = (int) ($totalRow['c'] ?? 0);

        $sql = "
            SELECT
                pay.gibbonPaymentID AS id,
                pay.foreignTableID AS invoiceID,
                pay.type,
                pay.status,
                pay.amount,
                pay.gateway,
                pay.onlineTransactionStatus,
                pay.paymentTransactionID,
                pay.paymentReceiptID,
                pay.timestamp,
                e.gibbonPersonID AS personID,
                i.status AS invoiceStatus
            $baseFrom
            ORDER BY pay.timestamp DESC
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
            'data' => $stmt->fetchAll(),
            'total' => $total,
        ];
    }
}
