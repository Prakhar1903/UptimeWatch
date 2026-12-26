import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import AuthForm from './AuthForm.jsx';
import Dashboard from './Dashboard.jsx';
import './styles.css';

const tokenKey = 'uptimewatch-session';

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenKey));
  const signOut = useCallback(() => {
    sessionStorage.removeItem(tokenKey);
    setToken(null);
  }, []);
  function signIn(value) {
    sessionStorage.setItem(tokenKey, value);
    setToken(value);
  }
  return (
    <main>
      <header><h1><svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#67efd0"/><path d="M5 19h7l4-11 5 20 4-12 2 3h4" fill="none" stroke="#102039" strokeWidth="2.7" strokeLinejoin="round"/></svg>UptimeWatch</h1></header>
      {token ? <Dashboard token={token} onSignOut={signOut} /> : <AuthForm onSignIn={signIn} />}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
