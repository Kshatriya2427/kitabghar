import { useState } from 'react';

function formatPrice(plan) {
  if (plan.price == null) return 'Price not configured';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: plan.currency || 'INR',
    maximumFractionDigits: 2,
  }).format(Number(plan.price));
}

export default function SubscriptionCenter({ api, user, membership, onRefresh, onSignIn }) {
  const [busyPlan, setBusyPlan] = useState('');
  const [message, setMessage] = useState('');
  const plans = membership?.plans || [];
  const trialEnabled = membership?.trial_available || membership?.trial_enabled;
  const checkoutEnabled = membership?.checkout_enabled || false;
  const monthlyPlan = plans.find(plan => plan.plan_code === 'monthly');
  const annualPlan = plans.find(plan => plan.plan_code === 'annual');
  const trialDays = Number(membership?.trial_days || 30);

  async function beginTrial() {
    if (!user) {
      onSignIn();
      return;
    }
    setBusyPlan('trial');
    setMessage('');
    try {
      const result = await api('/subscriptions/trial', { method: 'POST', body: JSON.stringify({}) });
      setMessage(result.message);
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusyPlan('');
    }
  }

  async function subscribe(planCode) {
    if (!user) {
      onSignIn();
      return;
    }
    setBusyPlan(planCode);
    setMessage('');
    try {
      const order = await api('/subscriptions/orders', {
        method: 'POST',
        body: JSON.stringify({ plan_code: planCode }),
      });
      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'));
          document.body.appendChild(script);
        });
      }
      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'KitabGhar Premium',
        description: planCode === 'annual' ? 'Annual plan — one-time payment' : 'Monthly plan — one-time payment',
        order_id: order.order_id,
        prefill: { name: user.name },
        theme: { color: '#315947' },
        handler: async response => {
          setBusyPlan('verify');
          try {
            const verified = await api('/subscriptions/verify', {
              method: 'POST',
              body: JSON.stringify(response),
            });
            setMessage(verified.message);
            await onRefresh();
          } catch (err) {
            setMessage(err.message);
          } finally {
            setBusyPlan('');
          }
        },
        modal: {
          ondismiss: () => setBusyPlan(''),
        },
      });
      checkout.on('payment.failed', event => {
        setMessage(event.error?.description || 'Payment did not complete. No Premium access was activated.');
        setBusyPlan('');
      });
      checkout.open();
    } catch (err) {
      setMessage(err.message);
      setBusyPlan('');
    }
  }

  async function cancelPremium() {
    if (!window.confirm('Deactivate your current Premium access now? No future charges will be made.')) return;
    try {
      const result = await api('/subscriptions/cancel', { method: 'POST', body: JSON.stringify({}) });
      setMessage(result.message);
      await onRefresh();
    } catch (err) {
      setMessage(err.message);
    }
  }

  const active = membership?.plan === 'trial' || membership?.plan === 'monthly' || membership?.plan === 'annual';
  const freePlan = plans.find(plan => plan.plan_code === 'free');

  return (
    <section className="premium-center" id="premium">
      <div className="premium-heading">
        <p className="eyebrow">More room to read and write</p>
        <h2>KitabGhar <em>Premium</em></h2>
        <p>Read eligible Premium books, unlock extended writing limits, and keep your library in one place.</p>
      </div>
      {membership?.plan === 'trial' && membership.trial && (
        <div className="trial-status">
          <strong>Your free trial is active</strong>
          <span>Ends {new Date(membership.trial.expires_at).toLocaleDateString()}. No payment will be taken automatically.</span>
        </div>
      )}
      {membership?.subscription && (
        <div className="trial-status">
          <strong>Premium {membership.subscription.plan_code === 'annual' ? 'Annual' : 'Monthly'} is active</strong>
          <span>Access until {new Date(membership.subscription.ends_at).toLocaleDateString()}. This is a one-time payment, not an auto-renewal.</span>
        </div>
      )}
      <div className="plan-grid">
        <article className="plan-card">
          <p className="plan-label">Start here</p>
          <h3>Free Plan</h3>
          <strong className="plan-price">{freePlan ? formatPrice(freePlan) : 'Free'}</strong>
          <ul>
            <li>Browse available library books</li>
            <li>Read free books and save for later</li>
            <li>Basic online reading and synced progress</li>
            <li>Up to {membership?.free_writing_book_limit || 5} personal writing drafts</li>
          </ul>
          <span className={membership?.plan === 'free' ? 'current-plan' : 'plan-note'}>
            {membership?.plan === 'free' ? 'Your current plan' : 'Always available'}
          </span>
        </article>
        <article className="plan-card plan-card-featured">
          <p className="plan-label">Read and create more</p>
          <h3>Premium Monthly</h3>
          <strong className="plan-price">{formatPrice(monthlyPlan || { price: null })}</strong>
          <span className="plan-duration">One-time payment · 30 days · no automatic renewal</span>
          <ul>
            <li>Read eligible Premium library books</li>
            <li>Expanded personal book and chapter limits</li>
            <li>Personalized recommendations</li>
            <li>Premium reading features</li>
          </ul>
          <button className="button-primary" disabled={!checkoutEnabled || busyPlan !== '' || !monthlyPlan?.enabled || !monthlyPlan?.price} onClick={() => subscribe('monthly')}>
            {busyPlan === 'monthly' || busyPlan === 'verify' ? 'Processing…' : checkoutEnabled ? 'Choose monthly' : 'Checkout not configured'}
          </button>
        </article>
        <article className="plan-card">
          <p className="plan-label">Best for regular readers</p>
          <h3>Premium Annual</h3>
          <strong className="plan-price">{formatPrice(annualPlan || { price: null })}</strong>
          <span className="plan-duration">One-time payment · 365 days · no automatic renewal</span>
          <ul>
            <li>All monthly Premium benefits</li>
            <li>One year of eligible Premium access</li>
            <li>More uninterrupted reading and writing</li>
          </ul>
          <button className="button-primary" disabled={!checkoutEnabled || busyPlan !== '' || !annualPlan?.enabled || !annualPlan?.price} onClick={() => subscribe('annual')}>
            {busyPlan === 'annual' || busyPlan === 'verify' ? 'Processing…' : checkoutEnabled ? 'Choose annual' : 'Checkout not configured'}
          </button>
        </article>
      </div>
      {trialEnabled && membership?.trial_available && !active && (
        <div className="trial-offer">
          <div><strong>Try Premium for {trialDays === 30 ? '1 month' : `${trialDays} days`}</strong><p>Eligible new accounts can start a free {trialDays}-day trial. We do not collect payment details or charge you when the trial ends; access returns to the Free Plan unless you choose a paid plan.</p></div>
          <button className="button-secondary" disabled={busyPlan !== ''} onClick={beginTrial}>
            {busyPlan === 'trial' ? 'Starting…' : trialDays === 30 ? 'Start Your 1-Month Free Trial' : `Start Your ${trialDays}-Day Free Trial`}
          </button>
        </div>
      )}
      {!checkoutEnabled && <p className="checkout-note">Subscription prices can be set by an administrator. Razorpay checkout becomes available after server credentials are configured.</p>}
      {active && <button className="cancel-premium" onClick={cancelPremium}>Deactivate Premium access</button>}
      {message && <p className="subscription-message" role="status">{message}</p>}
    </section>
  );
}
