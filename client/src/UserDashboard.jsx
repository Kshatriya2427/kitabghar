import { useEffect, useState } from 'react';
import { AuthorProfileEditor } from './AuthorProfiles.jsx';
import { SERVER_ORIGIN } from './apiConfig.js';
import ReadingChallenges from './ReadingChallenges.jsx';
import SubscriptionCenter from './SubscriptionCenter.jsx';

function DashboardBook({ book, onOpen, onRemove, actionLabel = 'Open book' }) {
  return (
    <article className="dashboard-book">
      {book.cover_path
        ? <img src={`${SERVER_ORIGIN}/uploads/covers/${encodeURIComponent(String(book.cover_path).replace(/\\/g, '/').split('/').pop())}`} alt={`Cover of ${book.title}`} />
        : <div className="dashboard-book-placeholder">{book.title?.slice(0, 1) || 'K'}</div>}
      <div className="dashboard-book-info">
        <h3>{book.title}</h3>
        <p>{book.author_name || 'KitabGhar author'}</p>
        {book.reading_progress && (
          <div className="dashboard-progress">
            <div><span>{book.reading_progress.chapter_title || 'Reading progress'}</span><strong>{Math.round(Number(book.reading_progress.progress_percent || 0))}%</strong></div>
            <progress value={Number(book.reading_progress.progress_percent || 0)} max="100" />
          </div>
        )}
        {book.publication_status && <span className={`status-pill status-${book.publication_status}`}>{book.publication_status}</span>}
        <div className="dashboard-book-actions">
          <button className="text-button" onClick={() => onOpen(book)}>{actionLabel}</button>
          {onRemove && <button className="danger-button" onClick={() => onRemove(book)}>Remove</button>}
        </div>
      </div>
    </article>
  );
}

export default function UserDashboard({
  api,
  user,
  profile,
  books,
  shelfData,
  writtenBooks,
  membership,
  onSubscriptionRefresh,
  onOpenBook,
  onToggleSaved,
  onToggleFavorite,
  onWrite,
  onSignIn,
  onLogout,
  initialTab = 'overview',
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [dashboardMessage, setDashboardMessage] = useState('');
  useEffect(() => setActiveTab(initialTab), [initialTab]);
  const saved = (shelfData.saved_ids || []).map(id => books.find(book => String(book.id) === String(id))).filter(Boolean);
  const favorites = (shelfData.favorite_ids || []).map(id => books.find(book => String(book.id) === String(id))).filter(Boolean);
  const progressBooks = (shelfData.progress || []).filter(progress => Number(progress.progress_percent) < 100).map(progress => {
    const book = books.find(item => String(item.id) === String(progress.ebook_id));
    return book ? { ...book, reading_progress: progress } : null;
  }).filter(Boolean);
  const readingHistory = (shelfData.reading_history || []).map(item =>
    books.find(book => String(book.id) === String(item.ebook_id)) || { ...item, id: item.ebook_id }
  );
  const rentals = (shelfData.rentals || []).filter(item => item.status === 'active' || item.display_status === 'overdue')
    .map(item => books.find(book => String(book.id) === String(item.ebook_id))).filter(Boolean);
  const drafts = writtenBooks.filter(book => book.publication_status === 'draft' || book.publication_status === 'rejected');
  const ownedWrittenIds = new Set(writtenBooks.map(book => String(book.id)));
  const trialDaysRemaining = membership?.trial?.status === 'active'
    ? Math.max(0, Math.ceil((new Date(membership.trial.expires_at).getTime() - Date.now()) / 86400000))
    : 0;
  const canManageAuthorProfile = user.role === 'author'
    || writtenBooks.some(book => book.publication_status === 'approved' && book.visibility === 'public');
  const menu = [
    ['overview', 'Overview'],
    ['books', 'My Books'],
    ['written', 'My Written Books'],
    ['drafts', 'Drafts'],
    ['saved', 'My Saved Books'],
    ['continue', 'Continue Reading'],
    ['history', 'Reading History'],
    ['favorites', 'My Favorites'],
    ['challenges', 'Reading Challenges'],
    ['subscription', 'Subscription'],
    ...(canManageAuthorProfile ? [['author-profile', 'Author Profile']] : []),
    ['account', 'Account Settings'],
  ];

  function displayBooks(items, remove = null, actionLabel = 'Open book') {
    return items.length ? (
      <div className="dashboard-books-grid">
        {items.map(book => (
          <DashboardBook
            key={book.id}
            book={book}
            onOpen={() => ownedWrittenIds.has(String(book.id)) ? onWrite(book) : onOpenBook(book)}
            onRemove={remove}
            actionLabel={ownedWrittenIds.has(String(book.id)) ? 'Edit book' : actionLabel}
          />
        ))}
      </div>
    ) : <p className="dashboard-empty">Nothing here yet. Explore the library or start writing your own book.</p>;
  }

  async function markNotificationRead(notificationId) {
    try {
      await api(`/subscriptions/me/notifications/${notificationId}/read`, { method: 'PUT', body: JSON.stringify({}) });
      await onSubscriptionRefresh();
    } catch (err) {
      setDashboardMessage(err.message);
    }
  }

  return (
    <main className="user-dashboard">
      <header className="dashboard-welcome">
        <div><p className="eyebrow">Your reading corner</p><h1>Welcome back, {user.name.trim().split(/\s+/)[0]}!</h1><p>Keep your reading and writing together in one place.</p></div>
        <button className="button-secondary" onClick={onWrite}>Write a book</button>
      </header>
      <div className="dashboard-layout">
        <nav className="dashboard-tabs dashboard-sidebar" aria-label="Your dashboard">
          <p className="dashboard-sidebar-label">YOUR SPACE</p>
          {menu.map(([key, label]) => (
            <button key={key} className={activeTab === key ? 'active' : ''} onClick={() => setActiveTab(key)}>{label}</button>
          ))}
          <div className="dashboard-sidebar-credit"><span>PS</span><div><small>CREATED BY</small><strong>Prashant Ranjan Singh</strong></div></div>
        </nav>
        <div className="dashboard-content">
      {activeTab === 'overview' && (
        <div className="dashboard-overview">
          {dashboardMessage && <p className="form-message" role="alert">{dashboardMessage}</p>}
          <div className="dashboard-stat-grid">
            <button onClick={() => setActiveTab('saved')}><strong>{saved.length}</strong><span>Saved for later</span></button>
            <button onClick={() => setActiveTab('continue')}><strong>{progressBooks.length}</strong><span>In progress</span></button>
            <button onClick={() => setActiveTab('written')}><strong>{writtenBooks.length}</strong><span>Written books</span></button>
            <button onClick={() => setActiveTab('favorites')}><strong>{favorites.length}</strong><span>Favorites</span></button>
          </div>
          <div className="dashboard-overview-split">
            <section className="dashboard-panel">
              <div className="dashboard-panel-heading"><h2>Continue Reading</h2><button className="text-button" onClick={() => setActiveTab('continue')}>View all →</button></div>
              {displayBooks(progressBooks.slice(0, 3), null, 'Continue reading')}
            </section>
            <section className="dashboard-panel">
              <div className="dashboard-panel-heading"><h2>Free Trial & Premium</h2><button className="text-button" onClick={() => setActiveTab('subscription')}>View plans →</button></div>
              <p className="dashboard-plan-name">{membership?.plan === 'trial' ? 'Premium trial' : membership?.plan === 'free' || !membership ? 'Free Plan' : `Premium ${membership.plan}`}</p>
              {membership?.trial?.status === 'active' && <p>{trialDaysRemaining} trial days remaining · expires {new Date(membership.trial.expires_at).toLocaleDateString()}.</p>}
              {membership?.subscription && <p>Your access ends {new Date(membership.subscription.ends_at).toLocaleDateString()}.</p>}
              <button className="button-primary" onClick={() => setActiveTab('subscription')}>Explore KitabGhar Premium</button>
            </section>
          </div>
          <SubscriptionCenter api={api} user={user} membership={membership} onRefresh={onSubscriptionRefresh} onSignIn={onSignIn} />
          <section className="dashboard-panel">
            <div className="dashboard-panel-heading"><h2>Notifications</h2><span>{membership?.notifications?.filter(item => !item.read_at).length || 0} unread</span></div>
            {membership?.notifications?.length ? membership.notifications.map(item => (
              <div className={`dashboard-notification${item.read_at ? ' is-read' : ''}`} key={item.id}>
                <span>{item.message}</span>
                {!item.read_at && <button className="text-button" onClick={() => markNotificationRead(item.id)}>Mark read</button>}
              </div>
            )) : <p className="dashboard-empty">You are all caught up.</p>}
          </section>
        </div>
      )}
      {activeTab === 'books' && <section className="dashboard-panel"><h2>My Books</h2>{displayBooks([...rentals, ...progressBooks])}</section>}
      {activeTab === 'written' && <section className="dashboard-panel"><div className="dashboard-panel-heading"><h2>My Written Books</h2><button className="button-primary" onClick={onWrite}>Create a new book</button></div>{displayBooks(writtenBooks)}</section>}
      {activeTab === 'drafts' && <section className="dashboard-panel"><h2>Drafts and revisions</h2>{displayBooks(drafts)}</section>}
      {activeTab === 'saved' && <section className="dashboard-panel"><h2>My Saved Books</h2>{displayBooks(saved, onToggleSaved, 'Read book')}</section>}
      {activeTab === 'continue' && <section className="dashboard-panel"><h2>Continue Reading</h2>{displayBooks(progressBooks, null, 'Continue reading')}</section>}
      {activeTab === 'history' && <section className="dashboard-panel"><h2>Reading History</h2>{displayBooks(readingHistory, null, 'Open again')}</section>}
      {activeTab === 'favorites' && <section className="dashboard-panel"><h2>My Favorites</h2>{displayBooks(favorites, onToggleFavorite, 'Open book')}</section>}
      {activeTab === 'challenges' && <ReadingChallenges api={api} />}
      {activeTab === 'author-profile' && canManageAuthorProfile && <AuthorProfileEditor api={api} />}
      {activeTab === 'subscription' && (
        <div className="dashboard-subscription">
          <section className="dashboard-panel">
            <h2>Subscription details</h2>
            <p className="dashboard-plan-name">{membership?.plan === 'trial' ? 'Premium trial' : membership?.plan === 'free' ? 'Free Plan' : `Premium ${membership?.plan}`}</p>
            {membership?.trial && <p>Trial status: {membership.trial.status} · {membership.trial.duration_days} days · {new Date(membership.trial.started_at).toLocaleDateString()} – {new Date(membership.trial.expires_at).toLocaleDateString()}</p>}
            {membership?.subscription && <p>Access status: {membership.subscription.status} · {new Date(membership.subscription.started_at).toLocaleDateString()} – {new Date(membership.subscription.ends_at).toLocaleDateString()}</p>}
            <p>No plan automatically renews. Users must explicitly choose and pay for each new term.</p>
            {(membership?.subscriptions || []).length > 0 && (
              <>
                <h3>Plan history</h3>
                <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Plan</th><th>Status</th><th>Started</th><th>Ends</th></tr></thead>
                  <tbody>{membership.subscriptions.map(item => <tr key={item.id}><td>{item.plan_code}</td><td>{item.status}</td><td>{new Date(item.started_at).toLocaleDateString()}</td><td>{new Date(item.ends_at).toLocaleDateString()}</td></tr>)}</tbody>
                </table></div>
              </>
            )}
            {(membership?.payments || []).length > 0 && (
              <>
                <h3>Payment history</h3>
                <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Plan</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
                  <tbody>{membership.payments.map(item => <tr key={item.id}><td>{item.plan_code}</td><td>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: item.currency || 'INR' }).format(Number(item.amount))}</td><td>{item.status}</td><td>{new Date(item.paid_at || item.created_at).toLocaleDateString()}</td></tr>)}</tbody>
                </table></div>
              </>
            )}
          </section>
          <SubscriptionCenter api={api} user={user} membership={membership} onRefresh={onSubscriptionRefresh} onSignIn={onSignIn} />
        </div>
      )}
      {activeTab === 'account' && (
        <section className="dashboard-panel account-panel">
          <h2>Account Settings</h2>
          <dl><div><dt>Name</dt><dd>{profile?.name || user.name}</dd></div><div><dt>Email</dt><dd>{profile?.email || user.email || 'Not available'}</dd></div><div><dt>Account type</dt><dd>{profile?.role || user.role}</dd></div></dl>
          <p>Your account password and credentials are securely managed by KitabGhar.</p>
          <button className="button-quiet" onClick={onLogout}>Sign out</button>
        </section>
      )}
        </div>
      </div>
    </main>
  );
}
