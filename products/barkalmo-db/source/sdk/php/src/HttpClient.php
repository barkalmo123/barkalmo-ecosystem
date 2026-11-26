<?php
declare(strict_types=1);

namespace Barkalmo;

/** Shared cURL transport with retry for 429 (always) and 503/network errors (idempotent methods only). */
abstract class HttpClient
{
    protected string $baseUrl;
    protected float $timeout;
    protected int $retries;

    public function __construct(string $baseUrl, float $timeout = 15.0, int $retries = 2)
    {
        if ($baseUrl === '') {
            throw new \InvalidArgumentException('baseUrl is required');
        }
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->timeout = $timeout;
        $this->retries = $retries;
    }

    /** @return array<int,string> */
    protected function authHeaders(): array
    {
        return [];
    }

    /**
     * @param array<string,mixed>|null $query
     * @return array<string,mixed>
     */
    protected function request(string $method, string $path, mixed $body = null, ?array $query = null): array
    {
        $url = $this->baseUrl . $path;
        if ($query) {
            $parts = [];
            foreach ($query as $k => $v) {
                if ($v === null) {
                    continue;
                }
                $parts[$k] = is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : (string)$v;
            }
            if ($parts) {
                $url .= '?' . http_build_query($parts, '', '&', PHP_QUERY_RFC3986);
            }
        }
        $payload = $body === null ? null : json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $idempotent = in_array($method, ['GET', 'PUT', 'DELETE'], true);
        $attempt = 0;

        while (true) {
            $responseHeaders = [];
            $ch = curl_init($url);
            $headers = array_merge(['Accept: application/json', 'x-barkalmo-sdk: php/0.3.0'], $payload !== null ? ['Content-Type: application/json'] : [], $this->authHeaders());
            curl_setopt_array($ch, [
                CURLOPT_CUSTOMREQUEST => $method,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT_MS => (int)($this->timeout * 1000),
                CURLOPT_CONNECTTIMEOUT_MS => 5000,
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$responseHeaders): int {
                    $pos = strpos($line, ':');
                    if ($pos !== false) {
                        $responseHeaders[strtolower(trim(substr($line, 0, $pos)))] = trim(substr($line, $pos + 1));
                    }
                    return strlen($line);
                },
            ]);
            if ($payload !== null) {
                curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
            }
            $raw = curl_exec($ch);
            $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $err = curl_error($ch);
            curl_close($ch);

            if ($raw === false) {
                if ($idempotent && $attempt < $this->retries) {
                    usleep((int)(200000 * (2 ** $attempt)));
                    $attempt++;
                    continue;
                }
                throw new BarkalmoException('Network error: ' . $err, null, 'NETWORK');
            }

            $data = $raw === '' ? [] : json_decode((string)$raw, true);
            if (!is_array($data)) {
                $data = ['error' => (string)$raw];
            }
            if ($status >= 200 && $status < 300) {
                return $data;
            }
            $retryAfter = isset($responseHeaders['retry-after']) ? (float)$responseHeaders['retry-after'] : null;
            if (($status === 429 || ($status === 503 && $idempotent)) && $attempt < $this->retries) {
                usleep((int)(($retryAfter ?? 0.5 * (2 ** $attempt)) * 1000000));
                $attempt++;
                continue;
            }
            throw new BarkalmoException($data['error'] ?? ('HTTP ' . $status), $status, $data['code'] ?? null, $data['details'] ?? null, $retryAfter);
        }
    }

    protected static function enc(string $value): string
    {
        return rawurlencode($value);
    }
}
