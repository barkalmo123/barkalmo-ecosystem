# Professional Services — customer intake foundation

This module provides a single authenticated client-request workflow for Barkalmo's professional service lines.

## Included service lines
- Data analytics and statistical consulting (R, Python, Stata, SPSS), dashboards, machine learning and research support.
- Digital marketing, SEO, social media, content and campaign analytics.
- Professional ICT support, technical consultancy and digital transformation.
- Website and software development, API integration and automation.
- MS Office and digital productivity training.
- AI and machine-learning solutions.

## Customer workflow
Customers read the active catalogue, submit a scoped project brief, choose remote or onsite delivery, optionally provide a deadline and budget band, and view only their own requests and quote/status.

## Operations workflow
Authorized administrators review the queue, assign an operator, move requests through explicit transitions and issue a quote before a proposal can be marked sent. Updates use optimistic version checks and append a durable event record.

## Security and boundaries
Records are isolated in `professional_services_private`, with forced RLS and backend-only grants. Customer ownership is enforced in every list query. Operations require `admin:products:manage` and are checked again inside the service. HR remains in its independent database; this module does not create HR records or employee assignments.

## Not yet included
Online payment, file uploads, project milestone boards, customer deliverable downloads, automated invoices, timesheets, course enrolment, AI execution and service-level analytics remain later milestones. Clients should not upload confidential datasets or credentials until private document storage and retention controls are enabled.
