import { useEffect, useRef, useState } from 'react';

export default function WrittenBookReader({ reader, api, onClose, onProgressSaved }) {
  const chapters = reader.chapters || [];
  const savedProgress = reader.progress || {};
  const initialIndex = Math.max(0, chapters.findIndex(chapter => String(chapter.id) === String(savedProgress.chapter_id)));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [error, setError] = useState('');
  const contentRef = useRef(null);
  const timerRef = useRef(null);
  const progressQueue = useRef(Promise.resolve());
  const initialPosition = useRef(Number(savedProgress.position_percent) || 0);
  const chapter = chapters[activeIndex];

  useEffect(() => {
    if (!contentRef.current) return;
    const maximum = contentRef.current.scrollHeight - contentRef.current.clientHeight;
    contentRef.current.scrollTop = maximum * initialPosition.current / 100;
    initialPosition.current = 0;
  }, [activeIndex, chapter?.id]);

  async function saveProgress(position) {
    if (!reader.userId || !chapter) return;
    const total = chapters.length;
    const overall = ((activeIndex + position / 100) / total) * 100;
    const request = progressQueue.current.catch(() => {}).then(() => api(`/library/me/progress/${reader.book.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          current_page: 0,
          total_pages: null,
          progress_percent: overall,
          chapter_id: chapter.id,
          position_percent: position,
        }),
      })).then(() => onProgressSaved?.()).catch(err => {
        setError(`Could not save reading progress: ${err.message}`);
      });
    progressQueue.current = request;
    return request;
  }

  function saveCurrentPosition() {
    if (!contentRef.current) return Promise.resolve();
    const maximum = contentRef.current.scrollHeight - contentRef.current.clientHeight;
    const position = maximum > 0 ? (contentRef.current.scrollTop / maximum) * 100 : 0;
    return saveProgress(position);
  }

  function changeChapter(index) {
    saveCurrentPosition();
    initialPosition.current = 0;
    setActiveIndex(index);
  }

  async function closeReader() {
    clearTimeout(timerRef.current);
    await saveCurrentPosition();
    onClose();
  }

  return (
    <div className="reader-backdrop">
      <section className="reader-dialog written-reader" role="dialog" aria-modal="true" aria-label={`Reading ${reader.title}`}>
        <div className="reader-toolbar"><strong>{reader.title}</strong><button onClick={closeReader}>Close reader</button></div>
        <div className="written-reader-layout">
          <nav className="written-reader-chapters" aria-label="Book chapters">
            {chapters.map((item, index) => <button key={item.id} className={index === activeIndex ? 'active' : ''} onClick={() => changeChapter(index)}>{item.title}</button>)}
          </nav>
          <article className="written-reader-content" ref={contentRef} onScroll={() => {
            if (!reader.userId) return;
            clearTimeout(timerRef.current);
            timerRef.current = setTimeout(saveCurrentPosition, 650);
          }}>
            {chapter ? <><p className="eyebrow">Chapter {activeIndex + 1}</p><h1>{chapter.title}</h1><div className="chapter-body" dangerouslySetInnerHTML={{ __html: chapter.content_html || '' }} /></> : <p>This book has no chapters yet.</p>}
            <div className="written-reader-pager">
              <button className="button-secondary" disabled={activeIndex === 0} onClick={() => changeChapter(activeIndex - 1)}>Previous chapter</button>
              <span>{activeIndex + 1} of {chapters.length}</span>
              <button className="button-secondary" disabled={activeIndex >= chapters.length - 1} onClick={() => changeChapter(activeIndex + 1)}>Next chapter</button>
            </div>
          </article>
        </div>
        {error && <p className="form-message" role="alert">{error}</p>}
      </section>
    </div>
  );
}
