import { useEffect, useState } from 'react';

const emptyBook = {
  title: '', author_name: '', summary: '', price: '0', rack_id: '', shelf_id: '',
  category_id: '', language: 'English', format: 'PDF', education_level: '',
  class_level: '', course_name: '', semester: '', available_copies: '1',
  is_free: true, is_premium: false, is_rentable: false, read_url: '', borrow_url: '', purchase_url: '',
};

export default function AdminDashboard({ api, books, racks, categories, onRefresh }) {
  const [tab, setTab] = useState('books');
  const [structure, setStructure] = useState({ racks: [], shelves: [], categories: [] });
  const [users, setUsers] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [form, setForm] = useState(emptyBook);
  const [coverFile, setCoverFile] = useState(null);
  const [pdfFile, setPdfFile] = useState(null);
  const [editingBook, setEditingBook] = useState(null);
  const [rackDrafts, setRackDrafts] = useState({});
  const [shelfDrafts, setShelfDrafts] = useState({});
  const [categoryDrafts, setCategoryDrafts] = useState({});
  const [newRack, setNewRack] = useState({ name: '', description: '' });
  const [newShelf, setNewShelf] = useState({ rack_id: '', name: '' });
  const [newCategory, setNewCategory] = useState('');
  const [message, setMessage] = useState('');
  const [platform, setPlatform] = useState(null);
  const [authors, setAuthors] = useState([]);
  const [pendingBooks, setPendingBooks] = useState([]);
  const [reports, setReports] = useState([]);
  const [communityReports, setCommunityReports] = useState([]);
  const [planDrafts, setPlanDrafts] = useState({ monthly: '', annual: '' });
  const [settingsDraft, setSettingsDraft] = useState({});
  const [coverDrafts, setCoverDrafts] = useState({});
  const [reviewPreview, setReviewPreview] = useState(null);

  async function loadAdminData() {
    try {
      const [nextStructure, nextUsers, nextRentals] = await Promise.all([
        api('/library/admin/structure'),
        api('/library/admin/users'),
        api('/library/admin/borrowings'),
      ]);
      setStructure(nextStructure);
      setUsers(nextUsers);
      setRentals(nextRentals);
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function loadPlatformData() {
    try {
      const [nextPlatform, nextAuthors, nextPending, nextReports, nextCommunityReports] = await Promise.all([
        api('/subscriptions/admin/overview'),
        api('/writing/admin/authors'),
        api('/writing/admin/review'),
        api('/writing/admin/reports'),
        api('/community/admin/reports'),
      ]);
      setPlatform(nextPlatform);
      setAuthors(nextAuthors);
      setPendingBooks(nextPending);
      setReports(nextReports);
      setCommunityReports(nextCommunityReports);
      setPlanDrafts({
        monthly: nextPlatform.plans.find(plan => plan.plan_code === 'monthly')?.price ?? '',
        annual: nextPlatform.plans.find(plan => plan.plan_code === 'annual')?.price ?? '',
      });
      setSettingsDraft({
        trial_enabled: nextPlatform.settings.trial_enabled === '1',
        trial_days: nextPlatform.settings.trial_days || '30',
        trial_eligibility_days: nextPlatform.settings.trial_eligibility_days || '30',
        free_writing_book_limit: nextPlatform.settings.free_writing_book_limit || '5',
        free_writing_chapter_limit: nextPlatform.settings.free_writing_chapter_limit || '20',
      });
    } catch (err) {
      setMessage(err.message);
    }
  }

  useEffect(() => {
    loadAdminData();
    loadPlatformData();
  }, []);

  function editBook(book) {
    const links = book.access_links || [];
    const firstLink = type => links.find(link => link.access_type === type)?.url || '';
    setEditingBook(book);
    setForm({
      ...emptyBook,
      title: book.title || '',
      author_name: book.author_name || '',
      summary: book.summary || '',
      price: String(book.price ?? 0),
      rack_id: String(book.rack_id || ''),
      shelf_id: String(book.shelf_id || ''),
      category_id: String(book.category_id || ''),
      language: book.language || 'English',
      format: book.format || 'PDF',
      education_level: book.education_level || '',
      class_level: book.class_level || '',
      course_name: book.course_name || '',
      semester: book.semester ? String(book.semester) : '',
      available_copies: String(book.available_copies || 1),
      is_free: Boolean(book.is_free),
      is_premium: Boolean(book.is_premium),
      is_rentable: Boolean(book.is_rentable),
      read_url: firstLink('read') || (/^https?:\/\//i.test(book.file_path || '') ? book.file_path : ''),
      borrow_url: firstLink('borrow'),
      purchase_url: firstLink('purchase'),
    });
    setCoverFile(null);
    setPdfFile(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveBook(event) {
    event.preventDefault();
    setMessage('');
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, String(value)));
    if (coverFile) body.append('cover', coverFile);
    if (pdfFile) body.append('pdf', pdfFile);
    try {
      const result = await api(
        editingBook ? `/library/admin/books/${editingBook.id}` : '/library/admin/books',
        { method: editingBook ? 'PUT' : 'POST', body }
      );
      setForm(emptyBook);
      setEditingBook(null);
      setCoverFile(null);
      setPdfFile(null);
      setMessage(result.cover_extraction?.message || (editingBook ? 'Book updated.' : 'Book added.'));
      await onRefresh();
      await loadAdminData();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function deleteBook(book) {
    if (!window.confirm(`Remove "${book.title}" from the library?`)) return;
    try {
      await api(`/library/admin/books/${book.id}`, { method: 'DELETE' });
      setMessage('Book removed.');
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function createStructureItem(path, data, reset) {
    try {
      await api(path, { method: 'POST', body: JSON.stringify(data) });
      reset();
      await loadAdminData();
      await onRefresh();
      setMessage('Library structure updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function updateStructureItem(path, data) {
    try {
      await api(path, { method: 'PUT', body: JSON.stringify(data) });
      await loadAdminData();
      await onRefresh();
      setMessage('Library structure updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function deleteStructureItem(path, label) {
    if (!window.confirm(`Delete ${label}? Books assigned to its shelf will become unassigned.`)) return;
    try {
      await api(path, { method: 'DELETE' });
      await loadAdminData();
      await onRefresh();
      setMessage(`${label} deleted.`);
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function changeRole(userId, role) {
    try {
      await api(`/library/admin/users/${userId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      await loadAdminData();
      setMessage('User role updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function updateRental(rental, values) {
    try {
      await api(`/library/admin/borrowings/${rental.id}`, {
        method: 'PUT',
        body: JSON.stringify(values),
      });
      await loadAdminData();
      setMessage('Borrowing updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function updatePlan(planCode) {
    try {
      await api(`/subscriptions/admin/plans/${planCode}`, {
        method: 'PUT',
        body: JSON.stringify({ price: planDrafts[planCode], enabled: true }),
      });
      await loadPlatformData();
      setMessage('Subscription price saved.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function savePlatformSettings(event) {
    event.preventDefault();
    try {
      await api('/subscriptions/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settingsDraft,
          trial_enabled: settingsDraft.trial_enabled ? 1 : 0,
          trial_days: Number(settingsDraft.trial_days),
          trial_eligibility_days: Number(settingsDraft.trial_eligibility_days),
          free_writing_book_limit: Number(settingsDraft.free_writing_book_limit),
          free_writing_chapter_limit: Number(settingsDraft.free_writing_chapter_limit),
        }),
      });
      await loadPlatformData();
      setMessage('Trial and writing limits saved.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function extractCover(book) {
    const options = coverDrafts[book.id] || { page_number: '1', replace_manual: false };
    try {
      const result = await api(`/library/admin/books/${book.id}/extract-cover`, {
        method: 'POST',
        body: JSON.stringify({
          page_number: Number(options.page_number),
          replace_manual: options.replace_manual,
        }),
      });
      setMessage(result.message);
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function showReviewPreview(book) {
    try {
      setReviewPreview(await api(`/writing/admin/books/${book.id}/preview`));
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function moderateBook(book, status) {
    try {
      await api(`/writing/admin/books/${book.id}/review`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await loadPlatformData();
      await onRefresh();
      setReviewPreview(null);
      setMessage(status === 'approved' ? 'Book approved.' : 'Book rejected.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function updateReport(report, status) {
    const adminNote = window.prompt('Optional note for the report record:', report.admin_note || '');
    if (adminNote === null) return;
    try {
      await api(`/writing/admin/reports/${report.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, admin_note: adminNote }),
      });
      await loadPlatformData();
      setMessage('Report updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function updateCommunityReport(report, status, hideContent = false) {
    const adminNote = window.prompt('Optional note for the moderation record:', report.admin_note || '');
    if (adminNote === null) return;
    try {
      await api(`/community/admin/reports/${report.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, hide_content: hideContent, admin_note: adminNote }),
      });
      await loadPlatformData();
      setMessage(hideContent ? 'Reported content hidden and report resolved.' : 'Community report updated.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  const availableShelves = structure.shelves.filter(shelf => String(shelf.rack_id) === form.rack_id);
  const tabs = [
    ['books', 'Books'],
    ['structure', 'Racks & categories'],
    ['users', 'Users'],
    ['rentals', 'Borrowings'],
    ['premium', 'Premium & trials'],
    ['review', 'Book review'],
    ['authors', 'Authors'],
    ['reports', 'Reports'],
    ['community', 'Community moderation'],
  ];

  return (
    <main className="admin-page">
      <div className="admin-heading">
        <div>
          <p className="eyebrow">Library administration</p>
          <h1>Manage KitabGhar</h1>
          <p>Organize shelves, manage access, and keep the library current.</p>
        </div>
      </div>
      <nav className="admin-tabs" aria-label="Admin sections">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {message && <p className="admin-message" role="status">{message}</p>}

      {tab === 'books' && (
        <div className="admin-layout">
          <section className="admin-panel">
            <div className="panel-heading">
              <div>
                <h2>{editingBook ? 'Edit book' : 'Add a book'}</h2>
                <p>Upload a cover and PDF or link an external reading source.</p>
              </div>
              {editingBook && <button className="text-button" onClick={() => { setEditingBook(null); setForm(emptyBook); }}>Cancel edit</button>}
            </div>
            <form className="admin-book-form" onSubmit={saveBook}>
              <label>Book title<input required value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
              <label>Author<input required value={form.author_name} onChange={event => setForm({ ...form, author_name: event.target.value })} /></label>
              <label className="wide-field">Description<textarea rows="3" value={form.summary} onChange={event => setForm({ ...form, summary: event.target.value })} /></label>
              <label>Rack<select value={form.rack_id} onChange={event => setForm({ ...form, rack_id: event.target.value, shelf_id: '' })}>
                <option value="">Choose rack</option>
                {structure.racks.map(rack => <option key={rack.id} value={rack.id}>{rack.name}</option>)}
              </select></label>
              <label>Shelf<select value={form.shelf_id} onChange={event => setForm({ ...form, shelf_id: event.target.value })}>
                <option value="">Unassigned</option>
                {availableShelves.map(shelf => <option key={shelf.id} value={shelf.id}>{shelf.name}</option>)}
              </select></label>
              <label>Subject / category<select value={form.category_id} onChange={event => setForm({ ...form, category_id: event.target.value })}>
                <option value="">Choose subject</option>
                {structure.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select></label>
              <label>Education level<input value={form.education_level} placeholder="e.g. Secondary Education" onChange={event => setForm({ ...form, education_level: event.target.value })} /></label>
              <label>Class / year<input value={form.class_level} placeholder="e.g. Class 10 or 2nd Year" onChange={event => setForm({ ...form, class_level: event.target.value })} /></label>
              <label>Course / stream<input value={form.course_name} placeholder="e.g. Computer Science or PCM" onChange={event => setForm({ ...form, course_name: event.target.value })} /></label>
              <label>Semester<input type="number" min="1" max="8" value={form.semester} onChange={event => setForm({ ...form, semester: event.target.value })} /></label>
              <label>Language<input value={form.language} onChange={event => setForm({ ...form, language: event.target.value })} /></label>
              <label>Format<input value={form.format} placeholder="PDF, EPUB, or link" onChange={event => setForm({ ...form, format: event.target.value })} /></label>
              <label>Price<input type="number" min="0" step="0.01" value={form.price} onChange={event => setForm({ ...form, price: event.target.value, is_free: Number(event.target.value) === 0 })} /></label>
              <label>Available copies<input type="number" min="1" step="1" value={form.available_copies} onChange={event => setForm({ ...form, available_copies: event.target.value })} /></label>
              <label className="wide-field">Read URL<input type="url" value={form.read_url} placeholder="https://…" onChange={event => setForm({ ...form, read_url: event.target.value })} /></label>
              <label>Borrow URL<input type="url" value={form.borrow_url} placeholder="Optional library link" onChange={event => setForm({ ...form, borrow_url: event.target.value })} /></label>
              <label>Purchase URL<input type="url" value={form.purchase_url} placeholder="Optional store link" onChange={event => setForm({ ...form, purchase_url: event.target.value })} /></label>
              <label>Cover image<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={event => setCoverFile(event.target.files?.[0] || null)} /></label>
              <label>PDF file<input type="file" accept=".pdf,application/pdf" onChange={event => setPdfFile(event.target.files?.[0] || null)} /></label>
              <label className="check-label"><input type="checkbox" checked={form.is_free} onChange={event => setForm({ ...form, is_free: event.target.checked })} /> Free book</label>
              <label className="check-label"><input type="checkbox" checked={form.is_rentable} onChange={event => setForm({ ...form, is_rentable: event.target.checked })} /> Allow 30-day borrowing</label>
              <label className="check-label"><input type="checkbox" checked={form.is_premium} onChange={event => setForm({ ...form, is_premium: event.target.checked })} /> Premium members only</label>
              <div className="wide-field form-actions">
                <button className="primary-btn" type="submit">{editingBook ? 'Save book' : 'Add to library'}</button>
              </div>
            </form>
          </section>
          <section className="admin-panel">
            <div className="panel-heading"><div><h2>Library books</h2><p>{books.length} catalog entries</p></div></div>
            <div className="admin-book-list">
              {books.map(book => (
                <div className="admin-book-row" key={book.id}>
                  <div className="admin-book-row-main">
                    <strong>{book.title}</strong><span>{book.author_name} · {book.rack_name || 'Unassigned'}{book.is_premium ? ' · Premium' : ''}</span>
                    {book.local_pdf_path && (
                      <div className="cover-extraction-controls">
                        <label>PDF cover page
                          <input
                            type="number" min="1" max={book.cover_page_count || undefined}
                            value={coverDrafts[book.id]?.page_number ?? book.cover_page ?? 1}
                            onChange={event => setCoverDrafts({
                              ...coverDrafts,
                              [book.id]: { ...(coverDrafts[book.id] || {}), page_number: event.target.value },
                            })}
                          />
                        </label>
                        {book.cover_source === 'manual' && (
                          <label><input
                            type="checkbox"
                            checked={coverDrafts[book.id]?.replace_manual || false}
                            onChange={event => setCoverDrafts({
                              ...coverDrafts,
                              [book.id]: { ...(coverDrafts[book.id] || {}), replace_manual: event.target.checked },
                            })}
                          /> Replace approved cover</label>
                        )}
                        <button className="text-button" onClick={() => extractCover(book)}>Extract cover</button>
                        <small>{book.cover_extraction_status === 'processed'
                          ? `Cover from PDF page ${book.cover_page || 1}`
                          : book.cover_extraction_status === 'needs_selection'
                            ? 'Choose a different PDF page'
                            : book.cover_extraction_status === 'failed'
                              ? 'Extraction failed — upload a cover or select a page'
                              : 'Cover extraction available'}</small>
                      </div>
                    )}
                  </div>
                  <div className="row-actions">
                    <button className="text-button" onClick={() => editBook(book)}>Edit</button>
                    <button className="danger-button" onClick={() => deleteBook(book)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'structure' && (
        <div className="admin-layout structure-layout">
          <section className="admin-panel">
            <h2>Add rack, shelf, or category</h2>
            <form className="structure-create" onSubmit={event => { event.preventDefault(); createStructureItem('/library/admin/racks', newRack, () => setNewRack({ name: '', description: '' })); }}>
              <h3>New rack</h3>
              <label>Name<input required value={newRack.name} onChange={event => setNewRack({ ...newRack, name: event.target.value })} /></label>
              <label>Description<input value={newRack.description} onChange={event => setNewRack({ ...newRack, description: event.target.value })} /></label>
              <button className="primary-btn">Add rack</button>
            </form>
            <form className="structure-create" onSubmit={event => { event.preventDefault(); createStructureItem('/library/admin/shelves', newShelf, () => setNewShelf({ rack_id: '', name: '' })); }}>
              <h3>New shelf</h3>
              <label>Rack<select required value={newShelf.rack_id} onChange={event => setNewShelf({ ...newShelf, rack_id: event.target.value })}>
                <option value="">Choose rack</option>{structure.racks.map(rack => <option key={rack.id} value={rack.id}>{rack.name}</option>)}
              </select></label>
              <label>Shelf name<input required value={newShelf.name} onChange={event => setNewShelf({ ...newShelf, name: event.target.value })} /></label>
              <button className="primary-btn">Add shelf</button>
            </form>
            <form className="structure-create" onSubmit={event => { event.preventDefault(); createStructureItem('/library/admin/categories', { name: newCategory }, () => setNewCategory('')); }}>
              <h3>New subject / category</h3>
              <label>Name<input required value={newCategory} onChange={event => setNewCategory(event.target.value)} /></label>
              <button className="primary-btn">Add category</button>
            </form>
          </section>
          <section className="admin-panel">
            <h2>Existing racks and shelves</h2>
            {structure.racks.map(rack => (
              <div className="structure-group" key={rack.id}>
                <div className="structure-row">
                  <input value={rackDrafts[rack.id] ?? rack.name} onChange={event => setRackDrafts({ ...rackDrafts, [rack.id]: event.target.value })} aria-label={`Rack name: ${rack.name}`} />
                  <button className="text-button" onClick={() => updateStructureItem(`/library/admin/racks/${rack.id}`, { name: rackDrafts[rack.id] ?? rack.name, description: rack.description, sort_order: rack.sort_order })}>Save</button>
                  <button className="danger-button" onClick={() => deleteStructureItem(`/library/admin/racks/${rack.id}`, rack.name)}>Delete</button>
                </div>
                {structure.shelves.filter(shelf => shelf.rack_id === rack.id).map(shelf => (
                  <div className="structure-row nested" key={shelf.id}>
                    <input value={shelfDrafts[shelf.id] ?? shelf.name} onChange={event => setShelfDrafts({ ...shelfDrafts, [shelf.id]: event.target.value })} aria-label={`Shelf name: ${shelf.name}`} />
                    <button className="text-button" onClick={() => updateStructureItem(`/library/admin/shelves/${shelf.id}`, { rack_id: rack.id, name: shelfDrafts[shelf.id] ?? shelf.name, sort_order: shelf.sort_order })}>Save</button>
                    <button className="danger-button" onClick={() => deleteStructureItem(`/library/admin/shelves/${shelf.id}`, shelf.name)}>Delete</button>
                  </div>
                ))}
              </div>
            ))}
            <h2 className="category-admin-title">Categories</h2>
            <div className="admin-book-list">
              {structure.categories.map(category => (
                <div className="structure-row" key={category.id}>
                  <input value={categoryDrafts[category.id] ?? category.name} onChange={event => setCategoryDrafts({ ...categoryDrafts, [category.id]: event.target.value })} aria-label={`Category name: ${category.name}`} />
                  <button className="text-button" onClick={() => updateStructureItem(`/library/admin/categories/${category.id}`, { name: categoryDrafts[category.id] ?? category.name })}>Save</button>
                  <button className="danger-button" onClick={() => deleteStructureItem(`/library/admin/categories/${category.id}`, category.name)}>Delete</button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'users' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>User accounts</h2><p>Promote trusted accounts to authors or administrators.</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
            <tbody>{users.map(account => (
              <tr key={account.id}><td>{account.name}</td><td>{account.email}</td><td>
                <select value={account.role} onChange={event => changeRole(account.id, event.target.value)}>
                  <option value="user">Reader</option><option value="author">Author</option><option value="admin">Admin</option>
                </select>
              </td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {tab === 'rentals' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>Borrowing desk</h2><p>Review due dates, extend a loan, or record a return.</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Reader</th><th>Book</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{rentals.map(rental => (
              <tr key={rental.id}>
                <td>{rental.user_name}<small>{rental.email}</small></td>
                <td>{rental.title}</td>
                <td>{new Date(rental.due_at).toLocaleDateString()}</td>
                <td><span className={`status-pill status-${rental.display_status}`}>{rental.display_status}</span></td>
                <td className="row-actions">
                  {rental.status === 'active' && <>
                    <button className="text-button" onClick={() => updateRental(rental, { status: 'returned' })}>Record return</button>
                    <button className="text-button" onClick={() => updateRental(rental, { due_at: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 19).replace('T', ' ') })}>Extend 30 days</button>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {tab === 'premium' && platform && (
        <div className="subscription-admin">
          <section className="admin-panel">
            <div className="panel-heading"><div><h2>Premium plan pricing</h2><p>Prices are unset until you configure them. Checkout needs Razorpay keys in the server environment.</p></div></div>
            <div className="plan-admin-grid">
              {platform.plans.filter(plan => plan.plan_code !== 'free').map(plan => (
                <div className="plan-admin-card" key={plan.plan_code}>
                  <h3>{plan.name}</h3>
                  <p>{plan.duration_days} days · {plan.currency}</p>
                  <label>Price in INR
                    <input
                      type="number" min="1" step="0.01" placeholder="Not configured"
                      value={planDrafts[plan.plan_code]}
                      onChange={event => setPlanDrafts({ ...planDrafts, [plan.plan_code]: event.target.value })}
                    />
                  </label>
                  <button className="primary-btn" onClick={() => updatePlan(plan.plan_code)}>Save price</button>
                </div>
              ))}
            </div>
          </section>
          <section className="admin-panel">
            <div className="panel-heading"><div><h2>Trial and free-plan limits</h2><p>No recurring charges are enabled; users make each payment explicitly.</p></div></div>
            <form className="settings-form" onSubmit={savePlatformSettings}>
              <label className="check-label"><input type="checkbox" checked={settingsDraft.trial_enabled || false} onChange={event => setSettingsDraft({ ...settingsDraft, trial_enabled: event.target.checked })} /> Enable free trial</label>
              <label>Trial duration (days)<input type="number" min="1" max="90" value={settingsDraft.trial_days || ''} onChange={event => setSettingsDraft({ ...settingsDraft, trial_days: event.target.value })} /></label>
              <label>Account age eligibility window (days)<input type="number" min="1" max="365" value={settingsDraft.trial_eligibility_days || ''} onChange={event => setSettingsDraft({ ...settingsDraft, trial_eligibility_days: event.target.value })} /></label>
              <label>Free-plan written books<input type="number" min="1" max="100" value={settingsDraft.free_writing_book_limit || ''} onChange={event => setSettingsDraft({ ...settingsDraft, free_writing_book_limit: event.target.value })} /></label>
              <label>Free-plan chapters per book<input type="number" min="1" max="500" value={settingsDraft.free_writing_chapter_limit || ''} onChange={event => setSettingsDraft({ ...settingsDraft, free_writing_chapter_limit: event.target.value })} /></label>
              <button className="primary-btn">Save settings</button>
            </form>
          </section>
          <section className="admin-panel">
            <div className="panel-heading"><div><h2>Payment history</h2><p>Recent Razorpay orders and their verification status.</p></div></div>
            <div className="admin-table-wrap"><table className="admin-table">
              <thead><tr><th>User</th><th>Plan</th><th>Amount</th><th>Order / payment</th><th>Status</th><th>Created</th></tr></thead>
              <tbody>{platform.payments.map(payment => (
                <tr key={payment.id}>
                  <td>{payment.user_name}<small>{payment.email}</small></td>
                  <td>{payment.plan_code}</td>
                  <td>{payment.currency} {Number(payment.amount).toFixed(2)}</td>
                  <td>{payment.provider_order_id}<small>{payment.provider_payment_id || 'Payment pending'}</small></td>
                  <td><span className={`status-pill status-${payment.status}`}>{payment.status}</span></td>
                  <td>{new Date(payment.created_at).toLocaleDateString()}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </section>
          <section className="admin-panel">
            <div className="panel-heading"><div><h2>Subscription and trial status</h2><p>Active and historical account access.</p></div></div>
            <div className="admin-table-wrap"><table className="admin-table">
              <thead><tr><th>User</th><th>Type</th><th>Status</th><th>Started</th><th>Expires</th></tr></thead>
              <tbody>
                {platform.subscriptions.map(item => (
                  <tr key={`sub-${item.id}`}><td>{item.user_name}<small>{item.email}</small></td><td>{item.plan_code}</td><td>{item.status}</td><td>{new Date(item.started_at).toLocaleDateString()}</td><td>{new Date(item.ends_at).toLocaleDateString()}</td></tr>
                ))}
                {platform.trials.map(item => (
                  <tr key={`trial-${item.id}`}><td>{item.user_name}<small>{item.email}</small></td><td>Free trial</td><td>{item.status}</td><td>{new Date(item.started_at).toLocaleDateString()}</td><td>{new Date(item.expires_at).toLocaleDateString()}</td></tr>
                ))}
              </tbody>
            </table></div>
          </section>
        </div>
      )}
      {tab === 'review' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>Books awaiting moderation</h2><p>Public submissions are hidden until approved.</p></div></div>
          <div className="admin-book-list">
            {pendingBooks.map(book => (
              <div className="admin-book-row" key={book.id}>
                <div><strong>{book.title}</strong><span>{book.author_name} · {book.category_name || book.genre || 'Uncategorized'} · {book.chapter_count} chapters · {book.word_count} words</span></div>
                <div className="row-actions">
                  <button className="text-button" onClick={() => showReviewPreview(book)}>Preview</button>
                  <button className="text-button" onClick={() => moderateBook(book, 'approved')}>Approve</button>
                  <button className="danger-button" onClick={() => moderateBook(book, 'rejected')}>Reject</button>
                </div>
              </div>
            ))}
            {!pendingBooks.length && <p>No books are awaiting review.</p>}
          </div>
        </section>
      )}
      {tab === 'authors' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>KitabGhar authors</h2><p>Registered authors and reader-created book totals.</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Author</th><th>Email</th><th>Written books</th><th>Published</th></tr></thead>
            <tbody>{authors.map(author => (
              <tr key={author.id}><td>{author.name}</td><td>{author.email}</td><td>{author.written_books}</td><td>{author.published_books || 0}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {tab === 'reports' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>User reports</h2><p>Review reports submitted on published books.</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Book / reporter</th><th>Reason</th><th>Details</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{reports.map(report => (
              <tr key={report.id}>
                <td>{report.title}<small>{report.user_name} · {report.email}</small></td>
                <td>{report.reason}</td><td>{report.details || '—'}</td>
                <td><span className={`status-pill status-${report.status}`}>{report.status}</span></td>
                <td className="row-actions">
                  {report.status === 'pending' && <>
                    <button className="text-button" onClick={() => updateReport(report, 'reviewed')}>Mark reviewed</button>
                    <button className="danger-button" onClick={() => updateReport(report, 'dismissed')}>Dismiss</button>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {tab === 'community' && (
        <section className="admin-panel">
          <div className="panel-heading"><div><h2>Community moderation</h2><p>Review reader reports and hide inappropriate reviews, discussions, or comments.</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table">
            <thead><tr><th>Book / reporter</th><th>Reported content</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{communityReports.map(report => (
              <tr key={report.id}>
                <td>{report.book_title}<small>{report.reporter_name} · {new Date(report.created_at).toLocaleDateString()}</small></td>
                <td><strong>{report.target_type}</strong>{report.content_author && <small>by {report.content_author}</small>}<p>{report.content_body || 'Content no longer available.'}</p></td>
                <td>{report.reason}<small>{report.details || 'No additional details'}</small></td>
                <td><span className={`status-pill status-${report.status}`}>{report.status}</span></td>
                <td className="row-actions">
                  {report.status === 'pending' && <>
                    <button className="danger-button" onClick={() => updateCommunityReport(report, 'resolved', true)}>Hide & resolve</button>
                    <button className="text-button" onClick={() => updateCommunityReport(report, 'dismissed')}>Dismiss</button>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
          {!communityReports.length && <p className="dashboard-empty">No community reports have been submitted.</p>}
        </section>
      )}
      {reviewPreview && (
        <div className="book-dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && setReviewPreview(null)}>
          <section className="review-preview-dialog" role="dialog" aria-modal="true" aria-label={`Review ${reviewPreview.book.title}`}>
            <button className="dialog-close" onClick={() => setReviewPreview(null)} aria-label="Close preview">×</button>
            <p className="eyebrow">Submitted by {reviewPreview.book.author_name}</p>
            <h2>{reviewPreview.book.title}</h2>
            {reviewPreview.book.subtitle && <h3>{reviewPreview.book.subtitle}</h3>}
            <p>{reviewPreview.book.summary}</p>
            {reviewPreview.chapters.map(chapter => (
              <article className="preview-chapter" key={chapter.id}>
                <h3>{chapter.chapter_number}. {chapter.title}</h3>
                <div dangerouslySetInnerHTML={{ __html: chapter.content_html }} />
              </article>
            ))}
            <div className="review-preview-actions">
              <button className="primary-btn" onClick={() => moderateBook(reviewPreview.book, 'approved')}>Approve & publish</button>
              <button className="danger-button" onClick={() => moderateBook(reviewPreview.book, 'rejected')}>Reject submission</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
