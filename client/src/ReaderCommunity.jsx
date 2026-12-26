import { useEffect, useState } from 'react';

function CommunityPost({ item, type, user, api, onSignIn, onRefresh, setMessage }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function likePost() {
    if (!user) return onSignIn();
    try {
      await api(`/community/${type}/${item.id}/like`, { method: 'POST' });
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function addComment(event) {
    event.preventDefault();
    if (!user) return onSignIn();
    setBusy(true);
    try {
      await api(`/community/${type}/${item.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: comment }),
      });
      setComment('');
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reportPost(targetType, targetId) {
    if (!user) return onSignIn();
    const reason = window.prompt('Why are you reporting this post?');
    if (!reason?.trim()) return;
    const details = window.prompt('Add details for the moderation team (optional):') || '';
    try {
      await api('/community/reports', {
        method: 'POST',
        body: JSON.stringify({ target_type: targetType, target_id: targetId, reason, details }),
      });
      setMessage('Report sent to the moderation team.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  return (
    <article className="community-post">
      <div className="community-post-heading">
        <div><strong>{item.user_name}</strong><time>{new Date(item.created_at).toLocaleDateString()}</time></div>
        {user && !item.is_owner && <button className="text-button" onClick={() => reportPost(type === 'reviews' ? 'review' : 'discussion', item.id)}>Report</button>}
      </div>
      {type === 'discussions' && <h4>{item.title}</h4>}
      {type === 'reviews' && <span className="community-rating" aria-label={`${item.rating} out of 5 stars`}>{'★'.repeat(item.rating)}{'☆'.repeat(5 - item.rating)}</span>}
      <p className="community-post-body">{type === 'reviews' ? item.comment || 'No written review.' : item.body}</p>
      <div className="community-actions">
        <button className="text-button" onClick={likePost}>{item.is_liked ? '♥ Liked' : '♡ Like'} · {item.like_count}</button>
        <span>{item.comment_count} comments</span>
      </div>
      {!!item.comments.length && (
        <div className="community-comments">
          {item.comments.map(reply => (
            <article key={reply.id}>
              <div><strong>{reply.user_name}</strong><time>{new Date(reply.created_at).toLocaleDateString()}</time></div>
              <p>{reply.body}</p>
              {user && <button className="text-button" onClick={() => reportPost('comment', reply.id)}>Report comment</button>}
            </article>
          ))}
        </div>
      )}
      {user ? (
        <form className="community-comment-form" onSubmit={addComment}>
          <input value={comment} maxLength="1500" onChange={event => setComment(event.target.value)} placeholder="Add a thoughtful comment" required />
          <button className="button-quiet" disabled={busy}>{busy ? 'Posting…' : 'Comment'}</button>
        </form>
      ) : <button className="text-button" onClick={onSignIn}>Sign in to join the conversation</button>}
    </article>
  );
}

export default function ReaderCommunity({ api, bookId, user, onSignIn, onReviewUpdated }) {
  const [community, setCommunity] = useState({ reviews: [], discussions: [] });
  const [review, setReview] = useState({ rating: 5, comment: '' });
  const [discussion, setDiscussion] = useState({ title: '', body: '' });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const myReview = community.reviews.find(item => item.is_owner);

  async function loadCommunity() {
    const result = await api(`/community/books/${bookId}`);
    setCommunity(result);
    const ownReview = result.reviews.find(item => item.is_owner);
    setReview(ownReview
      ? { rating: ownReview.rating, comment: ownReview.comment || '' }
      : { rating: 5, comment: '' });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`/community/books/${bookId}`)
      .then(result => {
        if (!active) return;
        setCommunity(result);
        const ownReview = result.reviews.find(item => item.is_owner);
        setReview(ownReview
          ? { rating: ownReview.rating, comment: ownReview.comment || '' }
          : { rating: 5, comment: '' });
      })
      .catch(err => { if (active) setMessage(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookId]);

  async function submitReview(event) {
    event.preventDefault();
    if (!user) return onSignIn();
    setBusy(true);
    setMessage('');
    try {
      if (myReview) {
        await api(`/community/reviews/${myReview.id}`, {
          method: 'PUT',
          body: JSON.stringify(review),
        });
      } else {
        await api(`/ebooks/${bookId}/reviews`, {
          method: 'POST',
          body: JSON.stringify(review),
        });
      }
      await loadCommunity();
      await onReviewUpdated?.();
      setMessage(myReview ? 'Review updated.' : 'Review posted.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitDiscussion(event) {
    event.preventDefault();
    if (!user) return onSignIn();
    setBusy(true);
    setMessage('');
    try {
      await api(`/community/books/${bookId}/discussions`, {
        method: 'POST',
        body: JSON.stringify(discussion),
      });
      setDiscussion({ title: '', body: '' });
      await loadCommunity();
      setMessage('Discussion posted.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reviews-panel reader-community">
      <div className="community-section-heading"><div><h3>Reader Community</h3><p>Reviews and conversations from the KitabGhar community.</p></div></div>
      {message && <p className="form-message" role="status">{message}</p>}
      {user ? (
        <form className="community-review-form" onSubmit={submitReview}>
          <label>Rating<select value={review.rating} onChange={event => setReview({ ...review, rating: Number(event.target.value) })}>
            {[5, 4, 3, 2, 1].map(rating => <option key={rating} value={rating}>{rating} stars</option>)}
          </select></label>
          <label className="community-review-comment">Your review<textarea value={review.comment} maxLength="500" onChange={event => setReview({ ...review, comment: event.target.value })} placeholder="Share a helpful review" /></label>
          <button className="button-secondary" disabled={busy}>{busy ? 'Saving…' : myReview ? 'Update review' : 'Post review'}</button>
        </form>
      ) : <p className="community-signin"><button className="text-button" onClick={onSignIn}>Sign in</button> to leave a review or join a discussion.</p>}
      {user && (
        <form className="community-discussion-form" onSubmit={submitDiscussion}>
          <h4>Start a discussion</h4>
          <input value={discussion.title} maxLength="160" onChange={event => setDiscussion({ ...discussion, title: event.target.value })} placeholder="Discussion title" required />
          <textarea value={discussion.body} maxLength="3000" onChange={event => setDiscussion({ ...discussion, body: event.target.value })} placeholder="What would you like to discuss about this book?" required />
          <button className="button-secondary" disabled={busy}>{busy ? 'Posting…' : 'Post discussion'}</button>
        </form>
      )}
      {loading ? <p className="dashboard-empty">Loading the reader community…</p> : (
        <>
          <div className="community-post-list">
            <h4>Reader reviews ({community.reviews.length})</h4>
            {community.reviews.length
              ? community.reviews.map(item => <CommunityPost key={`review-${item.id}`} item={item} type="reviews" user={user} api={api} onSignIn={onSignIn} onRefresh={loadCommunity} setMessage={setMessage} />)
              : <p className="dashboard-empty">No reviews yet. Be the first to share your thoughts.</p>}
          </div>
          <div className="community-post-list">
            <h4>Discussions ({community.discussions.length})</h4>
            {community.discussions.length
              ? community.discussions.map(item => <CommunityPost key={`discussion-${item.id}`} item={item} type="discussions" user={user} api={api} onSignIn={onSignIn} onRefresh={loadCommunity} setMessage={setMessage} />)
              : <p className="dashboard-empty">No discussions yet. Start a conversation about this book.</p>}
          </div>
        </>
      )}
    </section>
  );
}
