import { useEffect, useRef, useState } from 'react';

export default function PDFReader({ reader, api, onClose, onProgressSaved }) {
  const canvasRef = useRef(null);
  const progressTimer = useRef(null);
  const progressQueue = useRef(Promise.resolve());
  const saveProgressRef = useRef(null);
  const [documentProxy, setDocumentProxy] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState(false);
  const progress = reader.progress || {};

  useEffect(() => {
    let cancelled = false;
    let loadingTask;
    async function openPdf() {
      try {
        const [pdfjs, worker] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        loadingTask = pdfjs.getDocument(reader.url);
        const pdf = await loadingTask.promise;
        if (cancelled) return pdf.destroy();
        setDocumentProxy(pdf);
        setPage(Math.min(Math.max(1, Number(progress.current_page) || 1), pdf.numPages));
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(`Could not read this PDF: ${err.message}`);
          setLoading(false);
        }
      }
    }
    openPdf();
    return () => {
      cancelled = true;
      loadingTask?.destroy();
    };
  }, [reader.url]);

  useEffect(() => {
    if (!documentProxy || !canvasRef.current) return undefined;
    let cancelled = false;
    setRendered(false);
    documentProxy.getPage(page).then(pdfPage => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const base = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min((canvas.parentElement.clientWidth - 32) / base.width, 1.8);
      const viewport = pdfPage.getViewport({ scale: Math.max(scale, 0.5) });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext('2d');
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      return pdfPage.render({ canvasContext: context, viewport }).promise;
    }).then(() => { if (!cancelled) setRendered(true); })
      .catch(err => { if (!cancelled) setError(`Could not render this PDF page: ${err.message}`); });
    return () => { cancelled = true; };
  }, [documentProxy, page]);

  useEffect(() => {
    if (!documentProxy || !reader.book || !reader.userId) return;
    const persist = () => {
      const progressPercent = (page / documentProxy.numPages) * 100;
      const request = progressQueue.current.catch(() => {}).then(() => api(`/library/me/progress/${reader.book.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          current_page: page,
          total_pages: documentProxy.numPages,
          progress_percent: progressPercent,
          position_percent: 0,
        }),
      })).then(() => onProgressSaved?.());
      progressQueue.current = request;
      return request;
    };
    saveProgressRef.current = persist;
    clearTimeout(progressTimer.current);
    progressTimer.current = setTimeout(() => persist().catch(err => setError(`Could not save reading progress: ${err.message}`)), 450);
    return () => clearTimeout(progressTimer.current);
  }, [page, documentProxy, reader.book?.id]);

  function closeReader() {
    clearTimeout(progressTimer.current);
    saveProgressRef.current?.().catch(err => setError(`Could not save reading progress: ${err.message}`)).finally(onClose);
    if (!saveProgressRef.current) onClose();
  }

  return (
    <div className="reader-backdrop">
      <section className="reader-dialog pdf-reader" role="dialog" aria-modal="true" aria-label={`Reading ${reader.title}`}>
        <div className="reader-toolbar">
          <strong>{reader.title}</strong>
          <div className="reader-page-controls">
            <button disabled={!documentProxy || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>
            <span>{documentProxy ? `Page ${page} of ${documentProxy.numPages}` : 'Loading PDF…'}</span>
            <button disabled={!documentProxy || page >= documentProxy.numPages} onClick={() => setPage(value => Math.min(documentProxy.numPages, value + 1))}>Next</button>
            <button onClick={closeReader}>Close reader</button>
          </div>
        </div>
        <div className="pdf-page-wrap">
          {loading && <p>Loading your book…</p>}
          {error && <p className="form-message" role="alert">{error}</p>}
          <canvas ref={canvasRef} aria-label={`PDF page ${page}`} />
          {documentProxy && <progress className="pdf-progress" value={page} max={documentProxy.numPages} aria-label="Reading progress" />}
          {!rendered && !loading && !error && <p>Rendering page…</p>}
        </div>
      </section>
    </div>
  );
}
