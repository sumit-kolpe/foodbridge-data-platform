import { NavLink, Route, Routes } from 'react-router-dom';
import { useApiClock } from './hooks';
import { dateTime } from './format';
import Dashboard from './pages/Dashboard';
import Donations from './pages/Donations';
import Requests from './pages/Requests';
import Allocations from './pages/Allocations';
import Organizations from './pages/Organizations';
import OrganizationDetail from './pages/OrganizationDetail';
import Analytics from './pages/Analytics';

const NAV = [
  ['/', 'Dashboard', 'Today at a glance'],
  ['/donations', 'Donations', 'Food ready for pickup'],
  ['/requests', 'Requests', 'What sites need'],
  ['/allocations', 'Allocations', 'Match and deliver'],
  ['/organizations', 'Organizations', 'Donors and sites'],
  ['/analytics', 'Analytics', 'Trends, gaps and loss'],
];

export default function App() {
  const asOf = useApiClock();
  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="FoodBridge home">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="currentColor" />
            <path d="M6 21c4-8 16-8 20 0" stroke="#F7F8F5" strokeWidth="3" fill="none" strokeLinecap="round" />
            <circle cx="16" cy="11" r="3" fill="#D9A21B" />
          </svg>
          <span>FoodBridge</span>
        </NavLink>
        <nav aria-label="Main">
          {NAV.map(([to, name, hint]) => (
            <NavLink key={to} to={to} end={to === '/'} className="nav-link">
              <span className="nav-name">{name}</span>
              <span className="nav-hint">{hint}</span>
            </NavLink>
          ))}
        </nav>
        <p className="clock-note">
          {asOf === undefined && 'Connecting to the API…'}
          {asOf === null && 'The API is not reachable. Start it with npm start in the server folder.'}
          {asOf && <>Data as of <strong>{dateTime(asOf)}</strong>, Philadelphia</>}
        </p>
      </aside>
      <main id="main" className="content">
        <Routes>
          <Route path="/" element={<Dashboard asOf={asOf} />} />
          <Route path="/donations" element={<Donations asOf={asOf} />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/allocations" element={<Allocations />} />
          <Route path="/organizations" element={<Organizations />} />
          <Route path="/organizations/:id" element={<OrganizationDetail />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="*" element={<div className="page"><h1>Page not found</h1><p>Use the menu to pick a page.</p></div>} />
        </Routes>
      </main>
    </div>
  );
}
