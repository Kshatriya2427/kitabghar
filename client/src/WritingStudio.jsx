import { useEffect, useRef, useState } from 'react';
import { SERVER_ORIGIN } from './apiConfig.js';
const emptyDetails = { title: '', subtitle: '', description: '', author_name: '', category_id: '', genre: '', language: 'English' };

export default function WritingStudio({ api, user, categories, bookId, onClose, onSaved }) {
  const [details, setDetails] = useState(() => ({ ...emptyDetails, author_name: user.name || '' }));
  const [book, setBook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [chapterId, setChapterId] = useState(null);
  const [chapterTitle, setChapterTitle] = useState('Chapter 1');
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState('private');
  const [busy, setBusy] = useState(false);
  const [loadingBook, setLoadingBook] = useState(Boolean(bookId));
  const [saveStatus, setSaveStatus] = useState('All changes saved');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  const editorRef = useRef(null);
  const contentRef = useRef(content);
  const detailsRef = useRef(details);
  const saveChapterRef = useRef(null);

  useEffect(() => { contentRef.current = content; }, [content]);
  useEffect(() => { detailsRef.current = details; }, [details]);

  async function loadBook(id) {
    const result = await api(`/writing/books/${id}/preview`);
    const currentDetails = {
      title: result.book.title || '',
      subtitle: result.book.subtitle || '',
      description: result.book.summary || '',
      author_name: result.book.author_name || user.name,
      category_id: result.book.category_id ? String(result.book.category_id) : '',
      genre: result.book.genre || '',
      language: result.book.language || 'English',
    };
    setBook(result.book);
    setDetails(currentDetails);
    setVisibility(result.book.visibility || 'private');
    setChapters(result.chapters || []);
    const firstChapter = result.chapters?.[0];
    if (firstChapter) {
      setChapterId(firstChapter.id);
      setChapterTitle(firstChapter.title);
      setContent(firstChapter.content_html || '');
    }
    setSaveStatus('All changes saved');
  }

  useEffect(() => {
    if (!bookId) return;
    setLoadingBook(true);
    loadBook(bookId).catch(err => setMessage(err.message)).finally(() => setLoadingBook(false));
  }, [bookId]);

  useEffect(() => {
    if (!book?.id || !details.title.trim()) return undefined;
    const timer = setTimeout(async () => {
      await saveDetailsNow();
    }, 700);
    return () => clearTimeout(timer);
  }, [details, book?.id]);

  useEffect(() => {
    if (!book?.id || !chapterId) return undefined;
    const timer = setTimeout(() => saveChapterRef.current?.(), 900);
    return () => clearTimeout(timer);
  }, [chapterTitle, content, chapterId, book?.id]);

  useEffect(() => {
    if (editorRef.current && !preview) editorRef.current.innerHTML = content;
  }, [chapterId, book?.id, preview]);

  async function createBook(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const result = await api('/writing/books', {
        method: 'POST',
        body: JSON.stringify({
          ...details,
          category_id: details.category_id || null,
        }),
      });
      await loadBook(result.id);
      setMessage('Draft created. Your writing is saved automatically.');
      onSaved();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveDetailsNow() {
    if (!book?.id || !detailsRef.current.title.trim()) return true;
    setSaveStatus('Saving…');
    try {
      await api(`/writing/books/${book.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...detailsRef.current,
          category_id: detailsRef.current.category_id || null,
          description: detailsRef.current.description,
        }),
      });
      setSaveStatus('All changes saved');
      return true;
    } catch (err) {
      setSaveStatus('Could not save');
      setMessage(err.message);
      return false;
    }
  }

  async function saveChapterNow() {
    if (!book?.id || !chapterId) return true;
    setSaveStatus('Saving…');
    try {
      await api(`/writing/books/${book.id}/chapters/${chapterId}`, {
        method: 'PUT',
        body: JSON.stringify({ title: chapterTitle, content_html: contentRef.current }),
      });
      setSaveStatus('All changes saved');
      return true;
    } catch (err) {
      setSaveStatus('Could not save');
      setMessage(err.message);
      return false;
    }
  }
  saveChapterRef.current = saveChapterNow;

  async function addChapter() {
    if (!book?.id) return;
    const title = window.prompt('Chapter title:', `Chapter ${chapters.length + 1}`);
    if (!title?.trim()) return;
    try {
      if (!(await saveChapterNow())) return;
      const added = await api(`/writing/books/${book.id}/chapters`, {
        method: 'POST',
        body: JSON.stringify({ title: title.trim() }),
      });
      const next = { ...added, content_html: '', word_count: 0 };
      setChapters([...chapters, next]);
      setChapterId(added.id);
      setChapterTitle(added.title);
      setContent('');
      setMessage('');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function removeChapter() {
    if (chapters.length <= 1 || !window.confirm(`Delete "${chapterTitle}"?`)) return;
    try {
      if (!(await saveChapterNow())) return;
      await api(`/writing/books/${book.id}/chapters/${chapterId}`, { method: 'DELETE' });
      const remaining = chapters.filter(chapter => chapter.id !== chapterId);
      setChapters(remaining);
      setChapterId(remaining[0].id);
      setChapterTitle(remaining[0].title);
      setContent(remaining[0].content_html || '');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function uploadCover(file) {
    if (!file || !book?.id) return;
    const body = new FormData();
    body.append('cover', file);
    try {
      const result = await api(`/writing/books/${book.id}/cover`, { method: 'POST', body });
      setBook({ ...book, cover_path: result.cover_path });
      setMessage(result.message);
      onSaved();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function insertImage(file) {
    if (!file || !book?.id) return;
    const body = new FormData();
    body.append('image', file);
    try {
      const result = await api(`/writing/books/${book.id}/images`, { method: 'POST', body });
      const url = `${SERVER_ORIGIN}${result.url}`;
      editorRef.current?.focus();
      document.execCommand('insertImage', false, url);
      setContent(editorRef.current?.innerHTML || '');
      setMessage('');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function publish() {
    if (!book?.id) return;
    setBusy(true);
    setMessage('');
    try {
      if (!(await saveChapterNow())) return;
      const result = await api(`/writing/books/${book.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ visibility }),
      });
      setMessage(result.message);
      await loadBook(book.id);
      onSaved();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteBook() {
    if (!book?.id || !window.confirm(`Delete "${book.title}" and all its chapters?`)) return;
    try {
      await api(`/writing/books/${book.id}`, { method: 'DELETE' });
      onSaved();
      onClose();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function closeStudio() {
    const detailsSaved = await saveDetailsNow();
    const chapterSaved = await saveChapterNow();
    if (!detailsSaved || !chapterSaved) return;
    onSaved();
    onClose();
  }

  const coverPath = book?.cover_path
    ? `${SERVER_ORIGIN}/uploads/covers/${encodeURIComponent(String(book.cover_path).replace(/\\/g, '/').split('/').pop())}`
    : '';

  return (
    <main className="writing-studio">
      <header className="writing-header">
        <div><p className="eyebrow">KitabGhar author desk</p><h1>Writing Studio</h1><p>Write chapter by chapter. Drafts are private until you choose to publish.</p></div>
        <div><span className="save-indicator">{saveStatus}</span><button className="button-quiet" onClick={closeStudio}>Close studio</button></div>
      </header>
      {!book && bookId ? (
        <section className="writing-create-card">
          <h2>{loadingBook ? 'Loading your draft…' : 'Could not open this draft'}</h2>
          {message && <p className="form-message" role="alert">{message}</p>}
          {!loadingBook && <button className="button-secondary" onClick={() => { setMessage(''); setLoadingBook(true); loadBook(bookId).catch(err => setMessage(err.message)).finally(() => setLoadingBook(false)); }}>Try again</button>}
        </section>
      ) : !book ? (
        <form className="writing-create-card" onSubmit={createBook}>
          <h2>Start a new book</h2>
          <BookDetails details={details} setDetails={setDetails} categories={categories} />
          {message && <p className="form-message" role="status">{message}</p>}
          <button className="button-primary" disabled={busy || !details.title.trim()}>{busy ? 'Creating…' : 'Create draft'}</button>
        </form>
      ) : (
        <div className="writing-layout">
          <aside className="writing-sidebar">
            <div className="writing-cover-preview">
              {coverPath ? <img src={coverPath} alt={`Cover of ${book.title}`} /> : <div><span>KitabGhar</span><strong>{details.title || 'Your book cover'}</strong><small>{details.author_name}</small></div>}
            </div>
            <label className="cover-upload-label">Upload book cover<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={event => uploadCover(event.target.files?.[0])} /></label>
            <div className="chapter-list-heading"><strong>Chapters</strong><button className="text-button" onClick={addChapter}>+ Add</button></div>
            <div className="chapter-list">
              {chapters.map((chapter, index) => <button key={chapter.id} className={chapterId === chapter.id ? 'active' : ''} onClick={async () => {
                if (!(await saveChapterNow())) return;
                setChapterId(chapter.id);
                setChapterTitle(chapter.title);
                setContent(chapter.content_html || '');
              }}><span>{String(index + 1).padStart(2, '0')}</span>{chapter.title}</button>)}
            </div>
            <div className="writing-publish-controls">
              <label>Visibility<select value={visibility} onChange={event => setVisibility(event.target.value)}><option value="private">Private — only me</option><option value="public">Public — submit for review</option></select></label>
              <button className="button-primary" disabled={busy} onClick={publish}>{busy ? 'Saving…' : book.publication_status === 'pending' ? 'Resubmit for review' : 'Publish my book'}</button>
              <span>{book.publication_status === 'pending' ? 'Awaiting moderator review' : book.publication_status}</span>
              <button className="danger-button" onClick={deleteBook}>Delete book</button>
            </div>
          </aside>
          <section className="writing-main">
            <details className="writing-book-details">
              <summary>Book details and description</summary>
              <BookDetails details={details} setDetails={setDetails} categories={categories} />
            </details>
            <div className="writing-chapter-heading">
              <input aria-label="Chapter title" value={chapterTitle} onChange={event => setChapterTitle(event.target.value)} />
              <button className="button-quiet" onClick={() => setPreview(!preview)}>{preview ? 'Edit chapter' : 'Preview chapter'}</button>
              {chapters.length > 1 && <button className="danger-button" onClick={removeChapter}>Delete chapter</button>}
            </div>
            {preview ? (
              <iframe className="chapter-preview" title={`Preview of ${chapterTitle}`} sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font:18px/1.8 Georgia,serif;color:#29372f;max-width:720px;margin:48px auto;padding:0 24px}img{max-width:100%;height:auto}h1,h2,h3{line-height:1.25}</style></head><body><h1>${chapterTitle.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]))}</h1>${content}</body></html>`} />
            ) : (
              <>
                <div className="editor-toolbar" aria-label="Text formatting">
                  <select aria-label="Text style" defaultValue="p" onChange={event => { editorRef.current?.focus(); document.execCommand('formatBlock', false, event.target.value); }}>
                    <option value="p">Paragraph</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="blockquote">Quote</option>
                  </select>
                  {[['bold', 'B'], ['italic', 'I'], ['underline', 'U'], ['insertUnorderedList', '• List'], ['insertOrderedList', '1. List'], ['justifyLeft', 'Left'], ['justifyCenter', 'Center'], ['justifyRight', 'Right']].map(([command, label]) => <button key={command} type="button" onMouseDown={event => event.preventDefault()} onClick={() => { editorRef.current?.focus(); document.execCommand(command, false); }}>{label}</button>)}
                  <label className="editor-image-button">Insert image<input type="file" accept=".jpg,.jpeg,.png,.webp,.gif,image/*" onChange={event => insertImage(event.target.files?.[0])} /></label>
                </div>
                <div ref={editorRef} className="rich-editor" contentEditable suppressContentEditableWarning role="textbox" aria-label="Chapter content" aria-multiline="true" data-placeholder="Start writing your chapter…" onInput={event => setContent(event.currentTarget.innerHTML)} />
              </>
            )}
            <div className="writing-footer"><span>{content.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length} words</span><span>{saveStatus}</span></div>
            {message && <p className="form-message" role="status">{message}</p>}
          </section>
        </div>
      )}
    </main>
  );
}

function BookDetails({ details, setDetails, categories }) {
  function update(key, value) { setDetails(current => ({ ...current, [key]: value })); }
  return (
    <div className="writing-details-grid">
      <label>Book title<input required maxLength="200" value={details.title} onChange={event => update('title', event.target.value)} /></label>
      <label>Subtitle<input maxLength="255" value={details.subtitle} onChange={event => update('subtitle', event.target.value)} /></label>
      <label>Author name<input maxLength="150" value={details.author_name} onChange={event => update('author_name', event.target.value)} /></label>
      <label>Category<select value={details.category_id} onChange={event => update('category_id', event.target.value)}><option value="">Choose category</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Genre<input maxLength="100" placeholder="e.g. Mystery, Poetry" value={details.genre} onChange={event => update('genre', event.target.value)} /></label>
      <label>Language<input maxLength="60" value={details.language} onChange={event => update('language', event.target.value)} /></label>
      <label className="wide-field">Description<textarea rows="4" maxLength="10000" value={details.description} onChange={event => update('description', event.target.value)} /></label>
    </div>
  );
}
