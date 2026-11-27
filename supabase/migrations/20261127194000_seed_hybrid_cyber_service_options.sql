insert into cyber_private.service_options(service_key,option_key,name,description,fulfilment_type,pricing_mode,currency,output_label,sort_order)
values
('document-support','cv-document-preparation','CV & document preparation','CV formatting, application letters and other prepared documents. Completed files are delivered securely after payment.','downloadable_output','unset','KES','Prepared document',10),
('computer-support','computer-troubleshooting','Computer troubleshooting','Remote or onsite troubleshooting, software setup and productivity support.','assisted_service','unset','KES',null,10),
('data-entry','spreadsheet-preparation','Spreadsheet preparation','Data entry, spreadsheet formatting, cleaning and prepared spreadsheet outputs.','downloadable_output','unset','KES','Prepared spreadsheet',10),
('business-digital-support','business-digital-setup','Business digital setup','Business email, profile and digital workflow setup assistance.','assisted_service','unset','KES',null,10),
('cyber-awareness','cybersecurity-guidance','Cybersecurity guidance','Account safety, privacy, phishing awareness and device security guidance.','assisted_service','unset','KES',null,10)
on conflict(service_key,option_key) do nothing;