(() => {
  'use strict';
  if (window.RitoMeta) return;
  const pixelId = '1166930612487727';
  const sources = ['/eventos/','/eventos-proposta/'];
  if (![...sources,'/obrigado/'].includes(location.pathname)) return;
  // Standard Meta bootstrap, reused if a loader already exists on the page.
  if (!window.fbq) {
    const fbq = window.fbq = function() {
      if (fbq.callMethod) fbq.callMethod.apply(fbq,arguments);
      else fbq.queue.push(arguments);
    };
    if (!window._fbq) window._fbq = fbq;
    fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
    const script = document.createElement('script');
    script.async = true; script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }
  // No automatic button/form inference or advanced-matching contact fields.
  window.fbq('set','autoConfig',false,pixelId);
  window.fbq('init',pixelId);
  window.fbq('trackSingle',pixelId,'PageView');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function once(key,send) {
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key,'queued');
    } catch (_) { return; }
    try { send(); } catch (_) { try {sessionStorage.removeItem(key);} catch (_) {} }
  }
  function lead(success) {
    if (!success || !uuid.test(success.id) || !Number.isFinite(success.at) ||
        Date.now()-success.at < 0 || Date.now()-success.at >= 1800000 || !sources.includes(success.source)) return;
    once('rito-meta-lead:'+success.id, () => {
      window.fbq('trackSingle',pixelId,'Lead',{content_name:'event_request'}, {eventID:'rito-lead-'+success.id});
    });
  }
  function intent(reason) {
    if (!sources.includes(location.pathname) || !['whatsapp_click','valid_contact_fields'].includes(reason)) return;
    once('rito-meta-intent:'+location.pathname, () => {
      window.fbq('trackSingleCustom',pixelId,'HighIntent',{intent_type:reason});
    });
  }
  window.RitoMeta = {lead};
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    const href = link?.getAttribute('href') || '';
    if (!/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) return;
    const action = link.dataset.trackId;
    const params = {contact_channel:'whatsapp'};
    if (typeof action === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(action)) params.action_id = action;
    // Do not send href: its text parameter can contain the visitor's details.
    window.fbq('trackSingleCustom',pixelId,'WhatsAppClick',params);
    intent('whatsapp_click');
  },true);
  let progressed = false;
  document.addEventListener('change', event => {
    const form = event.target.closest?.('#event-lead');
    if (!form || progressed) return;
    // Inspect validity locally; never send names, emails, phones or field values.
    const ready = ['name','email','phone'].every(name => {
      const field = form.elements.namedItem(name);
      if (!field || !field.value.trim() || !field.validity.valid) return false;
      return name !== 'phone' || field.value.replace(/\D/g,'').length >= 10;
    });
    if (!ready) return;
    progressed = true;
    once('rito-meta-form-progress:'+location.pathname, () => {
      window.fbq('trackSingleCustom',pixelId,'FormProgress',{form_id:'event-lead',stage:'contact_fields_valid'});
    });
    intent('valid_contact_fields');
  });
})();
