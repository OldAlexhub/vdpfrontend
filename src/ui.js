import compassLogo from './assets/compass-logo.svg';
import transitLogo from './assets/transit-logo.png';
import './Brand.css';

export function Icon({ name, ...props }) {
  const paths = {
    chevron: <path d="m6 9 6 6 6-6" />,
    calculator: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 11h1M12 11h1M16 11h.01M8 15h1M12 15h1M16 15h.01M8 18h1M12 18h1M16 18h.01" /></>,
    link: <><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 18a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="translate(0 -1)" /></>,
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    vehicle: <><path d="m5 8 2-4h10l2 4M4 8h16v10H4zM4 13h16M8 18v2M16 18v2M7 11h.01M17 11h.01" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M7 14h2M12 14h2M7 17h2M12 17h2" /></>,
    divisions: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    staff: <><rect x="4" y="7" width="16" height="13" rx="2" /><path d="M9 7V4h6v3M4 12h16M10 12v3h4v-3" /></>,
    provider: <><path d="M3 20h18M5 20V6l7-3 7 3v14M9 20v-5h6v5M9 8h.01M15 8h.01M9 11h.01M15 11h.01" /></>,
    home: <><path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    document: <><path d="M14 3H5v18h14V8Zm0 0v5h5M8 12h8M8 16h6" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 13h5v4h-5z" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    logout: <><path d="M9 4H4v16h5M13 8l4 4-4 4M8 12h12" /></>,
  };
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

export function Brand() {
  return <div className="brand">
    <img className="brand-logo" src={compassLogo} alt="Big Star Compass" width="382" height="102" />
    <span className="brand-product">Finance</span>
  </div>;
}

export function StatementBrand() {
  return <div className="statement-brand"><img src={transitLogo} alt="Big Star Transit" width="1534" height="490" /></div>;
}
