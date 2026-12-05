(() => {
  'use strict';
  if (window.RitoAnalytics) return;
  const config = window.RITO_ANALYTICS || {};
  const measurementId = config.measurementId || '';
  const enabled = /^G-[A-Z0-9]+$/.test(measurementId);
  const events = new Set(['whatsapp_click','instagram_click','navigation_click','cta_click','button_click','gallery_interaction','occasion_select','drink_select','quote_update','quote_summary','quote_edit','lead_form_start','lead_form_attempt','lead_form_error','generate_lead','section_view','scroll_depth','engagement_milestone','lead_field_focus','lead_field_complete','lead_validation_error','lead_form_exit','gallery_swipe','clients_swipe','drink_swipe']);
  const safeToken = value => typeof value === 'string' && /^[a-zA-Z0-9_/-]{1,80}$/.test(value);
  const parameters = new Set(['action_id','section_id','form_id','error_type','control_id','source_page','field_id','exit_reason','scroll_percent','active_seconds']);
  // Never copy link URLs, link text, field values, dates, names or contacts.
  function track(name, data = {}) {
    if (!enabled || !events.has(name) || typeof window.gtag !== 'function') return false;
    const clean = {send_to:measurementId, page_path:location.pathname};
    for (const [key,value] of Object.entries(data)) if (parameters.has(key) && safeToken(value)) clean[key] = value;
    try { window.gtag('event', name, clean); return true; } catch (_) { return false; }
  }
  function lead(success) {
    if (!enabled || !success || !/^[0-9a-f-]{36}$/i.test(success.id) ||
        !Number.isFinite(success.at) || Date.now()-success.at < 0 || Date.now()-success.at >= 1800000 ||
        !['/eventos/','/eventos-proposta/'].includes(success.source)) return;
    const key = 'rito-ga4-lead:' + success.id;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key,'queued');
      if (!track('generate_lead',{form_id:'event-lead',source_page:success.source})) sessionStorage.removeItem(key);
    } catch (_) {}
  }
  let formTouched = false, formConfirmed = false, exitReason = 'page_leave';
  window.RitoAnalytics = {track,lead, formConfirmed:() => {formConfirmed = true;}};
  if (enabled && config.configureHere !== false && typeof window.gtag === 'function') {
    // Existing Google loader handles this destination; no second Google script.
    // One config sends the initial page_view; no extra manual page_view.
    window.gtag('config', measurementId);
  }
  document.addEventListener('click', event => {
    const element = event.target.closest?.('a,button');
    if (!element || element.disabled || element.closest('[inert]')) return;
    const data = {action_id:element.dataset.trackId || 'unmapped_action',section_id:element.closest('section[id]')?.id || (element.closest('footer') ? 'footer' : element.closest('dialog') ? 'photo_dialog' : 'navigation')};
    const href = element.getAttribute('href') || '';
    let name = element.dataset.trackEvent || 'button_click';
    // Classify destinations, without transmitting their URLs or query strings.
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) { name = 'whatsapp_click'; exitReason = 'whatsapp'; }
    else if (/^https:\/\/(www\.)?instagram\.com\//.test(href)) name = 'instagram_click';
    track(name,data);
  },true);
  const fieldNames = new Set(['name','phone','email','eventType','people','date','dateUnknown']);
  const focused = new Set(), completed = new Set(), invalid = new Set();
  function formField(input) {
    return input?.closest?.('#event-lead') && fieldNames.has(input.name);
  }
  document.addEventListener('focusin', event => {
    const input = event.target;
    if (!formField(input) || focused.has(input.name)) return;
    focused.add(input.name);
    track('lead_field_focus',{form_id:'event-lead',field_id:input.name});
  });
  document.addEventListener('invalid', event => {
    const input = event.target;
    if (!formField(input) || invalid.has(input.name)) return;
    invalid.add(input.name);
    track('lead_validation_error',{form_id:'event-lead',field_id:input.name,error_type:'invalid_field'});
  },true);
  // Change, rather than input, avoids a hit for every pixel dragged in a slider.
  document.addEventListener('change', event => {
    const input = event.target;
    if (formField(input)) {
      formTouched = true;
      if (input.validity?.valid && (input.type === 'checkbox' ? input.checked : !!input.value) && !completed.has(input.name)) {
        completed.add(input.name);
        track('lead_field_complete',{form_id:'event-lead',field_id:input.name});
      }
    }
    if (!input.closest?.('.pricing-controls')) return;
    const control = input.id || input.name;
    if (['people-range','people-number','drinks','include-cookies'].includes(control)) track('quote_update',{control_id:control,section_id:'investimento'});
  });
  document.addEventListener('input',event => {if (formField(event.target)) formTouched = true;});
  // A page departure is an exit signal, not proof that a lead was lost forever.
  window.addEventListener?.('pagehide', () => {
    if (formTouched && !formConfirmed) track('lead_form_exit',{form_id:'event-lead',exit_reason:exitReason});
  });
  const depths = new Set();
  let scrollPending = false;
  function depth() {
    scrollPending = false;
    const height = document.documentElement.scrollHeight;
    const position = window.scrollY + window.innerHeight;
    if (height <= window.innerHeight) return;
    [25,50,75,90].forEach(percent => {
      if (position / height * 100 >= percent && !depths.has(percent)) {
        depths.add(percent); track('scroll_depth',{scroll_percent:String(percent)});
      }
    });
  }
  window.addEventListener?.('scroll', () => {
    if (!scrollPending) {scrollPending = true; window.requestAnimationFrame(depth);}
  },{passive:true});
  if (window.setInterval) {
    let last = Date.now(), active = 0;
    const milestones = new Set();
    const timer = window.setInterval(() => {
      const now = Date.now(), delta = Math.min(now-last,6000); last = now;
      if (document.visibilityState !== 'visible' || document.hasFocus?.() === false) return;
      active += delta;
      [15,30,60,120].forEach(seconds => {
        if (active >= seconds*1000 && !milestones.has(seconds)) {
          milestones.add(seconds); track('engagement_milestone',{active_seconds:String(seconds)});
        }
      });
      if (active >= 120000) window.clearInterval(timer);
    },5000);
    document.addEventListener('visibilitychange', () => {last = Date.now();});
  }
  // Only real pointer movement is counted: autoplay never creates swipe hits.
  let gesture = null;
  document.addEventListener('pointerdown', event => {
    const rail = event.target.closest?.('.framed-gallery,.clients-grid,.drink-track');
    gesture = rail ? {id:event.pointerId,x:event.clientX,y:event.clientY,rail,tracked:false} : null;
  },{passive:true});
  document.addEventListener('pointermove', event => {
    if (!gesture || gesture.id !== event.pointerId || gesture.tracked) return;
    const dx = Math.abs(event.clientX-gesture.x), dy = Math.abs(event.clientY-gesture.y);
    if (dx < 24 || dx < dy) return;
    gesture.tracked = true;
    const name = gesture.rail.matches('.clients-grid') ? 'clients_swipe' : gesture.rail.matches('.drink-track') ? 'drink_swipe' : 'gallery_swipe';
    track(name,{section_id:gesture.rail.closest('section[id]')?.id || 'encontros'});
  },{passive:true});
  document.addEventListener('pointerup',() => {gesture = null;},{passive:true});
  document.addEventListener('pointercancel',() => {gesture = null;},{passive:true});
  // Manual section impressions complement GA4's automatic engagement/scroll.
  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          track('section_view',{section_id:entry.target.id});
          observer.unobserve(entry.target);
        }
      });
    },{threshold:0, rootMargin:'-15% 0px -15% 0px'});
    document.querySelectorAll('section[id]').forEach(section => observer.observe(section));
  }
})();
