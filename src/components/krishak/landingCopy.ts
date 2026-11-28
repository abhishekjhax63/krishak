/**
 * Bilingual copy for the KRISHAK landing + authentication surface.
 * Ported verbatim from the reference design so the integrated pages read
 * exactly like the original. Driven by the app's single language state
 * (en | hi) so it stays in lockstep with the rest of the application.
 */
export type LandLang = 'en' | 'hi';

export interface LandingCopy {
  home: string;
  about: string;
  features: string;
  login: string;
  start: string;
  heroTitle: string;
  heroSub: string;
  scroll: string;
  needsTitle: string;
  explore: string;
  c1: string;
  c2: string;
  c3: string;
  c4: string;
  c5: string;
  d1: string;
  d2: string;
  d3: string;
  d4: string;
  d5: string;
  s1k: string;
  s1t: string;
  s1b: string;
  s2k: string;
  s2t: string;
  s2b: string;
  s3k: string;
  s3t: string;
  s3b: string;
  preview: string;
  exploreLand: string;
  selected: string;
  illustrative: string;
  ctaTitle: string;
  footer: string;
  rights: string;
  orbTitle: string;
  orbBody: string;
  close: string;
  authTitle: string;
  welcome: string;
  welcomeSub: string;
  email: string;
  password: string;
  remember: string;
  forgot: string;
  signIn: string;
  noAccount: string;
  createAccount: string;
  backHome: string;
  joinTitle: string;
  joinSub: string;
  name: string;
  mobile: string;
  confirm: string;
  agree: string;
  createMy: string;
  haveAccount: string;
  show: string;
  hide: string;
}

export const landingCopy: Record<LandLang, LandingCopy> = {
  en: {
    home: 'Home',
    about: 'About',
    features: 'Features',
    login: 'Login',
    start: 'Get Started',
    heroTitle: 'Grow with nature.',
    heroSub: 'Your land. Your future. Your KRISHAK.',
    scroll: 'Scroll',
    needsTitle: 'Everything your land needs.',
    explore: 'Explore KRISHAK',
    c1: 'Find Your Land',
    c2: 'Smart Crop Intelligence',
    c3: 'Disaster Protection',
    c4: 'Live Weather Intelligence',
    c5: 'KRISHAK Voice AI',
    d1: 'Locate, understand and keep the story of every plot you farm in one calm place.',
    d2: 'Guidance shaped around your soil, your season and the crops you love to grow.',
    d3: 'Stay aware of the risks around your fields before they reach your harvest.',
    d4: 'Read the sky with clarity and plan each day in the field with confidence.',
    d5: 'Speak naturally in your own language and let KRISHAK listen and guide.',
    s1k: '01 — Land',
    s1t: 'Your Land. Your Identity.',
    s1b: 'Mark your fields, see their boundaries and keep your land records close — designed so every farmer can know exactly what is theirs.',
    s2k: '02 — Intelligence',
    s2t: 'Grow Smarter.',
    s2b: 'KRISHAK is being built to bring together land, soil and weather into advice made for your farm, not someone else’s.',
    s3k: '03 — Protection',
    s3t: 'Protect What You Grow.',
    s3b: 'From heavy rains to dry spells, KRISHAK aims to help you prepare early and protect the season you have worked for.',
    preview: 'Coming soon',
    exploreLand: 'Explore Land Intelligence',
    selected: 'Selected Field',
    illustrative: 'Illustrative preview — not an official land record',
    ctaTitle: 'Your land deserves a better future.',
    footer: 'Made with care for India’s farmers.',
    rights: 'All rights reserved.',
    orbTitle: 'Meet KRISHAK Voice AI',
    orbBody:
      'Ask about your crops and fields in Hindi or English, just by speaking. Your live farm context is answered by the KRISHAK assistant.',
    close: 'Close',
    authTitle: 'A better future begins with your land.',
    welcome: 'Welcome to KRISHAK.',
    welcomeSub: 'Your smarter farming journey starts here.',
    email: 'Email address',
    password: 'Password',
    remember: 'Remember me',
    forgot: 'Forgot password?',
    signIn: 'Sign In',
    noAccount: 'New to KRISHAK?',
    createAccount: 'Create Account',
    backHome: 'Back to Home',
    joinTitle: 'Join KRISHAK.',
    joinSub: 'Create your account and begin with your land.',
    name: 'Full name',
    mobile: 'Mobile number',
    confirm: 'Confirm password',
    agree: 'I agree to the Terms and Privacy Policy',
    createMy: 'Create My Account',
    haveAccount: 'Already have an account?',
    show: 'Show password',
    hide: 'Hide password',
  },
  hi: {
    home: 'होम',
    about: 'परिचय',
    features: 'सुविधाएँ',
    login: 'लॉग इन',
    start: 'शुरू करें',
    heroTitle: 'प्रकृति के साथ बढ़ें।',
    heroSub: 'आपकी ज़मीन। आपका भविष्य। आपका कृषक।',
    scroll: 'नीचे देखें',
    needsTitle: 'आपके खेत की हर ज़रूरत।',
    explore: 'कृषक देखें',
    c1: 'अपनी ज़मीन खोजें',
    c2: 'स्मार्ट फ़सल जानकारी',
    c3: 'आपदा से सुरक्षा',
    c4: 'मौसम की जानकारी',
    c5: 'कृषक वॉइस AI',
    d1: 'अपने हर खेत को एक जगह पहचानें, समझें और उसकी कहानी सँभालकर रखें।',
    d2: 'आपकी मिट्टी, मौसम और फ़सल के अनुसार बनी सलाह।',
    d3: 'फ़सल तक पहुँचने से पहले खेत के आसपास के खतरों को जानें।',
    d4: 'आसमान को साफ़ समझें और खेत का हर दिन भरोसे से तय करें।',
    d5: 'अपनी भाषा में सहज बोलें, कृषक सुनेगा और राह दिखाएगा।',
    s1k: '01 — ज़मीन',
    s1t: 'आपकी ज़मीन। आपकी पहचान।',
    s1b: 'अपने खेत चिह्नित करें, उनकी सीमाएँ देखें और ज़मीन के रिकॉर्ड पास रखें — ताकि हर किसान जाने कि उसका क्या है।',
    s2k: '02 — जानकारी',
    s2t: 'समझदारी से उगाएँ।',
    s2b: 'कृषक ज़मीन, मिट्टी और मौसम को जोड़कर आपके खेत के लिए खास सलाह देने के लिए बनाया जा रहा है।',
    s3k: '03 — सुरक्षा',
    s3t: 'अपनी फ़सल को बचाएँ।',
    s3b: 'भारी बारिश से सूखे तक, कृषक का लक्ष्य है कि आप पहले से तैयार रहें और अपनी मेहनत बचाएँ।',
    preview: 'जल्द आ रहा है',
    exploreLand: 'ज़मीन की जानकारी देखें',
    selected: 'चयनित खेत',
    illustrative: 'सिर्फ़ उदाहरण — आधिकारिक भूमि रिकॉर्ड नहीं',
    ctaTitle: 'आपकी ज़मीन बेहतर भविष्य की हक़दार है।',
    footer: 'भारत के किसानों के लिए प्यार से बनाया गया।',
    rights: 'सर्वाधिकार सुरक्षित।',
    orbTitle: 'मिलिए कृषक वॉइस AI से',
    orbBody: 'हिंदी या अंग्रेज़ी में बोलकर अपनी फ़सल और खेत के बारे में पूछें। आपके खेत का असली संदर्भ कृषक सहायक ही उत्तर देता है।',
    close: 'बंद करें',
    authTitle: 'बेहतर भविष्य आपकी ज़मीन से शुरू होता है।',
    welcome: 'कृषक में आपका स्वागत है।',
    welcomeSub: 'आपकी समझदार खेती का सफ़र यहीं से शुरू होता है।',
    email: 'ईमेल पता',
    password: 'पासवर्ड',
    remember: 'मुझे याद रखें',
    forgot: 'पासवर्ड भूल गए?',
    signIn: 'साइन इन करें',
    noAccount: 'कृषक पर नए हैं?',
    createAccount: 'खाता बनाएँ',
    backHome: 'होम पर लौटें',
    joinTitle: 'कृषक से जुड़ें।',
    joinSub: 'अपना खाता बनाएँ और अपनी ज़मीन से शुरुआत करें।',
    name: 'पूरा नाम',
    mobile: 'मोबाइल नंबर',
    confirm: 'पासवर्ड की पुष्टि करें',
    agree: 'मैं नियमों और गोपनीयता नीति से सहमत हूँ',
    createMy: 'मेरा खाता बनाएँ',
    haveAccount: 'पहले से खाता है?',
    show: 'पासवर्ड दिखाएँ',
    hide: 'पासवर्ड छिपाएँ',
  },
};
