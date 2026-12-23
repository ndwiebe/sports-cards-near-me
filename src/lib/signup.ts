/**
 * The newsletter sign-up form's settings, in one place because the form and the
 * privacy page have to agree.
 *
 * PUBLIC_SIGNUP_URL is the switch. Unset, the form is not built and the privacy
 * page says there is no email list; set, both change together.
 */
export const SIGNUP_URL: string | undefined = import.meta.env.PUBLIC_SIGNUP_URL || undefined;

/**
 * Saved with each sign-up as the record of what the person agreed to. Change it
 * whenever the wording in SignupForm.astro or SIGNUP_MAILING_ADDRESS changes.
 */
export const SIGNUP_CONSENT_VERSION = '2026-12-23';

/**
 * Canada's anti-spam rules (SOR/2012-36, s. 4) list a mailing address among the
 * things a request for consent must show; CRTC bulletin 2012-548 accepts a
 * P.O. box. This is published on the site: never put a home address here.
 */
export const SIGNUP_MAILING_ADDRESS: string | undefined = undefined;

export const SIGNUP_CONTACT = 'slabsavvycpa@gmail.com';
