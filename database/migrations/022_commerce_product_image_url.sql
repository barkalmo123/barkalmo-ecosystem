alter table commerce.products add column if not exists image_url text;
alter table commerce.products add constraint products_image_url_https_check
 check (image_url is null or image_url ~ '^https://[^[:space:]]+$') not valid;
alter table commerce.products validate constraint products_image_url_https_check;