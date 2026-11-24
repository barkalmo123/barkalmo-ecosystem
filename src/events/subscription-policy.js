const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9]*(\\.[a-z][a-z0-9_-]*)+$/;

export function validateSubscriptionRegistry(registry) {
  const errors = [];
  if (!registry || typeof registry !== "object" || !Array.isArray(registry.subscriptions)) {
    return { valid: false, errors: ["subscriptions must be an array."] };
  }
  const ids = new Set();
  for (const [index, item] of registry.subscriptions.entries()) {
    const prefix = `subscriptions[${index}]`;
    if (!item || typeof item !== "object") {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (typeof item.id !== "string" || !item.id.trim()) errors.push(`${prefix}.id is required.`);
    else if (ids.has(item.id)) errors.push(`${prefix}.id must be unique.`);
    else ids.add(item.id);
    if (typeof item.consumerService !== "string" || !item.consumerService.trim()) {
      errors.push(`${prefix}.consumerService is required.`);
    }
    if (!Array.isArray(item.eventTypes) || item.eventTypes.length === 0 ||
        item.eventTypes.some(type => typeof type !== "string" || !EVENT_TYPE_PATTERN.test(type))) {
      errors.push(`${prefix}.eventTypes must contain valid exact event types.`);
    }
    if (!Array.isArray(item.requiredScopes) ||
        item.requiredScopes.some(scope => typeof scope !== "string" || !scope.trim())) {
      errors.push(`${prefix}.requiredScopes must be an array of non-empty strings.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function authorizeEventDelivery({ registry, event, consumerService, scopes = [] }) {
  const validation = validateSubscriptionRegistry(registry);
  if (!validation.valid) return { allowed: false, reason: "invalid_registry", errors: validation.errors };
  if (!event || typeof event.eventType !== "string" || !consumerService) {
    return { allowed: false, reason: "invalid_request" };
  }
  const subscription = registry.subscriptions.find(item =>
    item.consumerService === consumerService && item.eventTypes.includes(event.eventType)
  );
  if (!subscription) return { allowed: false, reason: "no_subscription" };

  const granted = new Set(scopes);
  const missingScopes = subscription.requiredScopes.filter(scope => !granted.has(scope));
  if (missingScopes.length) return { allowed: false, reason: "missing_scopes", missingScopes };
  return { allowed: true, subscriptionId: subscription.id };
}