/**
 * NOVA — i18n/supportGate.js
 *
 * Stringhe del popup "Supporta il progetto" (SupportGateModal), nelle 7 lingue
 * previste. Modulo volutamente CONTENUTO: non e' un sistema i18n dell'app, che
 * resta interamente in italiano hardcoded. Serve solo a questo popup, che e'
 * l'unica schermata rivolta a un pubblico internazionale prima di un pagamento.
 *
 * Origine dei testi: popup_testi_multilingua.md nella root del progetto.
 * Le versioni giapponese e cinese sono marcate in quel file come DA FAR
 * VERIFICARE A UN MADRELINGUA prima della pubblicazione.
 *
 * UNICA aggiunta rispetto al file sorgente: la chiave `optional`, l'etichetta
 * per le due checkbox facoltative. Non esisteva nei testi forniti ma serve
 * all'interfaccia, altrimenti non si capisce perche' il pulsante resti spento.
 */

export const SUPPORT_GATE_LANGS = ["it", "en", "fr", "de", "es", "ja", "zh"];

// Etichette del selettore manuale, ognuna nella PROPRIA lingua (endonimi): chi
// cerca la propria lingua in un elenco la riconosce cosi', non tradotta nella
// lingua corrente del popup. Per lo stesso motivo non cambiano quando cambia
// `lang`. Come `optional`, non vengono dal file dei testi: sono nomi propri.
export const SUPPORT_GATE_LANG_NAMES = {
  it: "Italiano",
  en: "English",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  ja: "日本語",
  zh: "中文",
};

// Le prime N checkbox dell'array `checks` sono obbligatorie: senza quelle il
// pulsante "Continua al pagamento" resta disabilitato. Le restanti (recensioni
// e Discord) sono facoltative per scelta esplicita: legare il pagamento
// all'accettazione sulle recensioni o all'iscrizione a un servizio terzo
// sarebbe discutibile lato policy di Google Play.
export const REQUIRED_CHECKS = 3;

export const DISCORD_URL = "https://discord.gg/qZwJXq3pRa";
export const SITE_URL    = "https://www.vibraniam.it";

const STRINGS = {
  it: {
    title: "Prima di sostenere NOVA Synth — leggi con attenzione",
    intro: "NOVA Synth è un progetto in sviluppo attivo, non un prodotto finito. Quello che stai per fare non è un acquisto tradizionale: è un sostegno diretto a un progetto indipendente in accesso anticipato.",
    checks: [
      "Ho capito che l'app è in fase di sviluppo attivo. Nuove versioni possono introdurre miglioramenti ma anche temporanee regressioni o malfunzionamenti, specialmente su dispositivi meno recenti.",
      "Ho capito che le prestazioni variano in base al mio dispositivo. Su hardware più datato o meno potente potrebbero verificarsi rallentamenti, crepitii audio o instabilità durante l'uso simultaneo di più funzioni.",
      "Ho capito che il mio contributo sostiene lo sviluppo continuo, non l'acquisto di un prodotto completo e privo di difetti.",
      "Accetto che recensioni negative basate su limitazioni qui dichiarate non riflettono un difetto nascosto, ma un limite noto e comunicato in anticipo.",
      "Mi unisco al canale Discord ufficiale per ricevere comunicazioni dirette su sviluppo, aggiornamenti e novità.",
    ],
    optional: "facoltativo",
    benefitsTitle: "I tuoi benefit come sostenitore",
    benefits: [
      "Sconto fino al 90% su tutte le future versioni multipiattaforma",
      "Sconto 80% sul modulo hardware companion, attualmente in sviluppo",
      "Accesso all'area riservata VIBRANIAM: visibilità per i tuoi brani, preset e profilo artista",
      "Vendi i tuoi plugin per NOVA Synth Studio VIBRANIAM (marchio depositato, in approvazione in Italia e altre nazioni) — come add-on all'app o sul portale vibraniam.it, non in sostituzione dell'app stessa",
      "Sezione divulgativa gratuita per founder e supporter, con link ai propri canali/profili — in roadmap, attiva entro il 2027",
      "Riconoscimento come Founder/Supporter nella community del progetto",
    ],
    button: "Continua al pagamento",
    siteLink: "Scopri le novità e l'area riservata su vibraniam.it",
  },

  en: {
    title: "Before you support NOVA Synth — please read",
    intro: "NOVA Synth is an actively developed project, not a finished product. This isn't a traditional purchase — it's direct support for an independent project in early access.",
    checks: [
      "I understand the app is under active development. New versions may bring improvements but also temporary regressions or issues, especially on older devices.",
      "I understand performance varies by device. Older or less powerful hardware may experience slowdowns, audio crackling, or instability when using multiple features together.",
      "I understand my contribution supports ongoing development, not the purchase of a finished, flawless product.",
      "I accept that negative reviews based on limitations stated here don't reflect a hidden defect, but a known limitation disclosed in advance.",
      "I'll join the official Discord for direct updates on development.",
    ],
    optional: "optional",
    benefitsTitle: "Your supporter benefits",
    benefits: [
      "Up to 90% off all future multiplatform versions",
      "80% off the hardware companion module, currently in development",
      "Access to the VIBRANIAM member area: visibility for your tracks, presets and artist profile",
      "Sell your own plugins for NOVA Synth Studio VIBRANIAM — as add-ons to the app or on the vibraniam.it portal",
      "Free promotional section for founders/supporters, linking to your own channels — coming by 2027",
      "Founder/Supporter recognition in the project community",
    ],
    button: "Continue to payment",
    siteLink: "Discover the latest news and member area at vibraniam.it",
  },

  fr: {
    title: "Avant de soutenir NOVA Synth — a lire attentivement",
    intro: "NOVA Synth est un projet en developpement actif, pas un produit fini. Ce n'est pas un achat classique : c'est un soutien direct a un projet independant en acces anticipe.",
    checks: [
      "Je comprends que l'application est en developpement actif. Les nouvelles versions peuvent apporter des ameliorations mais aussi des regressions temporaires, notamment sur les appareils plus anciens.",
      "Je comprends que les performances varient selon l'appareil. Un materiel ancien ou peu puissant peut connaitre des ralentissements, des craquements audio ou des instabilites.",
      "Je comprends que ma contribution soutient le developpement continu, pas l'achat d'un produit fini et sans defaut.",
      "J'accepte que des avis negatifs bases sur ces limitations ne refletent pas un defaut cache, mais une limite connue et annoncee a l'avance.",
      "Je rejoins le Discord officiel pour des mises a jour directes.",
    ],
    optional: "facultatif",
    benefitsTitle: "Vos avantages en tant que soutien",
    benefits: [
      "Jusqu'a 90% de reduction sur toutes les futures versions multiplateformes",
      "80% de reduction sur le module materiel compagnon, en developpement",
      "Acces a l'espace membre VIBRANIAM",
      "Vendez vos propres plugins pour NOVA Synth Studio VIBRANIAM",
      "Section promotionnelle gratuite pour les fondateurs — disponible d'ici 2027",
      "Reconnaissance Founder/Supporter dans la communaute",
    ],
    button: "Continuer vers le paiement",
    siteLink: "Decouvrez les actualites et l'espace membre sur vibraniam.it",
  },

  de: {
    title: "Bevor du NOVA Synth unterstuetzt — bitte lesen",
    intro: "NOVA Synth ist ein aktiv entwickeltes Projekt, kein fertiges Produkt. Dies ist kein herkoemmlicher Kauf, sondern direkte Unterstuetzung fuer ein unabhaengiges Projekt im Early Access.",
    checks: [
      "Ich verstehe, dass die App aktiv weiterentwickelt wird. Neue Versionen koennen Verbesserungen, aber auch voruebergehende Regressionen bringen, besonders auf aelteren Geraeten.",
      "Ich verstehe, dass die Leistung je nach Geraet variiert. Aeltere Hardware kann Verlangsamungen, Audio-Knacken oder Instabilitaet zeigen.",
      "Ich verstehe, dass mein Beitrag die laufende Entwicklung unterstuetzt, nicht den Kauf eines fertigen, fehlerfreien Produkts.",
      "Ich akzeptiere, dass negative Bewertungen aufgrund hier genannter Einschraenkungen keinen versteckten Mangel darstellen, sondern eine bekannte, vorab kommunizierte Grenze.",
      "Ich trete dem offiziellen Discord fuer direkte Updates bei.",
    ],
    optional: "optional",
    benefitsTitle: "Deine Unterstuetzer-Vorteile",
    benefits: [
      "Bis zu 90% Rabatt auf alle zukuenftigen plattformuebergreifenden Versionen",
      "80% Rabatt auf das Hardware-Begleitmodul, derzeit in Entwicklung",
      "Zugang zum VIBRANIAM-Mitgliederbereich",
      "Verkaufe deine eigenen Plugins fuer NOVA Synth Studio VIBRANIAM",
      "Kostenloser Werbebereich fuer Founder — verfuegbar bis 2027",
      "Founder/Supporter-Anerkennung in der Community",
    ],
    button: "Weiter zur Zahlung",
    siteLink: "Entdecke Neuigkeiten und den Mitgliederbereich auf vibraniam.it",
  },

  es: {
    title: "Antes de apoyar NOVA Synth — lee con atencion",
    intro: "NOVA Synth es un proyecto en desarrollo activo, no un producto terminado. Esto no es una compra tradicional: es apoyo directo a un proyecto independiente en acceso anticipado.",
    checks: [
      "Entiendo que la app esta en desarrollo activo. Las nuevas versiones pueden traer mejoras pero tambien regresiones temporales, especialmente en dispositivos antiguos.",
      "Entiendo que el rendimiento varia segun el dispositivo. Hardware antiguo o menos potente puede sufrir ralentizaciones, chasquidos de audio o inestabilidad.",
      "Entiendo que mi contribucion apoya el desarrollo continuo, no la compra de un producto terminado y sin fallos.",
      "Acepto que las resenas negativas basadas en limitaciones aqui declaradas no reflejan un defecto oculto, sino un limite conocido y comunicado con antelacion.",
      "Me uno al Discord oficial para actualizaciones directas.",
    ],
    optional: "opcional",
    benefitsTitle: "Tus beneficios como colaborador",
    benefits: [
      "Hasta 90% de descuento en todas las futuras versiones multiplataforma",
      "80% de descuento en el modulo de hardware complementario, en desarrollo",
      "Acceso al area de miembros VIBRANIAM",
      "Vende tus propios plugins para NOVA Synth Studio VIBRANIAM",
      "Seccion promocional gratuita para founders — disponible en 2027",
      "Reconocimiento Founder/Supporter en la comunidad",
    ],
    button: "Continuar al pago",
    siteLink: "Descubre novedades y el area de miembros en vibraniam.it",
  },

  // 要ネイティブ確認 — da far verificare a un madrelingua prima della pubblicazione
  ja: {
    title: "NOVA Synthをサポートする前に — 必ずお読みください",
    intro: "NOVA Synthは開発中のプロジェクトであり、完成した製品ではありません。これは通常の購入ではなく、アーリーアクセス中の独立系プロジェクトへの直接的な支援です。",
    checks: [
      "アプリが積極的に開発中であることを理解しています。新しいバージョンは改善をもたらす場合もありますが、一時的な不具合が発生する可能性もあります。",
      "パフォーマンスは端末により異なることを理解しています。",
      "私の支援が継続的な開発を支えるものであり、完成品の購入ではないことを理解しています。",
      "ここに記載された制限に基づく否定的なレビューが、隠された欠陥ではなく事前に開示された既知の制限であることに同意します。",
      "公式Discordに参加し、直接アップデートを受け取ります。",
    ],
    optional: "任意",
    benefitsTitle: "サポーター特典",
    benefits: [
      "今後のマルチプラットフォーム版が最大90%割引",
      "開発中のハードウェアモジュールが80%割引",
      "VIBRANIAMメンバーエリアへのアクセス",
      "NOVA Synth Studio VIBRANIAM用プラグインの販売可能",
      "ファウンダー向け無料プロモーションセクション（2027年まで）",
      "コミュニティでのFounder/Supporter認定",
    ],
    button: "支払いに進む",
    siteLink: "vibraniam.itで最新情報とメンバーエリアをチェック",
  },

  // 需母语审核 — da far verificare a un madrelingua prima della pubblicazione
  zh: {
    title: "支持 NOVA Synth 之前 — 请仔细阅读",
    intro: "NOVA Synth 是一个积极开发中的项目，而非成品。这不是传统购买，而是对一个处于早期访问阶段的独立项目的直接支持。",
    checks: [
      "我理解该应用正在积极开发中。新版本可能带来改进，但也可能出现临时性问题，尤其是在较旧的设备上。",
      "我理解性能因设备而异。较旧或性能较低的硬件可能出现卡顿、音频爆音或不稳定。",
      "我理解我的贡献是支持持续开发，而非购买一个完整无缺陷的产品。",
      "我同意基于此处声明的限制而产生的负面评价，并不代表隐藏缺陷，而是提前告知的已知限制。",
      "我将加入官方Discord以获取直接更新。",
    ],
    optional: "可选",
    benefitsTitle: "你的支持者福利",
    benefits: [
      "未来所有跨平台版本最高享90%折扣",
      "硬件配套模块享80%折扣（开发中）",
      "访问VIBRANIAM会员专区",
      "可为NOVA Synth Studio VIBRANIAM销售自己的插件",
      "免费的创始人推广专区（2027年前上线）",
      "社区中的Founder/Supporter认可",
    ],
    button: "继续付款",
    siteLink: "在vibraniam.it查看最新动态和会员专区",
  },
};

/**
 * Sceglie la lingua dalle preferenze del browser. Confronta solo il sottotag
 * primario ("it-CH" -> "it", "zh-Hans-CN" -> "zh"), scorrendo navigator.languages
 * in ordine di preferenza. Fallback: inglese.
 */
export function pickSupportGateLang(nav = typeof navigator !== "undefined" ? navigator : null) {
  const tags = nav?.languages?.length ? nav.languages : [nav?.language];
  for (const tag of tags) {
    if (!tag) continue;
    const base = String(tag).toLowerCase().split("-")[0];
    if (STRINGS[base]) return base;
  }
  return "en";
}

/** Stringhe della lingua richiesta, con fallback all'inglese. */
export function getSupportGateStrings(lang) {
  return STRINGS[lang] ?? STRINGS.en;
}
