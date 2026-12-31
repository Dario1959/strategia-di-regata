// Solo nell'app installabile: posizione GPS, schermo acceso, installazione, uso senza internet.
import * as L from 'leaflet';
const $ = (id: string) => document.getElementById(id)!;
const it = (n: number, d = 1) => n.toFixed(d).replace('.', ',');

export function telefono(mappa: L.Map) {
  const zona = $('telefono'); zona.hidden = false;
  zona.innerHTML = '<div class="barra"><button type="button" id="gps" aria-pressed="false">Dove sono</button><button type="button" id="installa" hidden>Installa sul telefono</button></div><div id="dati-gps" class="num" hidden></div><small id="nota-tel" role="status"></small><small id="come" hidden></small>';
  let guardia = 0, punto: L.Marker | null = null, cerchio: L.Circle | null = null, blocco: any = null, attivo = false, nota = '';
  const scrivi = (t: string) => { nota = t; $('nota-tel').textContent = t; };
  // lo schermo resta acceso finché la posizione è attiva; il telefono lo rilascia quando si cambia app
  const acceso = async () => {
    try { if (!attivo || document.visibilityState !== 'visible') return; const b = await (navigator as any).wakeLock.request('screen'); if (!attivo) { b.release(); return; } blocco = b; }
    catch { if (attivo) scrivi('Questo telefono non permette di tenere acceso lo schermo da qui: allunga il blocco automatico nelle impostazioni.'); }
  };
  document.addEventListener('visibilitychange', acceso);
  const ferma = () => {
    navigator.geolocation.clearWatch(guardia); attivo = false; blocco?.release?.(); blocco = null; punto?.remove(); cerchio?.remove(); punto = cerchio = null;
    $('gps').setAttribute('aria-pressed', 'false'); $('dati-gps').hidden = true;
  };
  $('gps').onclick = () => {
    if (attivo) { ferma(); scrivi(''); return; }
    if (!navigator.geolocation) { scrivi('Questo telefono non dà la posizione alle pagine web.'); return; }
    attivo = true; $('gps').setAttribute('aria-pressed', 'true'); scrivi('Cerco la posizione…'); acceso();
    guardia = navigator.geolocation.watchPosition(p => {
      if (!attivo) return;
      const c = p.coords, q: L.LatLngTuple = [c.latitude, c.longitude];
      if (!punto) {
        cerchio = L.circle(q, { radius: c.accuracy, className: 'gps-cerchio', interactive: false }).addTo(mappa);
        punto = L.marker(q, { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: 'segno', html: '<i class="q-gps"></i>', iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(mappa);
        mappa.setView(q, Math.max(mappa.getZoom(), 12));
      }
      punto.setLatLng(q); cerchio!.setLatLng(q).setRadius(c.accuracy);
      const v = c.speed === null || Number.isNaN(c.speed) ? null : c.speed * 1.94384;
      $('dati-gps').hidden = false;
      $('dati-gps').textContent = `${v === null ? '–' : it(v)} nodi   ${v !== null && v > 0.5 && c.heading !== null && !Number.isNaN(c.heading) ? Math.round(c.heading) + '°' : '–'}`;
      scrivi(`Posizione delle ${new Date(p.timestamp).toLocaleTimeString('it-IT')}, precisa entro ${Math.round(c.accuracy)} m.`);
    }, e => {
      if (e.code === 1) { ferma(); scrivi('Posizione negata. Controlla le impostazioni del telefono: Privacy, Localizzazione, poi il browser o questa app.'); }
      else scrivi('Posizione non disponibile per ora. Continuo a cercare: prova all\'aperto.');
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  };
  const installata = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
  if (!installata) {
    let invito: any = null;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); invito = e; $('installa').hidden = false; });
    $('installa').onclick = async () => { await invito?.prompt(); invito = null; $('installa').hidden = true; };
    if (/iPhone|iPad/.test(navigator.userAgent)) { $('come').hidden = false; $('come').textContent = 'Per installarla su iPhone: tocca Condividi, poi "Aggiungi alla schermata Home".'; }
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => scrivi('Uso senza internet non disponibile su questo telefono.'));
    navigator.serviceWorker.ready.then(() => { if (!nota) scrivi('Pronta anche senza internet per i mari italiani.'); });
  }
}
