export default function Card({ children, className = '' }) {
  return <section className={`glass-card p-5 soft-hover ${className}`}>{children}</section>;
}
