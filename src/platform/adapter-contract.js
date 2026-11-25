const REQUIRED=["authenticate","authorize","rateLimit","resolveAccess","resolveDepartmentScope","resolveProducerSecret"];
export function validatePlatformAdapters(adapters) {
 if(!adapters||typeof adapters!=="object")throw new TypeError("Platform adapter module is required.");
 const missing=REQUIRED.filter(key=>typeof adapters[key]!=="function");
 if(missing.length)throw new Error("Platform adapter module is incomplete: "+missing.join(", "));
 if(adapters.dispatchers!==undefined&&(!adapters.dispatchers||typeof adapters.dispatchers!=="object"||Array.isArray(adapters.dispatchers)))throw new TypeError("dispatchers must be an object.");
 return true;
}
