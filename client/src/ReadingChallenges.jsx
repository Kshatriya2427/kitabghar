import { useEffect, useState } from 'react';

const periods = [
  { key: 'daily', label: 'Daily', count: 'daily_completed' },
  { key: 'weekly', label: 'Weekly', count: 'weekly_completed' },
  { key: 'monthly', label: 'Monthly', count: 'monthly_completed' },
];

const defaultGoals = { daily: 1, weekly: 3, monthly: 10 };

export default function ReadingChallenges({ api }) {
  const [challenge, setChallenge] = useState(null);
  const [goals, setGoals] = useState(defaultGoals);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadChallenges() {
    const result = await api('/challenges/me');
    setChallenge(result);
    setGoals(result.goals);
  }

  useEffect(() => {
    loadChallenges().catch(err => setMessage(err.message));
  }, []);

  async function saveGoals(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await api('/challenges/goals', {
        method: 'PUT',
        body: JSON.stringify({ goals }),
      });
      await loadChallenges();
      setMessage('Your reading goals are saved.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-panel reading-challenges">
      <div className="dashboard-panel-heading">
        <div><h2>Reading Challenges</h2><p>Set a goal and celebrate the books you finish.</p></div>
        {challenge && <span>{challenge.stats.reading_streak_days} day streak</span>}
      </div>
      {message && <p className="form-message" role="status">{message}</p>}
      {challenge ? (
        <>
          <div className="challenge-stat-grid">
            <div><strong>{challenge.stats.completed_total}</strong><span>Books completed</span></div>
            <div><strong>{challenge.stats.currently_reading}</strong><span>Currently reading</span></div>
            <div><strong>{Math.round(challenge.stats.average_progress)}%</strong><span>Average progress</span></div>
          </div>
          <div className="challenge-period-grid">
            {periods.map(period => {
              const completed = challenge.stats[period.count];
              const target = Number(goals[period.key] || 1);
              const percent = Math.min(100, (completed / target) * 100);
              return (
                <article className="challenge-period" key={period.key}>
                  <div><strong>{period.label}</strong><span>{completed} of {target} books</span></div>
                  <progress value={percent} max="100" aria-label={`${period.label} reading goal progress`} />
                  {completed >= target && <small>Goal reached — keep reading!</small>}
                </article>
              );
            })}
          </div>
          <form className="challenge-goals-form" onSubmit={saveGoals}>
            {periods.map(period => (
              <label key={period.key}>
                {period.label} goal
                <input
                  type="number"
                  min="1"
                  max="100"
                  required
                  value={goals[period.key]}
                  onChange={event => setGoals({ ...goals, [period.key]: event.target.value })}
                />
              </label>
            ))}
            <button className="button-secondary" disabled={busy}>{busy ? 'Saving…' : 'Save goals'}</button>
          </form>
          <div className="challenge-badges">
            <h3>Achievements</h3>
            {challenge.achievements.length ? (
              <div className="challenge-badge-grid">
                {challenge.achievements.map(badge => (
                  <article key={badge.code}><span aria-hidden="true">✦</span><div><strong>{badge.name}</strong><small>{badge.description}</small></div></article>
                ))}
              </div>
            ) : <p className="dashboard-empty">Finish your first book to unlock a badge.</p>}
          </div>
        </>
      ) : !message ? <p className="dashboard-empty">Loading reading challenges…</p> : null}
    </section>
  );
}
