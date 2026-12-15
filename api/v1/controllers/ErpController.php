<?php
/**
 * ERP Controller
 * Read-mostly endpoints over the ERP modules (AR balance, asset register,
 * transport billing status). Ledger writes stay server-side in the modules
 * through the core posting API (lib/posting_api.php).
 */

namespace NamosaAPI\Controllers;

use NamosaAPI\Lib\Response;
use NamosaAPI\Repositories\ErpRepository;

class ErpController extends BaseController
{
    private $repository;

    public function __construct()
    {
        parent::__construct();
        $this->repository = new ErpRepository();
    }

    /**
     * GET /erp/balance?person={gibbonPersonID}
     * AR balance for one invoicee person: invoiced vs paid.
     */
    public function balance()
    {
        $personID = (int) ($_GET['person'] ?? 0);

        if ($personID <= 0) {
            Response::error('person query parameter is required', 400, 'VALIDATION_ERROR');
        }

        $balance = $this->repository->getBalance($personID);

        Response::success($balance, 'Balance retrieved successfully');
    }

    /**
     * GET /erp/assets
     * Asset register summary (ERP Assets module). Query params: status, category, limit, offset.
     */
    public function assets()
    {
        $limit = (int) ($_GET['limit'] ?? 100);
        $offset = (int) ($_GET['offset'] ?? 0);
        $limit = min($limit, 200);

        $filters = [
            'status' => $_GET['status'] ?? null,
            'category' => $_GET['category'] ?? null,
        ];

        $result = $this->repository->getAssets($limit, $offset, $filters);

        if (empty($result['installed'])) {
            Response::error('ERP Assets module is not installed', 404, 'MODULE_NOT_INSTALLED');
        }

        $baseUrl = $this->getBaseUrl() . '/erp/assets';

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
     * GET /erp/transport/billing-status?person={gibbonPersonID}
     * Billed transport periods for one person.
     */
    public function transportBillingStatus()
    {
        $personID = (int) ($_GET['person'] ?? 0);

        if ($personID <= 0) {
            Response::error('person query parameter is required', 400, 'VALIDATION_ERROR');
        }

        $result = $this->repository->getTransportBillingStatus($personID);

        if (empty($result['installed'])) {
            Response::error('Transport billing is not installed', 404, 'MODULE_NOT_INSTALLED');
        }

        Response::success($result, 'Transport billing status retrieved successfully');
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
