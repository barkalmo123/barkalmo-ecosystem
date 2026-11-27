alter table careers_private.vacancy_feature_events drop constraint if exists vacancy_feature_events_pricing_mode_check;
alter table careers_private.vacancy_feature_events add constraint vacancy_feature_events_pricing_mode_check
 check(pricing_mode in ('unset','free','fixed','quote_required','usage_based','rule_based'));