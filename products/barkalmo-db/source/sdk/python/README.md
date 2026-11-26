# barkalmo-db — Python SDK (v0.3)

```python
from barkalmo import BarkalmoClient, BarkalmoError

db = BarkalmoClient("https://db.barkalmo.co.ke", api_key=os.environ["BARKALMO_API_KEY"])
doc = db.insert("customers", {"name": "Amina", "city": "Bungoma"})
db.create_index("customers", "city")
rows = db.find("customers", where={"city": "Bungoma", "age": {"$gte": 18}}, limit=50)
res = db.query("SELECT name FROM customers WHERE city = 'Bungoma' ORDER BY name LIMIT 10")
try:
    db.insert("customers", {"_id": "c1", "name": "dup"})
except BarkalmoError as e:
    print(e.status, e.code, e)
```
Standard library only. Never embed a project API key in client-side code.
