export default function LibrarySidebar({ user, onDashboard, onPremium, onWrite, onSignIn }) {
  function requireAccount(action) {
    if (!user) {
      onSignIn();
      return;
    }
    action();
  }

  return (
    <aside className="library-sidebar" aria-label="Library navigation">
      <a className="sidebar-brand" href="#top">
        <span className="sidebar-brand-mark" aria-hidden="true">KG</span>
        <span><strong>KitabGhar</strong><small>THE DIGITAL LIBRARY</small></span>
      </a>
      <p className="sidebar-label">YOUR READING SPACE</p>
      <nav className="library-side-links">
        <a className="sidebar-link sidebar-link-active" href="#top"><span aria-hidden="true">✳</span>Home</a>
        <button className="sidebar-link" onClick={() => requireAccount(() => onDashboard('books'))}><span aria-hidden="true">▣</span>My books</button>
        <button className="sidebar-link" onClick={() => requireAccount(() => onDashboard('favorites'))}><span aria-hidden="true">♥</span>Favorites</button>
        <a className="sidebar-link" href="#racks"><span aria-hidden="true">▤</span>Explore racks</a>
        <button className="sidebar-link" onClick={() => requireAccount(() => onDashboard(user?.role === 'author' ? 'author-profile' : 'account'))}><span aria-hidden="true">●</span>Profile</button>
        <button className="sidebar-link" onClick={() => requireAccount(() => onDashboard('account'))}><span aria-hidden="true">⚙</span>Settings</button>
        <button className="sidebar-link sidebar-mobile-link" onClick={onPremium}><span aria-hidden="true">✦</span>Premium</button>
        <button className="sidebar-link sidebar-mobile-link" onClick={() => requireAccount(onWrite)}><span aria-hidden="true">↗</span>Write</button>
      </nav>
      <div className="sidebar-note">
        <span className="sidebar-note-mark" aria-hidden="true">KG</span>
        <p>Stories for slow mornings, late nights, and everything in between.</p>
      </div>
      <div className="sidebar-creator">
        <span className="creator-avatar" aria-hidden="true">PS</span>
        <div><small>CREATED BY</small><strong>Prashant Ranjan Singh</strong><span>A library built with love.</span></div>
      </div>
    </aside>
  );
}
