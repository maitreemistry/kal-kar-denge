// Languages supported end-to-end: Saaras (STT), Sarvam 105B (planning), Bulbul (TTS).

export type LangId =
  | "hinglish"
  | "hi-IN"
  | "en-IN"
  | "bn-IN"
  | "ta-IN"
  | "te-IN"
  | "gu-IN"
  | "kn-IN"
  | "ml-IN"
  | "mr-IN"
  | "pa-IN"
  | "od-IN";

export interface Lang {
  id: LangId;
  label: string; // native name
  english: string;
  /** Sarvam language code used for STT hint and TTS. */
  code: string;
  /** Locale for formatting dates. */
  locale: string;
  /** Instruction for the LLM about output language/script. */
  llm: string;
  example: string;
}

export const LANGS: Lang[] = [
  {
    id: "hinglish",
    label: "Hinglish",
    english: "Hinglish",
    code: "hi-IN",
    locale: "en-IN",
    llm: "Hinglish: casual Hindi-English mix written ONLY in Roman/Latin script (e.g. 'Aaj shaam tak bill bhar do').",
    example: "Kal tak bijli ka bill bharna hai, mummy ko call karna hai aur Friday tak project report submit karni hai",
  },
  {
    id: "hi-IN",
    label: "हिन्दी",
    english: "Hindi",
    code: "hi-IN",
    locale: "hi-IN",
    llm: "Hindi in Devanagari script (simple, conversational).",
    example: "कल तक बिजली का बिल भरना है और शाम को माँ को फ़ोन करना है",
  },
  {
    id: "en-IN",
    label: "English",
    english: "English",
    code: "en-IN",
    locale: "en-IN",
    llm: "Simple Indian English.",
    example: "I need to pay the electricity bill by tomorrow and finish my project report by Friday",
  },
  {
    id: "gu-IN",
    label: "ગુજરાતી",
    english: "Gujarati",
    code: "gu-IN",
    locale: "gu-IN",
    llm: "Gujarati in Gujarati script (simple, conversational).",
    example: "કાલ સુધી લાઇટ બિલ ભરવાનું છે અને સાંજે મમ્મીને ફોન કરવાનો છે",
  },
  {
    id: "mr-IN",
    label: "मराठी",
    english: "Marathi",
    code: "mr-IN",
    locale: "mr-IN",
    llm: "Marathi in Devanagari script (simple, conversational).",
    example: "उद्यापर्यंत लाईट बिल भरायचं आहे आणि संध्याकाळी आईला फोन करायचा आहे",
  },
  {
    id: "bn-IN",
    label: "বাংলা",
    english: "Bengali",
    code: "bn-IN",
    locale: "bn-IN",
    llm: "Bengali in Bengali script (simple, conversational).",
    example: "কাল পর্যন্ত বিদ্যুতের বিল দিতে হবে আর সন্ধ্যায় মাকে ফোন করতে হবে",
  },
  {
    id: "ta-IN",
    label: "தமிழ்",
    english: "Tamil",
    code: "ta-IN",
    locale: "ta-IN",
    llm: "Tamil in Tamil script (simple, conversational).",
    example: "நாளைக்குள் மின் கட்டணம் செலுத்த வேண்டும், மாலையில் அம்மாவுக்கு போன் செய்ய வேண்டும்",
  },
  {
    id: "te-IN",
    label: "తెలుగు",
    english: "Telugu",
    code: "te-IN",
    locale: "te-IN",
    llm: "Telugu in Telugu script (simple, conversational).",
    example: "రేపటికల్లా కరెంట్ బిల్లు కట్టాలి, సాయంత్రం అమ్మకి ఫోన్ చేయాలి",
  },
  {
    id: "kn-IN",
    label: "ಕನ್ನಡ",
    english: "Kannada",
    code: "kn-IN",
    locale: "kn-IN",
    llm: "Kannada in Kannada script (simple, conversational).",
    example: "ನಾಳೆಯೊಳಗೆ ಕರೆಂಟ್ ಬಿಲ್ ಕಟ್ಟಬೇಕು, ಸಂಜೆ ಅಮ್ಮನಿಗೆ ಫೋನ್ ಮಾಡಬೇಕು",
  },
  {
    id: "ml-IN",
    label: "മലയാളം",
    english: "Malayalam",
    code: "ml-IN",
    locale: "ml-IN",
    llm: "Malayalam in Malayalam script (simple, conversational).",
    example: "നാളെക്കുള്ളിൽ കറന്റ് ബിൽ അടയ്ക്കണം, വൈകുന്നേരം അമ്മയെ വിളിക്കണം",
  },
  {
    id: "pa-IN",
    label: "ਪੰਜਾਬੀ",
    english: "Punjabi",
    code: "pa-IN",
    locale: "pa-IN",
    llm: "Punjabi in Gurmukhi script (simple, conversational).",
    example: "ਕੱਲ੍ਹ ਤੱਕ ਬਿਜਲੀ ਦਾ ਬਿੱਲ ਭਰਨਾ ਹੈ ਤੇ ਸ਼ਾਮ ਨੂੰ ਮੰਮੀ ਨੂੰ ਫ਼ੋਨ ਕਰਨਾ ਹੈ",
  },
  {
    id: "od-IN",
    label: "ଓଡ଼ିଆ",
    english: "Odia",
    code: "od-IN",
    locale: "or-IN",
    llm: "Odia in Odia script (simple, conversational).",
    example: "କାଲି ସୁଦ୍ଧା ବିଜୁଳି ବିଲ୍ ଦେବାକୁ ପଡ଼ିବ ଆଉ ସନ୍ଧ୍ୟାରେ ମାଆକୁ ଫୋନ୍ କରିବାକୁ ପଡ଼ିବ",
  },
];

export const LANG_BY_ID = Object.fromEntries(LANGS.map((l) => [l.id, l])) as Record<LangId, Lang>;

export function getLang(id: string | null | undefined): Lang {
  return LANG_BY_ID[(id ?? "") as LangId] ?? LANG_BY_ID.hinglish;
}
