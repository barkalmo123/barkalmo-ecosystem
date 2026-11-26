// Transactional email templates. Links are always built from the trusted PUBLIC_URL setting (never from request headers).
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function layout(title, intro, buttonText, link, footer) {
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:system-ui,Segoe UI,Arial,sans-serif;color:#14181f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dfe3ea;border-radius:10px"><tr><td style="padding:28px">
<h2 style="margin:0 0 12px;font-size:18px">${esc(title)}</h2><p style="margin:0 0 18px;line-height:1.5">${esc(intro)}</p>
<p style="margin:0 0 18px"><a href="${esc(link)}" style="background:#0b6b4f;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">${esc(buttonText)}</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#5b6575">If the button does not work, copy this address into your browser:</p>
<p style="margin:0 0 18px;font-size:13px;word-break:break-all"><a href="${esc(link)}">${esc(link)}</a></p>
<p style="margin:0;font-size:12px;color:#5b6575">${esc(footer)}</p></td></tr></table></td></tr></table></body></html>`;
  const text = `${title}\n\n${intro}\n\n${buttonText}: ${link}\n\n${footer}\n`;
  return { html, text };
}

export function confirmEmailMessage({ link, ttlHours }) {
  const body = layout("Confirm your email address", "Thanks for signing up for Barkalmo DB. Please confirm your email address to finish creating your account.", "Confirm email address", link,
    `This link works once and expires in ${ttlHours} hours. If you did not create this account, you can ignore this email.`);
  return { subject: "Confirm your Barkalmo DB email address", ...body };
}

export function resetPasswordMessage({ link, ttlMinutes }) {
  const body = layout("Reset your password", "We received a request to set a new password for your Barkalmo DB account.", "Choose a new password", link,
    `This link works once and expires in ${ttlMinutes} minutes. If you did not request it, ignore this email; your password will not change.`);
  return { subject: "Reset your Barkalmo DB password", ...body };
}

export function accountExistsMessage({ signInLink, resetLink }) {
  const intro = "Someone (hopefully you) tried to create a Barkalmo DB account with this email address, but an account already exists. No new account was created.";
  const body = layout("You already have an account", intro, "Sign in", signInLink, `If you forgot your password you can reset it: ${resetLink}. If this was not you, you can ignore this email.`);
  return { subject: "You already have a Barkalmo DB account", ...body };
}
