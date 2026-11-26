# barkalmo/db — PHP SDK (v0.3)

Requires PHP 8.0+, ext-curl, ext-json.

```php
require 'vendor/autoload.php';           // or require the four files in src/ manually
use Barkalmo\BarkalmoClient;
use Barkalmo\BarkalmoException;

$db = new BarkalmoClient('https://db.barkalmo.co.ke', getenv('BARKALMO_API_KEY'));
$doc  = $db->insert('customers', ['name' => 'Amina', 'city' => 'Bungoma']);
$db->createIndex('customers', 'city');
$rows = $db->find('customers', ['city' => 'Bungoma', 'age' => ['$gte' => 18]], limit: 50);
$res  = $db->query("SELECT name FROM customers WHERE city = 'Bungoma' ORDER BY name LIMIT 10");
try { $db->insert('customers', ['_id' => 'c1']); }
catch (BarkalmoException $e) { echo $e->status, ' ', $e->errorCode, ' ', $e->getMessage(); }
```
**Status: this SDK was written and reviewed but NOT executed in the v0.3 build environment (no PHP runtime was available).**
Run `php -l src/*.php` and the example above against a test project before relying on it.
Never expose a project API key to browsers or mobile apps.
