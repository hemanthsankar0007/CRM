import { Link, useLocation } from 'react-router-dom';
import homeBackground from '../../assets/home.jpg';
import { useCountUp } from '../hooks/useCountUp';

const sparklineHeights = [26, 42, 37, 54, 63, 70, 78, 73, 86];

export default function AuthLayout({ children }) {
  const location = useLocation();
  const isRegister = location.pathname === '/register';
  const transitionClass = isRegister ? 'auth-switch-enter-right' : 'auth-switch-enter-left';

  const activeDeals = Math.round(useCountUp(23, 1100, true));
  const followUps = Math.round(useCountUp(7, 1100, true));
  const winRate = Math.round(useCountUp(38, 1100, true));

  return (
    <div className="auth-shell route-fade">
      <div
        className="auth-frame"
        style={{
          backgroundImage: `linear-gradient(to right, rgba(5, 15, 35, 0.85) 0%, rgba(5, 15, 35, 0.75) 40%, rgba(5, 15, 35, 0.65) 100%), url(${homeBackground})`,
        }}
      >
        <div className="auth-layout-grid">
          <section className="auth-hero-panel">
            <div className="auth-gradient-flow" />
            <div className="auth-grid-overlay" />
            <div className="auth-noise-overlay" />
            <div className="auth-orb auth-orb-one" />
            <div className="auth-orb auth-orb-two" />
            <div className="auth-orb auth-orb-three" />

            <div className="relative z-[2] max-w-3xl">
              <p className="auth-top-label">KlyroCRM</p>

              <div className="auth-hero-message mt-4">
                <h1 className="auth-hero-title">
                  <span className="auth-word-accent">Own</span> your pipeline.
                  <br />
                  Execute with <span className="auth-word-accent">precision</span>.
                </h1>
              </div>

              <p className="mt-5 max-w-[550px] text-[15px] leading-relaxed text-white/80">
                Built for teams that need clarity, control, and structured growth.
                <br />
                Minimal surface area. Enterprise-grade execution.
              </p>

              <div className="mt-5 flex flex-wrap gap-2.5">
                {['Pipeline clarity', 'Follow-up discipline', 'Revenue visibility'].map((item) => (
                  <span key={item} className="auth-chip">
                    {item}
                  </span>
                ))}
              </div>

              <div className="auth-cta-row">
                <Link to="/register" className="auth-hero-btn auth-hero-btn-primary">
                  Get Started Free
                </Link>
                <a href="#live-preview" className="auth-hero-btn auth-hero-btn-secondary">
                  See it in action
                </a>
              </div>

              <article id="live-preview" className="auth-preview-card mt-6">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">Today in KlyroCRM</p>
                  <span className="auth-live-badge">
                    <span className="auth-live-dot" />
                    Live
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="auth-preview-metric">
                    <p>Active Deals</p>
                    <strong>{activeDeals}</strong>
                  </div>
                  <div className="auth-preview-metric">
                    <p>Follow-ups</p>
                    <strong>{followUps}</strong>
                  </div>
                  <div className="auth-preview-metric">
                    <p>Win Rate</p>
                    <strong>{winRate}%</strong>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-2.5">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-slate-200/80">
                    <span>Pipeline trend</span>
                    <span>+12% this week</span>
                  </div>
                  <div className="auth-spark-bars">
                    {sparklineHeights.map((height, index) => (
                      <span
                        key={`spark-${height}-${index}`}
                        style={{
                          height: `${height}%`,
                          animationDelay: `${index * 0.08}s`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </article>
            </div>

            <div className="auth-trust-row relative z-[2] mt-7">
              <span>Trusted by growth-focused B2B teams</span>
              <span>Average 17% follow-up consistency improvement</span>
              <span>99.9% uptime</span>
            </div>
          </section>

          <section className="auth-form-panel">
            <div className={`auth-form-switch ${transitionClass}`}>{children}</div>
          </section>
        </div>
      </div>
    </div>
  );
}
