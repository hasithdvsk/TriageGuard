"""Module B: Multilingual text normalization, Devanagari transliteration, shorthand expansion,
negation handling, duration extraction, and condition/medication canonicalization.
"""
from __future__ import annotations

import re
from typing import Any

# Pure-Python Devanagari -> readable Latin transliteration tables
_DEV_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
    "ऑ": "o", "ॲ": "a",
}
_DEV_MATRAS = {
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    "ॉ": "o", "ॅ": "a", "्": "",  # virama suppresses inherent 'a'
}
_DEV_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h",
    "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "ड़": "d",
    "ढ़": "dh", "फ़": "f", "य़": "y",
}
_DEV_SIGNS = {
    "ं": "n", "ँ": "n", "ः": "h", "़": "", "।": ".", "॥": ".",
    "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
    "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
}

_DEV_BLOCK_RE = re.compile(r"[\u0900-\u097F]+")
_EMOJI_RE = re.compile(r"[\U00010000-\U0010ffff\u2600-\u27bf\ufe0f]+", flags=re.UNICODE)
_REPEAT_CHAR_RE = re.compile(r"([a-z])\1{2,}")

# Clerk / SMS shorthand expansions (applied on word boundaries)
SHORTHAND_MAP = {
    "c/o": "complains of",
    "k/c/o": "known case of",
    "h/o": "history of",
    "f/h/o": "family history of",
    "pt": "patient",
    "pts": "patient",
    "bht": "bahut",
    "boht": "bahut",
    "bhot": "bahut",
    "bhut": "bahut",
    "nhi": "nahi",
    "nahin": "nahi",
    "nthng": "nothing",
    "nthg": "nothing",
    "pls": "please",
    "plz": "please",
    "prob": "problem",
    "prblm": "problem",
    "symp": "symptoms",
    "med": "medicine",
    "meds": "medicine",
    "tab": "tablet",
    "inj": "injection",
    "rx": "prescription",
    "bp": "blood pressure",
    "htn": "hypertension",
    "dm": "diabetes",
    "dm2": "diabetes",
    "t2dm": "diabetes",
    "cad": "coronary artery disease",
    "ihd": "heart disease",
    "mi": "heart attack",
    "ckd": "kidney disease",
    "tb": "tuberculosis",
    "att": "tb treatment",
    "anc": "pregnancy checkup",
    "lmp": "last period",
    "sob": "shortness of breath",
    "loc": "loss of consciousness",
    "rta": "road traffic accident",
    "fb": "foreign body",
    "opd": "outpatient",
    "dr": "doctor",
    "hrs": "hours",
    "hr": "hour",
    "wks": "weeks",
    "wk": "week",
    "yrs": "years",
    "yr": "year",
    "mths": "months",
    "mth": "month",
    "mins": "minutes",
    "pcm": "paracetamol",
    "ors": "oral rehydration",
    "bd": "twice daily",
    "tds": "thrice daily",
    "od": "once daily",
}

UNINFORMATIVE_TEXTS = {
    "", "-", "--", "---", ".", "..", "...", "....", "?", "??", "???",
    "na", "n/a", "nan", "none", "nil", "null", "opd", "opd ticket",
    "same", "check", "xx", "xxx", "asdf", "test",
    "dikhana hai", "dr ko dikhana hai", "doctor ko dikhana hai",
    "doctor se milna hai", "pt lang not understood", "patient not able to explain",
    "language not understood", "not understood",
}

# Multilingual symptom & red-flag lexicon patterns (after transliteration + normalization)
LEXICON_PATTERNS: dict[str, list[str]] = {
    "lex_chest_cardiac": [
        r"\b(chest|seene|sine|chhati|chaati|chhatit|buke|nenju|gunde)\b.{0,24}\b(pain|dard|dukh|byatha|vali|noppi|heavy|heaviness|tight|tightness|pressure|jalan|burn|dabav|bhaari)",
        r"\b(ghabrahat|bechaini|uneasiness|sweating|pasina|paseena|cold sweat|thanda+\s+pas[ie]+na+)\b",
        r"\bheart attack\b|\bcardiac\b|\bangina\b",
    ],
    "lex_stroke": [
        r"\b(face|muh|munh|chehra|mouth)\b.{0,18}\b(deviat|tilt|tedha|teda|droop|ek taraf|one side)",
        r"\b(slur|zubaan|bol nahi|speech|awaaz|blne|bolne)\b.{0,20}\b(slur|band|ladkhada|clear nahi|phisl|taklif|dikkat)",
        r"\b(one side|ek side|ek taraf|left side|right side|aadhe shareer|achanak)\b.{0,24}\b(weak|kamzor|paralys|lakwa|haath|pair|uth nahi|move|jaan nahi)",
        r"\b(haath|pair|arm|leg)\b.{0,18}\b(jaan nahi|kaam nahi|uth nahi|kamzor)\b",
        r"\blakwa\b|\bparalys\b|\bstroke\b",
    ],
    "lex_resp_distress": [
        r"\b(gasping|choking|blue lips|neele hont|pasli chal|chest indraw|cannot breathe|saans nahi|saans bilkul|saans ukhad|saans phool|dum ghut|breathless|struggling to breathe|cannot speak full|bol nahi pa)\b",
        r"\b(tez saans|fast breathing|jaldi jaldi saans|upari saans|haaf|haanp)\b",
    ],
    "lex_altered_sensorium": [
        r"\b(unresponsive|unconscious|not responding|behosh|behost|hosh nahi|hosh mein nahi|coma|drowsy|sust|letharg|sorvaa|pehchaan nahi|recognis|confused|confusion|bahak|behad sust|not opening eyes|kuch yaad nahi|yaad nahi)\b",
    ],
    "lex_seizure": [
        r"\b(seizure|convuls|fits|fit aa|jhatke|jhatka|mirgi|daura|daure|aakdan|teeth clench)\b",
    ],
    "lex_bleeding": [
        r"\b(vomit|ulti).{0,15}\b(blood|khoon|rakta|ratham)\b|\b(blood|khoon|rakta|ratham).{0,15}\b(vomit|ulti)\b",
        r"\b(black stool|kaali tatti|kaali latrine|tarry|melena)\b",
        r"\b(cough|khansi).{0,15}\b(blood|khoon)\b|\b(bleeding|khoon|ratham).{0,22}\b(not stop|band nahi|uncontrol|lot of|bahut|niraya|heavy|gums|masood|nose|naak)\b|\bgums se bleeding\b",
    ],
    "lex_pregnancy_danger": [
        r"\b(pregnan|garbh|pet se|prasavam|delivery|delivered|bachcha hone)\b.{0,30}\b(bleed|khoon|ratham|spot)\b",
        r"\b(pregnan|garbh|pet se|prasavam|delivery)\b.{0,35}\b(headache|sar dard|sir dard|blur|dhundhla|saaf nahi|swelling|soojan|fits|jhatke|upper abdom|pet ke upar)\b",
        r"\b(baby|fetal|fetus|bachche).{0,20}\b(mov|hil|khel).{0,15}\b(less|kam|nahi|stop|band|reduc|absent)\b",
    ],
    "lex_poisoning": [
        r"\b(poison|pesticide|insecticide|rat poison|choohe|chuha|zeher|zahar|keede maar|keetnashak|kerosene|mitti ka tel|harpic|phenyl|acid|tezaab|overdose|goliyan kha|tablets kha|dawai pee|spraying|sprey|jhag|jhaag|froth)\b",
    ],
    "lex_snake_scorpion": [
        r"\b(snake|saanp|saap|paamu|paambu|shaap|naag)\b",
        r"\b(scorpion|bichhu|bichhoo|vinchu)\b",
    ],
    "lex_dehydration": [
        r"\b(sunken eye|eyes sunken|dhanse|aankh.*ander|skin pinch|unable to drink|not taking feeds|doodh nahi|pee nahi|urine.*little|vry little urine|very little urine|peshab.*band|peshab.*kam|bilkul sust|faint|chakkar|thalai suthudhu|dizzz?iness)\b",
        r"\b(loose motion|dast|diarrhoea|diarrhea|patle dast|pani jaise dast|ulti|vomiting again|sab ulti)\b",
    ],
    "lex_suicidal": [
        r"\b(suicid|self.?harm|end.?life|ending life|kill myself|marne ka|marne ke|jeena nahi|does not want to live|not want to live|aatmahatya|jhagda|quarrel|kud gaya|phansi|kalai kaat|wrist.*cut|cut.*wrist)\b",
    ],
    "lex_psychosis": [
        r"\b(violent|agitat|attacking|maar peet|tod phod|danger to others|behaving wildly|pagalpan|hallucinat)\b",
    ],
    "lex_trauma_major": [
        r"\b(truck|bus|thrown off|many places|cannot get up|uth nahi pa|chhat se|ped se|roof|tree|first floor|height|unconscious|blackout|yaad nahi)\b.{0,30}\b(accident|hit|gir|fell|fall|chot|injur|head|sar|sir)\b|\b(accident|rta|fell from|chhat se gir|ped se gir|head injury|sar pe chot|sir pe chot|sar mein chot|sir mein chot)\b",
    ],
    "lex_anaphylaxis": [
        r"\b(lip|lips|hont|tongue|jeebh|face|chehra|throat|gala)\b.{0,22}\b(swoll|sooj|swell|closing|band|tight|chok)\b|\banaphylax",
    ],
    "lex_acute_abdomen": [
        r"\b(hard|tight|stiff|pathar|distend|phula|phoola)\b.{0,18}\b(belly|pet|abdomen)\b|\b(no stool|latrine band|gas band|no gas|constipat.*severe)\b",
        r"\b(hernia|gaanth)\b.{0,20}\b(stuck|andar nahi|painful|bahut dard)\b",
        r"\b(missed period|mahina nahi|period miss)\b.{0,35}\b(pain|dard|one side|ek taraf)\b",
    ],
    "lex_thunderclap": [
        r"\b(worst.?ever|worst headache|sar phat|sir phat|sudden severe headache|achanak bahut tez sar dard)\b",
    ],
    "lex_testicular": [
        r"\b(testic|scrot|andkosh|goli.*neeche|neeche.*goli)\b.{0,20}\b(pain|dard|swoll|twist|sudden)\b",
    ],
    "lex_eye_emergency": [
        r"\b(chuna|lime|chemical|acid|tezaab|splash|harpi)\b.{0,20}\b(eye|aankh|aankhon)\b|\b(sudden loss of vision|achanak dikhna band|roshni chali|roshanee.*chalee|achaanak.*roshanee|blind suddenly|vision.*lost|dikhna.*band)\b",
    ],
    "lex_burns_major": [
        r"\b(burn|burnt|jal\s+gay[aieo]*|jhalas|pure gecheh|aag se|boiling|garam pani|tel gir)\b",
    ],
    "lex_heat_stroke": [
        r"\b(heat.?stroke|loo lag|dhoop|sunstroke|very hot body)\b",
    ],
    "lex_neck_stiffness": [
        r"\b(neck stiff|gardan akda|gardan akad|gardan mod nahi|photophobia)\b",
    ],
    "lex_understate": [
        r"\b(thoda sa|halka sa|kuch nahi|koi badi baat nahi|nothing serious|minor|slight|chhota sa|normal hi)\b",
    ],
    "lex_overstate": [
        r"\b(bahut serious|emergency|mar jaunga|jaldi dekho|turant|bahut tez|jaan ja rahi|please help)\b",
    ],
    "lex_negation_present": [
        r"\b(no|not|nahi|nhi|without|bina|absent|nil)\s+(chest pain|bleeding|fever|bukhar|breath|saans|vomit|ulti|loss|pain|dard|unconscious)\b",
    ],
    "lex_mild_l5": [
        r"\b(refill|dawai lene|dawai leni|dawai khatam|dava khatam|aushadh pahije|marundhu|repeat|certificate|fitness|chashma|glasses|spectacles|checkup|check up|anc|follow up|routine|report dikha)\b",
    ],
}

_COMPILED_LEXICON = {k: [re.compile(p) for p in pats] for k, pats in LEXICON_PATTERNS.items()}

# Condition & medication canonicalizers
CONDITION_CANON_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("cond_diabetes", re.compile(r"\b(diabetes|diabetic|dm|dm2|t2dm|sugar|madhumeh|k/c/o dm)\b")),
    ("cond_htn", re.compile(r"\b(hypertension|htn|high bp|bp high|bp patient|bp ki bimari|\bbp\b)\b")),
    ("cond_cad_heart", re.compile(r"\b(cad|ihd|old mi|angioplasty|heart patient|heart problem|dil ki bimari)\b")),
    ("cond_asthma_copd", re.compile(r"\b(asthma|bronchial asthma|copd|chronic bronchitis|dama|allergy wali saans|saans ki bimari|smoker|beedi|smoking)\b")),
    ("cond_tb", re.compile(r"\b(tb|koch|on att|tuberculosis)\b")),
    ("cond_epilepsy", re.compile(r"\b(epilepsy|seizure disorder|fits ki bimari|mirgi)\b")),
    ("cond_chemo_cancer", re.compile(r"\b(chemo|cancer|blood cancer|breast cancer)\b")),
    ("cond_ckd", re.compile(r"\b(ckd|kidney problem|kidney weak)\b")),
    ("cond_thyroid", re.compile(r"\b(thyroid|hypothyroid)\b")),
    ("cond_arthritis", re.compile(r"\b(arthritis|gathiya|joint pain purana)\b")),
    ("cond_alcohol", re.compile(r"\b(alcohol|alcoholic|daru)\b")),
]

MED_CANON_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("med_insulin", re.compile(r"\b(insulin|insuchand)\b")),
    ("med_oral_dm", re.compile(r"\b(metformin|glimepiride|glucochand|sugar ki goli)\b")),
    ("med_bp", re.compile(r"\b(amlodipine|amlochand|telmisartan|telmichand|losartan|bp ki goli|bp tablet)\b")),
    ("med_cardiac", re.compile(r"\b(aspirin|atorvastatin|clopidogrel|cardichand|isosorbide|furosemide)\b")),
    ("med_inhaler", re.compile(r"\b(inhaler|asthachand|budesonide|salbutamol|tiotropium|respichand|nebuliser|saans wala pump|\bpump\b)\b")),
    ("med_att", re.compile(r"\b(att|4fdc|hrze|tb ki goliyan|dots)\b")),
    ("med_antiepileptic", re.compile(r"\b(phenytoin|levetiracetam|sodium valproate|mirgi ki dawai)\b")),
    ("med_chemo", re.compile(r"\b(chemo)\b")),
    ("med_thyroid", re.compile(r"\b(thyroxine|thyrochand|thyroid ki goli)\b")),
    ("med_iron_folic", re.compile(r"\b(ifa|iron|folic acid)\b")),
    ("med_otc_symptomatic", re.compile(r"\b(paracetamol|pcm|diclofenac|painkiller|pain killer|antacid|ors|ondansetron|cough syrup)\b")),
]

_DURATION_DAY_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(day|days|din|d|dinon)\b|\bx\s*(\d+)\s*d\b")
_DURATION_HR_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(hour|hours|hr|hrs|ghanta|ghante|ghonta)\b|\bx\s*(\d+)\s*h\b")
_DURATION_WK_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(week|weeks|wk|wks|hafta|hafte|hapta)\b|\bx\s*(\d+)\s*w\b")
_DURATION_MO_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(month|months|mth|mths|mahina|mahine)\b")


def transliterate_devanagari(text: str) -> str:
    """Convert Devanagari Unicode segments into phonetic ASCII Latin."""
    if not text or not _DEV_BLOCK_RE.search(text):
        return text

    def _conv_word(m: re.Match[str]) -> str:
        w = m.group(0)
        out: list[str] = []
        n = len(w)
        i = 0
        while i < n:
            ch = w[i]
            if ch in _DEV_VOWELS:
                out.append(_DEV_VOWELS[ch])
                i += 1
            elif ch in _DEV_CONSONANTS:
                base = _DEV_CONSONANTS[ch]
                # Check nukta
                if i + 1 < n and w[i + 1] == "़":
                    comb = ch + "़"
                    if comb in _DEV_CONSONANTS:
                        base = _DEV_CONSONANTS[comb]
                    i += 1
                nxt = w[i + 1] if i + 1 < n else ""
                if nxt in _DEV_MATRAS:
                    out.append(base + _DEV_MATRAS[nxt])
                    i += 2
                else:
                    # Inherent schwa 'a' unless word-final
                    out.append(base + ("a" if i + 1 < n else ""))
                    i += 1
            elif ch in _DEV_MATRAS:
                out.append(_DEV_MATRAS[ch])
                i += 1
            elif ch in _DEV_SIGNS:
                out.append(_DEV_SIGNS[ch])
                i += 1
            else:
                out.append(ch)
                i += 1
        return "".join(out)

    return _DEV_BLOCK_RE.sub(_conv_word, text)


def normalize_text(text: Any) -> dict[str, Any]:
    """Normalize a chief complaint into ASCII form, negation-tagged tokens, duration, and lexicon hits."""
    raw = "" if text is None or (isinstance(text, float) and text != text) else str(text).strip()
    has_devanagari = int(bool(_DEV_BLOCK_RE.search(raw)))
    has_emoji = int(bool(_EMOJI_RE.search(raw)))
    is_all_caps = int(len(raw) >= 6 and raw.upper() == raw and any(c.isalpha() for c in raw))

    # Strip emojis & transliterate Devanagari
    no_emoji = _EMOJI_RE.sub(" ", raw)
    translit = transliterate_devanagari(no_emoji).lower()
    # Collapse stretched characters like problemmmm -> problemm -> handle cleanly
    collapsed = _REPEAT_CHAR_RE.sub(r"\1\1", translit)
    # Expand x3d / x3hrs shorthand before splitting
    collapsed = re.sub(r"\bx(\d+)\s*d\b", r"\1 days", collapsed)
    collapsed = re.sub(r"\bx(\d+)\s*h(?:rs?)?\b", r"\1 hours", collapsed)
    collapsed = re.sub(r"\bx(\d+)\s*w(?:ks?)?\b", r"\1 weeks", collapsed)

    # Tokenize and expand medical/SMS shorthand
    tokens = re.findall(r"[a-z0-9]+(?:/[a-z0-9]+)*|[?!.]+", collapsed)
    expanded_tokens: list[str] = []
    for tok in tokens:
        if tok in SHORTHAND_MAP:
            expanded_tokens.extend(SHORTHAND_MAP[tok].split())
        else:
            expanded_tokens.append(tok)

    norm_str = " ".join(expanded_tokens)
    # Also handle negation scope tagging (e.g. "no chest pain" -> "neg_chest neg_pain")
    neg_cues = {"no", "not", "nahi", "nhi", "without", "bina", "never", "absent"}
    tagged_tokens: list[str] = []
    neg_window = 0
    for tok in expanded_tokens:
        if tok in {".", ",", ";", "!", "?", "and", "aur", "par", "but", "lekin"}:
            neg_window = 0
            continue
        if tok in neg_cues:
            neg_window = 3
            tagged_tokens.append(tok)
            continue
        if neg_window > 0:
            tagged_tokens.append(f"neg_{tok}")
            neg_window -= 1
        else:
            tagged_tokens.append(tok)

    # Duration extraction in hours (approximate)
    dur_hours = -1.0
    m_hr = _DURATION_HR_RE.search(norm_str)
    m_day = _DURATION_DAY_RE.search(norm_str)
    m_wk = _DURATION_WK_RE.search(norm_str)
    m_mo = _DURATION_MO_RE.search(norm_str)
    if m_hr:
        val = float(m_hr.group(1) or m_hr.group(3))
        dur_hours = val
    elif m_day:
        val = float(m_day.group(1) or m_day.group(3))
        dur_hours = val * 24.0
    elif m_wk:
        val = float(m_wk.group(1) or m_wk.group(3))
        dur_hours = val * 168.0
    elif m_mo:
        val = float(m_mo.group(1))
        dur_hours = val * 720.0

    raw_low = raw.lower().strip()
    is_uninformative = int(raw_low in UNINFORMATIVE_TEXTS or len(re.sub(r"[^a-z0-9\u0900-\u097F]", "", raw_low)) == 0)

    lex_hits = {k: int(any(p.search(norm_str) for p in pats)) for k, pats in _COMPILED_LEXICON.items()}

    return {
        "raw": raw,
        "norm": norm_str,
        "tagged": " ".join(tagged_tokens),
        "combined": f"{norm_str} | {' '.join(tagged_tokens)}".strip(),
        "has_devanagari": has_devanagari,
        "has_emoji": has_emoji,
        "is_all_caps": is_all_caps,
        "is_uninformative": is_uninformative,
        "char_len": len(raw),
        "word_len": len(expanded_tokens),
        "dur_hours": dur_hours,
        "lex_hits": lex_hits,
    }


def normalize_conditions_and_meds(known_conditions: Any, current_medications: Any) -> dict[str, Any]:
    """Canonicalize comorbidities & medications into normalized string + binary risk flags."""
    kc_raw = "" if known_conditions is None or (isinstance(known_conditions, float) and known_conditions != known_conditions) else str(known_conditions).lower()
    cm_raw = "" if current_medications is None or (isinstance(current_medications, float) and current_medications != current_medications) else str(current_medications).lower()
    kc_norm = transliterate_devanagari(kc_raw)
    cm_norm = transliterate_devanagari(cm_raw)

    flags: dict[str, int] = {}
    canon_tags: list[str] = []
    for name, pat in CONDITION_CANON_RULES:
        hit = int(bool(pat.search(kc_norm)))
        flags[name] = hit
        if hit:
            canon_tags.append(name)
    for name, pat in MED_CANON_RULES:
        hit = int(bool(pat.search(cm_norm)))
        flags[name] = hit
        if hit:
            canon_tags.append(name)

    # Merged high-level clinical flags
    flags["has_diabetes"] = int(flags["cond_diabetes"] == 1 or flags["med_insulin"] == 1 or flags["med_oral_dm"] == 1)
    flags["has_hypertension"] = int(flags["cond_htn"] == 1 or flags["med_bp"] == 1)
    flags["has_cardiac_hx"] = int(flags["cond_cad_heart"] == 1 or flags["med_cardiac"] == 1)
    flags["has_chemo"] = int(flags["cond_chemo_cancer"] == 1 or flags["med_chemo"] == 1)
    flags["has_epilepsy"] = int(flags["cond_epilepsy"] == 1 or flags["med_antiepileptic"] == 1)
    flags["has_resp_hx"] = int(flags["cond_asthma_copd"] == 1 or flags["med_inhaler"] == 1)
    flags["has_tb_hx"] = int(flags["cond_tb"] == 1 or flags["med_att"] == 1)

    return {
        "kc_norm": kc_norm,
        "cm_norm": cm_norm,
        "canon_tags": " ".join(canon_tags),
        "flags": flags,
    }
