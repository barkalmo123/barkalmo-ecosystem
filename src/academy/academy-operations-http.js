const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(s,d)=>new Response(JSON.stringify(d),{status:s,headers:H});
const fail=(s,c,m)=>send(s,{error:{code:c,message:m}});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function body(req){if(!(req.body instanceof Uint8Array)||req.body.length>32768)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return obj(v)?v:null;}catch{return null;}}
export function createAcademyOperationsDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy operations require the shared ecosystem database and trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to use Academy operations.");
  try{
   const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
   const admin=caps.includes("admin:academy:courses:manage");
   const tutor=route.id.startsWith("academy-tutor-");
   if(route.id.startsWith("academy-admin-")&&!admin)return fail(403,"FORBIDDEN","Academy administration permission is required.");
   if(tutor&&!admin&&!caps.includes("academy:tutor:workspace"))return fail(403,"FORBIDDEN","An assigned Academy tutor account is required.");
   if(route.id==="academy-admin-courses"&&req.method==="GET"){
    const q=await pool.query(`select course_key as "courseKey",title,category,level,description,tutor_name as facilitator,tutor_account_id as "tutorAccountId",price_amount as "priceAmount",currency,pricing_status as "pricingStatus",duration_weeks as "durationWeeks",delivery_modes as "deliveryModes",published,enrollment_open as "enrollmentOpen" from academy_private.courses order by sort_order,title`);
    return send(200,{data:q.rows});
   }
   if(route.id==="academy-admin-course-update"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/academy\/courses\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");
    const b=body(req);if(!m||!b)return fail(400,"INVALID_COURSE_UPDATE","Provide a valid course and update.");
    const allowed=["title","level","description","facilitator","tutorAccountId","priceAmount","currency","pricingStatus","durationWeeks","deliveryModes","published","enrollmentOpen"];
    if(Object.keys(b).some(k=>!allowed.includes(k)))return fail(400,"UNSUPPORTED_FIELDS","The update contains unsupported fields.");
    const fields={title:["title",v=>str(v)&&v.trim().length<=160? v.trim():null],level:["level",v=>v===null||str(v)&&v.trim().length<=80?v?.trim()??null:undefined],description:["description",v=>typeof v==="string"&&v.length<=3000?v.trim():undefined],facilitator:["tutor_name",v=>v===null||typeof v==="string"&&v.trim().length<=160?v?.trim()??null:undefined],tutorAccountId:["tutor_account_id",v=>v===null||UUID.test(v)?v:undefined],priceAmount:["price_amount",v=>v===null||Number.isFinite(Number(v))&&Number(v)>=0? v===null?null:Number(v):undefined],currency:["currency",v=>typeof v==="string"&&/^[A-Z]{3}$/.test(v)?v:undefined],pricingStatus:["pricing_status",v=>["fixed","quote_required"].includes(v)?v:undefined],durationWeeks:["duration_weeks",v=>v===null||Number.isInteger(v)&&v>0&&v<=104?v:undefined],deliveryModes:["delivery_modes",v=>Array.isArray(v)&&v.length>0&&v.every(x=>["online","hybrid","in_person"].includes(x))?[...new Set(v)]:undefined],published:["published",v=>typeof v==="boolean"?v:undefined],enrollmentOpen:["enrollment_open",v=>typeof v==="boolean"?v:undefined]};
    const sets=[],values=[m[1]];
    for(const key of Object.keys(b)){const [col,validate]=fields[key],v=validate(b[key]);if(v===undefined)return fail(400,"INVALID_FIELD","Invalid value for "+key+".");values.push(v);sets.push(col+"=$"+values.length);}
    if(!sets.length)return fail(400,"EMPTY_UPDATE","No course fields were supplied.");
    if(b.pricingStatus==="fixed"&&b.priceAmount===undefined){const current=await pool.query("select price_amount from academy_private.courses where course_key=$1",[m[1]]);if(!current.rowCount)return fail(404,"COURSE_NOT_FOUND","The course was not found.");if(current.rows[0].price_amount===null)return fail(400,"PRICE_REQUIRED","Set a fixed fee before selecting fixed pricing.");}
    if(b.pricingStatus==="quote_required"&&b.priceAmount===undefined)sets.push("price_amount=null");
    if(b.priceAmount!==undefined&&b.pricingStatus===undefined){if(b.priceAmount===null)return fail(400,"PRICING_STATUS_REQUIRED","Set pricing status when removing a fee.");}
    if(b.priceAmount!==undefined&&b.priceAmount!==null&&b.pricingStatus==="quote_required")return fail(400,"PRICING_CONFLICT","A quote-required course cannot have a fixed fee.");
    if(b.tutorAccountId!==undefined&&!caps.includes("admin:academy:tutors:manage"))return fail(403,"FORBIDDEN","Tutor assignment requires Academy tutor-management permission.");
    if(b.published===true||b.enrollmentOpen===true){
     const readiness=await pool.query("select count(distinct m.id)::int as modules,count(distinct m.id) filter(where m.published)::int as published_modules,count(l.id)::int as lessons,count(l.id) filter(where l.published and jsonb_typeof(l.content)='object' and l.content<>'{}'::jsonb)::int as published_lessons from academy_private.courses c left join academy_private.course_modules m on m.course_id=c.id left join academy_private.lessons l on l.module_id=m.id where c.course_key=$1 group by c.id",[m[1]]);
     const x=readiness.rows[0];
     if(!x||x.modules===0||x.lessons===0||x.published_modules!==x.modules||x.published_lessons!==x.lessons)return fail(409,"COURSE_CONTENT_INCOMPLETE","Publish every course module and add reviewed, published lesson content before publishing the course or opening enrolment.");
     if(b.enrollmentOpen===true){
      const pricing=await pool.query("select pricing_mode from billing_private.service_pricing where service_key='academy.course.'||(select course_key from academy_private.courses where course_key=$1) and active=true",[m[1]]);
      if(!pricing.rowCount||!["fixed","free","quote_required"].includes(pricing.rows[0].pricing_mode))return fail(409,"COURSE_PRICING_NOT_READY","Configure this course's Academy service pricing before opening enrolment.");
      const current=await pool.query("select published from academy_private.courses where course_key=$1",[m[1]]);
      if(b.published!==true&&!current.rows[0]?.published)return fail(409,"COURSE_NOT_PUBLISHED","Publish the course before opening enrolment.");
     }
    }
    if(b.priceAmount!==undefined&&b.priceAmount!==null&&b.pricingStatus===undefined)sets.push("pricing_status='fixed'");
    if(b.priceAmount===null&&b.pricingStatus===undefined)sets.push("pricing_status='quote_required'");
    sets.push("updated_at=now()");
    const q=await pool.query("update academy_private.courses set "+sets.join(",")+" where course_key=$1 returning course_key as \"courseKey\",title,level,description,tutor_name as facilitator,tutor_account_id as \"tutorAccountId\",price_amount as \"priceAmount\",currency,pricing_status as \"pricingStatus\",duration_weeks as \"durationWeeks\",delivery_modes as \"deliveryModes\",published,enrollment_open as \"enrollmentOpen\"",values);
    return q.rowCount?send(200,{data:q.rows[0]}):fail(404,"COURSE_NOT_FOUND","The course was not found.");
   }
   const courseMatch=/^\/api\/(?:admin|tutor)\/academy\/courses\/([a-z0-9][a-z0-9-]{2,79})\/modules$/.exec(req.pathname||"");
   if(route.id==="academy-tutor-modules"&&(req.method==="GET"||req.method==="POST")){
    if(!courseMatch)return fail(404,"COURSE_NOT_FOUND","The course was not found.");
    const cq=await pool.query("select id,tutor_account_id from academy_private.courses where course_key=$1",[courseMatch[1]]);
    if(!cq.rowCount)return fail(404,"COURSE_NOT_FOUND","The course was not found.");
    if(!admin&&cq.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only manage courses assigned to your tutor account.");
    if(req.method==="GET"){const q=await pool.query(`select m.id,m.module_number as "moduleNumber",m.title,m.summary,m.published,(select count(*) from academy_private.lessons l where l.module_id=m.id) as "lessonCount",coalesce((select json_agg(json_build_object('id',l.id,'lessonNumber',l.lesson_number,'title',l.title,'published',l.published) order by l.lesson_number) from academy_private.lessons l where l.module_id=m.id),'[]'::json) as lessons from academy_private.course_modules m where m.course_id=$1 order by m.module_number`,[cq.rows[0].id]);return send(200,{data:q.rows});}
    const b=body(req);if(!b||!str(b.title)||b.title.trim().length>180||!(b.summary===undefined||typeof b.summary==="string"&&b.summary.length<=1500)||!(b.moduleNumber===undefined||Number.isInteger(b.moduleNumber)&&b.moduleNumber>0))return fail(400,"INVALID_MODULE","Provide a module title, optional summary and positive module number.");
    const q=await pool.query("insert into academy_private.course_modules(course_id,module_number,title,summary,published) values($1,coalesce($2,(select coalesce(max(module_number),0)+1 from academy_private.course_modules where course_id=$1)),$3,$4,false) returning id,module_number as \"moduleNumber\",title,summary,published",[cq.rows[0].id,b.moduleNumber??null,b.title.trim(),b.summary?.trim()||""]);
    return send(201,{data:q.rows[0]});
   }
   if(route.id==="academy-tutor-lesson-create"&&req.method==="POST"){
    const m=/^\/api\/(?:admin|tutor)\/academy\/modules\/([0-9a-f-]{36})\/lessons$/.exec(req.pathname||"");
    if(!m||!UUID.test(m[1]))return fail(404,"MODULE_NOT_FOUND","The module was not found.");
    const b=body(req);if(!b||!str(b.title)||b.title.trim().length>180||!(b.content===undefined||obj(b.content))||!(b.estimatedMinutes===undefined||b.estimatedMinutes===null||Number.isInteger(b.estimatedMinutes)&&b.estimatedMinutes>0&&b.estimatedMinutes<=1440))return fail(400,"INVALID_LESSON","Provide a title, structured lesson content and valid estimated minutes.");
    const q=await pool.query("select c.id,c.tutor_account_id from academy_private.course_modules m join academy_private.courses c on c.id=m.course_id where m.id=$1",[m[1]]);
    if(!q.rowCount)return fail(404,"MODULE_NOT_FOUND","The module was not found.");
    if(!admin&&q.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only author lessons for courses assigned to your tutor account.");
    const saved=await pool.query("insert into academy_private.lessons(module_id,lesson_number,title,content,estimated_minutes,published) values($1,coalesce($2,(select coalesce(max(lesson_number),0)+1 from academy_private.lessons where module_id=$1)),$3,$4::jsonb,$5,false) returning id,lesson_number as \"lessonNumber\",title,content,estimated_minutes as \"estimatedMinutes\",published",[m[1],b.lessonNumber??null,b.title.trim(),JSON.stringify(b.content||{}),b.estimatedMinutes??null]);
    return send(201,{data:saved.rows[0],message:"Lesson saved as a draft. Publish it only after content review."});
   }
   if(route.id==="academy-tutor-module-publish"&&req.method==="PATCH"){
    const m=/^\/api\/(?:admin|tutor)\/academy\/modules\/([0-9a-f-]{36})$/.exec(req.pathname||"");
    const b=body(req);if(!m||!UUID.test(m[1])||!b||typeof b.published!=="boolean")return fail(400,"INVALID_MODULE_UPDATE","Provide a valid module publication state.");
    if(b.published===true){
     const readiness=await pool.query("select count(l.id)::int as lessons,count(l.id) filter(where l.published and jsonb_typeof(l.content)='object' and l.content<>'{}'::jsonb)::int as ready_lessons from academy_private.lessons l where l.module_id=$1",[m[1]]);
     if(!readiness.rowCount||readiness.rows[0].lessons===0||readiness.rows[0].lessons!==readiness.rows[0].ready_lessons)return fail(409,"MODULE_CONTENT_INCOMPLETE","A module needs reviewed lesson content, and every lesson must be published, before the module can be published.");
    }
    const q=await pool.query("update academy_private.course_modules cm set published=$2,updated_at=now() from academy_private.courses c where cm.course_id=c.id and cm.id=$1 and ($3::boolean or c.tutor_account_id=$4) returning cm.id,cm.title,cm.published",[m[1],b.published,admin,actor]);
    return q.rowCount?send(200,{data:q.rows[0]}):fail(404,"MODULE_NOT_FOUND","The module was not found or is not assigned to your account.");
   }
   if(route.id==="academy-tutor-lesson-publish"&&req.method==="PATCH"){
    const m=/^\/api\/(?:admin|tutor)\/academy\/lessons\/([0-9a-f-]{36})$/.exec(req.pathname||"");
    const b=body(req);if(!m||!UUID.test(m[1])||!b||typeof b.published!=="boolean")return fail(400,"INVALID_LESSON_UPDATE","Provide a valid lesson and publication state.");
    if(b.published===true){
     const content=await pool.query("select content from academy_private.lessons where id=$1",[m[1]]);
     if(!content.rowCount)return fail(404,"LESSON_NOT_FOUND","The lesson was not found.");
     if(!obj(content.rows[0].content)||Object.keys(content.rows[0].content).length===0)return fail(409,"LESSON_CONTENT_EMPTY","Add and review lesson content before publishing this lesson.");
    }
    const q=await pool.query("update academy_private.lessons l set published=$2,updated_at=now() from academy_private.course_modules m,academy_private.courses c where l.module_id=m.id and m.course_id=c.id and l.id=$1 and ($3::boolean or c.tutor_account_id=$4) returning l.id,l.title,l.published",[m[1],b.published,admin,actor]);
    return q.rowCount?send(200,{data:q.rows[0]}):fail(404,"LESSON_NOT_FOUND","The lesson was not found or is not assigned to your account.");
   }
   if(route.id==="academy-tutor-courses"&&req.method==="GET"){
    const q=await pool.query(`select course_key as "courseKey",title,category,level,tutor_name as facilitator,published from academy_private.courses where tutor_account_id=$1 order by title`,[actor]);return send(200,{data:q.rows});
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Academy operation was not found.");
  }catch{return fail(503,"ACADEMY_OPERATIONS_UNAVAILABLE","Academy operations are temporarily unavailable.");}
 };
}
