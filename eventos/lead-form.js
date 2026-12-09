(() => {
  const form = document.querySelector('#event-lead');
  if (!form) return;
  const phone = form.elements.phone;
  function digitsOnly() {
    const cursor = phone.selectionStart;
    const next = phone.value.replace(/\D/g,'').slice(0,15);
    if (next === phone.value) return;
    const position = phone.value.slice(0,cursor ?? phone.value.length).replace(/\D/g,'').length;
    phone.value = next;
    if (cursor !== null) phone.setSelectionRange(Math.min(position,next.length),Math.min(position,next.length));
  }
  phone.addEventListener('input',digitsOnly);
  phone.addEventListener('paste',event => {
    const text = event.clipboardData?.getData('text');
    if (typeof text !== 'string') return;
    event.preventDefault();
    const start = phone.selectionStart ?? phone.value.length;
    const end = phone.selectionEnd ?? start;
    const digits = text.replace(/\D/g,'');
    const available = 15 - (phone.value.length - (end-start));
    phone.setRangeText(digits.slice(0,Math.max(0,available)),start,end,'end');
    phone.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const status = form.querySelector('.lead-status');
  const button = form.querySelector('[type="submit"]');
  const whatsapp = document.querySelector('.lead-whatsapp');
  const estimate = document.querySelector('#lead-estimate');
  const range = document.querySelector('#people-range');
  let busy = false;
  const startedAt = Date.now();
  let requestId = crypto.randomUUID();
  function selection() {
    if (!range) return null;
    return { people: Number(range.value), drinks: Number(document.querySelector('[name="drinks"]:checked').value), cookies: document.querySelector('#include-cookies').checked };
  }
  function refreshEstimate() {
    const quote = selection();
    if (!quote) return;
    requestId = crypto.randomUUID();
    form.elements.people.value = quote.people;
    form.elements.people.readOnly = true;
    form.querySelector('.lead-quote-note').hidden = false;
    estimate.hidden = true;
    estimate.textContent = `Sua simulação · 2 horas de serviço\n${quote.people} pessoas · ${quote.people * quote.drinks} bebidas · ${quote.cookies ? quote.people : 0} cookies\nTotal estimado: ${document.querySelector('#price-total').textContent}\nPara alterar as quantidades, ajuste a calculadora acima.`;
  }
  document.querySelector('.pricing-controls')?.addEventListener('input', refreshEstimate);
  document.querySelector('.pricing-controls')?.addEventListener('change', refreshEstimate);
  const dateInput = form.elements.date;
  const today = new Date();
  dateInput.min = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
  form.elements.dateUnknown.addEventListener('change', () => {
    const unknown = form.elements.dateUnknown.checked;
    dateInput.disabled = unknown;
    dateInput.required = !unknown;
    if (unknown) dateInput.value = '';
  });
  let formStarted = false;
  form.addEventListener('input', () => {
    if (!formStarted) {
      window.RitoAnalytics?.track('lead_form_start', {form_id:'event-lead'});
      window.oaiq?.('measure', 'checkout_started', {
        type:'contents',
        contents:[{id:'event_quote'}]
      });
      formStarted = true;
    }
  });
  refreshEstimate();
  function payload() {
    const data = Object.fromEntries(new FormData(form));
    return {...data, people: selection()?.people ?? Number(data.people), date: form.elements.dateUnknown.checked ? '' : data.date, quote: selection(), source: location.pathname, requestId, startedAt};
  }
  function updateWhatsApp() {
    const d = payload();
    const lines = ['Olá! Quero levar a Rito para meu evento.', d.name && `Nome: ${d.name}`, d.eventType && `Evento: ${d.eventType}`, d.date && `Data: ${d.date.split('-').reverse().join('/')}`, d.city && `Cidade: ${d.city}`, d.people && `Pessoas: ${d.people}`, d.company && `Empresa: ${d.company}`, d.quote && estimate.textContent, d.message].filter(Boolean);
    whatsapp.href = 'https://wa.me/5511939231018?text=' + encodeURIComponent(lines.join('\n'));
  }
  form.addEventListener('input', () => { requestId = crypto.randomUUID(); updateWhatsApp(); });
  whatsapp.addEventListener('click', updateWhatsApp);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    const endpoint = window.RITO_LEADS?.endpoint;
    if (!endpoint) {
      window.RitoAnalytics?.track('lead_form_error', {form_id:'event-lead', error_type:'unconfigured'});
      status.textContent = 'O envio por e-mail está em preparação. Continue pelo WhatsApp com as informações que você preencheu.';
      updateWhatsApp();
      return;
    }
    window.RitoAnalytics?.track('lead_form_attempt', {form_id:'event-lead'});
    busy = true; button.disabled = true; button.textContent = 'Enviando seu pedido…'; status.textContent = '';
    try {
      const response = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload()), signal:AbortSignal.timeout(20000)});
      const result = await response.json();
      if (!response.ok || result.ok !== true || !result.id) throw new Error('Submission failed');
      window.RitoAnalytics?.formConfirmed?.();
      try { sessionStorage.setItem('rito-lead-success', JSON.stringify({id:result.id, at:Date.now(), source:location.pathname})); } catch (_) {}
      location.assign('/obrigado/');
    } catch (_) {
      window.RitoAnalytics?.track('lead_form_error', {form_id:'event-lead', error_type:'submission_failed'});
      status.textContent = 'Não conseguimos confirmar o envio. Seus dados continuam aqui: tente novamente ou envie pelo WhatsApp.';
      updateWhatsApp();
    } finally { busy = false; button.disabled = false; button.textContent = 'Quero receber um contato'; }
  });
})();
