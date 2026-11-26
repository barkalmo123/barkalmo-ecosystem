create unique index if not exists merchant_application_subdomain_reservation_idx
 on commerce.merchant_applications(lower(preferred_subdomain))
 where preferred_subdomain is not null and status in ('submitted','under-review','approved');