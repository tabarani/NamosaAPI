<?php
/**
 * Finance Controller
 * Read-only endpoints over Gibbon's core Finance module (invoices, receipts).
 * Finance stays the operational billing system; the ERP modules post its
 * data into the ledger server-side.
 */

namespace NamosaAPI\Controllers;

use NamosaAPI\Lib\Response;
use NamosaAPI\Repositories\FinanceRepository;

class FinanceController extends BaseController
{
    private $repository;

    public function __construct()
    {
        parent::__construct();
        $this->repository = new FinanceRepository();
    }

    /**
     * GET /finance/invoices
     * List invoices. Query params: status, from, to (YYYY-MM-DD), person, limit, offset.
     */
    public function index()
    {
        $limit = (int) ($_GET['limit'] ?? 100);
        $offset = (int) ($_GET['offset'] ?? 0);
        $limit = min($limit, 200); // Max 200 per page

        $filters = [
            'status' => $_GET['status'] ?? null,
            'from' => $this->validDate($_GET['from'] ?? null),
            'to' => $this->validDate($_GET['to'] ?? null),
            'person' => $_GET['person'] ?? null,
        ];

        if (isset($_GET['from']) && $filters['from'] === null) {
            Response::error('Invalid from date, expected YYYY-MM-DD', 400, 'VALIDATION_ERROR');
        }
        if (isset($_GET['to']) && $filters['to'] === null) {
            Response::error('Invalid to date, expected YYYY-MM-DD', 400, 'VALIDATION_ERROR');
        }

        $result = $this->repository->getInvoices($limit, $offset, $filters);

        $baseUrl = $this->getBaseUrl() . '/finance/invoices';

        Response::paginated(
            $result['data'],
            $result['total'],
            $limit,
            $offset,
            $baseUrl,
            array_filter($filters)
        );
    }

    /**
     * GET /finance/invoices/{id}
     * Invoice detail with line items and recorded payments.
     */
    public function show($id)
    {
        if (empty($id)) {
            Response::error('Invoice ID is required', 400, 'VALIDATION_ERROR');
        }

        $invoice = $this->repository->getInvoiceById($id);

        if (!$invoice) {
            Response::error('Invoice not found', 404, 'NOT_FOUND');
        }

        Response::success($invoice, 'Invoice retrieved successfully');
    }

    /**
     * GET /finance/receipts
     * Payment history. Query params: person, limit, offset.
     */
    public function receipts()
    {
        $limit = (int) ($_GET['limit'] ?? 100);
        $offset = (int) ($_GET['offset'] ?? 0);
        $limit = min($limit, 200);

        $personID = !empty($_GET['person']) ? (int) $_GET['person'] : null;

        $result = $this->repository->getReceipts($personID, $limit, $offset);

        $baseUrl = $this->getBaseUrl() . '/finance/receipts';

        $filters = [];
        if ($personID) {
            $filters['person'] = $personID;
        }

        Response::paginated(
            $result['data'],
            $result['total'],
            $limit,
            $offset,
            $baseUrl,
            $filters
        );
    }

    /**
     * Helper: validate a YYYY-MM-DD date, return it or null.
     */
    private function validDate($value)
    {
        if (empty($value)) {
            return null;
        }
        $dt = \DateTime::createFromFormat('Y-m-d', $value);
        if (!$dt || $dt->format('Y-m-d') !== $value) {
            return null;
        }
        return $value;
    }

    /**
     * Helper: Get base URL
     */
    private function getBaseUrl()
    {
        $protocol = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $path = dirname($_SERVER['PHP_SELF']);

        return $protocol . '://' . $host . $path;
    }
}
