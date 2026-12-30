/** The assistant's mark: an open book inside a speech bubble. Inherits colour. */
export default function AssistantIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d="M5 2.5h14a3 3 0 0 1 3 3v9.7a3 3 0 0 1-3 3h-3.9L12 21.8l-3.1-3.6H5a3 3 0 0 1-3-3V5.5a3 3 0 0 1 3-3zM11.2 14.9C9.6 13.8 7.5 13.4 5.2 13.5V6.7c2.3-.1 4.4.3 6 1.4zM12.8 14.9c1.6-1.1 3.7-1.5 6-1.4V6.7c-2.3-.1-4.4.3-6 1.4z" />
    </svg>
  );
}
