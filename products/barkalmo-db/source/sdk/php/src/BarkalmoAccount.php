<?php
declare(strict_types=1);

namespace Barkalmo;

/** Management client: sign in as a customer to manage projects, API keys and usage. */
class BarkalmoAccount extends HttpClient
{
    private ?string $token;

    public function __construct(string $baseUrl, ?string $token = null, float $timeout = 15.0, int $retries = 2)
    {
        parent::__construct($baseUrl, $timeout, $retries);
        $this->token = $token;
    }

    protected function authHeaders(): array
    {
        return $this->token ? ['Authorization: Bearer ' . $this->token] : [];
    }

    public function register(string $email, string $password, string $orgName): array
    {
        return $this->request('POST', '/auth/register', ['email' => $email, 'password' => $password, 'orgName' => $orgName]);
    }

    public function confirmEmail(string $token): array
    {
        return $this->request('POST', '/auth/confirm', ['token' => $token]);
    }

    public function resendConfirmation(string $email): array
    {
        return $this->request('POST', '/auth/resend-confirmation', ['email' => $email]);
    }

    public function forgotPassword(string $email): array
    {
        return $this->request('POST', '/auth/forgot', ['email' => $email]);
    }

    public function resetPassword(string $token, string $newPassword): array
    {
        return $this->request('POST', '/auth/reset', ['token' => $token, 'newPassword' => $newPassword]);
    }

    /** Throws BarkalmoException with errorCode "EMAIL_NOT_VERIFIED" (HTTP 403) until the address is confirmed. */
    public function login(string $email, string $password): array
    {
        $r = $this->request('POST', '/auth/login', ['email' => $email, 'password' => $password]);
        $this->token = $r['token'];
        return $r['user'];
    }

    public function me(): array
    {
        return $this->request('GET', '/account/me');
    }

    public function projects(): array
    {
        return $this->request('GET', '/account/projects')['projects'];
    }

    public function createProject(string $name): array
    {
        return $this->request('POST', '/account/projects', ['name' => $name])['project'];
    }

    public function usage(string $projectId, int $days = 14): array
    {
        return $this->request('GET', '/account/projects/' . self::enc($projectId) . '/usage', null, ['days' => $days]);
    }

    public function listKeys(string $projectId): array
    {
        return $this->request('GET', '/account/projects/' . self::enc($projectId) . '/keys')['keys'];
    }

    /** Returns ['apiKey' => ..., 'key' => [...]]. The raw apiKey is shown only once. @param array<int,string> $scopes */
    public function createKey(string $projectId, ?string $name = null, array $scopes = ['read', 'write'], ?int $expiresInDays = null): array
    {
        $body = ['name' => $name, 'scopes' => $scopes];
        if ($expiresInDays !== null) {
            $body['expiresInDays'] = $expiresInDays;
        }
        return $this->request('POST', '/account/projects/' . self::enc($projectId) . '/keys', $body);
    }

    public function revokeKey(string $keyId, int $graceMinutes = 0): array
    {
        return $this->request('POST', '/account/keys/' . self::enc($keyId) . '/revoke', ['graceMinutes' => $graceMinutes]);
    }

    public function rotateKey(string $keyId, int $graceMinutes = 0): array
    {
        return $this->request('POST', '/account/keys/' . self::enc($keyId) . '/rotate', ['graceMinutes' => $graceMinutes]);
    }

    public function query(string $projectId, string $sql): array
    {
        return $this->request('POST', '/account/projects/' . self::enc($projectId) . '/query', ['sql' => $sql]);
    }
}
