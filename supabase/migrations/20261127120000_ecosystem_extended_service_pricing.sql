insert into billing_private.service_pricing(service_key,product_area,service_name,description,pricing_mode,amount)
values
('builder.portfolio','Web Builder','Portfolio builder','Administrator-controlled portfolio builder plan or service fee.','unset',null),
('builder.cv','Career Tools','CV builder','Administrator-controlled CV builder access or premium export fee.','unset',null),
('builder.resume','Career Tools','Resume builder','Administrator-controlled resume builder access or premium export fee.','unset',null),
('builder.application-letter-ai','Career Tools','AI application letter builder','Administrator-controlled AI application letter generation fee.','unset',null),
('creative.image-editor','Creative Tools','Image editor','Administrator-controlled image editing access or premium feature fee.','unset',null),
('ai.assistant-access','Barkalmo AI','AI assistant access','Independent Barkalmo AI service; administrator-controlled Ecosystem access or usage fee.','unset',null),
('ai.code-assistance','Code Studio','AI coding assistance','Administrator-controlled AI coding assistance fee or usage plan.','unset',null),
('community.groups-premium','Community','Premium community groups','Administrator-controlled optional premium group features.','unset',null),
('community.events','Community','Community events','Administrator-controlled event or registration fees.','unset',null),
('eshop.custom-domain','E-commerce','Merchant shop custom domain','Administrator-controlled platform domain connection fee.','unset',null),
('eshop.featured-store','E-commerce','Featured merchant store','Administrator-controlled optional store promotion fee.','unset',null),
('eshop.transaction-fee','E-commerce','Barkalmo platform transaction fee','Platform fee only; merchant payment-provider charges are separate.','unset',null),
('ride.cancellation-fee','Book a Ride','Ride cancellation fee','Administrator-controlled cancellation fee and policy.','unset',null),
('ride.minimum-fare','Book a Ride','Ride minimum fare','Administrator-controlled minimum fare rule.','unset',null),
('cyber.security-audit','Hybrid Cyber','Security audit','Administrator-controlled security audit fee or quote.','unset',null),
('cyber.incident-response','Hybrid Cyber','Incident response','Administrator-controlled incident response fee or quote.','unset',null),
('cyber.managed-protection','Hybrid Cyber','Managed cybersecurity protection','Administrator-controlled managed protection subscription.','unset',null),
('professional.digital-consulting','Professional Services','Digital consulting','Administrator-controlled consulting fee or quote.','unset',null),
('professional.custom-software','Professional Services','Custom software solutions','Administrator-controlled custom software fee or quote.','unset',null),
('professional.data-training','Professional Services','Data analysis training','Administrator-controlled data training fee.','unset',null)
on conflict(service_key) do nothing;