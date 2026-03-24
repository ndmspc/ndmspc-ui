import { useEffect, useState } from 'react';
import { loadGtag, isAnalyticsGranted, setAnalyticsConsent } from '../../lib/analytics';

export default function AnalyticsConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const granted = isAnalyticsGranted();
    if (granted) {
      loadGtag();
      setVisible(false);
    } else {
      setVisible(true);
    }
  }, []);

  const accept = () => {
    setAnalyticsConsent(true);
    loadGtag();
    setVisible(false);
  };

  const decline = () => {
    setAnalyticsConsent(false);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div style={{position: 'fixed', right: 16, bottom: 16, zIndex: 9999, maxWidth: 360}}
      className="rounded-md p-4 bg-white shadow-lg border border-gray-200">
      <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
        <div style={{fontSize: 14, color: '#111'}}>Allow Google Analytics?</div>
        <div style={{fontSize: 12, color: '#444'}}>We use Google Analytics to collect anonymous usage statistics to improve the app. Allow anonymous analytics?</div>
        <div style={{display: 'flex', gap: 8, justifyContent: 'flex-end'}}>
          <button onClick={decline} className="px-3 py-1 rounded-md bg-muted/20">Decline</button>
          <button onClick={accept} className="px-3 py-1 rounded-md bg-primary text-white">Accept</button>
        </div>
      </div>
    </div>
  );
}
