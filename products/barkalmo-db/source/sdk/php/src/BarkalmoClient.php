<?php
declare(strict_types=1);

namespace Barkalmo;

/**
 * Data-plane client authenticated with a project API key.
 * Never expose a project API key to browsers or mobile apps: it is a server-side secret.
 */
class BarkalmoClient extends HttpClient
{
    private string $apiKey;

    public function __construct(string $baseUrl, string $apiKey, float $timeout = 15.0, int $retries = 2)
    {
        parent::__construct($baseUrl, $timeout, $retries);
        if ($apiKey === '') {
            throw new \InvalidArgumentException('apiKey is required');
        }
        $this->apiKey = $apiKey;
    }

    protected function authHeaders(): array
    {
        return ['x-api-key: ' . $this->apiKey];
    }

    /** Insert a document (include "_id" to choose the id). @param array<string,mixed> $document */
    public function insert(string $collection, array $document): array
    {
        return $this->request('POST', '/v1/' . self::enc($collection), (object)$document);
    }

    public function get(string $collection, string $id): array
    {
        return $this->request('GET', '/v1/' . self::enc($collection) . '/' . self::enc($id));
    }

    /** Create or replace the document with this id. @param array<string,mixed> $document */
    public function put(string $collection, string $id, array $document): array
    {
        return $this->request('PUT', '/v1/' . self::enc($collection) . '/' . self::enc($id), (object)$document);
    }

    public function delete(string $collection, string $id): array
    {
        return $this->request('DELETE', '/v1/' . self::enc($collection) . '/' . self::enc($id));
    }

    /** @param array<string,mixed>|null $where @return array<int,array<string,mixed>> */
    public function find(string $collection, ?array $where = null, ?int $limit = null, ?int $offset = null): array
    {
        $query = ['where' => ($where === null || $where === []) ? null : $where, 'limit' => $limit, 'offset' => $offset];
        return $this->request('GET', '/v1/' . self::enc($collection), null, $query)['data'];
    }

    /** Atomic batch of 1-100 operations. @param array<int,array<string,mixed>> $operations */
    public function transaction(array $operations): array
    {
        return $this->request('POST', '/v1/transactions', ['operations' => $operations]);
    }

    public function createIndex(string $collection, string $field, bool $unique = false): array
    {
        return $this->request('POST', '/v1/' . self::enc($collection) . '/indexes', ['field' => $field, 'unique' => $unique]);
    }

    public function listIndexes(string $collection): array
    {
        return $this->request('GET', '/v1/' . self::enc($collection) . '/indexes')['indexes'];
    }

    /** @return array<int,string> */
    public function collections(): array
    {
        return $this->request('GET', '/v1/collections')['collections'];
    }

    /** Run a statement of the SQL-like language. */
    public function query(string $sql): array
    {
        return $this->request('POST', '/v1/query', ['sql' => $sql]);
    }
}
