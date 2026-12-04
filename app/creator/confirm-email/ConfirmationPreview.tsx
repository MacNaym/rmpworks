"use client";

import {useEffect,useState} from "react";

/**
 * A temporary non-redeeming landing screen. Scanners/prefetchers may visit a
 * GET URL, so never call a confirmation endpoint from useEffect.
 * Scrub the query string before showing further links.
 */
export default function ConfirmationPreview(){
 const [status,setStatus]=useState<"reading"|"received"|"invalid">("reading");
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  const token=params.get("token");
  const valid=typeof token==="string"&&/^[A-Za-z0-9_-]{43}$/.test(token);
  window.history.replaceState(window.history.state,"",window.location.pathname);
  setStatus(valid?"received":"invalid");
 },[]);
 return <section aria-live="polite" className="mt-8 space-y-4 text-base leading-8">
  {status==="reading"&&<p>Controllo del collegamento in corso…</p>}
  {status==="received"&&<>
   <p><strong>Collegamento ricevuto.</strong> L&apos;indirizzo email non è ancora stato confermato.</p>
   <div className="border-l-4 border-[#e93625] bg-[#fff0e8] p-5">
    <p className="font-bold">Conferma non ancora disponibile</p>
    <p className="mt-2">Stiamo completando il sistema di verifica e consegna della risorsa.
     Questa pagina non utilizza il codice ricevuto e non invia richieste al server.</p>
   </div>
  </>}
  {status==="invalid"&&<>
   <p>Il collegamento non contiene un codice valido. Potrebbe essere incompleto.</p>
   <p>Il sistema di richiesta di un nuovo codice non è ancora disponibile.</p>
  </>}
 </section>;
}
