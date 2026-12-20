import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

const resources = {
  en: {
    translation: {
      appName: 'Interview Copilot',
      dashboard: 'Dashboard',
      overlay: 'Overlay',
      start: 'Start',
      stop: 'Stop',
      screenshot: 'Screenshot',
      region: 'Region',
      analyzing: 'Analyzing',
      processing: 'Processing',
      clear: 'Clear',
      cancel: 'Cancel',
      save: 'Save Settings',
      saved: 'Saved successfully!',
      tabs: {
        sessions: 'Sessions',
        knowledge: 'Knowledge Base',
        practice: 'Mock Practice',
        permissions: 'Audio & Permissions',
        shortcuts: 'Shortcuts',
        diagnostics: 'Logs & Updates',
        settings: 'Settings'
      },
      overlayEmptyTitle: 'Glance Mode ready & listening for questions',
      overlayEmptySubtitle: 'Turn window persists across pauses • 30–50s spoken talking points'
    }
  },
  hi: {
    translation: {
      appName: 'इंटरव्यू कोपायलट',
      dashboard: 'डैशबोर्ड',
      overlay: 'ओवरले',
      start: 'शुरू करें',
      stop: 'रोकें',
      screenshot: 'स्क्रीनशॉट',
      region: 'क्षेत्र चुनें',
      analyzing: 'विश्लेषण जारी',
      processing: 'प्रोसेसिंग',
      clear: 'साफ़ करें',
      cancel: 'रद्द करें',
      save: 'सेटिंग्स सहेजें',
      saved: 'सफलतापूर्वक सहेजा गया!',
      tabs: {
        sessions: 'सत्र इतिहास',
        knowledge: 'नॉलेज बेस',
        practice: 'मॉक प्रैक्टिस',
        permissions: 'ऑडियो और अनुमतियाँ',
        shortcuts: 'शॉर्टकट्स',
        diagnostics: 'लॉग्स और अपडेट',
        settings: 'सेटिंग्स'
      },
      overlayEmptyTitle: 'ग्लैंस मोड तैयार है और प्रश्नों को सुन रहा है',
      overlayEmptySubtitle: 'छोटे पॉज़ पर भी टर्न बना रहता है • 30–50 सेकंड के उत्तर'
    }
  }
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false }
  })
}

export default i18n
