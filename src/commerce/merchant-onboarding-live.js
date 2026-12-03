import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const defaultApiBase=window.location.hostname==="barkalmo-ecosystem-preview.onrender.com"?"https://barkalmo-ecosystem-api.onrender.com":window.location.origin;
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||defaultApiBase,getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const form=document.getElementById("applicationForm"),message=document.getElementById("formMessage");
const types={"Individual":"individual","Sole proprietor":"sole-proprietor","Partnership":"partnership","Limited company":"limited-company","Nonprofit":"nonprofit","Other":"other"};
form.onsubmit=async event=>{
 event.preventDefault();
 if(!form.reportValidity())return;
 const values=Object.fromEntries(new FormData(form).entries());
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){location.assign("/account.html?mode=signin&returnTo=%2Fmerchant-onboarding.html");return;}
 const button=document.getElementById("submit");button.disabled=true;message.textContent="Submitting your application securely…";
 try{
  const result=await api.request("/v1/merchant/applications",{method:"POST",body:{
   businessName:values.business, legalBusinessName:values.legal||values.business, businessType:types[values.type]||"other",countryCode:values.country,
   applicantName:values.owner,contactEmail:values.email,contactPhone:values.phone,description:values.description,businessCity:values.city,existingWebsite:values.website,storeType:({"Physical products":"physical","Digital products":"digital","Services / bookings":"services","Mixed catalogue":"mixed"})[values.storeType],preferredCurrency:values.currency,salesChannel:values.sales,preferredPaymentMethods:values.payment,preferredSubdomain:values.slug
  }});
  const app=result.data?.application;
  const shopUrl=result.data?.storeUrl||null;message.textContent="Application "+(app?.applicationId||"")+" submitted. Status: "+(app?.status||"submitted")+". Your shop URL is reserved: "+(shopUrl||"pending allocation")+". The storefront becomes publicly available after administrator approval and publication.";
  document.querySelectorAll(".formstep").forEach(x=>x.classList.add("hidden"));
  document.getElementById("summary").textContent="Application received. Reserved shop URL: "+(shopUrl||"pending allocation")+". Your shop will become public after administrator approval and publication.";
  document.querySelector('[data-page="3"]').classList.remove("hidden");
  document.getElementById("submit").classList.add("hidden");
  document.getElementById("next").classList.add("hidden");
 }catch(error){message.textContent=error.message||"Application submission failed. Please try again.";button.disabled=false;}
};
const adminMode=document.getElementById("adminMode");
adminMode?.addEventListener("click",event=>{event.preventDefault();location.assign("/admin-commerce.html");});
