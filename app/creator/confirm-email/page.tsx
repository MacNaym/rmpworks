import type {Metadata} from "next";
import Link from "next/link";
import ConfirmationPreview from "./ConfirmationPreview";

export const metadata:Metadata={
 title:"Conferma email | RMP Works",
 description:"Verifica privata del percorso di consegna delle risorse gratuite.",
 robots:{index:false,follow:false}
};

/**
 * B14 preview only. Never redeem on HTTP GET: link preview bots may follow it.
 * The visitor-facing POST and download grant gates are NOT live.
 */
export default function ConfirmEmailPage(){
 return <main className="min-h-screen bg-[#f3efe6] px-5 py-16 text-[#171615] sm:py-24">
  <meta name="referrer" content="no-referrer"/>
  <div className="mx-auto max-w-2xl border-2 border-black bg-[#fffefa] p-7 shadow-[8px_8px_0_#171615] sm:p-12">
   <p className="text-sm font-bold uppercase tracking-[.15em]">RMP Works / Risorsa gratuita</p>
   <h1 className="mt-7 text-4xl font-black uppercase tracking-tight sm:text-6xl">Conferma la tua email.</h1>
   <ConfirmationPreview/>
   <div className="mt-9 border-t-2 border-black pt-6 text-sm leading-7">
    <strong>Privacy:</strong> aprire questa pagina non iscrive a newsletter, non conferma
    l&apos;indirizzo email e non scarica alcun documento.
   </div>
   <Link href="/creator-studio" className="mt-8 inline-block font-bold underline">
    Torna a Creator Studio
   </Link>
  </div>
 </main>;
}
