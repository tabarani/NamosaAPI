<?php
/**
 * Centralized API Response Formatter
 * 
 * Provides a standard JSON structure for all API error responses.
 * Ensures consistent error handling across all modules and endpoints.
 * 
 * Standard Response Format:
 * {
 *   "error": {
 *     "code": "AUTH_001",
 *     "message": "Human-readable message",
 *     "cause": "What most likely went wrong",
 *     "fix": "What the caller can do",
 *     "retryable": false,
 *     "fields": {...},        (validation errors only)
 *     "retry_after": 30,      (rate limits and temporary failures)
 *     "details": {...}        (development mode only)
 *   },
 *   "correlation_id": "unique-request-id"
 * }
 * 
 * @package Gibbon\Module\Core
 */

namespace Gibbon\Module\Core;

class ApiResponse
{
    /**
     * Error code constants for common scenarios
     */
    const ERROR_CODES = [
        // Authentication errors (401)
        'UNAUTHORIZED' => 'AUTH_001',
        'INVALID_TOKEN' => 'AUTH_002',
        'EXPIRED_TOKEN' => 'AUTH_003',
        'MISSING_AUTH_HEADER' => 'AUTH_004',
        
        // Authorization errors (403)
        'FORBIDDEN' => 'AUTHZ_001',
        'INSUFFICIENT_PERMISSIONS' => 'AUTHZ_002',
        'ACCESS_DENIED' => 'AUTHZ_003',
        
        // Validation errors (400)
        'VALIDATION_ERROR' => 'VAL_001',
        'MISSING_REQUIRED_FIELD' => 'VAL_002',
        'INVALID_FORMAT' => 'VAL_003',
        'INVALID_PARAMETER' => 'VAL_004',
        
        // Not found errors (404)
        'NOT_FOUND' => 'NF_001',
        'RESOURCE_NOT_FOUND' => 'NF_002',
        
        // Rate limiting (429)
        'RATE_LIMIT_EXCEEDED' => 'RATE_001',
        'TOO_MANY_REQUESTS' => 'RATE_002',
        
        // Server errors (500)
        'INTERNAL_ERROR' => 'SRV_001',
        'SERVICE_UNAVAILABLE' => 'SRV_002',
        'DATABASE_ERROR' => 'SRV_003',
        'EXTERNAL_SERVICE_ERROR' => 'SRV_004',
        
        // Method errors (405)
        'METHOD_NOT_ALLOWED' => 'METHOD_001',
    ];

    /**
     * Plain-language hints per error type: what most likely went wrong (cause),
     * what the caller can do (fix) and whether repeating the same request can work (retryable).
     * Keys are the symbolic names used in ERROR_CODES, or the HTTP status as a fallback.
     */
    const ERROR_HINTS = [
        'UNAUTHORIZED' => ['cause' => 'No valid sign-in was sent with the request.', 'fix' => 'Send a header "Authorization: Bearer <token>" with a token from the login endpoint.', 'retryable' => false],
        'INVALID_TOKEN' => ['cause' => 'The token is malformed or was not issued by this server.', 'fix' => 'Log in again to get a new token.', 'retryable' => false],
        'EXPIRED_TOKEN' => ['cause' => 'The token has passed its expiry time.', 'fix' => 'Log in again, or use the refresh endpoint if you have a refresh token.', 'retryable' => false],
        'MISSING_AUTH_HEADER' => ['cause' => 'The Authorization header was not sent.', 'fix' => 'Add "Authorization: Bearer <token>" to the request.', 'retryable' => false],
        'FORBIDDEN' => ['cause' => 'You are signed in, but this account is not allowed to do this.', 'fix' => 'Ask an administrator to grant the permission, or use an account that has it.', 'retryable' => false],
        'INSUFFICIENT_PERMISSIONS' => ['cause' => 'The token does not carry the scope this endpoint needs.', 'fix' => 'Request a token with the required scope.', 'retryable' => false],
        'ACCESS_DENIED' => ['cause' => 'Access to this resource is not allowed for this account.', 'fix' => 'Ask an administrator for access.', 'retryable' => false],
        'VALIDATION_ERROR' => ['cause' => 'One or more values in the request are missing or not valid.', 'fix' => 'Correct the fields listed in "fields" and send the request again.', 'retryable' => false],
        'MISSING_REQUIRED_FIELD' => ['cause' => 'A required field was not sent.', 'fix' => 'Add the missing field and send the request again.', 'retryable' => false],
        'INVALID_FORMAT' => ['cause' => 'A value is not in the expected format.', 'fix' => 'Check the format in the API reference and send the request again.', 'retryable' => false],
        'INVALID_PARAMETER' => ['cause' => 'A query or path parameter is not valid.', 'fix' => 'Check the parameter against the API reference.', 'retryable' => false],
        'NOT_FOUND' => ['cause' => 'Nothing exists at this address or with this ID.', 'fix' => 'Check the URL and the ID. The record may have been deleted or may belong to another school.', 'retryable' => false],
        'RESOURCE_NOT_FOUND' => ['cause' => 'No record matches this ID.', 'fix' => 'Check the ID. The record may have been deleted.', 'retryable' => false],
        'METHOD_NOT_ALLOWED' => ['cause' => 'This endpoint does not accept this HTTP method.', 'fix' => 'Use the method listed in the API reference.', 'retryable' => false],
        'RATE_LIMIT_EXCEEDED' => ['cause' => 'Too many requests were sent in a short time.', 'fix' => 'Wait for the time in retry_after, then send the request again.', 'retryable' => true],
        'TOO_MANY_REQUESTS' => ['cause' => 'Too many requests were sent in a short time.', 'fix' => 'Wait for the time in retry_after, then send the request again.', 'retryable' => true],
        'INTERNAL_ERROR' => ['cause' => 'The server hit an unexpected problem. It is not caused by your request.', 'fix' => 'Try again in a moment. If it keeps happening, send the correlation_id to the administrator.', 'retryable' => true],
        'SERVICE_UNAVAILABLE' => ['cause' => 'The service is switched off or temporarily unavailable.', 'fix' => 'Try again in a few minutes.', 'retryable' => true],
        'DATABASE_ERROR' => ['cause' => 'The server could not reach its database.', 'fix' => 'Try again in a moment. If it keeps happening, send the correlation_id to the administrator.', 'retryable' => true],
        'EXTERNAL_SERVICE_ERROR' => ['cause' => 'A service this API depends on did not answer.', 'fix' => 'Try again in a moment.', 'retryable' => true],
    ];

    /**
     * Fallback hints by HTTP status, used when the error type has no entry above.
     */
    const STATUS_HINT_TYPES = [
        400 => 'VALIDATION_ERROR', 401 => 'UNAUTHORIZED', 403 => 'FORBIDDEN', 404 => 'NOT_FOUND',
        405 => 'METHOD_NOT_ALLOWED', 429 => 'TOO_MANY_REQUESTS', 500 => 'INTERNAL_ERROR',
        502 => 'EXTERNAL_SERVICE_ERROR', 503 => 'SERVICE_UNAVAILABLE', 504 => 'EXTERNAL_SERVICE_ERROR',
    ];

    /**
     * Production mode flag - when true, hides sensitive details
     * @var bool
     */
    private static $productionMode = null;

    /**
     * Set production mode
     * 
     * @param bool $mode True for production, false for development
     */
    public static function setProductionMode($mode)
    {
        self::$productionMode = (bool) $mode;
    }

    /**
     * Check if running in production mode
     * 
     * @return bool
     */
    public static function isProductionMode()
    {
        if (self::$productionMode === null) {
            // Auto-detect based on common indicators
            self::$productionMode = !(
                defined('DEBUG') && DEBUG === true ||
                defined('ENVIRONMENT') && ENVIRONMENT === 'development' ||
                isset($_SERVER['APP_ENV']) && $_SERVER['APP_ENV'] === 'development'
            );
        }
        return self::$productionMode;
    }

    /**
     * Generate a unique correlation ID for request tracking
     * 
     * @return string
     */
    public static function generateCorrelationId()
    {
        return 'req_' . bin2hex(random_bytes(8)) . '_' . time();
    }

    /**
     * Send a standardized error response
     * 
     * @param string $message Human-readable error message
     * @param int $statusCode HTTP status code (400, 401, 403, 404, 500, etc.)
     * @param string|null $errorCode Application-specific error code (e.g., 'AUTH_001')
     * @param array|null $details Additional error details (hidden in production)
     * @param string|null $correlationId Optional correlation ID for tracking
     * @return void
     */
    public static function error($message, $statusCode = 400, $errorCode = null, $details = null, $correlationId = null)
    {
        // Generate or use provided correlation ID
        $correlationId = $correlationId ?: self::generateCorrelationId();
        
        // Use provided error code or map from status code
        if ($errorCode === null) {
            $errorCode = self::getErrorCodeFromStatus($statusCode);
        }
        
        // Work out the hint type: the symbolic name if we know it, else the HTTP status
        $type = isset(self::ERROR_HINTS[$errorCode]) ? $errorCode : (self::STATUS_HINT_TYPES[$statusCode] ?? 'INTERNAL_ERROR');
        $hint = self::ERROR_HINTS[$type];

        // Fields and retry_after are safe for callers and are always shown (they are what the caller needs to act).
        // Everything else in $details stays development-only.
        $safe = [];
        $rest = is_array($details) ? $details : null;
        if (is_array($details)) {
            foreach (['fields', 'retry_after'] as $key) {
                if (array_key_exists($key, $details)) {
                    $safe[$key] = $details[$key];
                    unset($rest[$key]);
                }
            }
            if (empty($rest)) {
                $rest = null;
            }
        } elseif ($details !== null) {
            $rest = $details;
        }

        // Build error response (code and message are unchanged, new keys are added)
        $error = [
            'code' => $errorCode,
            'message' => $message,
            'cause' => $hint['cause'],
            'fix' => $hint['fix'],
            'retryable' => $hint['retryable'],
        ];
        if (isset($safe['fields'])) {
            $error['fields'] = $safe['fields'];
        }
        if (isset($safe['retry_after'])) {
            $error['retry_after'] = (int) $safe['retry_after'];
            header('Retry-After: ' . (int) $safe['retry_after']);
        } elseif ($hint['retryable'] && $statusCode >= 500) {
            $error['retry_after'] = 5;
        }

        $response = [
            'error' => $error,
            'correlation_id' => $correlationId
        ];

        // Technical details only in non-production mode; in production they go to the log
        if ($rest !== null && !self::isProductionMode()) {
            $response['error']['details'] = $rest;
        } elseif ($rest !== null) {
            error_log(sprintf(
                "[API Error] CorrelationID: %s | Code: %s | Message: %s | Details: %s",
                $correlationId,
                $errorCode,
                $message,
                json_encode($rest)
            ));
        }

        self::sendJson($response, $statusCode);
    }

    /**
     * Send a standardized success response
     * 
     * @param array $data Response data
     * @param string $message Success message
     * @param int $statusCode HTTP status code (default 200)
     * @param array $meta Optional metadata
     * @param string|null $correlationId Optional correlation ID
     * @return void
     */
    public static function success($data = [], $message = 'Success', $statusCode = 200, $meta = [], $correlationId = null)
    {
        $correlationId = $correlationId ?: self::generateCorrelationId();
        
        $response = [
            'success' => true,
            'message' => $message,
            'data' => $data,
            'correlation_id' => $correlationId
        ];
        
        if (!empty($meta)) {
            $response['meta'] = $meta;
        }
        
        self::sendJson($response, $statusCode);
    }

    /**
     * Send a list response. An empty list is a normal success: same shape as a full one,
     * with a message and meta.empty so clients can show an empty state instead of guessing.
     *
     * @param array $items List of records (may be empty)
     * @param array $meta Optional metadata (pagination, filters)
     * @param string $emptyMessage Message used when the list is empty
     * @return void
     */
    public static function collection($items = [], $meta = [], $emptyMessage = 'No results found')
    {
        $items = is_array($items) ? array_values($items) : [];
        $meta['count'] = count($items);
        $meta['empty'] = count($items) === 0;
        self::success($items, $meta['empty'] ? $emptyMessage : 'Success', 200, $meta);
    }

    /**
     * Get error code from HTTP status code
     * 
     * @param int $statusCode HTTP status code
     * @return string Error code
     */
    private static function getErrorCodeFromStatus($statusCode)
    {
        $mapping = [
            400 => 'VALIDATION_ERROR',
            401 => 'UNAUTHORIZED',
            403 => 'FORBIDDEN',
            404 => 'NOT_FOUND',
            405 => 'METHOD_NOT_ALLOWED',
            429 => 'TOO_MANY_REQUESTS',
            500 => 'INTERNAL_ERROR',
            502 => 'BAD_GATEWAY',
            503 => 'SERVICE_UNAVAILABLE',
            504 => 'GATEWAY_TIMEOUT',
        ];
        
        $key = $mapping[$statusCode] ?? 'INTERNAL_ERROR';
        return self::ERROR_CODES[$key] ?? 'UNKNOWN_ERROR';
    }

    /**
     * Send JSON response with proper headers
     * 
     * @param array $data Response data
     * @param int $statusCode HTTP status code
     * @return void
     */
    private static function sendJson($data, $statusCode)
    {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('Pragma: no-cache');
        header('Expires: 0');
        header('X-Correlation-ID: ' . ($data['correlation_id'] ?? 'unknown'));
        
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

    /**
     * Handle exception and convert to error response
     * 
     * @param \Exception $exception
     * @param int $defaultStatusCode Default status code if not determined
     * @return void
     */
    public static function handleException($exception, $defaultStatusCode = 500)
    {
        $statusCode = $defaultStatusCode;
        $errorCode = 'INTERNAL_ERROR';
        $message = $exception->getMessage();
        
        // Map common exception types to status codes
        if ($exception instanceof \InvalidArgumentException) {
            $statusCode = 400;
            $errorCode = 'VALIDATION_ERROR';
        } elseif ($exception instanceof \UnauthorizedException) {
            $statusCode = 401;
            $errorCode = 'UNAUTHORIZED';
        } elseif ($exception instanceof \ForbiddenException) {
            $statusCode = 403;
            $errorCode = 'FORBIDDEN';
        } elseif ($exception instanceof \NotFoundException) {
            $statusCode = 404;
            $errorCode = 'NOT_FOUND';
        }
        
        $details = [
            'type' => get_class($exception),
            'file' => self::isProductionMode() ? '[hidden]' : $exception->getFile(),
            'line' => self::isProductionMode() ? '[hidden]' : $exception->getLine(),
        ];
        
        if (!self::isProductionMode()) {
            $details['trace'] = $exception->getTraceAsString();
        }
        
        self::error($message, $statusCode, $errorCode, $details);
    }

    /**
     * Create a validation error response
     * 
     * @param string $message Error message
     * @param array $fields Fields that failed validation
     * @return void
     */
    public static function validationError($message = 'Validation failed', $fields = [])
    {
        $details = ['fields' => $fields];
        self::error($message, 400, 'VALIDATION_ERROR', $details);
    }

    /**
     * Create an authentication error response
     * 
     * @param string $message Error message
     * @return void
     */
    public static function unauthorizedError($message = 'Authentication required')
    {
        self::error($message, 401, 'UNAUTHORIZED');
    }

    /**
     * Create an authorization error response
     * 
     * @param string $message Error message
     * @return void
     */
    public static function forbiddenError($message = 'Access denied')
    {
        self::error($message, 403, 'FORBIDDEN');
    }

    /**
     * Create a not found error response
     * 
     * @param string $resource Type of resource not found
     * @param mixed $id The ID that was not found
     * @return void
     */
    public static function notFoundError($resource = 'Resource', $id = null)
    {
        $message = $id 
            ? "{$resource} with ID '{$id}' not found"
            : "{$resource} not found";
        self::error($message, 404, 'NOT_FOUND');
    }

    /**
     * Create a rate limit exceeded error response
     * 
     * @param int $retryAfter Seconds until retry is allowed
     * @return void
     */
    public static function rateLimitError($retryAfter = 60)
    {
        $details = ['retry_after' => $retryAfter];
        self::error(
            "Rate limit exceeded. Try again in {$retryAfter} seconds.",
            429,
            'TOO_MANY_REQUESTS',
            $details
        );
    }

    /**
     * Create a service unavailable error response
     * 
     * @param string $serviceName Name of the unavailable service
     * @return void
     */
    public static function serviceUnavailableError($serviceName = 'Service')
    {
        self::error(
            "{$serviceName} is currently unavailable. Please try again later.",
            503,
            'SERVICE_UNAVAILABLE'
        );
    }
}
