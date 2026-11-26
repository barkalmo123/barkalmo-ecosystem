<?php
// Integration smoke test for the PHP SDK. Run against a live server:
//   BARKALMO_URL=http://localhost:3100 php sdk/php/tests/smoke.php
// The server must run with REGISTRATION_MODE=open and REQUIRE_EMAIL_CONFIRMATION=false (as in .github/workflows/ci.yml).
declare(strict_types=1);

require __DIR__ . '/../src/BarkalmoException.php';
require __DIR__ . '/../src/HttpClient.php';
require __DIR__ . '/../src/BarkalmoClient.php';
require __DIR__ . '/../src/BarkalmoAccount.php';

use Barkalmo\BarkalmoAccount;
use Barkalmo\BarkalmoClient;
use Barkalmo\BarkalmoException;

$url = getenv('BARKALMO_URL') ?: 'http://localhost:3100';
$failures = 0;
function check(string $name, bool $ok, string $detail = ''): void
{
    global $failures;
    echo ($ok ? 'PASS' : 'FAIL') . '  ' . $name . ($ok || $detail === '' ? '' : "  ($detail)") . PHP_EOL;
    if (!$ok) {
        $failures++;
    }
}
function expectError(callable $fn, int $status, ?string $code = null): bool
{
    try {
        $fn();
        return false;
    } catch (BarkalmoException $e) {
        return $e->status === $status && ($code === null || $e->errorCode === $code);
    }
}

$email = 'php-' . bin2hex(random_bytes(4)) . '@example.com';
$acct = new BarkalmoAccount($url, null, 15.0, 0);
$reg = $acct->register($email, 'correct-horse-battery', 'PHP Test Co');
check('register', isset($reg['message']));
$user = $acct->login($email, 'correct-horse-battery');
check('login', ($user['email'] ?? '') === $email);
$project = $acct->createProject('php-project');
check('createProject', isset($project['id']));
$created = $acct->createKey($project['id'], 'php-key');
check('createKey returns the raw key once', str_starts_with($created['apiKey'] ?? '', 'bdb_live_'));

$db = new BarkalmoClient($url, $created['apiKey'], 15.0, 0);
$doc = $db->insert('customers', ['_id' => 'c1', 'name' => 'Amina', 'city' => 'Bungoma', 'age' => 31]);
check('insert', ($doc['_id'] ?? '') === 'c1');
$db->put('customers', 'c2', ['name' => 'Brian', 'city' => 'Nairobi', 'age' => 22]);
check('get', ($db->get('customers', 'c1')['name'] ?? '') === 'Amina');
check('createIndex', ($db->createIndex('customers', 'city')['created'] ?? false) === true);
check('listIndexes', ($db->listIndexes('customers')[0]['field'] ?? '') === 'city');
$rows = $db->find('customers', ['city' => 'Bungoma', 'age' => ['$gte' => 18]], 10);
check('find with where + operators', count($rows) === 1 && $rows[0]['_id'] === 'c1');
check('find without filter', count($db->find('customers')) === 2);
$q = $db->query("SELECT name FROM customers WHERE city = 'Bungoma'");
check('SQL query uses the index', ($q['rows'][0]['name'] ?? '') === 'Amina' && ($q['plan']['strategy'] ?? '') === 'index-eq');
$tx = $db->transaction([
    ['op' => 'put', 'collection' => 'orders', 'id' => 'o1', 'document' => ['total' => 5]],
    ['op' => 'delete', 'collection' => 'customers', 'id' => 'c2'],
]);
check('transaction', ($tx['operations'] ?? 0) === 2);
check('collections', in_array('orders', $db->collections(), true));
check('delete', ($db->delete('orders', 'o1')['deleted'] ?? false) === true);
check('404 is a typed exception', expectError(fn() => $db->get('customers', 'missing'), 404, 'NOT_FOUND'));
check('bad key is a 401', expectError(fn() => (new BarkalmoClient($url, 'bdb_live_' . str_repeat('z', 43), 5.0, 0))->collections(), 401));
check('invalid SQL is a 400', expectError(fn() => $db->query('DROP EVERYTHING'), 400));
check('empty where object is accepted', count($db->find('customers', [])) >= 1);

$keys = $acct->listKeys($project['id']);
check('listKeys never exposes the hash', !isset($keys[0]['hash']));
$acct->revokeKey($created['key']['id']);
check('revoked key stops working immediately', expectError(fn() => $db->collections(), 401));
check('usage metering', ($acct->usage($project['id'])['today']['requests'] ?? 0) >= 5);
check('forgotPassword is generic', isset($acct->forgotPassword('nobody@example.com')['message']));

echo PHP_EOL . ($failures ? "$failures check(s) FAILED" : 'All PHP SDK checks passed') . PHP_EOL;
exit($failures ? 1 : 0);
