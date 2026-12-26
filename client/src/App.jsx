import { useEffect, useMemo, useState } from 'react';
import AdminDashboard from './AdminDashboard.jsx';
import { AuthorDirectory, AuthorProfileDialog } from './AuthorProfiles.jsx';
import { API, SERVER_ORIGIN } from './apiConfig.js';
import LibrarySidebar from './LibrarySidebar.jsx';
import PDFReader from './PDFReader.jsx';
import ReaderCommunity from './ReaderCommunity.jsx';
import UserDashboard from './UserDashboard.jsx';
import WritingStudio from './WritingStudio.jsx';
import WrittenBookReader from './WrittenBookReader.jsx';
import { DEMO_CATEGORIES, DEMO_RACKS, EDUCATION_LEVELS } from './libraryData.js';
import './index.css';

const categoryPlacement = {
  Story: ['literature', 'Short Stories'],
  Philosophy: ['personal-development', 'Philosophy'],
  Biography: ['literature', 'Biographies and Autobiographies'],
  Poetry: ['literature', 'Poetry'],
  Science: ['secondary', 'Science'],
  History: ['personal-development', 'History'],
  Mystery: ['literature', 'Mystery and Thriller'],
  'Science Fiction': ['literature', 'Science Fiction'],
  Fantasy: ['literature', 'Novels'],
  Romance: ['literature', 'Romance'],
  Horror: ['literature', 'Mystery and Thriller'],
  "Children's Books": ['literature', 'Comics and Graphic Novels'],
  Adventure: ['literature', 'Novels'],
  'Short Stories': ['literature', 'Short Stories'],
  Drama: ['literature', 'English Literature'],
  'Self-Help': ['personal-development', 'Self-Help Books'],
  Religion: ['personal-development', 'Philosophy'],
  Education: ['primary', 'General Knowledge'],
  Memoir: ['literature', 'Biographies and Autobiographies'],
  Fiction: ['literature', 'Novels'],
  Classics: ['literature', 'English Literature'],
};

function makeAccessLinks(book) {
  const query = encodeURIComponent(`${book.title} ${book.author_name}`);
  return [
    { label: 'Read free on Project Gutenberg', access_type: 'read', url: `https://www.gutenberg.org/ebooks/${book.gutenberg_id}`, is_external: 1 },
    { label: 'Find to borrow on Open Library', access_type: 'borrow', url: `https://openlibrary.org/search?q=${query}`, is_external: 1 },
    { label: 'Search Internet Archive', access_type: 'borrow', url: `https://archive.org/search?query=${query}`, is_external: 1 },
    { label: 'Search Google Books', access_type: 'preview', url: `https://books.google.com/books?q=${query}`, is_external: 1 },
    { label: 'Search National Digital Library of India', access_type: 'preview', url: 'https://ndl.iitkgp.ac.in/', is_external: 1 },
    { label: 'Search Amazon India', access_type: 'purchase', url: `https://www.amazon.in/s?k=${query}`, is_external: 1 },
  ];
}

const demoBookSeeds = [
  { title: 'Aesop\'s Fables', author_name: 'Aesop', category_name: 'Story', summary: 'Classic short fables and moral tales passed down through generations.', gutenberg_id: 21 },
  { title: 'The Republic', author_name: 'Plato', category_name: 'Philosophy', summary: 'A foundational dialogue on justice, society, and the ideal state.', gutenberg_id: 1497 },
  { title: 'Narrative of the Life of Frederick Douglass', author_name: 'Frederick Douglass', category_name: 'Biography', summary: 'Frederick Douglass recounts his life and journey to freedom.', gutenberg_id: 23 },
  { title: 'Leaves of Grass', author_name: 'Walt Whitman', category_name: 'Poetry', summary: 'A landmark collection celebrating nature, democracy, and human life.', gutenberg_id: 1322 },
  { title: 'On the Origin of Species', author_name: 'Charles Darwin', category_name: 'Science', summary: 'Darwin presents his influential account of evolution by natural selection.', gutenberg_id: 2009 },
  { title: 'A Tale of Two Cities', author_name: 'Charles Dickens', category_name: 'History', summary: 'A historical novel set in London and Paris during the French Revolution.', gutenberg_id: 98 },
  { title: 'The Adventures of Sherlock Holmes', author_name: 'Arthur Conan Doyle', category_name: 'Mystery', summary: 'Fourteen detective stories featuring Sherlock Holmes and Dr. Watson.', gutenberg_id: 1661 },
  { title: 'The Time Machine', author_name: 'H. G. Wells', category_name: 'Science Fiction', summary: 'A Victorian inventor travels far into the future in a time machine.', gutenberg_id: 35 },
  { title: 'Alice\'s Adventures in Wonderland', author_name: 'Lewis Carroll', category_name: 'Fantasy', summary: 'Alice follows a white rabbit into a wonderfully strange world.', gutenberg_id: 11 },
  { title: 'Pride and Prejudice', author_name: 'Jane Austen', category_name: 'Romance', summary: 'Elizabeth Bennet and Mr. Darcy navigate first impressions and family life.', gutenberg_id: 1342 },
  { title: 'Dracula', author_name: 'Bram Stoker', category_name: 'Horror', summary: 'A gothic tale told through journals and letters as a mysterious count arrives in England.', gutenberg_id: 345 },
  { title: 'The Wonderful Wizard of Oz', author_name: 'L. Frank Baum', category_name: 'Children\'s Books', summary: 'Dorothy and her friends travel through Oz in search of home and courage.', gutenberg_id: 55 },
  { title: 'Moby-Dick', author_name: 'Herman Melville', category_name: 'Adventure', summary: 'Ishmael joins Captain Ahab on the Pequod voyage after a great white whale.', gutenberg_id: 2701 },
  { title: 'The Yellow Wallpaper', author_name: 'Charlotte Perkins Gilman', category_name: 'Short Stories', summary: 'A short story about a woman\'s isolation and her fixation on a room\'s wallpaper.', gutenberg_id: 1952 },
  { title: 'The Importance of Being Earnest', author_name: 'Oscar Wilde', category_name: 'Drama', summary: 'A witty comedy of mistaken identities, courtship, and social conventions.', gutenberg_id: 844 },
  { title: 'As a Man Thinketh', author_name: 'James Allen', category_name: 'Self-Help', summary: 'A short reflection on thought, character, and personal habits.', gutenberg_id: 4507 },
  { title: 'The Dhammapada', author_name: 'Translated by F. Max Müller', category_name: 'Religion', summary: 'A classic collection of Buddhist teachings and reflections.', gutenberg_id: 2017 },
  { title: 'The Montessori Method', author_name: 'Maria Montessori', category_name: 'Education', summary: 'Maria Montessori describes an educational approach centered on children learning through activity.', gutenberg_id: 39863 },
  { title: 'The Autobiography of Benjamin Franklin', author_name: 'Benjamin Franklin', category_name: 'Memoir', summary: 'Benjamin Franklin reflects on his early life, work, and public service.', gutenberg_id: 20203 },
  { title: 'Jane Eyre', author_name: 'Charlotte Bronte', category_name: 'Fiction', summary: 'Jane Eyre seeks independence, belonging, and love while making her own way in the world.', gutenberg_id: 1260 },
  { title: 'Great Expectations', author_name: 'Charles Dickens', category_name: 'Classics', summary: 'Pip\'s coming-of-age story explores ambition, loyalty, and personal change.', gutenberg_id: 1400 },
];

const DEMO_BOOKS = demoBookSeeds.map((book, index) => {
  const [rackCode, shelfName] = categoryPlacement[book.category_name];
  const rack = DEMO_RACKS.find(item => item.code === rackCode);
  const shelf = rack.shelves.find(item => item.name === shelfName);
  return {
    ...book,
    id: `demo-${index + 1}`,
    rack_id: rack.id,
    rack_code: rack.code,
    rack_name: rack.name,
    shelf_id: shelf.id,
    shelf_name: shelf.name,
    education_level: rack.name,
    language: 'English',
    format: 'HTML / EPUB',
    price: 0,
    is_free: true,
    is_rentable: false,
    available_copies: 0,
    rating: 0,
    review_count: 0,
    popularity: 0,
    trending_score: 0,
    is_demo: true,
    created_at: '2025-01-01T00:00:00.000Z',
    file_path: `https://www.gutenberg.org/ebooks/${book.gutenberg_id}`,
    access_links: makeAccessLinks(book),
  };
});

function readSavedUser() {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch {
    return null;
  }
}

function hasActiveFilters(filters) {
  return Object.values(filters).some(Boolean);
}

function initials(name) {
  const parts = String(name || 'Prashant Singh').trim().split(/\s+/);
  return `${parts[0]?.[0] || 'P'}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase();
}

function filterLocalBooks(source, filters, racks) {
  const query = filters.search.trim().toLowerCase();
  const selectedRack = racks.find(rack => String(rack.id) === filters.rack || rack.code === filters.rack);
  return source.filter(book => {
    const searchable = [book.title, book.author_name, book.category_name, book.summary, book.course_name]
      .filter(Boolean).join(' ').toLowerCase();
    if (query && !searchable.includes(query)) return false;
    if (selectedRack && book.rack_code !== selectedRack.code && String(book.rack_id) !== String(selectedRack.id)) return false;
    if (filters.shelf && String(book.shelf_id) !== filters.shelf && book.shelf_name !== filters.shelf) return false;
    if (filters.category && book.category_name !== filters.category) return false;
    if (filters.level && book.education_level !== filters.level) return false;
    if (filters.class_level && book.class_level !== filters.class_level) return false;
    if (filters.course && book.course_name !== filters.course) return false;
    if (filters.semester && String(book.semester) !== filters.semester) return false;
    if (filters.language && book.language !== filters.language) return false;
    if (filters.price === 'free' && (book.is_premium || !(book.is_free || Number(book.price) === 0))) return false;
    if (filters.price === 'paid' && !book.is_premium && Number(book.price) <= 0) return false;
    return true;
  });
}

function Cover({ book, index = 0, compact = false }) {
  const coverPath = String(book.cover_path || '').replace(/\\/g, '/');
  const coverFilename = coverPath.split('/').pop();
  const coverUrl = !coverPath ? '' : /^https?:\/\//i.test(coverPath)
    ? coverPath
    : `${SERVER_ORIGIN}/uploads/covers/${encodeURIComponent(coverFilename)}`;
  return (
    <div className={`book-cover cover-tone-${index % 6}${compact ? ' compact-cover' : ''}`}>
      {coverUrl ? (
        <img src={coverUrl} alt={`Cover of ${book.title}`} loading="lazy" />
      ) : (
        <>
          <span className="cover-spine" />
          <span className="cover-mark-small">KG</span>
          <span className="cover-title">{book.title}</span>
          <span className="cover-author">{book.author_name}</span>
        </>
      )}
    </div>
  );
}

function BookCard({ book, index, onOpen, onFavorite, isFavorite, onSave, isSaved }) {
  return (
    <article
      className="book-card"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(book)}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(book);
        }
      }}
    >
      <div className="book-card-cover">
        <Cover book={book} index={index} />
        <button
          className={`favorite-toggle${isFavorite ? ' is-favorite' : ''}`}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={event => { event.stopPropagation(); onFavorite(book); }}
        >{isFavorite ? '♥' : '♡'}</button>
        <button
          className={`saved-toggle${isSaved?.(book) ? ' is-saved' : ''}`}
          aria-label={isSaved?.(book) ? 'Remove from Save for Later' : 'Save for Later'}
          title={isSaved?.(book) ? 'Remove from Save for Later' : 'Save for Later'}
          onClick={event => { event.stopPropagation(); onSave?.(book); }}
        >{isSaved?.(book) ? '✓' : '+'}</button>
        {book.is_premium
          ? <span className="book-badge paid-badge">Premium</span>
          : book.is_free || Number(book.price) === 0
            ? <span className="book-badge free-badge">Free</span>
            : <span className="book-badge paid-badge">Paid</span>}
      </div>
      <div className="book-card-copy">
        <strong>{book.title}</strong>
        <span>{book.author_name}</span>
        <small>{book.category_name || book.shelf_name || 'Library book'}</small>
      </div>
    </article>
  );
}

function BookRail({ id, title, description, books, onOpen, onFavorite, isFavorite, onSave, isSaved, onViewAll }) {
  if (!books.length) return null;
  return (
    <section className="book-rail" id={id}>
      <div className="rail-heading">
        <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {onViewAll && <button className="text-button" onClick={onViewAll}>View all <span>→</span></button>}
      </div>
      <div className="rail-books">
        {books.map((book, index) => (
          <BookCard key={book.id} book={book} index={index} onOpen={onOpen} onFavorite={onFavorite} isFavorite={isFavorite(book)} onSave={onSave} isSaved={isSaved} />
        ))}
      </div>
    </section>
  );
}

function RackSection({ rack, books, onOpen, onFavorite, isFavorite, onSave, isSaved, onSelectRack, onSelectShelf }) {
  const rackBooks = books.filter(book => book.rack_code === rack.code || String(book.rack_id) === String(rack.id));
  const populatedShelves = rack.shelves.map(shelf => ({
    shelf,
    books: rackBooks.filter(book => String(book.shelf_id) === String(shelf.id) || book.shelf_name === shelf.name),
  })).filter(item => item.books.length > 0);
  const [expandedShelves, setExpandedShelves] = useState(false);
  const emptyShelves = rack.shelves.length - populatedShelves.length;

  return (
    <section className="rack-section" id={`rack-${rack.code}`}>
      <div className="rack-heading">
        <div className="rack-number">RACK {String(rack.sort_order || rack.id).padStart(2, '0')}</div>
        <div className="rack-title">
          <h2>{rack.name}</h2>
          <p>{rack.description}</p>
        </div>
        <button className="rack-view-all" onClick={() => onSelectRack(rack)}>View all books <span>→</span></button>
      </div>
      <div className="shelf-index">
        {rack.shelves.map(shelf => {
          const count = rackBooks.filter(book => String(book.shelf_id) === String(shelf.id) || book.shelf_name === shelf.name).length;
          return (
            <button key={shelf.id} onClick={() => onSelectShelf(rack, shelf)}>
              <span>{shelf.name}</span><small>{count}</small>
            </button>
          );
        })}
      </div>
      {populatedShelves.length > 0 ? (
        <>
          {(expandedShelves ? populatedShelves : populatedShelves.slice(0, 3)).map(({ shelf, books: shelfBooks }) => (
            <div className="wooden-shelf" key={shelf.id}>
              <div className="shelf-heading">
                <h3>{shelf.name}</h3><span>{shelfBooks.length} {shelfBooks.length === 1 ? 'book' : 'books'}</span>
                <button className="text-button" onClick={() => onSelectShelf(rack, shelf)}>View shelf →</button>
              </div>
              <div className="shelf-track">
                {shelfBooks.map((book, index) => (
                  <BookCard key={book.id} book={book} index={index} onOpen={onOpen} onFavorite={onFavorite} isFavorite={isFavorite(book)} onSave={onSave} isSaved={isSaved} />
                ))}
              </div>
              <div className="shelf-lip" aria-hidden="true" />
            </div>
          ))}
          {populatedShelves.length > 3 && (
            <button className="expand-shelves" onClick={() => setExpandedShelves(!expandedShelves)}>
              {expandedShelves ? 'Show fewer shelves' : `Show ${populatedShelves.length - 3} more shelves`}
            </button>
          )}
        </>
      ) : (
        <div className="rack-empty">
          <span className="empty-shelf-icon">▤</span>
          <div><strong>This rack is ready for its first books.</strong><p>Choose a shelf above to browse, or ask an administrator to add titles.</p></div>
        </div>
      )}
      {emptyShelves > 0 && populatedShelves.length > 0 && (
        <p className="empty-shelf-count">{emptyShelves} more shelves are ready for books.</p>
      )}
    </section>
  );
}

export default function App() {
  const [user, setUser] = useState(readSavedUser);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', role: 'user' });
  const [authMessage, setAuthMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [allBooks, setAllBooks] = useState(DEMO_BOOKS);
  const [visibleBooks, setVisibleBooks] = useState(DEMO_BOOKS);
  const [racks, setRacks] = useState(DEMO_RACKS);
  const [categories, setCategories] = useState(DEMO_CATEGORIES);
  const [filters, setFilters] = useState({
    search: '', rack: '', shelf: '', category: '', level: '', class_level: '',
    course: '', semester: '', language: '', price: '',
  });
  const [selected, setSelected] = useState(null);
  const [authorProfileId, setAuthorProfileId] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [recommendationGenres, setRecommendationGenres] = useState([]);
  const [recommendationPreferences, setRecommendationPreferences] = useState([]);
  const [recommendationMessage, setRecommendationMessage] = useState('');
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [shelfData, setShelfData] = useState({ favorite_ids: [], saved_ids: [], rentals: [], progress: [], reading_history: [] });
  const [membership, setMembership] = useState(null);
  const [profile, setProfile] = useState(null);
  const [writtenBooks, setWrittenBooks] = useState([]);
  const [authoredForm, setAuthoredForm] = useState({ title: '', summary: '', price: '', file_path: '', category_id: '', shelf_id: '' });
  const [reader, setReader] = useState({ url: '', title: '' });
  const [adminOpen, setAdminOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardTab, setDashboardTab] = useState('overview');
  const [writingBookId, setWritingBookId] = useState(null);

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (!(options.body instanceof FormData) && !headers.has('Content-Type'))
      headers.set('Content-Type', 'application/json');
    const token = localStorage.getItem('token');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${API}${path}`, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function loadCatalog() {
    try {
      const loaded = await api('/ebooks');
      const nextBooks = loaded.length ? loaded : DEMO_BOOKS;
      setAllBooks(nextBooks);
      setVisibleBooks(nextBooks);
    } catch {
      setAllBooks(DEMO_BOOKS);
      setVisibleBooks(DEMO_BOOKS);
    }
  }

  async function loadShelf() {
    if (!user) {
      setShelfData({ favorite_ids: [], saved_ids: [], rentals: [], progress: [], reading_history: [] });
      return;
    }
    try {
      const saved = await api('/library/me/bookshelf');
      const demoFavorites = JSON.parse(localStorage.getItem('demo-favorites') || '[]');
      const demoSaved = JSON.parse(localStorage.getItem('demo-saved') || '[]');
      setShelfData({
        ...saved,
        favorite_ids: [...new Set([...(saved.favorite_ids || []), ...demoFavorites].map(String))],
        saved_ids: [...new Set([...(saved.saved_ids || []), ...demoSaved].map(String))],
      });
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function loadMembership() {
    try {
      const plans = await api('/subscriptions/plans');
      let current = {
        ...plans,
        plan: 'free',
        trial_available: false,
        notifications: [],
        plans: plans.plans || [],
      };
      if (user) current = await api('/subscriptions/me');
      setMembership(current);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function loadWrittenBooks() {
    if (!user) {
      setWrittenBooks([]);
      setProfile(null);
      return;
    }
    try {
      const [ownBooks, account] = await Promise.all([
        api('/writing/mine'),
        api('/auth/me'),
      ]);
      setWrittenBooks(ownBooks);
      setProfile(account);
    } catch (err) {
      setNotice(err.message);
    }
  }

  useEffect(() => {
    loadCatalog();
    api('/ebooks/categories').then(rows => {
      if (rows.length) setCategories(rows);
    }).catch(() => {});
    api('/library/racks').then(rows => {
      if (rows.length) setRacks(rows.map(rack => ({
        ...rack,
        code: rack.code || rack.rack_code,
        name: rack.name || rack.rack_name,
        sort_order: rack.sort_order ?? rack.rack_order,
        shelves: rack.shelves.map(shelf => ({
          ...shelf,
          name: shelf.name || shelf.shelf_name,
          sort_order: shelf.sort_order ?? shelf.shelf_order,
        })),
      })));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadShelf();
    loadMembership();
    loadWrittenBooks();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setRecommendations([]);
      setRecommendationGenres([]);
      setRecommendationPreferences([]);
      setRecommendationMessage('');
      setRecommendationLoading(false);
      return undefined;
    }
    let active = true;
    setRecommendationLoading(true);
    Promise.all([
      api('/ebooks/recommendations'),
      api('/ebooks/recommendations/preferences'),
    ]).then(([result, options]) => {
      if (!active) return;
      setRecommendations(result.books || []);
      setRecommendationPreferences(options.preferences || result.preferences || []);
      setRecommendationGenres(options.available_genres || []);
      setRecommendationMessage('');
    }).catch(err => {
      if (active) setRecommendationMessage(err.message);
    }).finally(() => {
      if (active) setRecommendationLoading(false);
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!hasActiveFilters(filters)) {
      setVisibleBooks(allBooks);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      try {
        const rows = await api(`/ebooks?${params}`);
        if (!cancelled) setVisibleBooks(rows);
      } catch {
        if (!cancelled) setVisibleBooks(filterLocalBooks(allBooks, filters, racks));
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters, allBooks, racks]);

  const filteredShelfIds = useMemo(
    () => new Set((shelfData.favorite_ids || []).map(String)),
    [shelfData.favorite_ids]
  );
  const hasFilters = hasActiveFilters(filters);
  const featured = allBooks.slice().sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
  const recentBooks = allBooks.slice().sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const popularBooks = allBooks.slice().sort((a, b) =>
    Number(b.popularity || 0) + Number(b.favorite_count || 0) * 2 + Number(b.review_count || 0)
    - Number(a.popularity || 0) - Number(a.favorite_count || 0) * 2 - Number(a.review_count || 0)
  );
  const trendingBooks = allBooks.slice().sort((a, b) => Number(b.trending_score || 0) - Number(a.trending_score || 0));
  const freeBooks = allBooks.filter(book => !book.is_premium && (book.is_free || Number(book.price) === 0));
  const premiumBooks = allBooks.filter(book => book.is_premium || Number(book.price) > 0);
  const myFavorites = allBooks.filter(book => filteredShelfIds.has(String(book.id)));
  const myRentals = (shelfData.rentals || []).filter(rental => rental.status === 'active' || rental.display_status === 'overdue')
    .map(rental => allBooks.find(book => String(book.id) === String(rental.ebook_id)))
    .filter(Boolean);
  const myProgress = (shelfData.progress || []).map(progress => ({
    ...allBooks.find(book => String(book.id) === String(progress.ebook_id)),
    reading_progress: progress,
  })).filter(book => book.id);

  function isFavorite(book) {
    return filteredShelfIds.has(String(book.id));
  }

  function isSaved(book) {
    return (shelfData.saved_ids || []).some(id => String(id) === String(book.id));
  }

  function selectRack(rack) {
    setFilters({ ...filters, rack: String(rack.id), shelf: '' });
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
  }

  function selectShelf(rack, shelf) {
    setFilters({ ...filters, rack: String(rack.id), shelf: String(shelf.id) });
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
  }

  function clearFilters() {
    setFilters({
      search: '', rack: '', shelf: '', category: '', level: '', class_level: '',
      course: '', semester: '', language: '', price: '',
    });
  }

  async function openBook(book) {
    setSelected(book);
    if (book.is_demo || !/^\d+$/.test(String(book.id))) return;
    try {
      const details = await api(`/ebooks/${book.id}`);
      setSelected(details);
    } catch (err) {
      setNotice(err.message);
    }
  }

  function openAuthor(authorId) {
    if (!/^\d+$/.test(String(authorId))) return;
    setSelected(null);
    setAuthorProfileId(authorId);
  }

  async function saveRecommendationPreferences(event) {
    event.preventDefault();
    setSavingPreferences(true);
    setRecommendationMessage('');
    try {
      const result = await api('/ebooks/recommendations/preferences', {
        method: 'PUT',
        body: JSON.stringify({ genres: recommendationPreferences }),
      });
      setRecommendationPreferences(result.preferences);
      const refreshed = await api('/ebooks/recommendations');
      setRecommendations(refreshed.books || []);
      setRecommendationMessage('Your reading interests are saved.');
    } catch (err) {
      setRecommendationMessage(err.message);
    } finally {
      setSavingPreferences(false);
    }
  }

  async function toggleFavorite(book) {
    if (!user) {
      setNotice('Sign in to save books to My Favorites.');
      setAuthOpen(true);
      return;
    }
    if (book.is_demo) {
      const saved = new Set(JSON.parse(localStorage.getItem('demo-favorites') || '[]').map(String));
      if (saved.has(String(book.id))) saved.delete(String(book.id));
      else saved.add(String(book.id));
      const ids = [...saved];
      localStorage.setItem('demo-favorites', JSON.stringify(ids));
      setShelfData({ ...shelfData, favorite_ids: ids });
      return;
    }
    try {
      if (isFavorite(book)) await api(`/library/me/favorites/${book.id}`, { method: 'DELETE' });
      else await api(`/library/me/favorites/${book.id}`, { method: 'POST' });
      await loadShelf();
      await loadCatalog();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function toggleSaved(book) {
    if (!user) {
      setNotice('Sign in to save books for later.');
      setAuthOpen(true);
      return;
    }
    if (book.is_demo) {
      const saved = new Set(JSON.parse(localStorage.getItem('demo-saved') || '[]').map(String));
      if (saved.has(String(book.id))) saved.delete(String(book.id));
      else saved.add(String(book.id));
      const ids = [...saved];
      localStorage.setItem('demo-saved', JSON.stringify(ids));
      setShelfData({ ...shelfData, saved_ids: ids });
      return;
    }
    try {
      if (isSaved(book)) await api(`/library/me/saved/${book.id}`, { method: 'DELETE' });
      else await api(`/library/me/saved/${book.id}`, { method: 'POST' });
      await loadShelf();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function borrowBook(book) {
    if (!user) {
      setNotice('Sign in to borrow this book.');
      setAuthOpen(true);
      return;
    }
    try {
      await api(`/library/me/borrowings/${book.id}`, { method: 'POST' });
      setNotice('Book borrowed for 30 days.');
      await loadShelf();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function returnBook(rentalId) {
    try {
      await api(`/library/me/borrowings/${rentalId}/return`, { method: 'POST' });
      setNotice('Book returned.');
      await loadShelf();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function saveProgress(book, progressPercent) {
    if (!user || book.is_demo || !/^\d+$/.test(String(book.id))) return;
    try {
      await api(`/library/me/progress/${book.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          current_page: progressPercent >= 100 ? 1 : 0,
          total_pages: null,
          progress_percent: progressPercent,
        }),
      });
      await loadShelf();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function openLocalPdf(book, download = false) {
    if (!user) {
      setNotice('Sign in to open this PDF.');
      setAuthOpen(true);
      return;
    }
    try {
      const response = await fetch(`${API}/library/books/${book.id}/file${download ? '?download=1' : ''}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Could not open this PDF');
      }
      const url = URL.createObjectURL(await response.blob());
      if (download) {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${book.title}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        const progress = shelfData.progress.find(item => String(item.ebook_id) === String(book.id));
        setReader({ type: 'pdf', url, title: book.title, book, userId: user.id, progress });
      }
    } catch (err) {
      setNotice(err.message);
    }
  }

  function startReading(book) {
    if (book.is_written_book && !book.is_demo) {
      api(`/writing/books/${book.id}/read`).then(result => {
        const progress = shelfData.progress.find(item => String(item.ebook_id) === String(book.id));
        setReader({ type: 'written', title: book.title, book, chapters: result.chapters, userId: user?.id, progress });
      }).catch(err => setNotice(err.message));
      return;
    }
    if (book.local_pdf_path && !book.is_demo) {
      openLocalPdf(book);
      return;
    }
    const readLink = (book.access_links || []).find(link => link.access_type === 'read');
    const url = readLink?.url || (/^https?:\/\//i.test(book.file_path || '') ? book.file_path : '');
    if (!url) {
      setNotice('No online reading link is available for this book.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    saveProgress(book, 5);
  }

  function openWritingStudio(book = null) {
    if (writingBookId !== null) {
      setNotice('Close the Writing Studio after your changes are saved before opening another book.');
      return;
    }
    setWritingBookId(book?.id || 'new');
    setDashboardOpen(false);
    setAdminOpen(false);
  }

  function openDashboard(tab = 'overview') {
    if (writingBookId !== null) {
      setNotice('Close the Writing Studio after your changes are saved before navigating away.');
      return;
    }
    setDashboardTab(tab);
    setDashboardOpen(true);
    setAdminOpen(false);
  }

  async function removeWrittenBook(book) {
    if (!window.confirm(`Delete "${book.title}" and all its chapters?`)) return;
    try {
      await api(`/writing/books/${book.id}`, { method: 'DELETE' });
      setNotice('Your book was deleted.');
      await loadWrittenBooks();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    setBusy(true);
    setAuthMessage('');
    try {
      if (authMode === 'register') {
        const data = await api('/auth/register', {
          method: 'POST',
          body: JSON.stringify(authForm),
        });
        setAuthMode('login');
        setAuthMessage(data.message);
      } else {
        const data = await api('/auth/login', {
          method: 'POST',
          body: JSON.stringify(authForm),
        });
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setUser(data.user);
        setAuthOpen(false);
        setAuthForm({ name: '', email: '', password: '', role: 'user' });
      }
    } catch (err) {
      setAuthMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    if (writingBookId !== null) {
      setNotice('Close the Writing Studio after your changes are saved before signing out.');
      return;
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setAdminOpen(false);
    setDashboardOpen(false);
    setDashboardTab('overview');
    setMembership(null);
    setWrittenBooks([]);
    setProfile(null);
    setWritingBookId(null);
  }

  async function publishEbook(event) {
    event.preventDefault();
    try {
      await api('/ebooks', {
        method: 'POST',
        body: JSON.stringify(authoredForm),
      });
      setAuthoredForm({ title: '', summary: '', price: '', file_path: '', category_id: '', shelf_id: '' });
      await loadCatalog();
      setNotice('Ebook published.');
    } catch (err) {
      setNotice(err.message);
    }
  }

  const activeRental = selected && shelfData.rentals.find(rental =>
    String(rental.ebook_id) === String(selected.id)
    && (rental.status === 'active' || rental.display_status === 'overdue')
  );
  const detailLinks = selected?.access_links || [];
  const isSelectedFree = selected && (selected.is_free || Number(selected.price) === 0);
  const filtersApplied = hasFilters;
  const sectionLimit = 8;

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" onClick={event => {
          if (writingBookId !== null) {
            event.preventDefault();
            setNotice('Close the Writing Studio after your changes are saved before returning to the library.');
            return;
          }
          clearFilters();
          setAdminOpen(false);
          setDashboardOpen(false);
        }}>
          <span className="brand-mark">KG</span>
          <span><strong>KitabGhar</strong><small>THE DIGITAL LIBRARY</small></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#racks">Browse Racks</a>
          <a href="#catalog">All Books</a>
          <a href="#authors">Authors</a>
          {user && <button onClick={() => openDashboard('books')}>My Bookshelf</button>}
          {user && <button className={dashboardOpen && dashboardTab === 'overview' ? 'nav-active' : ''} onClick={() => openDashboard('overview')}>Dashboard</button>}
          {user && <button className={dashboardOpen && dashboardTab === 'subscription' ? 'nav-active' : ''} onClick={() => openDashboard('subscription')}>Premium</button>}
          {user && <button onClick={() => openWritingStudio()}>Write</button>}
          {user?.role === 'admin' && <button className={adminOpen ? 'nav-active' : ''} onClick={() => {
            if (writingBookId !== null) setNotice('Close the Writing Studio after your changes are saved before opening Admin.');
            else setAdminOpen(!adminOpen);
          }}>Admin</button>}
        </nav>
        <div className="header-actions">
          <div className="top-profile">
            <span className="top-profile-avatar" aria-hidden="true">{initials(user?.name || 'Prashant Ranjan Singh')}</span>
            <span className="top-profile-copy">
              <strong>{user?.name || 'Prashant Ranjan Singh'}</strong>
              <small>{user ? 'YOUR READING SPACE' : 'KITABGHAR CREATOR'}</small>
            </span>
          </div>
          {user ? (
            <>
              <button className="button-quiet" onClick={logout}>Sign out</button>
            </>
          ) : (
            <button className="button-primary" onClick={() => { setAuthOpen(true); setAuthMode('login'); }}>Sign in</button>
          )}
        </div>
      </header>

      {notice && <div className="notice-banner" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

      {adminOpen && user?.role === 'admin' ? (
        <AdminDashboard api={api} books={allBooks} racks={racks} categories={categories} onRefresh={loadCatalog} />
      ) : writingBookId && user ? (
        <WritingStudio
          api={api}
          user={profile || user}
          categories={categories}
          bookId={writingBookId === 'new' ? null : writingBookId}
          onClose={() => { setWritingBookId(null); setDashboardOpen(true); loadWrittenBooks(); }}
          onSaved={loadWrittenBooks}
        />
      ) : dashboardOpen && user ? (
        <UserDashboard
          api={api}
          user={user}
          profile={profile}
          books={allBooks}
          shelfData={shelfData}
          writtenBooks={writtenBooks}
          membership={membership}
          onSubscriptionRefresh={loadMembership}
          onOpenBook={openBook}
          onToggleSaved={toggleSaved}
          onToggleFavorite={toggleFavorite}
          onWrite={openWritingStudio}
          onSignIn={() => { setAuthOpen(true); setAuthMode('login'); }}
          onLogout={logout}
          initialTab={dashboardTab}
        />
      ) : (
        <>
          <div className="library-workspace">
            <LibrarySidebar
              user={user}
              onDashboard={openDashboard}
              onPremium={() => user
                ? openDashboard('subscription')
                : document.getElementById('premium-books')?.scrollIntoView({ behavior: 'smooth' })}
              onWrite={() => openWritingStudio()}
              onSignIn={() => { setAuthOpen(true); setAuthMode('login'); }}
            />
            <div className="library-content">
          <main id="top">
            <section className="library-hero">
              <div className="hero-copy">
                <p className="eyebrow">Welcome back, {user?.name?.trim().split(/\s+/)[0] || 'Prashant'}!</p>
                <h1>Your next<br /><em>favourite feeling.</em></h1>
                <p>For curious minds, soft landings, and the “just one more chapter” nights. Find a book that feels like it found you.</p>
                <div className="hero-actions">
                  <a className="button-light" href="#racks">Find your next read <span>↓</span></a>
                  <span className="hero-stat"><strong>{allBooks.length}</strong> books in the catalog</span>
                </div>
                <span className="hero-signature">by Prashant</span>
              </div>
              <div className="hero-illustration" aria-hidden="true">
                <div className="hero-shelf-table" />
                <div className="hero-plant"><i /><i /><i /><i /><i /></div>
                <div className="hero-lamp"><span /></div>
                <div className="hero-book-open"><span>✦ &nbsp; read, learn, dream &nbsp; ✦</span></div>
                <div className="hero-book hero-book-one">KitabGhar <span>✦</span></div>
                <div className="hero-book hero-book-two">Stories worth staying up for</div>
                <div className="hero-mug"><span>KG</span></div>
                <span className="hero-reading-sticker">one more<br />chapter ✦</span>
              </div>
            </section>

            <section className="search-panel" aria-label="Search and filter books">
              <label className="search-input">
                <span aria-hidden="true">⌕</span>
                <input
                  value={filters.search}
                  onChange={event => setFilters({ ...filters, search: event.target.value })}
                  placeholder="Search title, author, subject, or course"
                  aria-label="Search books"
                />
              </label>
              <select value={filters.rack} onChange={event => setFilters({ ...filters, rack: event.target.value, shelf: '' })} aria-label="Filter by education level or rack">
                <option value="">All racks / levels</option>
                {racks.map(rack => <option key={rack.id} value={rack.id}>{rack.name}</option>)}
              </select>
              <select value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })} aria-label="Filter by subject">
                <option value="">All subjects</option>
                {categories.map(category => <option key={category.id} value={category.name}>{category.name}</option>)}
              </select>
              <select value={filters.level} onChange={event => setFilters({ ...filters, level: event.target.value })} aria-label="Filter by education level">
                <option value="">All education levels</option>
                {EDUCATION_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
              </select>
              <select value={filters.class_level} onChange={event => setFilters({ ...filters, class_level: event.target.value })} aria-label="Filter by class or year">
                <option value="">All classes / years</option>
                {[...Array(12)].map((_, index) => <option key={index} value={`Class ${index + 1}`}>Class {index + 1}</option>)}
                {['1st Year', '2nd Year', '3rd Year', '4th Year'].map(year => <option key={year} value={year}>{year}</option>)}
              </select>
              <select value={filters.course} onChange={event => setFilters({ ...filters, course: event.target.value })} aria-label="Filter by course or stream">
                <option value="">All courses / streams</option>
                {[...new Set(allBooks.map(book => book.course_name).filter(Boolean))].map(course => <option key={course} value={course}>{course}</option>)}
              </select>
              <select value={filters.semester} onChange={event => setFilters({ ...filters, semester: event.target.value })} aria-label="Filter by semester">
                <option value="">All semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map(semester => <option key={semester} value={semester}>Semester {semester}</option>)}
              </select>
              <select value={filters.language} onChange={event => setFilters({ ...filters, language: event.target.value })} aria-label="Filter by language">
                <option value="">All languages</option>
                {[...new Set(allBooks.map(book => book.language).filter(Boolean))].map(language => <option key={language} value={language}>{language}</option>)}
                {!allBooks.some(book => book.language === 'Hindi') && <option value="Hindi">Hindi</option>}
              </select>
              <select value={filters.price} onChange={event => setFilters({ ...filters, price: event.target.value })} aria-label="Filter by price">
                <option value="">Free and paid</option><option value="free">Free books</option><option value="paid">Premium books</option>
              </select>
              {filtersApplied && <button className="clear-filters" onClick={clearFilters}>Clear filters</button>}
            </section>

            {!filtersApplied && user && (
              <section className="personalized-section">
                <div className="section-title">
                  <div><p className="eyebrow">Picked for your reading journey</p><h2>Recommended for You</h2></div>
                  <span>Based on your saved books, favorites, reading progress, and interests</span>
                </div>
                {recommendationGenres.length > 0 && (
                  <form className="recommendation-preferences" onSubmit={saveRecommendationPreferences}>
                    <fieldset>
                      <legend>Your reading interests</legend>
                      <div className="recommendation-genre-list">
                        {recommendationGenres.map(genre => (
                          <label key={genre}>
                            <input
                              type="checkbox"
                              checked={recommendationPreferences.some(item => item.toLowerCase() === genre.toLowerCase())}
                              disabled={recommendationPreferences.length >= 20 && !recommendationPreferences.some(item => item.toLowerCase() === genre.toLowerCase())}
                              onChange={event => setRecommendationPreferences(event.target.checked
                                ? [...recommendationPreferences, genre]
                                : recommendationPreferences.filter(item => item.toLowerCase() !== genre.toLowerCase()))}
                            />
                            {genre}
                          </label>
                        ))}
                      </div>
                      <small>Choose up to 20 interests.</small>
                    </fieldset>
                    <button className="button-secondary" disabled={savingPreferences}>
                      {savingPreferences ? 'Saving…' : 'Save interests'}
                    </button>
                  </form>
                )}
                {recommendationMessage && <p className="form-message" role="status">{recommendationMessage}</p>}
                {recommendationLoading
                  ? <p className="dashboard-empty">Finding books for you…</p>
                  : recommendations.length
                    ? <BookRail title="A few books we think you’ll enjoy" books={recommendations} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                    : <p className="dashboard-empty">Save a book, add a favorite, or choose your interests to get tailored recommendations.</p>}
              </section>
            )}

            {user?.role === 'author' && (
              <section className="author-publish" id="publish-book">
                <h2>Publish an ebook</h2>
                <form onSubmit={publishEbook}>
                  <input required placeholder="Book title" value={authoredForm.title} onChange={event => setAuthoredForm({ ...authoredForm, title: event.target.value })} />
                  <input required type="url" placeholder="Read URL" value={authoredForm.file_path} onChange={event => setAuthoredForm({ ...authoredForm, file_path: event.target.value })} />
                  <select value={authoredForm.category_id} onChange={event => setAuthoredForm({ ...authoredForm, category_id: event.target.value })}>
                    <option value="">Subject</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                  <input type="number" min="0" step="0.01" placeholder="Price (0 is free)" value={authoredForm.price} onChange={event => setAuthoredForm({ ...authoredForm, price: event.target.value })} />
                  <button className="button-primary">Publish</button>
                  <textarea placeholder="Short description" value={authoredForm.summary} onChange={event => setAuthoredForm({ ...authoredForm, summary: event.target.value })} />
                </form>
              </section>
            )}

            {!filtersApplied && (
              <div className="catalog-sections">
                <BookRail title="Recently Added" description="Fresh arrivals on the shelves" books={recentBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                <BookRail title="Popular in the Library" description="Books readers are exploring" books={popularBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                <BookRail title="Trending Now" description="Getting attention this month" books={trendingBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                {!user && <BookRail title="Recommended Reads" description="A few good places to start" books={popularBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />}
                <BookRail title="Free E-Books" description="Open access reads and classics" books={freeBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                {premiumBooks.length > 0 && <BookRail id="premium-books" title="Premium Books" description="Books with a purchase or borrowing option" books={premiumBooks.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />}
              </div>
            )}

            {user && (
              <section className="my-bookshelf" id="my-bookshelf">
                <div className="section-title">
                  <div><p className="eyebrow">Your reading corner</p><h2>My Bookshelf</h2></div>
                  <span>Favorites, loans, and reading progress</span>
                </div>
                <BookRail title="My Favorites" books={myFavorites.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                <BookRail title="Currently Borrowed" books={myRentals.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                <BookRail title="Continue Reading" description="Pick up where you left off" books={myProgress.slice(0, sectionLimit)} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite} onSave={toggleSaved} isSaved={isSaved} />
                {!myFavorites.length && !myRentals.length && !myProgress.length && <p className="empty-shelf-message">Your bookshelf is empty. Save a favorite or borrow a book to get started.</p>}
              </section>
            )}

            <section className="rack-directory" id="racks">
              <div className="section-title">
                <div><p className="eyebrow">Browse the library</p><h2>Explore by rack</h2></div>
                <span>Organized like a familiar library, shelf by shelf</span>
              </div>
              {racks.map(rack => (
                <RackSection
                  key={rack.id}
                  rack={rack}
                  books={filtersApplied ? visibleBooks : allBooks}
                  onOpen={openBook}
                  onFavorite={toggleFavorite}
                  isFavorite={isFavorite}
                  onSave={toggleSaved}
                  isSaved={isSaved}
                  onSelectRack={selectRack}
                  onSelectShelf={selectShelf}
                />
              ))}
            </section>

            <section className="all-books" id="catalog">
              <div className="section-title">
                <div>
                  <p className="eyebrow">{filtersApplied ? 'Your filtered results' : 'The full collection'}</p>
                  <h2>{filtersApplied ? 'Search results' : 'All Books'}</h2>
                </div>
                <span>{visibleBooks.length} books</span>
              </div>
              {visibleBooks.length ? (
                <div className="book-grid">
                  {visibleBooks.map((book, index) => (
                    <BookCard key={book.id} book={book} index={index} onOpen={openBook} onFavorite={toggleFavorite} isFavorite={isFavorite(book)} onSave={toggleSaved} isSaved={isSaved} />
                  ))}
                </div>
              ) : (
                <div className="empty-results"><h3>No books found</h3><p>Try a different title, subject, or rack filter.</p></div>
              )}
            </section>
            <AuthorDirectory api={api} onOpenAuthor={openAuthor} />
          </main>
          <footer className="site-footer">
            <a className="brand footer-brand" href="#top"><span className="brand-mark">KG</span><span><strong>KitabGhar</strong><small>THE DIGITAL LIBRARY</small></span></a>
            <p>Good books belong on every shelf.</p>
            <span>Created by Prashant Ranjan Singh · © 2026 KitabGhar</span>
          </footer>
            </div>
          </div>
        </>
      )}

      {selected && (
        <div className="book-dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && setSelected(null)}>
          <section className="book-dialog" role="dialog" aria-modal="true" aria-labelledby="book-title">
            <button className="dialog-close" onClick={() => setSelected(null)} aria-label="Close book details">×</button>
            <div className="book-dialog-cover"><Cover book={selected} index={1} /></div>
            <div className="book-dialog-content">
              <p className="eyebrow">{selected.rack_name || 'KitabGhar collection'}{selected.shelf_name ? ` / ${selected.shelf_name}` : ''}</p>
              <h2 id="book-title">{selected.title}</h2>
              <p className="book-byline">by {selected.author_name || 'Unknown author'}</p>
              {selected.author_id && <button className="text-button author-profile-link" onClick={() => openAuthor(selected.author_id)}>View author profile</button>}
              <p className="book-description">{selected.summary || 'A thoughtfully selected book ready to explore.'}</p>
              <div className="detail-facts">
                <div><span>Subject</span><strong>{selected.category_name || 'General'}</strong></div>
                <div><span>Class / course</span><strong>{selected.class_level || selected.course_name || selected.education_level || 'Open reading'}</strong></div>
                <div><span>Semester</span><strong>{selected.semester ? `Semester ${selected.semester}` : '—'}</strong></div>
                <div><span>Language</span><strong>{selected.language || 'Not specified'}</strong></div>
                <div><span>Format</span><strong>{selected.format || 'External link'}</strong></div>
                <div><span>PDF availability</span><strong>{selected.local_pdf_path ? 'PDF available' : 'Check source links'}</strong></div>
                <div><span>Access</span><strong>{selected.is_premium ? 'Premium members' : isSelectedFree ? 'Free' : `$${Number(selected.price).toFixed(2)}`}</strong></div>
              </div>
              <div className="book-actions">
                {selected.is_written_book && <button className="button-primary" onClick={() => startReading(selected)}>Read online</button>}
                {selected.local_pdf_path && (
                  <>
                    <button className="button-primary" onClick={() => startReading(selected)}>Read online</button>
                    <button className="button-secondary" onClick={() => openLocalPdf(selected, true)}>Download PDF</button>
                  </>
                )}
                {!selected.local_pdf_path && detailLinks.filter(link => link.access_type === 'read').map(link => (
                  <a className="button-primary" key={link.id || link.label} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a>
                ))}
                {selected.is_rentable && (
                  activeRental
                    ? <button className="button-secondary" onClick={() => returnBook(activeRental.id)}>Return borrowed book</button>
                    : <button className="button-secondary" onClick={() => borrowBook(selected)}>Borrow for 30 days</button>
                )}
                {user && !selected.is_demo && (
                  <button className="button-quiet" onClick={() => saveProgress(selected, 100)}>Mark as finished</button>
                )}
                <button className="button-secondary" onClick={() => toggleSaved(selected)}>
                  {isSaved(selected) ? 'Remove from Save for Later' : 'Save for Later'}
                </button>
                <button className={`button-quiet${isFavorite(selected) ? ' is-favorite' : ''}`} onClick={() => toggleFavorite(selected)}>
                  {isFavorite(selected) ? '♥ Saved to favorites' : '♡ Add to favorites'}
                </button>
              </div>
              {detailLinks.filter(link => !['read'].includes(link.access_type)).length > 0 && (
                <div className="source-links">
                  <h3>Borrow, preview, or purchase</h3>
                  <div>{detailLinks.filter(link => link.access_type !== 'read').map(link => (
                    <a key={link.id || link.label} href={link.url} target="_blank" rel="noopener noreferrer">
                      {link.label}<span>↗</span>
                    </a>
                  ))}</div>
                </div>
              )}
              {activeRental && <p className="rental-note">Due {new Date(activeRental.due_at).toLocaleDateString()} · 30-day loan</p>}
              {!selected.is_demo && (
                <ReaderCommunity
                  api={api}
                  bookId={selected.id}
                  user={user}
                  onSignIn={() => { setAuthOpen(true); setAuthMode('login'); }}
                  onReviewUpdated={loadCatalog}
                />
              )}
            </div>
          </section>
        </div>
      )}

      {authorProfileId && (
        <AuthorProfileDialog
          api={api}
          authorId={authorProfileId}
          user={user}
          onClose={() => setAuthorProfileId(null)}
          onOpenBook={book => { setAuthorProfileId(null); openBook(book); }}
          onSignIn={() => { setAuthOpen(true); setAuthMode('login'); }}
        />
      )}

      {reader.type === 'pdf' && (
        <PDFReader
          reader={reader}
          api={api}
          onProgressSaved={loadShelf}
          onClose={() => { URL.revokeObjectURL(reader.url); setReader({ url: '', title: '' }); }}
        />
      )}
      {reader.type === 'written' && (
        <WrittenBookReader reader={reader} api={api} onProgressSaved={loadShelf} onClose={() => setReader({ url: '', title: '' })} />
      )}

      {authOpen && (
        <div className="book-dialog-backdrop auth-backdrop" onMouseDown={event => event.target === event.currentTarget && setAuthOpen(false)}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="dialog-close" onClick={() => setAuthOpen(false)} aria-label="Close sign-in">×</button>
            <p className="eyebrow">Welcome to KitabGhar</p>
            <h2 id="auth-title">{authMode === 'login' ? 'Return to your library.' : 'Create your account.'}</h2>
            <form onSubmit={submitAuth}>
              {authMode === 'register' && <>
                <label>Your name<input required value={authForm.name} onChange={event => setAuthForm({ ...authForm, name: event.target.value })} /></label>
                <label>Account type<select value={authForm.role} onChange={event => setAuthForm({ ...authForm, role: event.target.value })}><option value="user">Reader</option><option value="author">Author</option></select></label>
              </>}
              <label>Email<input type="email" required value={authForm.email} onChange={event => setAuthForm({ ...authForm, email: event.target.value })} /></label>
              <label>Password<input type="password" required value={authForm.password} onChange={event => setAuthForm({ ...authForm, password: event.target.value })} /></label>
              {authMessage && <p className="form-message" role="status">{authMessage}</p>}
              <button className="button-primary" disabled={busy}>{busy ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'}</button>
            </form>
            <button className="text-button auth-switch" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthMessage(''); }}>
              {authMode === 'login' ? 'New to the library? Create an account' : 'Already have an account? Sign in'}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
