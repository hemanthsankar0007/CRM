import { Link } from 'react-router-dom';

import heroImage from '../../assets/hero.jpg';
import dashboardImage from '../../assets/home.jpg';
import salesImage from '../../assets/homee.avif';
import collaborationImage from '../../assets/homee2.avif';

const FEATURES = [
  {
    title: 'Lead management',
    description: 'Capture leads, enrich customer context, and assign ownership in one workflow.',
  },
  {
    title: 'Sales pipeline',
    description: 'Track every opportunity stage with clear forecasting and conversion visibility.',
  },
  {
    title: 'Team collaboration',
    description: 'Coordinate handoffs, shared notes, and follow-up tasks without losing context.',
  },
  {
    title: 'Analytics dashboard',
    description: 'Monitor win rates, pipeline velocity, and execution health in real time.',
  },
];

const TESTIMONIALS = [
  {
    quote: 'We replaced three separate tools and finally got one source of truth for revenue.',
    name: 'Ariana M.',
    role: 'Head of Sales, Northline Tech',
  },
  {
    quote: 'The deal overlays and task workflow made our daily standups ten times faster.',
    name: 'Karan P.',
    role: 'RevOps Manager, PixelLedger',
  },
  {
    quote: 'Pipeline reporting went from manual spreadsheets to live dashboards in one week.',
    name: 'Maya D.',
    role: 'Founder, SignalPeak',
  },
];

const PRICING = [
  {
    name: 'Starter',
    price: '$19',
    description: 'For early sales teams launching their first CRM process.',
    points: ['Lead + company tracking', 'Basic deal pipeline', 'Task management'],
  },
  {
    name: 'Growth',
    price: '$49',
    description: 'For scaling teams that need reporting and tighter collaboration.',
    points: ['Advanced overlays', 'Team analytics', 'Bulk import + export'],
    featured: true,
  },
  {
    name: 'Scale',
    price: '$99',
    description: 'For mature revenue orgs with multi-team workflows.',
    points: ['Custom automation', 'Priority support', 'Workspace controls'],
  },
];

export default function HomePage() {
  return (
    <div className="klyro-home">
      <header className="klyro-home-nav">
        <Link to="/" className="klyro-home-brand">
          <span className="klyro-home-brand-mark">K</span>
          <span className="klyro-home-brand-copy">
            <span className="klyro-home-brand-title">
              Klyro<span>.</span>
            </span>
            <span className="klyro-home-brand-tag">CRM for modern revenue teams</span>
          </span>
        </Link>

        <nav className="klyro-home-nav-actions">
          <Link to="/login" className="klyro-home-nav-link">
            Log in
          </Link>
          <Link to="/register" className="btn-primary">
            Start free
          </Link>
        </nav>
      </header>

      <main className="klyro-home-main">
        <section className="klyro-hero">
          <div className="klyro-hero-copy">
            <span className="klyro-hero-kicker">Professional SaaS CRM</span>
            <h1 className="klyro-hero-title">
              Grow pipeline faster with a cleaner CRM operating system.
            </h1>
            <p className="klyro-hero-subtitle">
              Build a single command center for leads, deals, team execution, and analytics without switching tools.
            </p>
            <div className="klyro-hero-actions">
              <Link to="/register" className="btn-primary">
                Start free trial
              </Link>
              <Link to="/login" className="btn-secondary">
                Open product demo
              </Link>
            </div>
          </div>
          <article className="klyro-preview">
            <img src={heroImage} alt="CRM dashboard preview" className="klyro-hero-image" />
          </article>
        </section>

        <section className="klyro-features">
          <h2 className="klyro-formula-title">Everything your revenue team needs daily</h2>
          <p className="klyro-formula-sub">
            Built for founders, sales reps, and managers who need speed without losing process quality.
          </p>
          <div className="klyro-formula-grid">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="klyro-formula-card">
                <strong>{feature.title}</strong>
                <span>{feature.description}</span>
              </article>
            ))}
          </div>
        </section>

        <section className="klyro-features">
          <h2 className="klyro-formula-title">Screenshots</h2>
          <div className="klyro-features-grid">
            <article className="klyro-feature">
              <img src={dashboardImage} alt="Lead management screenshot placeholder" />
              <div className="klyro-feature-copy">
                <h3>Lead workspace</h3>
                <p>Track contacts, company context, and lifecycle updates in one place.</p>
              </div>
            </article>
            <article className="klyro-feature">
              <img src={salesImage} alt="Sales pipeline screenshot placeholder" />
              <div className="klyro-feature-copy">
                <h3>Pipeline execution</h3>
                <p>Move deals visually and keep probability and stage history visible.</p>
              </div>
            </article>
            <article className="klyro-feature">
              <img src={collaborationImage} alt="Team collaboration screenshot placeholder" />
              <div className="klyro-feature-copy">
                <h3>Team collaboration</h3>
                <p>Assign tasks and track accountability with role-based visibility.</p>
              </div>
            </article>
          </div>
        </section>

        <section className="klyro-features">
          <h2 className="klyro-formula-title">Testimonials</h2>
          <div className="klyro-formula-grid">
            {TESTIMONIALS.map((testimonial) => (
              <article key={testimonial.name} className="klyro-formula-card">
                <strong>"{testimonial.quote}"</strong>
                <span>{testimonial.name}</span>
                <span>{testimonial.role}</span>
              </article>
            ))}
          </div>
        </section>

        <section className="klyro-features">
          <h2 className="klyro-formula-title">Pricing</h2>
          <div className="klyro-formula-grid">
            {PRICING.map((plan) => (
              <article
                key={plan.name}
                className="klyro-formula-card"
                style={plan.featured ? { borderColor: 'rgba(37, 99, 235, 0.46)' } : undefined}
              >
                <strong>{plan.name}</strong>
                <span style={{ fontSize: 24, fontWeight: 800, color: 'var(--ink)' }}>
                  {plan.price}
                  <small style={{ fontSize: 12, color: 'var(--ink-muted)' }}>/user</small>
                </span>
                <span>{plan.description}</span>
                {plan.points.map((point) => (
                  <span key={point}>• {point}</span>
                ))}
              </article>
            ))}
          </div>
        </section>

        <footer className="klyro-cta">
          <div>
            <h2>Ready to run your CRM like a modern SaaS team?</h2>
            <p>Launch with cleaner operations, richer overlays, and actionable analytics from day one.</p>
          </div>
          <div className="klyro-cta-actions">
            <Link to="/register" className="btn-primary">
              Start free
            </Link>
            <Link to="/login" className="btn-secondary">
              Log in
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
