import { useEffect, useState } from 'react';
import { SERVER_ORIGIN } from './apiConfig.js';

function coverUrl(path) {
  if (!path) return '';
  const normalized = String(path).replace(/\\/g, '/');
  if (/^https?:\/\//i.test(normalized)) return normalized;
  return `${SERVER_ORIGIN}/uploads/covers/${encodeURIComponent(normalized.split('/').pop())}`;
}

export function AuthorDirectory({ api, onOpenAuthor }) {
  const [authors, setAuthors] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    api('/authors')
      .then(rows => { if (active) setAuthors(rows); })
      .catch(err => { if (active) setMessage(err.message); });
    return () => { active = false; };
  }, []);

  return (
    <section className="author-directory" id="authors">
      <div className="section-title">
        <div><p className="eyebrow">Meet the storytellers</p><h2>Author Profiles</h2></div>
        <span>Discover authors and explore their published books</span>
      </div>
      {message && <p className="form-message" role="status">{message}</p>}
      {authors.length ? (
        <div className="author-directory-grid">
          {authors.map(author => (
            <button className="author-directory-card" key={author.author_id} onClick={() => onOpenAuthor(author.author_id)}>
              <span className="author-avatar" aria-hidden="true">{author.display_name?.slice(0, 1) || 'A'}</span>
              <strong>{author.display_name}</strong>
              <span>{author.published_books} published books</span>
              <span>{author.average_rating ? `★ ${author.average_rating} average rating` : 'No ratings yet'}</span>
            </button>
          ))}
        </div>
      ) : !message ? <p className="dashboard-empty">Author profiles will appear here as authors join the library.</p> : null}
    </section>
  );
}

export function AuthorProfileDialog({ api, authorId, user, onClose, onOpenBook, onSignIn }) {
  const [profile, setProfile] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api(`/authors/${authorId}`)
      .then(result => { if (active) setProfile(result); })
      .catch(err => { if (active) setMessage(err.message); });
    return () => { active = false; };
  }, [authorId]);

  async function toggleFollow() {
    if (!user) return onSignIn();
    setBusy(true);
    setMessage('');
    try {
      const method = profile.is_following ? 'DELETE' : 'POST';
      const result = await api(`/authors/${authorId}/follow`, { method });
      setProfile({ ...profile, is_following: result.following, follower_count: Number(profile.follower_count) + (result.following ? 1 : -1) });
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="book-dialog-backdrop author-profile-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <section className="author-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="author-profile-title">
        <button className="dialog-close" onClick={onClose} aria-label="Close author profile">×</button>
        {profile ? (
          <>
            <header className="author-profile-heading">
              <span className="author-avatar author-avatar-large" aria-hidden="true">{profile.display_name?.slice(0, 1) || 'A'}</span>
              <div><p className="eyebrow">KitabGhar Author</p><h2 id="author-profile-title">{profile.display_name}</h2><p>{profile.follower_count} followers · {profile.published_books} published books{profile.average_rating ? ` · ★ ${profile.average_rating} average rating` : ''}</p></div>
            </header>
            {profile.biography && <p className="author-profile-bio">{profile.biography}</p>}
            {profile.website_url && <a className="text-button author-website" href={profile.website_url} target="_blank" rel="noopener noreferrer">Author website ↗</a>}
            {Number(user?.id) !== Number(authorId) && (
              <button className="button-secondary" disabled={busy} onClick={toggleFollow}>{busy ? 'Please wait…' : profile.is_following ? 'Following' : 'Follow author'}</button>
            )}
            {message && <p className="form-message" role="status">{message}</p>}
            <div className="author-books-heading"><h3>Published Books</h3><span>{profile.books.length} books</span></div>
            {profile.books.length ? (
              <div className="author-books-grid">
                {profile.books.map(book => (
                  <button className="author-book-card" key={book.id} onClick={() => onOpenBook(book)}>
                    {coverUrl(book.cover_path)
                      ? <img src={coverUrl(book.cover_path)} alt={`Cover of ${book.title}`} loading="lazy" />
                      : <span className="author-book-placeholder">{book.title.slice(0, 1)}</span>}
                    <strong>{book.title}</strong>
                    <span>{book.category_name || book.genre || 'KitabGhar book'}</span>
                    <span>{Number(book.review_count) ? `★ ${Number(book.rating).toFixed(1)} · ${book.review_count} reviews` : 'Not rated yet'}</span>
                  </button>
                ))}
              </div>
            ) : <p className="dashboard-empty">This author has not published a public book yet.</p>}
          </>
        ) : <p className="dashboard-empty">{message || 'Loading author profile…'}</p>}
      </section>
    </div>
  );
}

export function AuthorProfileEditor({ api }) {
  const [profile, setProfile] = useState({ display_name: '', biography: '', website_url: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/authors/me/profile')
      .then(result => setProfile({
        display_name: result.display_name || '',
        biography: result.biography || '',
        website_url: result.website_url || '',
      }))
      .catch(err => setMessage(err.message));
  }, []);

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const result = await api('/authors/me/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      setProfile({
        display_name: result.display_name || '',
        biography: result.biography || '',
        website_url: result.website_url || '',
      });
      setMessage('Author profile saved.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-panel author-profile-editor">
      <h2>Your Author Profile</h2>
      <p>Introduce yourself to readers and keep your published books together.</p>
      {message && <p className="form-message" role="status">{message}</p>}
      <form onSubmit={saveProfile}>
        <label>Display name<input maxLength="120" value={profile.display_name} onChange={event => setProfile({ ...profile, display_name: event.target.value })} placeholder="Your name or pen name" /></label>
        <label>Website<input type="url" maxLength="255" value={profile.website_url} onChange={event => setProfile({ ...profile, website_url: event.target.value })} placeholder="https://example.com" /></label>
        <label className="author-bio-field">Biography<textarea maxLength="5000" rows="7" value={profile.biography} onChange={event => setProfile({ ...profile, biography: event.target.value })} placeholder="Tell readers about your writing and interests." /></label>
        <button className="button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save author profile'}</button>
      </form>
    </section>
  );
}
