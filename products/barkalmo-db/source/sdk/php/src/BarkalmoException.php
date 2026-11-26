<?php
declare(strict_types=1);

namespace Barkalmo;

/** Thrown for non-2xx responses and network failures. */
class BarkalmoException extends \RuntimeException
{
    public ?int $status;
    public ?string $errorCode;
    public mixed $details;
    public ?float $retryAfter;

    public function __construct(string $message, ?int $status = null, ?string $errorCode = null, mixed $details = null, ?float $retryAfter = null)
    {
        parent::__construct($message, $status ?? 0);
        $this->status = $status;
        $this->errorCode = $errorCode;
        $this->details = $details;
        $this->retryAfter = $retryAfter;
    }
}
