require('dotenv').config();
const express=require('express'),cors=require('cors'),Database=require('better-sqlite3'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),multer=require('multer'),nodemailer=require('nodemailer'),crypto=require('crypto'),fs=require('fs');
const {JWT_SECRET,PAYSTACK_SECRET,PLATFORM_EMAIL,SUPER_ADMIN_EMAIL,PORT=3000}=process.env;
let orderingScannerPromise;
async function scanOrderingUpload(file) {
  const apiKey=process.env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN;
  if(!apiKey)throw new Error('Secure file scanning is unavailable. Uploads are temporarily disabled.');
  orderingScannerPromise ||= import('../../../src/builder/bouncer-website-asset-scanner.js').then(({createBouncerWebsiteAssetScanner})=>createBouncerWebsiteAssetScanner({
    endpoint:process.env.BARKALMO_WEBSITE_ASSET_SCANNER_URL||'https://api.usebouncer.dev',apiKey,fetchImpl:fetch
  }));
  const bytes=fs.readFileSync(file.path);
  const result=await (await orderingScannerPromise).scan({bytes,contentType:file.mimetype,sizeBytes:bytes.length});
  if(result?.clean!==true)throw new Error('The image did not pass malware scanning and was not saved.');
}
if(!JWT_SECRET)throw new Error('Set JWT_SECRET in the environment settings');
if(!PAYSTACK_SECRET)console.warn('[warn] PAYSTACK_SECRET is not set: the site starts, but payments will not work until you add it');
const KITCHEN={lat:+process.env.KITCHEN_LAT||1.0157,lng:+process.env.KITCHEN_LNG||35.0062};
const ensureDir=(d,fb)=>{try{fs.mkdirSync(d,{recursive:true});fs.accessSync(d,fs.constants.W_OK);return d}catch{console.warn(`[warn] ${d} is not writable, using ${fb} (files will NOT persist across restarts)`);fs.mkdirSync(fb,{recursive:true});return fb}};
const UPLOADS=ensureDir(process.env.UPLOAD_DIR||'uploads','uploads');

// Database file: "Ride/food Order-db" (slashes and spaces are not allowed in file names, so it is ride-food-order-db.sqlite)
let DB_FILE=process.env.DB_PATH||'ride-food-order-db.sqlite';
try{fs.accessSync(require('path').dirname(DB_FILE),fs.constants.W_OK)}catch{console.warn('[warn] database folder is not writable, using a temporary local database (data will NOT persist)');DB_FILE='ride-food-order-db.sqlite'}
const OLD_DB=require('path').join(require('path').dirname(DB_FILE),'barkalmo.db');
if(!fs.existsSync(DB_FILE)&&fs.existsSync(OLD_DB))fs.renameSync(OLD_DB,DB_FILE); // keep data from the earlier file name
const db=new Database(DB_FILE);
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,phone TEXT,pass TEXT,role TEXT DEFAULT 'customer',rights TEXT DEFAULT '',avatar TEXT);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,name TEXT,description TEXT,price INTEGER,meal TEXT,available INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,type TEXT,user_id INTEGER,driver_id INTEGER,lines TEXT,food INTEGER DEFAULT 0,delivery INTEGER,tip INTEGER DEFAULT 0,total INTEGER,dest_lat REAL,dest_lng REAL,status TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY,order_id INTEGER,user_id INTEGER,ref TEXT UNIQUE,amount INTEGER,status TEXT DEFAULT 'pending',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS earnings(id INTEGER PRIMARY KEY,user_id INTEGER,order_id INTEGER UNIQUE,amount INTEGER);
CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY,user_id INTEGER,amount INTEGER,status TEXT DEFAULT 'pending',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS approvals(id INTEGER PRIMARY KEY,kind TEXT,payload TEXT,by_user INTEGER,status TEXT DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,order_id INTEGER,from_id INTEGER,text TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS banners(id INTEGER PRIMARY KEY,file TEXT,kind TEXT,caption TEXT);
CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY,title TEXT,text TEXT,item_id INTEGER);
CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS track_points(id INTEGER PRIMARY KEY,order_id INTEGER,lat REAL,lng REAL,at TEXT DEFAULT CURRENT_TIMESTAMP);
`);

for(const c of ['pickup_lat REAL','pickup_lng REAL','dist_km REAL','place TEXT','recipient_name TEXT','recipient_phone TEXT','landmark TEXT','manual INTEGER','site_fee INTEGER DEFAULT 0','departed_at TEXT','near_notified INTEGER DEFAULT 0'])try{db.exec('ALTER TABLE orders ADD COLUMN '+c)}catch{}
try{db.exec('ALTER TABLE users ADD COLUMN settings TEXT')}catch{}
try{db.exec('ALTER TABLE payments ADD COLUMN note TEXT')}catch{}
try{db.exec('ALTER TABLE items ADD COLUMN image TEXT')}catch{}
try{db.exec("ALTER TABLE orders ADD COLUMN prep TEXT DEFAULT 'received'")}catch{} // kitchen stage: received / preparing / ready
// Demo menu so the homepage has food to show on a fresh database. Edit or replace these in the Admin portal.
if(!db.prepare('SELECT 1 FROM items').get()){const ins=db.prepare('INSERT INTO items(name,description,price,meal) VALUES(?,?,?,?)');
  for(const d of [['Chapati & Beans','Soft chapati with seasoned beans',250,'morning'],['Mandazi & Tea','Fresh mandazi with hot spiced tea',150,'morning'],['Sausage & Eggs','Grilled sausages with fried eggs',300,'morning'],['Nyama Choma Plate','Grilled beef with kachumbari',650,'lunch'],['Pilau Special','Spiced rice with tender beef',450,'lunch'],['Ugali & Fish','Ugali with fried tilapia and greens',500,'lunch'],['Chicken Curry','Creamy chicken curry with rice',550,'evening'],['Masala Chips','Crispy chips in tangy masala',300,'evening'],['Beef Burger','Juicy beef burger with fries',400,'evening']])ins.run(...d)}
const mailer=process.env.SMTP_HOST?nodemailer.createTransport({host:process.env.SMTP_HOST,port:+process.env.SMTP_PORT||587,secure:+process.env.SMTP_PORT===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}}):null;
const mail=async(to,subject,text)=>{try{if(mailer)await mailer.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to:[to,PLATFORM_EMAIL].filter(Boolean),subject,text});else console.log('[email]',to,subject)}catch(e){console.error('mail failed',e.message)}};
const km=(a,b,c,d)=>{const r=x=>x*Math.PI/180,h=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 12742*Math.asin(Math.sqrt(h))};
const can=(u,r)=>u.role==='super'||(u.rights||'').split(',').includes(r);
// Admin rights, assigned per admin by the super admin
const RIGHTS=['items','assign','kitchen','sheet','contacts','status','deliver','track','payments'];

const auth=(...roles)=>(req,res,next)=>{try{const t=(req.headers.authorization||'').replace('Bearer ','');const p=jwt.verify(t,JWT_SECRET);const u=db.prepare('SELECT id,name,email,phone,role,rights FROM users WHERE id=?').get(p.id);if(!u)throw 0;if(roles.length&&u.role!=='super'&&!roles.includes(u.role))return res.status(403).json({error:'Not eligible'});req.user=u;next()}catch{res.status(401).json({error:'Sign in required'})}};

const app=express();app.use(cors());app.use('/uploads',express.static(UPLOADS));const PUBLIC=require('path').join(__dirname,'public');
app.use(express.static(PUBLIC));

// Paystack webhook: needs the raw body, so it is registered before express.json()
app.post('/api/paystack/webhook',express.raw({type:'*/*'}),(req,res)=>{
  const sig=crypto.createHmac('sha512',PAYSTACK_SECRET).update(req.body).digest('hex');
  if(sig!==req.headers['x-paystack-signature'])return res.sendStatus(401);
  const ev=JSON.parse(req.body);
  if(ev.event==='charge.success'){
    const p=db.prepare("SELECT * FROM payments WHERE ref=? AND status IN('pending','cancelled')").get(ev.data.reference);
    if(p&&ev.data.amount===p.amount*100){
      db.prepare("UPDATE payments SET status='completed' WHERE id=?").run(p.id);
      db.prepare("UPDATE orders SET status='paid' WHERE id=?").run(p.order_id);
      const u=db.prepare('SELECT * FROM users WHERE id=?').get(p.user_id);
      mail(u.email,`Barkalmo receipt #${p.order_id}`,`Hello ${u.name},\nPayment of KES ${p.amount} received for order #${p.order_id}. Reference: ${p.ref}.\nThank you!`);
    }
  }
  res.sendStatus(200);
});
app.use(express.json());

// ---- Accounts. The first account becomes super admin; everyone else starts as customer.
app.post('/api/register',(req,res)=>{
  const {name,email,phone,password}=req.body||{};
  if(!name||!/.+@.+/.test(email||'')||(password||'').length<8)return res.status(400).json({error:'Name, valid email and 8+ char password required'});
  if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email.toLowerCase()))return res.status(409).json({error:'Email already registered'});
  const isSuper=!!SUPER_ADMIN_EMAIL&&email.toLowerCase()===SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const r=db.prepare('INSERT INTO users(name,email,phone,pass,role) VALUES(?,?,?,?,?)').run(name,email.toLowerCase(),phone||'',bcrypt.hashSync(password,10),isSuper?'super':'customer');
  res.json({token:jwt.sign({id:r.lastInsertRowid},JWT_SECRET,{expiresIn:'7d'})});
});
app.post('/api/login',(req,res)=>{
  const u=db.prepare('SELECT * FROM users WHERE email=?').get(((req.body||{}).email||'').toLowerCase());
  if(!u||!bcrypt.compareSync((req.body||{}).password||'',u.pass))return res.status(401).json({error:'Wrong email or password'});
  if(SUPER_ADMIN_EMAIL&&u.email===SUPER_ADMIN_EMAIL.trim().toLowerCase()&&u.role!=='super'){db.prepare("UPDATE users SET role='super' WHERE id=?").run(u.id);u.role='super'}
  res.json({token:jwt.sign({id:u.id},JWT_SECRET,{expiresIn:'7d'}),role:u.role}); // role comes from the DB, so assignments apply on sign-in
});
app.get('/api/me',auth(),(req,res)=>{const x=db.prepare('SELECT avatar,settings FROM users WHERE id=?').get(req.user.id);res.json({...req.user,avatar:x.avatar,settings:x.settings})});
app.put('/api/me/settings',auth(),(req,res)=>{const j=JSON.stringify((req.body||{}).settings||{});if(j.length>2000)return res.status(400).json({error:'Too large'});db.prepare('UPDATE users SET settings=? WHERE id=?').run(j,req.user.id);res.json({ok:true})});
const store=multer.diskStorage({destination:UPLOADS,filename:(q,f,cb)=>cb(null,crypto.randomBytes(8).toString('hex')+require('path').extname(f.originalname).toLowerCase())});
const up=multer({storage:store,limits:{fileSize:50*1024},fileFilter:(q,f,cb)=>cb(null,/\.(png|jpe?g|webp|gif)$/i.test(f.originalname)&&/^image\//.test(f.mimetype))});
app.post('/api/me/avatar',auth(),up.single('file'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Image up to 50KB required'});db.prepare('UPDATE users SET avatar=? WHERE id=?').run(req.file.filename,req.user.id);res.json({ok:true})});
app.use((e,q,res,n)=>e.code==='LIMIT_FILE_SIZE'?res.status(413).json({error:'File larger than 50KB'}):n(e));

// ---- Super admin: roles, rights, approvals
app.get('/api/users',auth('super'),(q,res)=>res.json(db.prepare('SELECT id,name,email,phone,role,rights FROM users').all()));
app.patch('/api/users/:id',auth('super'),(req,res)=>{
  const {role,rights}=req.body||{};
  if(role&&!['customer','driver','admin','finance','care','super'].includes(role))return res.status(400).json({error:'Bad role'});
  if(role)db.prepare('UPDATE users SET role=? WHERE id=?').run(role,req.params.id);
  if(rights!==undefined)db.prepare('UPDATE users SET rights=? WHERE id=?').run([].concat(rights).join(',').split(',').map(r=>r.trim()).filter(r=>RIGHTS.includes(r)).join(','),req.params.id); // e.g. items,assign,payments
  res.json({ok:true});
});
const apply=a=>{const p=JSON.parse(a.payload);if(a.kind==='add_item')db.prepare('INSERT INTO items(name,description,price,meal) VALUES(?,?,?,?)').run(p.name,p.description||'',p.price,p.meal);if(a.kind==='update_item')db.prepare('UPDATE items SET name=?,description=?,price=?,meal=? WHERE id=?').run(p.name,p.description||'',p.price,p.meal,p.id);if(a.kind==='set_availability')db.prepare('UPDATE items SET available=? WHERE id=?').run(p.available?1:0,p.id);if(a.kind==='set_image'){const o=db.prepare('SELECT image FROM items WHERE id=?').get(p.id);if(o&&o.image)try{fs.unlinkSync(UPLOADS+'/'+o.image)}catch{}db.prepare('UPDATE items SET image=? WHERE id=?').run(p.file,p.id)}};
app.get('/api/approvals',auth('super'),(q,res)=>res.json(db.prepare("SELECT * FROM approvals WHERE status='pending'").all()));
app.post('/api/approvals/:id/decide',auth('super'),(req,res)=>{const a=db.prepare('SELECT * FROM approvals WHERE id=?').get(req.params.id);if(!a||a.status!=='pending')return res.status(404).json({error:'Not found'});const ok=!!req.body.approve;if(ok)apply(a);else if(a.kind==='set_image'){try{fs.unlinkSync(UPLOADS+'/'+JSON.parse(a.payload).file)}catch{}}db.prepare('UPDATE approvals SET status=? WHERE id=?').run(ok?'approved':'rejected',a.id);res.json({ok:true})});

// ---- Menu (admins with the "items" right submit; super admin confirms)
app.get('/api/menu',(q,res)=>res.json(db.prepare('SELECT * FROM items').all()));
app.post('/api/items',auth('admin'),(req,res)=>{
  if(!can(req.user,'items'))return res.status(403).json({error:'No items right'});
  const {kind='add_item',...payload}=req.body;
  if(!['add_item','update_item','set_availability'].includes(kind))return res.status(400).json({error:'Bad request'});
  if(['add_item','update_item'].includes(kind)){const pr=Math.floor(+payload.price);if(!String(payload.name||'').trim()||!(pr>=0)||!['morning','lunch','evening'].includes(payload.meal))return res.status(400).json({error:'Name, price and meal (morning, lunch or evening) required'});payload.price=pr;payload.name=String(payload.name).trim().slice(0,80);payload.description=String(payload.description||'').slice(0,200)}
  if(kind!=='add_item'&&!db.prepare('SELECT 1 FROM items WHERE id=?').get(payload.id))return res.status(404).json({error:'Item not found'});
  const a={kind,payload:JSON.stringify(payload)};
  if(req.user.role==='super'){apply(a);return res.json({applied:true})}
  db.prepare('INSERT INTO approvals(kind,payload,by_user) VALUES(?,?,?)').run(kind,a.payload,req.user.id);res.json({pendingApproval:true});
});

// ---- Item photos: image up to 50KB. Admins' photos wait for super admin approval, like other menu changes.
app.post('/api/items/:id/image',auth('admin'),up.single('file'),async(req,res)=>{
  const bad=m=>{if(req.file)try{fs.unlinkSync(req.file.path)}catch{};return res.status(m[0]).json({error:m[1]})};
  if(!can(req.user,'items'))return bad([403,'No items right']);
  if(!req.file)return res.status(400).json({error:'Image up to 50KB required (png, jpg, webp or gif)'});
  try{await scanOrderingUpload(req.file)}catch(e){const status=e.message.includes('unavailable')?503:422;return bad([status,e.message])}
  if(!db.prepare('SELECT 1 FROM items WHERE id=?').get(req.params.id))return bad([404,'Item not found']);
  const p={id:+req.params.id,file:req.file.filename};
  if(req.user.role==='super'){apply({kind:'set_image',payload:JSON.stringify(p)});return res.json({applied:true})}
  db.prepare('INSERT INTO approvals(kind,payload,by_user) VALUES(?,?,?)').run('set_image',JSON.stringify(p),req.user.id);res.json({pendingApproval:true});
});

// ---- Pricing (automatic). Delivery fee (food) and driver fee (ride) = distance x rate per km, default KES 50 per km, paid to the driver.
// Rides also carry a flat site maintenance fee. Distances are straight-line from the coordinates, rounded to 0.1 km.
const cfg=(k,d)=>{const r=db.prepare('SELECT value FROM config WHERE key=?').get(k);return r&&r.value!==''?+r.value:d};
const dist=(a,b,c,d)=>+km(a,b,c,d).toFixed(1);
const feeFor=dk=>Math.round(dk*cfg('rate_per_km',50));
function priceFood(lines,lat,lng,tip){
  if(!Array.isArray(lines)||!lines.length||typeof lat!=='number'||typeof lng!=='number')throw new Error('Items and location required');
  let food=0;const clean=[];
  for(const l of lines){const it=db.prepare('SELECT * FROM items WHERE id=?').get(l.id);if(!it||!it.available)throw new Error(`Item ${l.id} is unavailable`);const q=Math.max(1,Math.floor(l.qty||1));food+=it.price*q;clean.push({id:it.id,name:it.name,qty:q,price:it.price})}
  const distance_km=dist(KITCHEN.lat,KITCHEN.lng,lat,lng),delivery=feeFor(distance_km),t=Math.max(0,Math.floor(+tip||0));
  return {clean,food,delivery,tip:t,site_fee:0,total:food+delivery+t,distance_km};
}
function priceRide(pickup,dest,tip){
  if(!pickup||!dest||typeof pickup.lat!=='number'||typeof dest.lat!=='number')throw new Error('pickup and dest {lat,lng} required');
  const distance_km=dist(pickup.lat,pickup.lng,dest.lat,dest.lng),delivery=feeFor(distance_km),site_fee=cfg('ride_site_fee',50),t=Math.max(0,Math.floor(+tip||0));
  return {delivery,site_fee,tip:t,total:delivery+site_fee+t,distance_km};
}
app.post('/api/quote',auth(),(req,res)=>{try{const b=req.body||{};if(b.type==='ride')return res.json(priceRide(b.pickup,b.dest,b.tip));const {clean,...q}=priceFood(b.lines,b.lat,b.lng,b.tip);res.json(q)}catch(e){res.status(400).json({error:e.message})}});
app.get('/api/config',(q,res)=>res.json({rate_per_km:cfg('rate_per_km',50),ride_site_fee:cfg('ride_site_fee',50)}));
app.put('/api/config',auth('super'),(req,res)=>{for(const k of ['rate_per_km','ride_site_fee']){const v=(req.body||{})[k];if(v===undefined)continue;if(!(+v>=0)||+v>100000)return res.status(400).json({error:'Invalid '+k});db.prepare('INSERT INTO config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,String(Math.round(+v)))}res.json({ok:true})});
app.post('/api/orders',auth(),(req,res)=>{
  const {lines,lat,lng,tip=0,landmark,place,recipient_name,recipient_phone,manual}=req.body||{};
  if(String(landmark||'').trim().length<3)return res.status(400).json({error:'Add the place name, house number or nearest landmark'});
  let p;try{p=priceFood(lines,lat,lng,tip)}catch(e){return res.status(400).json({error:e.message})}
  const r=db.prepare("INSERT INTO orders(type,user_id,lines,food,delivery,tip,total,dest_lat,dest_lng,status,dist_km,pickup_lat,pickup_lng,landmark,place,recipient_name,recipient_phone,manual,site_fee) VALUES('food',?,?,?,?,?,?,?,?,'awaiting_payment',?,?,?,?,?,?,?,?,0)").run(req.user.id,JSON.stringify(p.clean),p.food,p.delivery,p.tip,p.total,lat,lng,p.distance_km,KITCHEN.lat,KITCHEN.lng,String(landmark).trim().slice(0,200),String(place||'').slice(0,200),String(recipient_name||'').slice(0,80),String(recipient_phone||'').slice(0,30),manual?1:0);
  const {clean,...out}=p;res.json({id:r.lastInsertRowid,...out});
});
app.post('/api/rides',auth(),(req,res)=>{
  const {pickup,dest,tip=0,place,landmark,recipient_name,recipient_phone}=req.body||{};
  if(String(landmark||'').trim().length<3)return res.status(400).json({error:'Add the place name, house number or nearest landmark'});
  let p;try{p=priceRide(pickup,dest,tip)}catch(e){return res.status(400).json({error:e.message})}
  const r=db.prepare("INSERT INTO orders(type,user_id,delivery,tip,total,dest_lat,dest_lng,status,dist_km,pickup_lat,pickup_lng,place,landmark,recipient_name,recipient_phone,manual,site_fee) VALUES('ride',?,?,?,?,?,?,'awaiting_payment',?,?,?,?,?,?,?,1,?)").run(req.user.id,p.delivery,p.tip,p.total,dest.lat,dest.lng,p.distance_km,pickup.lat,pickup.lng,String(place||'').slice(0,200),String(landmark).trim().slice(0,200),String(recipient_name||'').slice(0,80),String(recipient_phone||'').slice(0,30),p.site_fee);
  res.json({id:r.lastInsertRowid,...p});
});
app.get('/api/orders',auth(),(req,res)=>{ // customers see their own; drivers and management see every order once it is paid
  const u=req.user,sel='SELECT o.*,c.name customer_name,c.phone customer_phone,d.name driver_name FROM orders o JOIN users c ON c.id=o.user_id LEFT JOIN users d ON d.id=o.driver_id';
  const mine=u.role==='customer'||req.query.mine;let rows=mine?db.prepare(sel+' WHERE o.user_id=?').all(u.id):db.prepare(sel+" WHERE o.status NOT IN('awaiting_payment','cancelled')").all();
  if(!mine&&u.role==='admin'&&!can(u,'contacts'))rows=rows.map(r=>({...r,customer_name:'(hidden)',customer_phone:'',recipient_name:'',recipient_phone:'',landmark:'',place:''}));
  res.json(rows);
});
app.post('/api/orders/:id/pay',auth(),async(req,res)=>{
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND user_id=? AND status='awaiting_payment'").get(req.params.id,req.user.id);
  if(!o)return res.status(404).json({error:'Order not payable'});
  const ref=`BRK-${o.id}-${Date.now()}`;
  const r=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:'Bearer '+PAYSTACK_SECRET,'Content-Type':'application/json'},body:JSON.stringify({email:req.user.email,amount:o.total*100,currency:'KES',reference:ref,callback_url:process.env.PUBLIC_URL||undefined,metadata:{order_id:o.id}})});
  const j=await r.json();if(!j.status)return res.status(502).json({error:j.message});
  db.prepare('INSERT INTO payments(order_id,user_id,ref,amount) VALUES(?,?,?,?)').run(o.id,req.user.id,ref,o.total);
  res.json({payUrl:j.data.authorization_url}); // Paystack page shows card, M-Pesa and other options
});
app.post('/api/orders/:id/refund-request',auth(),(req,res)=>{db.prepare("UPDATE payments SET status='refund_requested' WHERE order_id=? AND user_id=? AND status='completed'").run(req.params.id,req.user.id);res.json({ok:true})});

// Admin assigns driver; customer then sees the driver's details
app.post('/api/orders/:id/assign',auth('admin'),(req,res)=>{
  if(!can(req.user,'assign'))return res.status(403).json({error:'No assign right'});
  const d=db.prepare("SELECT id FROM users WHERE id=? AND role='driver'").get(req.body.driver_id);if(!d)return res.status(400).json({error:'Not a driver'});
  db.prepare("UPDATE orders SET driver_id=?,status='assigned',departed_at=NULL,near_notified=0 WHERE id=? AND status IN('paid','assigned')").run(d.id,req.params.id);db.prepare('DELETE FROM track_points WHERE order_id=?').run(req.params.id);res.json({ok:true});
});
app.get('/api/orders/:id/driver',auth(),(req,res)=>{
  const o=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=? AND driver_id IS NOT NULL').get(req.params.id,req.user.id);
  if(!o||o.status==='delivered')return res.status(404).json({error:'No active driver'});
  res.json(db.prepare('SELECT name,phone FROM users WHERE id=?').get(o.driver_id));
});
// Driver "swipe": delivery is accepted only if the driver is within 200m of the destination
// ---- Completing an order (driver swipe, or an admin with the "deliver" right): credits the driver and thanks the customer
function finishOrder(o){
  db.prepare("UPDATE orders SET status='delivered' WHERE id=?").run(o.id);
  db.prepare('INSERT OR IGNORE INTO earnings(user_id,order_id,amount) VALUES(?,?,?)').run(o.driver_id,o.id,o.delivery+o.tip);
  const c=db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);
  mail(c.email,o.type==='ride'?`Ride #${o.id} completed`:`Order #${o.id} delivered`,`Hello ${c.name},\n\nThank you for trusting Barkalmo. ${o.type==='ride'?'You have arrived at your destination. We hope you enjoyed your ride.':'Your order has been delivered. We hope you enjoy your meal.'}\n\nWe appreciate you and look forward to serving you again.\nThe Barkalmo team`);
}
// ---- Orders sheet (history, all days). Customer contact details are only returned when asked for, and need the "contacts" right.
app.get('/api/sheet',auth('admin'),(req,res)=>{
  if(!can(req.user,'sheet'))return res.status(403).json({error:'No sheet right'});
  const {from,to}=req.query,w=[],a=[];
  if(/^\d{4}-\d{2}-\d{2}$/.test(from||'')){w.push('date(o.created)>=?');a.push(from)}
  if(/^\d{4}-\d{2}-\d{2}$/.test(to||'')){w.push('date(o.created)<=?');a.push(to)}
  res.json(db.prepare(`SELECT o.id,o.type,o.status,o.prep,o.total,o.food,o.delivery,o.tip,o.site_fee,o.dist_km,o.created,o.driver_id,o.departed_at,o.near_notified,d.name driver_name,d.phone driver_phone,
    (SELECT status FROM payments p WHERE p.order_id=o.id ORDER BY p.id DESC LIMIT 1) pay_status,(SELECT ref FROM payments p WHERE p.order_id=o.id ORDER BY p.id DESC LIMIT 1) pay_ref,(SELECT note FROM payments p WHERE p.order_id=o.id ORDER BY p.id DESC LIMIT 1) pay_note
    FROM orders o LEFT JOIN users d ON d.id=o.driver_id ${w.length?'WHERE '+w.join(' AND '):''} ORDER BY o.id DESC LIMIT 2000`).all(...a));
});
app.get('/api/orders/:id/customer',auth('admin'),(req,res)=>{
  if(!can(req.user,'contacts'))return res.status(403).json({error:'No contacts right'});
  const o=db.prepare('SELECT o.place,o.landmark,o.recipient_name,o.recipient_phone,c.name,c.phone,c.email FROM orders o JOIN users c ON c.id=o.user_id WHERE o.id=?').get(req.params.id);
  if(!o)return res.status(404).json({error:'Not found'});res.json(o);
});
// Payment made but Paystack did not report it (or any other correction): admins with the "status" right can set the payment status
app.patch('/api/orders/:id/payment-status',auth('admin'),(req,res)=>{
  if(!can(req.user,'status'))return res.status(403).json({error:'No status right'});
  const st=(req.body||{}).status;if(!['pending','completed','cancelled','refund_requested','refunded'].includes(st))return res.status(400).json({error:'Bad status'});
  const o=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);if(!o)return res.status(404).json({error:'Order not found'});
  const note=`Set to ${st} by ${req.user.name}`;let p=db.prepare('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC').get(o.id);
  if(!p)db.prepare('INSERT INTO payments(order_id,user_id,ref,amount,status,note) VALUES(?,?,?,?,?,?)').run(o.id,o.user_id,`MANUAL-${o.id}-${Date.now()}`,o.total,st,note);
  else db.prepare('UPDATE payments SET status=?,note=? WHERE id=?').run(st,note,p.id);
  if(st==='completed'&&['awaiting_payment','cancelled'].includes(o.status)){db.prepare("UPDATE orders SET status='paid' WHERE id=?").run(o.id);const c=db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);mail(c.email,`Barkalmo receipt #${o.id}`,`Hello ${c.name},\nPayment of KES ${o.total} was confirmed for order #${o.id}. Thank you!`)}
  if(st==='cancelled'&&o.status==='awaiting_payment')db.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(o.id);
  if(st==='pending'&&o.status==='cancelled')db.prepare("UPDATE orders SET status='awaiting_payment' WHERE id=?").run(o.id);
  res.json({ok:true});
});
// Driver trouble with the swipe, or left without swiping: an admin with the "deliver" right can complete the order
app.post('/api/orders/:id/force-deliver',auth('admin'),(req,res)=>{
  if(!can(req.user,'deliver'))return res.status(403).json({error:'No deliver right'});
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND status='assigned' AND driver_id IS NOT NULL").get(req.params.id);if(!o)return res.status(404).json({error:'Order is not with a driver'});
  finishOrder(o);res.json({ok:true});
});
// ---- Live tracking: the driver's phone reports its location; admins notify the customer when the driver leaves; "almost there" is automatic (500 m)
app.post('/api/orders/:id/depart',auth('admin'),(req,res)=>{
  if(!can(req.user,'track'))return res.status(403).json({error:'No track right'});
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND status='assigned'").get(req.params.id);if(!o)return res.status(404).json({error:'Order is not with a driver'});
  db.prepare("UPDATE orders SET departed_at=datetime('now') WHERE id=? AND departed_at IS NULL").run(o.id);
  const c=db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);mail(c.email,`Your driver is on the way (#${o.id})`,`Hello ${c.name},\n\nYour driver has left and is on the way. Open Barkalmo and tap "Track driver" in My orders to follow them live.`);
  res.json({ok:true});
});
app.post('/api/orders/:id/location',auth('driver'),(req,res)=>{
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND driver_id=? AND status='assigned'").get(req.params.id,req.user.id);if(!o)return res.status(404).json({error:'Not your active order'});
  const {lat,lng}=req.body||{};if(typeof lat!=='number'||typeof lng!=='number'||Math.abs(lat)>90||Math.abs(lng)>180)return res.status(400).json({error:'Bad location'});
  const last=db.prepare("SELECT (strftime('%s','now')-strftime('%s',at)) age FROM track_points WHERE order_id=? ORDER BY id DESC LIMIT 1").get(o.id);
  if(!last||last.age>=10)db.prepare('INSERT INTO track_points(order_id,lat,lng) VALUES(?,?,?)').run(o.id,lat,lng);
  if(o.departed_at&&!o.near_notified&&km(lat,lng,o.dest_lat,o.dest_lng)<=0.5){
    db.prepare('UPDATE orders SET near_notified=1 WHERE id=?').run(o.id);
    const c=db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);mail(c.email,`Your driver is almost there (#${o.id})`,`Hello ${c.name},\n\nYour driver is almost at your location. Please get ready.`);
  }
  res.json({ok:true});
});
app.get('/api/orders/:id/track',auth(),(req,res)=>{
  const o=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id),u=req.user;
  if(!o||!o.driver_id)return res.status(404).json({error:'No driver assigned yet'});
  const staff=u.role==='super'||(u.role==='admin'&&can(u,'track'));
  if(!staff&&!(u.id===o.user_id&&o.departed_at&&o.status==='assigned'))return res.status(403).json({error:'Tracking starts when your driver leaves'});
  const pts=db.prepare("SELECT lat,lng,CAST(strftime('%s',at) AS INTEGER) ts FROM track_points WHERE order_id=? ORDER BY id").all(o.id);
  let covered=0;for(let i=1;i<pts.length;i++)covered+=km(pts[i-1].lat,pts[i-1].lng,pts[i].lat,pts[i].lng);
  const last=pts[pts.length-1]||null;let left=null,eta=null,age=null;
  if(last){left=+km(last.lat,last.lng,o.dest_lat,o.dest_lng).toFixed(2);age=Math.max(0,Math.floor(Date.now()/1000)-last.ts);
    const w=pts.slice(-6);let d=0;for(let i=1;i<w.length;i++)d+=km(w[i-1].lat,w[i-1].lng,w[i].lat,w[i].lng);const hrs=(w[w.length-1].ts-w[0].ts)/3600;let v=hrs>0?d/hrs:0;if(v<3)v=20; // assume 20 km/h when the speed is unknown
    eta=left<0.05?0:Math.ceil(left/v*60)}
  const step=Math.max(1,Math.ceil(pts.length/150));
  res.json({order_id:o.id,status:o.status,driver:db.prepare('SELECT name,phone FROM users WHERE id=?').get(o.driver_id),dest:{lat:o.dest_lat,lng:o.dest_lng},last:last&&{lat:last.lat,lng:last.lng},points:pts.filter((p,i)=>i%step===0||i===pts.length-1).map(p=>[p.lat,p.lng]),covered_km:+covered.toFixed(2),left_km:left,eta_min:eta,age,departed_at:o.departed_at,near:!!o.near_notified});
});
app.post('/api/orders/:id/deliver',auth('driver'),(req,res)=>{
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND driver_id=? AND status='assigned'").get(req.params.id,req.user.id);
  if(!o)return res.status(404).json({error:'Not your active order'});
  const {lat,lng}=req.body||{};if(typeof lat!=='number'||km(lat,lng,o.dest_lat,o.dest_lng)>(o.manual?1:0.2))return res.status(400).json({error:'You are not at the delivery location'});
  finishOrder(o);
  res.json({ok:true});
});

// ---- Chat: only the customer, the assigned driver, care and admins; closes when delivered
app.route('/api/orders/:id/messages').all(auth(),(req,res,next)=>{
  const o=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id),u=req.user;
  const staff=['care','admin','super'].includes(u.role);
  if(!o||(!staff&&u.id!==o.user_id&&u.id!==o.driver_id))return res.status(403).json({error:'Not allowed'});
  if(o.status==='delivered'&&!staff)return res.status(410).json({error:'Chat closed: service completed'});
  req.order=o;next();
}).get((req,res)=>res.json(db.prepare('SELECT * FROM messages WHERE order_id=?').all(req.order.id)))
 .post((req,res)=>{db.prepare('INSERT INTO messages(order_id,from_id,text) VALUES(?,?,?)').run(req.order.id,req.user.id,String(req.body.text||'').slice(0,1000));res.json({ok:true})});

// ---- Withdrawals: employee requests, super admin confirms, finance pays
const balance=id=>(db.prepare('SELECT COALESCE(SUM(amount),0) s FROM earnings WHERE user_id=?').get(id).s)-(db.prepare("SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE user_id=? AND status!='rejected'").get(id).s);
app.get('/api/me/balance',auth(),(req,res)=>res.json({balance:balance(req.user.id)}));
app.post('/api/withdrawals',auth('driver','admin','finance','care'),(req,res)=>{const a=Math.floor(+req.body.amount);if(!(a>0)||a>balance(req.user.id))return res.status(400).json({error:'Invalid amount'});db.prepare('INSERT INTO withdrawals(user_id,amount) VALUES(?,?)').run(req.user.id,a);res.json({ok:true})});
app.get('/api/withdrawals',auth('super','finance'),(req,res)=>res.json(db.prepare(req.user.role==='finance'?"SELECT * FROM withdrawals WHERE status IN('approved','paid')":'SELECT * FROM withdrawals').all()));
app.post('/api/withdrawals/:id/decide',auth('super'),(req,res)=>{db.prepare("UPDATE withdrawals SET status=? WHERE id=? AND status='pending'").run(req.body.approve?'approved':'rejected',req.params.id);res.json({ok:true})});
app.post('/api/withdrawals/:id/paid',auth('finance'),(req,res)=>{db.prepare("UPDATE withdrawals SET status='paid' WHERE id=? AND status='approved'").run(req.params.id);res.json({ok:true})});

// ---- Finance view: pending, cancelled, refund-requested and completed payments
app.get('/api/finance/payments',auth('finance'),(req,res)=>res.json(db.prepare('SELECT p.*,u.name,u.email,u.phone,o.created order_date FROM payments p JOIN users u ON u.id=p.user_id JOIN orders o ON o.id=p.order_id ORDER BY p.id DESC').all()));
app.patch('/api/finance/payments/:id',auth('finance'),(req,res)=>{if(!['cancelled','refunded','pending','completed'].includes(req.body.status))return res.status(400).json({error:'Bad status'});db.prepare('UPDATE payments SET status=? WHERE id=?').run(req.body.status,req.params.id);res.json({ok:true})});

// ---- Admin payment request: send an M-Pesa prompt to a customer's phone
app.post('/api/payment-requests',auth('admin'),async(req,res)=>{
  if(!can(req.user,'payments'))return res.status(403).json({error:'No payments right'});
  const {email,phone,amount}=req.body||{};
  const r=await fetch('https://api.paystack.co/charge',{method:'POST',headers:{Authorization:'Bearer '+PAYSTACK_SECRET,'Content-Type':'application/json'},body:JSON.stringify({email,amount:Math.floor(amount)*100,currency:'KES',mobile_money:{phone,provider:'mpesa'}})});
  res.json(await r.json());
});

// ---- Unpaid orders: the customer can cancel; stale unpaid attempts are cancelled automatically after 30 minutes
app.post('/api/orders/:id/cancel',auth(),(req,res)=>{
  const o=db.prepare("SELECT * FROM orders WHERE id=? AND user_id=? AND status='awaiting_payment'").get(req.params.id,req.user.id);if(!o)return res.status(404).json({error:'Only unpaid orders can be cancelled'});
  db.prepare("UPDATE payments SET status='cancelled' WHERE order_id=? AND status='pending'").run(o.id);db.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(o.id);res.json({ok:true});
});
setInterval(()=>{db.prepare("UPDATE payments SET status='cancelled' WHERE status='pending' AND created<datetime('now','-30 minutes')").run();db.prepare("UPDATE orders SET status='cancelled' WHERE status='awaiting_payment' AND created<datetime('now','-30 minutes')").run()},5*60*1000);
// ---- Kitchen stage: admins mark food orders preparing / ready; the customer is notified
app.post('/api/orders/:id/prep',auth('admin'),(req,res)=>{
  if(!can(req.user,'kitchen')&&!can(req.user,'assign'))return res.status(403).json({error:'No kitchen right'});
  const stage=req.body.stage;if(!['preparing','ready'].includes(stage))return res.status(400).json({error:'Bad stage'});
  const r=db.prepare("UPDATE orders SET prep=? WHERE id=? AND type='food' AND status IN('paid','assigned')").run(stage,req.params.id);
  if(!r.changes)return res.status(404).json({error:'Order not found or not paid'});
  const o=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id),c=db.prepare('SELECT * FROM users WHERE id=?').get(o.user_id);
  mail(c.email,`Order #${o.id} is ${stage}`,stage==='ready'?`Your order #${o.id} is ready and will be on its way shortly.`:`Our kitchen has started preparing your order #${o.id}.`);
  res.json({ok:true});
});
// ---- Payment return: Paystack sends the customer to PUBLIC_URL?reference=...; this confirms it even if the webhook is slow
app.get('/api/payments/verify/:ref',auth(),async(req,res)=>{
  const p=db.prepare('SELECT * FROM payments WHERE ref=? AND user_id=?').get(req.params.ref,req.user.id);if(!p)return res.status(404).json({error:'Payment not found'});
  if(['pending','cancelled'].includes(p.status)){
    const j=await(await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(p.ref),{headers:{Authorization:'Bearer '+PAYSTACK_SECRET}})).json();
    if(j.status&&j.data.status==='success'&&j.data.amount===p.amount*100){
      db.prepare("UPDATE payments SET status='completed' WHERE id=? AND status IN('pending','cancelled')").run(p.id);db.prepare("UPDATE orders SET status='paid' WHERE id=? AND status IN('awaiting_payment','cancelled')").run(p.order_id);
      mail(req.user.email,`Barkalmo receipt #${p.order_id}`,`Hello ${req.user.name},\nPayment of KES ${p.amount} received for order #${p.order_id}. Reference: ${p.ref}.\nThank you!`);
    }
  }
  res.json({status:db.prepare('SELECT status FROM payments WHERE id=?').get(p.id).status,order_id:p.order_id});
});
app.get('/',(q,res)=>fs.existsSync(PUBLIC+'/index.html')?res.sendFile(PUBLIC+'/index.html'):res.status(500).send('Barkalmo server is running, but public/index.html is missing. Upload the public folder to GitHub and redeploy.'));
app.get('/api/health',(q,res)=>res.json({ok:true}));

// ---- Homepage offers (super admin): optional link to a menu item, so a click opens that item on the order page
app.get('/api/offers',(q,res)=>res.json(db.prepare('SELECT * FROM offers ORDER BY id DESC').all()));
app.post('/api/offers',auth('super'),(req,res)=>{const {title,text,item_id}=req.body||{};if(!String(title||'').trim())return res.status(400).json({error:'Title required'});db.prepare('INSERT INTO offers(title,text,item_id) VALUES(?,?,?)').run(String(title).slice(0,80),String(text||'').slice(0,200),item_id?+item_id:null);res.json({ok:true})});
app.delete('/api/offers/:id',auth('super'),(req,res)=>{db.prepare('DELETE FROM offers WHERE id=?').run(req.params.id);res.json({ok:true})});

// ---- Homepage banners: image max 50KB, video max 10MB (super admin only)
const bn=multer({storage:store,limits:{fileSize:10*1024*1024},fileFilter:(q,f,cb)=>cb(null,/\.(png|jpe?g|webp|gif|mp4|webm)$/i.test(f.originalname)&&/^(image|video)\//.test(f.mimetype))});
app.get('/api/banners',(q,res)=>res.json(db.prepare('SELECT * FROM banners').all()));
app.post('/api/banners',auth('super'),bn.single('file'),(req,res)=>{
  const f=req.file;if(!f)return res.status(400).json({error:'Image (max 50KB) or video (max 10MB) required'});
  const kind=f.mimetype.split('/')[0];
  if(kind==='image'&&f.size>50*1024){fs.unlinkSync(f.path);return res.status(413).json({error:'Image larger than 50KB'})}
  db.prepare('INSERT INTO banners(file,kind,caption) VALUES(?,?,?)').run(f.filename,kind,String(req.body.caption||'').slice(0,100));res.json({ok:true});
});
app.delete('/api/banners/:id',auth('super'),(req,res)=>{db.prepare('DELETE FROM banners WHERE id=?').run(req.params.id);res.json({ok:true})});
app.get('/api/drivers',auth('admin'),(q,res)=>res.json(db.prepare("SELECT id,name,phone FROM users WHERE role='driver'").all()));
app.use((e,q,res,n)=>e.code==='LIMIT_FILE_SIZE'?res.status(413).json({error:q.path.includes('/banners')?'Video larger than 10MB':'Image larger than 50KB'}):n(e));

app.listen(PORT,()=>console.log('Barkalmo API on :'+PORT));
