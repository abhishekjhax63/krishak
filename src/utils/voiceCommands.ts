export type VoiceAction =
  | 'OPEN_FARM'
  | 'SHOW_LOCATION'
  | 'SEARCH_VILLAGE'
  | 'SHOW_WEATHER'
  | 'CHECK_RISK'
  | 'SHOW_MY_FARM_RISK'
  | 'OPEN_CROP_CARE'
  | 'OPEN_DISASTER_MAP'
  | 'OPEN_FLOOD_MAP'
  | 'SHOW_HIGH_RISK_VILLAGES'
  | 'SHOW_HIGH_RISK_AREAS'
  | 'SHOW_MY_LANDS'
  | 'OPEN_FINANCIAL_SIM'
  | 'GENERATE_REPORT'
  | 'CHANGE_LANGUAGE'
  | 'READ_ALERTS'
  | 'OPEN_MANDI';

export type VoiceResponseAction = VoiceAction | 'CHAT_REPLY';

export const ALLOWED_VOICE_ACTIONS: ReadonlyArray<VoiceAction> = [
  'OPEN_FARM',
  'SHOW_LOCATION',
  'SEARCH_VILLAGE',
  'SHOW_WEATHER',
  'CHECK_RISK',
  'SHOW_MY_FARM_RISK',
  'OPEN_CROP_CARE',
  'OPEN_DISASTER_MAP',
  'OPEN_FLOOD_MAP',
  'SHOW_HIGH_RISK_VILLAGES',
  'SHOW_HIGH_RISK_AREAS',
  'SHOW_MY_LANDS',
  'OPEN_FINANCIAL_SIM',
  'GENERATE_REPORT',
  'CHANGE_LANGUAGE',
  'READ_ALERTS',
  'OPEN_MANDI',
];

export const ALL_VOICE_RESPONSE_ACTIONS: ReadonlyArray<VoiceResponseAction> = [
  ...ALLOWED_VOICE_ACTIONS,
  'CHAT_REPLY',
];

export interface ParsedVoiceCommand {
  action: VoiceResponseAction;
  searchQuery?: string;
  targetLanguage?: 'en' | 'hi';
  /** Optional hazard hint (e.g. FLOOD) so the map opens on the right layer. */
  disasterType?: 'FLOOD' | 'HEAVY_RAINFALL' | 'DROUGHT' | 'HEATWAVE' | 'STRONG_WIND';
  replyEn: string;
  replyHi: string;
}

export function parseVoiceCommandDeterministic(transcript: string): ParsedVoiceCommand | null {
  const q = transcript.trim().toLowerCase();
  if (!q) return null;

  const wordCount = q.split(/\s+/).length;
  const isShortGreeting =
    wordCount <= 4 &&
    (q.includes('नमस्ते') || q.includes('namaste') || q.includes('hello') || q.includes('hi krishak') || q.includes('कैसे हो')) &&
    !q.includes('मौसम') &&
    !q.includes('फसल') &&
    !q.includes('सिंचाई') &&
    !q.includes('सलाह');

  if (isShortGreeting) {
    return {
      action: 'CHAT_REPLY',
      replyEn: 'Namaste! I am KRISHAK, your farming assistant. Ask me anything about your crops, weather, or risk shield.',
      replyHi: 'नमस्ते! मैं कृषक हूँ, आपका खेती सहायक। आप अपनी फसल, मौसम, सिंचाई या जोखिम के बारे में कुछ भी पूछ सकते हैं।',
    };
  }

  if (
    q.includes('change language') ||
    q.includes('switch language') ||
    q.includes('भाषा बदल') ||
    q.includes('hindi me') ||
    q.includes('english me') ||
    q === 'hindi' ||
    q === 'english' ||
    q === 'हिंदी' ||
    q === 'हिन्दी'
  ) {
    const targetLanguage =
      q.includes('english') || q.includes('अंग्रेजी')
        ? 'en'
        : q.includes('hindi') || q.includes('हिन्दी') || q.includes('हिंदी')
        ? 'hi'
        : undefined;
    return {
      action: 'CHANGE_LANGUAGE',
      targetLanguage,
      replyEn: targetLanguage === 'en' ? 'Switching interface to English.' : 'Switching language.',
      replyHi: targetLanguage === 'hi' ? 'इंटरफ़ेस को हिंदी में बदला जा रहा है।' : 'भाषा बदली जा रही है।',
    };
  }

  if (
    q.includes('alert') ||
    q.includes('notification') ||
    q.includes('अलर्ट') ||
    q.includes('चेतावनी') ||
    q.includes('चेतावनिय') ||
    q.includes('सूचना')
  ) {
    return {
      action: 'READ_ALERTS',
      replyEn: 'Opening your alerts and reading the latest persisted farm warnings.',
      replyHi: 'आपके अलर्ट खोले और नवीनतम खेत चेतावनियाँ पढ़ी जा रही हैं।',
    };
  }

  // Phase 4 — Mandi Intelligence: market price questions open the Mandi Rates
  // module. Must resolve before the generic risk / financial rules.
  if (
    q.includes('mandi') ||
    q.includes('मंडी') ||
    q.includes('भाव') ||
    q.includes('market price') ||
    q.includes('market rate') ||
    q.includes('price')
  ) {
    return {
      action: 'OPEN_MANDI',
      replyEn: 'Opening KRISHAK Mandi Intelligence with the latest AGMARKNET wholesale rates.',
      replyHi: 'कृषक मंडी इंटेलिजेंस नवीनतम AGMARKNET थोक भाव के साथ खोला जा रहा है।',
    };
  }

  // Phase 11 — flood map must be resolved before the generic "risk" rule.
  if (q.includes('flood') || q.includes('बाढ़') || q.includes('बाढ')) {
    return {
      action: 'OPEN_FLOOD_MAP',
      disasterType: 'FLOOD',
      replyEn: 'Opening the KRISHAK disaster map on the flood layer.',
      replyHi: 'कृषक आपदा नक्शा बाढ़ परत पर खोला जा रहा है।',
    };
  }

  // Phase 11 — "show my saved lands". Only treat the bare phrase "my land"/"जमीन"
  // as a navigation command when the farmer actually asks to open/show it, so
  // questions like "what should I grow on my land?" still reach the AI.
  const asksToOpenOrShow =
    /\b(show|open|display|see|dikhao|dikha|kholo|batao)\b|दिखा|खोल|देख|बताओ|ले चलो/.test(q);
  if (
    q.includes('saved land') ||
    q.includes('my lands') ||
    q.includes('भूमि दिखा') ||
    ((q.includes('my land') || q.includes('ज़मीन') || q.includes('जमीन')) && asksToOpenOrShow)
  ) {
    return {
      action: 'SHOW_MY_LANDS',
      replyEn: 'Opening My Saved Lands so you can review and edit your registered plots.',
      replyHi: 'मेरी ज़मीन खोली जा रही है ताकि आप अपने पंजीकृत भूखंड देख और संपादित कर सकें।',
    };
  }

  // Phase 11 — "show high-risk areas"
  if (
    q.includes('high-risk') ||
    q.includes('highest-risk') ||
    q.includes('high risk') ||
    q.includes('highest risk') ||
    q.includes('सबसे ज्यादा खतरे') ||
    q.includes('सबसे अधिक खतरे')
  ) {
    return {
      action: 'SHOW_HIGH_RISK_AREAS',
      disasterType: 'FLOOD',
      replyEn: 'Opening the disaster map filtered to the highest-risk areas.',
      replyHi: 'आपदा नक्शा सबसे अधिक जोखिम वाले क्षेत्रों पर फ़िल्टर करके खोला जा रहा है।',
    };
  }

  if (q.includes('risk') || q.includes('जोखिम') || q.includes('खतरा')) {
    if (q.includes('village') || q.includes('गांव') || q.includes('गाँव')) {
      return {
        action: 'SHOW_HIGH_RISK_VILLAGES',
        replyEn: 'Showing high-risk villages in the district disaster view.',
        replyHi: 'जिले के उच्च जोखिम वाले गाँव दिखाए जा रहे हैं।',
      };
    }
    // Phase 11 — "show my farm risk"
    if (
      q.includes('my farm') ||
      q.includes('मेरे खेत') ||
      q.includes('मेरा खेत') ||
      q.includes('फार्म')
    ) {
      return {
        action: 'SHOW_MY_FARM_RISK',
        replyEn: 'Showing the Risk Shield assessment and disaster exposure for your active farm.',
        replyHi: 'आपके सक्रिय खेत का जोखिम शील्ड आकलन और आपदा जोखिम दिखाया जा रहा है।',
      };
    }
    return {
      action: 'CHECK_RISK',
      replyEn: 'Checking deterministic Crop Risk Shield assessment for your active farm.',
      replyHi: 'आपके सक्रिय खेत के लिए फसल जोखिम शील्ड आकलन खोला जा रहा है।',
    };
  }

  if (q.includes('weather') || q.includes('मौसम दिखा') || q.includes('मौसम खोल') || q.includes('mausam dikhao')) {
    return {
      action: 'SHOW_WEATHER',
      replyEn: 'Displaying live 7-day Open-Meteo weather intelligence.',
      replyHi: 'लाइव 7-दिवसीय मौसम पूर्वानुमान दिखाया जा रहा है।',
    };
  }

  if (q.includes('crop care') || q.includes('फसल देखभाल') || q.includes('पत्ती जांच')) {
    return {
      action: 'OPEN_CROP_CARE',
      replyEn: 'Opening KRISHAK Crop Care AI image interpreter.',
      replyHi: 'कृषक फसल देखभाल AI खोला जा रहा है।',
    };
  }

  if (q.includes('disaster') || q.includes('आपदा मानचित्र') || q.includes('आपदा केंद्र')) {
    return {
      action: 'OPEN_DISASTER_MAP',
      replyEn: 'Opening the District Disaster Intelligence map.',
      replyHi: 'जिला आपदा इंटेलिजेंस मानचित्र खोला जा रहा है।',
    };
  }

  if (q.includes('financial') || q.includes('simulator') || q.includes('वित्तीय सिम्युलेटर') || q.includes('नुकसान कैलकुलेटर')) {
    return {
      action: 'OPEN_FINANCIAL_SIM',
      replyEn: 'Opening the Financial What-If Scenario Simulator.',
      replyHi: 'वित्तीय परिदृश्य सिम्युलेटर खोला जा रहा है।',
    };
  }

  if (q.includes('report') || q.includes('pdf') || q.includes('रिपोर्ट')) {
    return {
      action: 'GENERATE_REPORT',
      replyEn: 'Opening Bilingual Reports Center to generate your farm report.',
      replyHi: 'आपकी खेत रिपोर्ट तैयार करने के लिए रिपोर्ट केंद्र खोला जा रहा है।',
    };
  }

  if (q.includes('search village') || q.includes('गाँव खोज') || q.includes('गांव खोज')) {
    const cleaned = q.replace(/search|village|a|for|खोजें|खोज|गाँव|गांव/gi, '').trim();
    return {
      action: 'SEARCH_VILLAGE',
      searchQuery: cleaned || 'Bihta',
      replyEn: `Searching for village ${cleaned || 'Bihta'} on the farm map.`,
      replyHi: `खेत मानचित्र पर गाँव ${cleaned || 'Bihta'} खोजा जा रहा है।`,
    };
  }

  if (q.includes('show location') || q.includes('gps') || q.includes('लोकेशन दिखा')) {
    return {
      action: 'SHOW_LOCATION',
      replyEn: 'Opening interactive farm map and location controls.',
      replyHi: 'इंटरैक्टिव खेत मानचित्र और लोकेशन नियंत्रण खोला जा रहा है।',
    };
  }

  if (q.includes('open farm') || q.includes('digital twin') || q.includes('डिजिटल ट्विन') || q.includes('मेरा खेत खोल')) {
    return {
      action: 'OPEN_FARM',
      replyEn: 'Opening your registered farms and Digital Twin.',
      replyHi: 'आपका पंजीकृत खेत और डिजिटल ट्विन खोला जा रहा है।',
    };
  }

  return null;
}

